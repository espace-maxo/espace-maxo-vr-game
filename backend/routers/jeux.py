"""
Jeux — Module dédié au profil "coach_jeux".

Workflow :
  1. Le coach crée un "bon de jeu" : type de jeu (catalogue caisse_products dept=jeux),
     nombre de parties, joueurs (texte libre), prix unitaire (modifiable, défaut catalogue),
     durée optionnelle, notes.
  2. Le bon est transmis (statut: pending) au Resp. Op./Admin.
  3. Resp. Op. peut :
       - Rattacher le bon à une table existante (les items s'ajoutent à la table)  → status: attached
       - Facturer directement sans table (création d'une invoice pending)         → status: invoiced
       - Refuser le bon avec motif                                                → status: rejected
  4. Une fois transmis, le coach ne peut plus modifier (lecture seule).
  5. Le coach voit l'historique de ses bons avec leur statut.

Endpoints :
  - GET    /api/jeux/catalog                  : produits Caisse dept=jeux
  - GET    /api/jeux/bons                     : liste (filtres status, coach)
  - POST   /api/jeux/bons                     : création (coach)
  - POST   /api/jeux/bons/{id}/attach         : Resp. Op. rattache à une table
  - POST   /api/jeux/bons/{id}/standalone     : Resp. Op. crée facture standalone
  - POST   /api/jeux/bons/{id}/reject         : Resp. Op. refuse
"""
from datetime import datetime, timezone
from typing import Optional, List
import os
import uuid
import logging

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field
from motor.motor_asyncio import AsyncIOMotorClient

logger = logging.getLogger(__name__)
router = APIRouter(tags=["jeux"])

mongo_url = os.environ.get("MONGO_URL")
db_name = os.environ.get("DB_NAME")
db_client = AsyncIOMotorClient(mongo_url)
db = db_client[db_name]


# ─────────────────────────────────────────────────────────
# Catalogue
# ─────────────────────────────────────────────────────────

@router.get("/jeux/catalog")
async def get_jeux_catalog(actor_role: str = ""):
    """Retourne les produits du département 'jeux' du catalogue Caisse."""
    if actor_role not in ("coach_jeux", "admin", "manager"):
        raise HTTPException(403, "Action réservée")
    products = await db.caisse_products.find(
        {"department": "jeux"},
        {"_id": 0, "id": 1, "name": 1, "price": 1, "category": 1, "department": 1},
    ).sort("name", 1).to_list(200)
    return {"total": len(products), "products": products}


# ─────────────────────────────────────────────────────────
# CRUD Bons Jeux
# ─────────────────────────────────────────────────────────

class JeuxBonItem(BaseModel):
    jeu_product_id: str
    jeu_name: str
    parties: int = Field(..., gt=0, le=100)
    unit_price: float = Field(..., ge=0)
    duration_minutes: Optional[int] = None
    notes: Optional[str] = ""
    billing_mode: Optional[str] = "parties"  # "parties" | "hourly"
    hours: Optional[float] = None  # Si billing_mode='hourly'
    hourly_rate: Optional[float] = None  # Si billing_mode='hourly'


class JeuxBonCreate(BaseModel):
    items: List[JeuxBonItem]
    players: str = ""
    notes: Optional[str] = ""
    coach_name: str
    coach_role: str


