"""Stock simplifié : Arrivages (achats → portionnement direct) et Déstockage manuel."""
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from typing import Optional
from datetime import datetime, timezone, timedelta
import logging
import uuid

db = None


def set_db(database):
    global db
    db = database

router = APIRouter(prefix="/stock", tags=["stock-simple"])
logger = logging.getLogger(__name__)


def _now_iso():
    return datetime.now(timezone.utc).isoformat()


def _statut(qty: float, smin: float) -> str:
    return "rupture" if qty <= 0 else ("faible" if qty <= (smin or 5) else "normal")


def _parse(dt: str) -> Optional[datetime]:
    try:
        d = datetime.fromisoformat(str(dt).replace("Z", "+00:00"))
        return d if d.tzinfo else d.replace(tzinfo=timezone.utc)
    except Exception:
        return None


# ──────────────────────────── ARRIVAGES ────────────────────────────

@router.get("/arrivals")
async def list_arrivals(days: int = 45, limit: int = 300):
    """Entrées de stock issues des achats Caisse (mouvements `entree` liés à une dépense)."""
    since = (datetime.now(timezone.utc) - timedelta(days=max(1, min(days, 365)))).isoformat()
    movs = await db.stock_movements.find(
        {"movement_type": "entree", "expense_id": {"$nin": [None, ""]}, "created_at": {"$gte": since}, "reversed": {"$ne": True}},
        {"_id": 0},
    ).sort("created_at", -1).to_list(limit)
    pids = list({m.get("product_id") for m in movs if m.get("product_id")})
    products = {p["id"]: p for p in await db.stock_products.find({"id": {"$in": pids}}, {"_id": 0}).to_list(len(pids) + 1)}
    queue = {q.get("movement_id"): q for q in await db.stock_portionnement_queue.find({"movement_id": {"$in": [m["id"] for m in movs]}}, {"_id": 0}).to_list(limit)}
    overrides = {o.get("stock_product_id"): o for o in await db.portion_product_overrides.find({"stock_product_id": {"$in": pids}}, {"_id": 0}).to_list(len(pids) + 1)}
    out = []
    for m in movs:
        p = products.get(m.get("product_id")) or {}
        q = queue.get(m["id"])
        ov = overrides.get(m.get("product_id")) or {}
        portioned = bool(m.get("portioned")) or (q is not None and q.get("status") == "confirmed")
        out.append({
            "movement_id": m["id"],
            "product_id": m.get("product_id"),
            "product_name": m.get("product_name") or p.get("name", ""),
            "quantity": float(m.get("purchase_qty") or m.get("quantity") or 0),
            "unit": m.get("purchase_unit") or m.get("unit") or p.get("unit", ""),
            "unit_price": float(m.get("purchase_unit_price") or m.get("unit_price") or 0),
            "expected_portions": float(m.get("quantity") or 0) if m.get("purchase_qty") else None,
            "supplier": (m.get("reason") or "").split(" - ")[-1] if " - " in (m.get("reason") or "") else "",
            "expense_id": m.get("expense_id"),
            "created_at": m.get("created_at"),
            "product_unit": p.get("unit", ""),
            "product_quantity": float(p.get("quantity") or 0),
            "manual_destock": bool(p.get("manual_destock")),
            "is_liquid": bool(ov.get("is_liquid")),
            "portions_per_unit": float(ov.get("portions_per_unit") or 0) or None,
            "portioned": portioned,
            "portions_obtained": m.get("portions_obtained") or (q or {}).get("actual_portions"),
            "queue_id": (q or {}).get("id"),
            "queue_status": (q or {}).get("status"),
        })
    return {
        "arrivals": out,
        "count": len(out),
        "to_portion_count": sum(1 for a in out if not a["portioned"] and not a["manual_destock"] and not a["is_liquid"]),
        "manual_count": sum(1 for a in out if a["manual_destock"]),
    }