@router.post("/jeux/bons")
async def create_bon(body: JeuxBonCreate):
    if body.coach_role not in ("coach_jeux", "admin"):
        raise HTTPException(403, "Action réservée au coach")
    if not body.items:
        raise HTTPException(400, "Au moins une ligne est requise")
    now_iso = datetime.now(timezone.utc).isoformat()
    items_out = []
    total = 0.0
    total_duration = 0
    for it in body.items:
        line_total = round(float(it.unit_price) * int(it.parties), 2)
        total += line_total
        if it.duration_minutes:
            total_duration += int(it.duration_minutes)
        items_out.append({
            "jeu_product_id": it.jeu_product_id,
            "jeu_name": it.jeu_name,
            "parties": int(it.parties),
            "unit_price": float(it.unit_price),
            "total": line_total,
            "duration_minutes": it.duration_minutes,
            "notes": (it.notes or "").strip(),
            "billing_mode": it.billing_mode or "parties",
            "hours": float(it.hours) if it.hours is not None else None,
            "hourly_rate": float(it.hourly_rate) if it.hourly_rate is not None else None,
        })
    bon = {
        "id": str(uuid.uuid4()),
        "items": items_out,
        "total": round(total, 2),
        "total_duration_minutes": total_duration or None,
        "players": (body.players or "").strip(),
        "notes": (body.notes or "").strip(),
        "coach_name": body.coach_name,
        "coach_role": body.coach_role,
        "status": "pending",
        "table_id": None,
        "table_number": None,
        "invoice_id": None,
        "invoice_number": None,
        "rejection_reason": None,
        "processed_by": None,
        "processed_by_role": None,
        "processed_at": None,
        "created_at": now_iso,
    }
    await db.jeux_bons.insert_one(bon)
    bon.pop("_id", None)
    return {"success": True, "bon": bon}


def _ensure_items(bon: dict) -> list:
    """Retourne la liste des items du bon (supporte ancien format mono-jeu)."""
    if bon.get("items"):
        return bon["items"]
    # Legacy fallback : ancien format avec champs top-level
    if bon.get("jeu_product_id"):
        return [{
            "jeu_product_id": bon["jeu_product_id"],
            "jeu_name": bon.get("jeu_name", ""),
            "parties": bon.get("parties", 1),
            "unit_price": bon.get("unit_price", 0),
            "total": bon.get("total", 0),
            "duration_minutes": bon.get("duration_minutes"),
            "notes": "",
        }]
    return []


@router.get("/jeux/bons")
async def list_bons(
    actor_role: str = "",
    actor_name: str = "",
    status: Optional[str] = None,
    limit: int = 200,
):
    """Liste les bons.
    - coach_jeux : voit ses propres bons uniquement
    - admin/manager : voit tout (filtrable par status)
    """
    if actor_role not in ("coach_jeux", "admin", "manager"):
        raise HTTPException(403, "Action réservée")
    q = {}
    if actor_role == "coach_jeux":
        q["coach_name"] = actor_name or ""
        # Exclure les bons clôturés (le Coach repart à zéro après clôture)
        q["coach_day_closed_at"] = {"$exists": False}
    if status:
        q["status"] = status
    bons = await db.jeux_bons.find(q, {"_id": 0}).sort("created_at", -1).to_list(limit)
    pending = sum(1 for b in bons if b.get("status") == "pending")
    return {"total": len(bons), "pending": pending, "bons": bons}


# ─────────────────────────────────────────────────────────
# Actions Resp. Op.
# ─────────────────────────────────────────────────────────

class AttachBody(BaseModel):
    table_id: str
    actor_role: str
    actor_name: str


@router.post("/jeux/bons/{bon_id}/attach")
async def attach_bon_to_table(bon_id: str, body: AttachBody):
    if body.actor_role not in ("admin", "manager"):
        raise HTTPException(403, "Action réservée à l'admin / Resp. Op.")
    bon = await db.jeux_bons.find_one({"id": bon_id}, {"_id": 0})
    if not bon:
        raise HTTPException(404, "Bon introuvable")
    if bon.get("status") != "pending":
        raise HTTPException(400, f"Bon déjà traité (statut: {bon.get('status')})")
    table = await db.caisse_tables.find_one({"id": body.table_id}, {"_id": 0})
    if not table:
        raise HTTPException(404, "Table introuvable")

    now_iso = datetime.now(timezone.utc).isoformat()
    items_list = _ensure_items(bon)
    new_items = []
    for it in items_list:
        new_items.append({
            "id": str(uuid.uuid4()),
            "product_id": it["jeu_product_id"],
            "name": it["jeu_name"],
            "quantity": it["parties"],
            "price": it["unit_price"],
            "total": it["total"],
            "department": "jeux",
            "category": "jeux",
            "notes": _format_item_notes(it, bon),
            "from_jeux_bon": bon_id,
            "added_at": now_iso,
            "added_by": body.actor_name,
        })
    items = (table.get("items") or []) + new_items
    await db.caisse_tables.update_one(
        {"id": body.table_id},
        {"$set": {"items": items, "updated_at": now_iso}},
    )
    await db.jeux_bons.update_one(
        {"id": bon_id},
        {"$set": {
            "status": "attached",
            "table_id": body.table_id,
            "table_number": table.get("table_number"),
            "processed_by": body.actor_name,
            "processed_by_role": body.actor_role,
            "processed_at": now_iso,
        }},
    )
    return {"success": True, "table_number": table.get("table_number"), "items_added": len(new_items)}


class StandaloneBody(BaseModel):
    customer_name: Optional[str] = "Client de passage"
    customer_phone: Optional[str] = ""
    payment_method: str = "especes"  # especes | mobile | cb
    actor_role: str
    actor_name: str


@router.post("/jeux/bons/{bon_id}/standalone")
async def make_standalone_invoice(bon_id: str, body: StandaloneBody):
    """Crée une facture standalone (sans table) en statut pending pour ce bon."""
    if body.actor_role not in ("admin", "manager"):
        raise HTTPException(403, "Action réservée")
    bon = await db.jeux_bons.find_one({"id": bon_id}, {"_id": 0})
    if not bon:
        raise HTTPException(404, "Bon introuvable")
    if bon.get("status") != "pending":
        raise HTTPException(400, f"Bon déjà traité (statut: {bon.get('status')})")

    today = datetime.now(timezone.utc)
    date_prefix = today.strftime("%Y%m%d")
    count = await db.invoices.count_documents({"invoice_number": {"$regex": f"^EM-{date_prefix}"}})
    invoice_number = f"EM-{date_prefix}-{str(count + 1).zfill(4)}"
    now_iso = today.isoformat()

    items_list = _ensure_items(bon)
    inv_items = []
    subtotal = 0.0
    for it in items_list:
        line_total = float(it.get("total") or 0)
        subtotal += line_total
        inv_items.append({
            "id": str(uuid.uuid4()),
            "product_id": it["jeu_product_id"],
            "name": it["jeu_name"],
            "quantity": it["parties"],
            "price": it["unit_price"],
            "total": line_total,
            "department": "jeux",
            "category": "jeux",
            "notes": _format_item_notes(it, bon),
            "from_jeux_bon": bon_id,
        })
    invoice = {
        "id": str(uuid.uuid4()),
        "invoice_number": invoice_number,
        "customer_name": (body.customer_name or "Client de passage").strip() or "Client de passage",
        "customer_phone": body.customer_phone or "",
        "items": inv_items,
        "subtotal": round(subtotal, 2),
        "discount": 0,
        "discount_amount": 0,
        "total": round(subtotal, 2),
        # totals_by_department est INDISPENSABLE : c'est ce que /api/invoices/stats lit pour
        # construire le CA Jeux du jour. Une facture standalone issue d'un bon = 100% jeux.
        "totals_by_department": {"jeux": round(subtotal, 2)},
        "payment_method": body.payment_method,
        "validation_status": "pending",
        "created_by": body.actor_name,
        "created_by_role": body.actor_role,
        "date": today.strftime("%Y-%m-%d"),
        "created_at": now_iso,
        "from_jeux_bon": bon_id,
        "source": "jeux_standalone",
    }
    await db.invoices.insert_one(invoice)
    await db.jeux_bons.update_one(
        {"id": bon_id},
        {"$set": {
            "status": "invoiced",
            "invoice_id": invoice["id"],
            "invoice_number": invoice_number,
            "processed_by": body.actor_name,
            "processed_by_role": body.actor_role,
            "processed_at": now_iso,
        }},
    )
    return {"success": True, "invoice_number": invoice_number, "invoice_id": invoice["id"], "items_count": len(inv_items)}