class PortionBody(BaseModel):
    portions_obtained: float
    portion_unit: str = "portion"
    user_name: str = ""
    notes: str = ""


@router.post("/arrivals/{movement_id}/portion")
async def portion_arrival(movement_id: str, body: PortionBody):
    """Portionne directement un arrivage : le produit passe (ou reste) en unité « portion »."""
    if body.portions_obtained <= 0:
        raise HTTPException(400, "Le nombre de portions doit être > 0")
    exists = await db.stock_movements.find_one({"id": movement_id}, {"_id": 0})
    if not exists:
        raise HTTPException(404, "Arrivage introuvable")
    now_iso = _now_iso()
    # Verrou atomique : un seul portionnement par arrivage.
    mov = await db.stock_movements.find_one_and_update(
        {"id": movement_id, "portioned": {"$ne": True}},
        {"$set": {"portioned": True, "portions_obtained": body.portions_obtained, "portioned_at": now_iso, "portion_notes": body.notes or ""}},
        projection={"_id": 0},
    )
    if not mov:
        raise HTTPException(400, "Cet arrivage est déjà portionné")
    product = await db.stock_products.find_one({"id": mov.get("product_id")}, {"_id": 0})
    if not product:
        await db.stock_movements.update_one({"id": movement_id}, {"$set": {"portioned": False}})
        raise HTTPException(404, "Produit introuvable")
    qty_in = float(mov.get("purchase_qty") or mov.get("quantity") or 0)
    expected = float(mov.get("quantity") or 0) if mov.get("purchase_qty") else qty_in
    if qty_in <= 0:
        await db.stock_movements.update_one({"id": movement_id}, {"$set": {"portioned": False}})
        raise HTTPException(400, "Quantité d'arrivage invalide")
    ppu = body.portions_obtained / qty_in
    old_qty = float(product.get("quantity") or 0)
    old_unit = product.get("unit", "")
    old_price = float(product.get("purchase_price") or 0)
    unit_label = (body.portion_unit or "portion").strip() or "portion"
    movements = []

    if old_unit != unit_label:
        # Première fois : tout le stock du produit est converti en portions avec le facteur mesuré.
        new_qty = old_qty * ppu
        new_price = old_price / ppu if old_price else 0.0
        new_min = float(product.get("stock_min") or 0) * ppu
        await db.stock_products.update_one({"id": product["id"]}, {"$set": {
            "quantity": new_qty, "purchase_price": new_price, "stock_min": new_min,
            "unit": unit_label, "purchase_unit": old_unit, "valeur_stock": new_qty * new_price,
            "statut": _statut(new_qty, new_min), "updated_at": now_iso,
        }})
        movements.append({
            "id": str(uuid.uuid4()), "product_id": product["id"], "product_name": product.get("name", ""),
            "product_code": product.get("code", ""), "movement_type": "conversion",
            "quantity": new_qty - old_qty, "previous_quantity": old_qty, "new_quantity": new_qty,
            "unit": unit_label, "unit_price": new_price, "total_value": 0,
            "reason": f"Portionnement arrivage : {qty_in} {old_unit} → {body.portions_obtained:g} {unit_label} (×{ppu:.3g})",
            "user_name": body.user_name or "Stock", "expense_id": mov.get("expense_id"), "created_at": now_iso,
        })
    else:
        # Le produit est déjà en portions : on corrige l'écart entre portions attendues et réelles,
        # et le prix d'achat est ramené au prix par portion réel.
        delta = body.portions_obtained - expected
        new_qty = max(0.0, old_qty + delta)
        ppp = float(mov.get("purchase_unit_price") or 0)
        new_price = (ppp / ppu) if ppp > 0 else old_price
        await db.stock_products.update_one({"id": product["id"]}, {"$set": {
            "quantity": new_qty, "purchase_price": new_price, "valeur_stock": new_qty * new_price,
            "statut": _statut(new_qty, float(product.get("stock_min") or 0)), "updated_at": now_iso,
        }})
        old_price = new_price
        if abs(delta) > 1e-9:
            movements.append({
                "id": str(uuid.uuid4()), "product_id": product["id"], "product_name": product.get("name", ""),
                "product_code": product.get("code", ""), "movement_type": "portionnement_ajustement",
                "quantity": abs(delta), "previous_quantity": old_qty, "new_quantity": new_qty,
                "unit": unit_label, "unit_price": old_price, "total_value": abs(delta) * old_price,
                "reason": f"Portionnement arrivage : {qty_in} → {body.portions_obtained:g} {unit_label}",
                "user_name": body.user_name or "Stock", "expense_id": mov.get("expense_id"), "created_at": now_iso,
            })
    if movements:
        await db.stock_movements.insert_many(movements)
        for mv in movements:
            mv.pop("_id", None)

    await db.stock_portionnement_queue.update_one(
        {"movement_id": movement_id, "status": "awaiting"},
        {"$set": {"status": "confirmed", "actual_portions": body.portions_obtained, "confirmed_at": now_iso, "confirmed_by": body.user_name or "Stock"}},
    )
    # Règle mémorisée : les prochains arrivages seront proposés au portionnement avec ce facteur.
    await db.portion_product_overrides.update_one(
        {"stock_product_id": product["id"]},
        {"$set": {"stock_product_id": product["id"], "product_name": product.get("name", ""), "portions_per_unit": ppu,
                  "portionnement_mode": "queue", "is_liquid": False, "purchase_unit": old_unit if old_unit != unit_label else product.get("purchase_unit", ""),
                  "updated_at": now_iso}},
        upsert=True,
    )
    updated = await db.stock_products.find_one({"id": product["id"]}, {"_id": 0})
    return {"success": True, "product": updated, "portions_per_unit": ppu, "movements": movements}


# ──────────────────────── DÉSTOCKAGE MANUEL ────────────────────────

class ManualFlagBody(BaseModel):
    manual: bool


@router.patch("/products/{product_id}/manual-destock")
async def set_manual_destock(product_id: str, body: ManualFlagBody):
    r = await db.stock_products.update_one({"id": product_id}, {"$set": {"manual_destock": body.manual, "updated_at": _now_iso()}})
    if r.matched_count == 0:
        raise HTTPException(404, "Produit introuvable")
    return {"success": True, "manual_destock": body.manual}


def _cycle(start_qty: float, end_qty: float, start_dt: datetime, end_dt: datetime) -> dict:
    days = max(1, (end_dt.date() - start_dt.date()).days)
    consumed = max(0.0, start_qty - end_qty)
    return {"start_qty": start_qty, "end_qty": end_qty, "days": days, "consumed": consumed,
            "avg_daily": round(consumed / days, 3), "from": start_dt.isoformat(), "to": end_dt.isoformat()}


@router.get("/manual-destock")
async def list_manual_destock():
    """Produits suivis en déstockage manuel + déstockage moyen journalier
    = (stock après réappro − stock avant le réappro suivant) ÷ nb de jours entre les deux."""
    products = await db.stock_products.find({"is_active": True, "manual_destock": True}, {"_id": 0}).sort("name", 1).to_list(1000)
    cats = {c["id"]: c.get("name", "") for c in await db.stock_categories.find({}, {"_id": 0, "id": 1, "name": 1}).to_list(500)}
    now = datetime.now(timezone.utc)
    items = []
    for p in products:
        entries = await db.stock_movements.find(
            {"product_id": p["id"], "movement_type": "entree", "reversed": {"$ne": True}}, {"_id": 0}
        ).sort("created_at", -1).to_list(2)
        last_sortie = await db.stock_movements.find_one(
            {"product_id": p["id"], "movement_type": {"$in": ["sortie", "perte", "casse"]}}, {"_id": 0}, sort=[("created_at", -1)]
        )
        qty = float(p.get("quantity") or 0)
        current = None
        previous = None
        if entries:
            e0 = entries[0]
            d0 = _parse(e0.get("created_at")) or now
            start_qty = float(e0.get("new_quantity") or qty)
            # Portionnement/conversion après l'appro : le départ du cycle est le stock après conversion.
            conv = await db.stock_movements.find_one(
                {"product_id": p["id"], "movement_type": {"$in": ["conversion", "portionnement_ajustement"]}, "created_at": {"$gt": e0.get("created_at")}},
                {"_id": 0}, sort=[("created_at", -1)],
            )
            if conv:
                start_qty = float(conv.get("new_quantity") or start_qty)
            current = _cycle(start_qty, qty, d0, now)
            if len(entries) > 1:
                e1 = entries[1]
                d1 = _parse(e1.get("created_at")) or d0
                mixed = await db.stock_movements.find_one(
                    {"product_id": p["id"], "movement_type": "conversion", "created_at": {"$gt": e1.get("created_at"), "$lt": e0.get("created_at")}},
                    {"_id": 0},
                )
                if not mixed:
                    previous = _cycle(float(e1.get("new_quantity") or 0), float(e0.get("previous_quantity") or 0), d1, d0)
        avg = previous["avg_daily"] if previous is not None else ((current or {}).get("avg_daily") or 0)
        price = float(p.get("purchase_price") or 0)
        items.append({
            "id": p["id"], "name": p.get("name", ""), "code": p.get("code", ""), "unit": p.get("unit", ""),
            "quantity": qty, "stock_min": float(p.get("stock_min") or 0), "purchase_price": price,
            "value": qty * price, "statut": p.get("statut", ""), "category_name": p.get("category_name") or cats.get(p.get("category_id"), ""),
            "last_entry_at": entries[0].get("created_at") if entries else None,
            "last_entry_qty": float(entries[0].get("quantity") or 0) if entries else None,
            "last_sortie_at": (last_sortie or {}).get("created_at"),
            "current_cycle": current, "previous_cycle": previous,
            "avg_daily": avg,
            "coverage_days": round(qty / avg, 1) if avg > 0 else None,
        })
    return {
        "items": items,
        "count": len(items),
        "total_value": sum(i["value"] for i in items),
        "low_count": sum(1 for i in items if i["statut"] in ("faible", "rupture")),
    }