class RejectBody(BaseModel):
    reason: str
    actor_role: str
    actor_name: str


@router.post("/jeux/bons/{bon_id}/reject")
async def reject_bon(bon_id: str, body: RejectBody):
    if body.actor_role not in ("admin", "manager"):
        raise HTTPException(403, "Action réservée")
    bon = await db.jeux_bons.find_one({"id": bon_id}, {"_id": 0})
    if not bon:
        raise HTTPException(404, "Bon introuvable")
    if bon.get("status") != "pending":
        raise HTTPException(400, f"Bon déjà traité (statut: {bon.get('status')})")
    if not (body.reason or "").strip():
        raise HTTPException(400, "Motif de refus requis")
    now_iso = datetime.now(timezone.utc).isoformat()
    await db.jeux_bons.update_one(
        {"id": bon_id},
        {"$set": {
            "status": "rejected",
            "rejection_reason": body.reason.strip(),
            "processed_by": body.actor_name,
            "processed_by_role": body.actor_role,
            "processed_at": now_iso,
        }},
    )
    return {"success": True}


def _format_item_notes(item: dict, bon: dict) -> str:
    """Note enrichie d'un item-jeu pour l'affichage table/facture."""
    parts = []
    if bon.get("players"):
        parts.append(f"Joueurs: {bon['players']}")
    if item.get("duration_minutes"):
        parts.append(f"Durée: {item['duration_minutes']} min")
    if item.get("notes"):
        parts.append(item["notes"])
    if bon.get("notes"):
        parts.append(bon["notes"])
    parts.append(f"Coach: {bon.get('coach_name','?')}")
    return " · ".join(parts)



# ─────────────────────────────────────────────────────────
# CLÔTURE DE JOURNÉE — Coach Jeux
# ─────────────────────────────────────────────────────────
# Mêmes principes que la clôture Cuisinier :
#   1. Le Coach clique "Clôturer la journée".
#   2. Snapshot agrégé des bons (pending+attached+invoiced+rejected) du jour.
#   3. Marque les bons avec coach_day_closed_at → ils disparaissent de
#      l'onglet "Mes bons" du Coach (qui repart à zéro).
#   4. L'Admin retrouve la clôture dans "Rapports Cuisine & Jeux".


@router.post("/jeux/close-day")
async def close_coach_day(payload: dict):
    """Le Coach Jeux clôture la journée et bascule les bons vers les Rapports Admin."""
    actor_role = (payload or {}).get("actor_role") or ""
    actor_name = (payload or {}).get("actor_name") or "Coach"
    if actor_role not in ("coach_jeux", "admin"):
        raise HTTPException(403, "Action réservée au Coach Jeux")
    date_str = (payload or {}).get("date") or datetime.now(timezone.utc).strftime("%Y-%m-%d")
    now_iso = datetime.now(timezone.utc).isoformat()

    bons = await db.jeux_bons.find(
        {"coach_day_closed_at": {"$exists": False}},
        {"_id": 0},
    ).sort("created_at", 1).to_list(5000)

    closure_bons = []
    bon_ids = []
    total_revenue = 0.0
    total_parties = 0
    by_jeu: dict = {}
    by_status: dict = {"pending": 0, "attached": 0, "invoiced": 0, "rejected": 0}

    for b in bons:
        b_date = (b.get("created_at") or "")[:10]
        if b_date and b_date != date_str:
            continue
        items = b.get("items") or []
        bon_total = float(b.get("total") or 0)
        total_revenue += bon_total
        st = b.get("status") or "pending"
        by_status[st] = by_status.get(st, 0) + 1
        for it in items:
            jeu = it.get("jeu_name") or "—"
            qty = int(it.get("parties") or 0)
            total_parties += qty
            entry = by_jeu.setdefault(jeu, {"name": jeu, "parties": 0, "revenue": 0.0, "count": 0})
            entry["parties"] += qty
            entry["revenue"] += float(it.get("total") or it.get("unit_price", 0) * qty)
            entry["count"] += 1
        closure_bons.append({
            "id": b.get("id"),
            "created_at": b.get("created_at"),
            "status": st,
            "players": b.get("players"),
            "notes": b.get("notes"),
            "items": items,
            "total": bon_total,
            "table_number": b.get("table_number"),
            "invoice_number": b.get("invoice_number"),
            "rejection_reason": b.get("rejection_reason"),
        })
        bon_ids.append(b.get("id"))

    if not closure_bons:
        raise HTTPException(400, "Aucun bon de jeux à clôturer pour cette journée.")

    top_jeux = sorted(by_jeu.values(), key=lambda x: x["parties"], reverse=True)[:10]

    closure_doc = {
        "id": str(uuid.uuid4()),
        "date": date_str,
        "closed_at": now_iso,
        "closed_by": actor_name,
        "closed_by_role": actor_role,
        "total_bons": len(closure_bons),
        "total_parties": total_parties,
        "total_revenue": total_revenue,
        "status_breakdown": by_status,
        "top_jeux": top_jeux,
        "bons": closure_bons,
    }
    await db.jeux_day_closures.insert_one(dict(closure_doc))

    if bon_ids:
        await db.jeux_bons.update_many(
            {"id": {"$in": bon_ids}},
            {"$set": {"coach_day_closed_at": now_iso, "coach_closure_id": closure_doc["id"]}},
        )

    closure_doc.pop("_id", None)
    return {"success": True, "closure": closure_doc}


@router.get("/jeux/day-closures")
async def list_jeux_closures(actor_role: str = "", date_from: Optional[str] = None,
                              date_to: Optional[str] = None, limit: int = 60):
    """Admin : liste des clôtures Coach Jeux (résumé)."""
    if actor_role not in ("admin", "manager"):
        raise HTTPException(403, "Action réservée à l'administrateur")
    q: dict = {}
    if date_from or date_to:
        q["date"] = {}
        if date_from:
            q["date"]["$gte"] = date_from
        if date_to:
            q["date"]["$lte"] = date_to
    closures = await db.jeux_day_closures.find(
        q, {"_id": 0, "bons": 0},
    ).sort("closed_at", -1).to_list(min(int(limit), 300))
    return {"total": len(closures), "closures": closures}


@router.get("/jeux/day-closures/{closure_id}")
async def get_jeux_closure(closure_id: str, actor_role: str = ""):
    """Admin : détail complet d'une clôture."""
    if actor_role not in ("admin", "manager"):
        raise HTTPException(403, "Action réservée à l'administrateur")
    doc = await db.jeux_day_closures.find_one({"id": closure_id}, {"_id": 0})
    if not doc:
        raise HTTPException(404, "Clôture introuvable")
    return doc


@router.delete("/jeux/day-closures/{closure_id}")
async def delete_jeux_closure(closure_id: str, actor_role: str = "", actor_name: str = ""):
    """Admin uniquement : supprime une clôture (audité)."""
    if actor_role != "admin":
        raise HTTPException(403, "Action réservée à l'administrateur")
    doc = await db.jeux_day_closures.find_one({"id": closure_id}, {"_id": 0})
    if not doc:
        raise HTTPException(404, "Clôture introuvable")
    await db.jeux_day_closures.delete_one({"id": closure_id})
    try:
        await db.audit_logs.insert_one({
            "id": str(uuid.uuid4()),
            "entity_type": "jeux_day_closure",
            "entity_id": closure_id,
            "action": "delete",
            "actor_name": actor_name or "Admin",
            "actor_role": "admin",
            "snapshot": {k: v for k, v in doc.items() if k != "bons"},
            "created_at": datetime.now(timezone.utc).isoformat(),
        })
    except Exception as e:
        logger.error(f"audit jeux closure delete fail: {e}")
    return {"success": True}