class ConsumeBody(BaseModel):
    quantity: float
    reason: str = ""
    user_name: str = ""


@router.post("/manual-destock/{product_id}/consume")
async def manual_consume(product_id: str, body: ConsumeBody):
    if body.quantity <= 0:
        raise HTTPException(400, "Quantité invalide")
    p = await db.stock_products.find_one({"id": product_id}, {"_id": 0})
    if not p:
        raise HTTPException(404, "Produit introuvable")
    old = float(p.get("quantity") or 0)
    new = max(0.0, old - body.quantity)
    price = float(p.get("purchase_price") or 0)
    now_iso = _now_iso()
    await db.stock_products.update_one({"id": product_id}, {"$set": {
        "quantity": new, "valeur_stock": new * price, "statut": _statut(new, float(p.get("stock_min") or 0)), "updated_at": now_iso,
    }})
    mov = {
        "id": str(uuid.uuid4()), "product_id": product_id, "product_name": p.get("name", ""), "product_code": p.get("code", ""),
        "movement_type": "sortie", "quantity": body.quantity, "previous_quantity": old, "new_quantity": new,
        "unit": p.get("unit", ""), "unit_price": price, "total_value": body.quantity * price,
        "reason": body.reason or "Déstockage manuel", "user_name": body.user_name or "Stock", "manual_destock": True, "created_at": now_iso,
    }
    await db.stock_movements.insert_one(mov)
    mov.pop("_id", None)
    return {"success": True, "new_quantity": new, "movement": mov}
