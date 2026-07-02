"""
Ops Requests — Vue agrégée "Demandes valides" pour le Responsable Opérations.

Regroupe en un seul endpoint les demandes/besoins actifs qui nécessitent un suivi
opérationnel :
  • Besoins validés (needs status ≠ annule)
  • Achats validés / à réceptionner (expenses status ∈ approved|completed)
  • Bons à crédit employés autorisés (employee_orders status = authorized)

Chaque item peut être marqué "Traité" par le Responsable Op. via
POST /api/ops-requests/{kind}/{item_id}/process.
Les marqueurs sont stockés dans la collection dédiée `ops_processed`
(ne modifie PAS les statuts métier des collections sources).

Rôle requis : admin ou manager (contrôle applicatif côté frontend).
"""
from fastapi import APIRouter, HTTPException, Body
from datetime import datetime, timezone
from typing import Optional

router = APIRouter(tags=["ops-requests"])
db = None


def set_db(database):
    global db
    db = database


VALID_KINDS = {"need", "purchase", "credit_order"}


def _iso_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _clean(d):
    if not d:
        return d
    d.pop("_id", None)
    return d


async def _load_processed_map() -> dict:
    """Retourne { (kind, item_id): {processed_at, processed_by} }."""
    out = {}
    async for m in db.ops_processed.find({}, {"_id": 0}):
        out[(m.get("kind"), m.get("item_id"))] = {
            "processed_at": m.get("processed_at"),
            "processed_by": m.get("processed_by"),
        }
    return out


@router.get("/ops-requests/valid")
async def list_valid_requests(
    include_processed: bool = True,
    requested_by: Optional[str] = None,
):
    """Liste agrégée des demandes valides pour le Responsable Op.

    Retourne 3 groupes : needs, purchases, credit_orders — chaque item enrichi
    d'un flag `processed` (traité par l'ops) + `processed_at` / `processed_by`.

    Filtre optionnel `requested_by` : ne renvoie que les items créés par cette
    personne (needs/purchases via champ `requested_by`, credit_orders via
    `employee_name`). Utilisé pour restreindre la vue du Manager à ses propres
    demandes uniquement (l'Admin ne l'envoie pas → voit tout).
    """
    processed_map = await _load_processed_map()

    # ── 1) BESOINS actifs (non annulés) ─────────────────────────────────
    needs_q = {"status": {"$ne": "annule"}}
    if requested_by:
        needs_q["requested_by"] = requested_by
    needs_docs = await db.needs.find(needs_q, {"_id": 0}).sort("created_at", -1).to_list(500)
    needs_out = []
    for n in needs_docs:
        key = ("need", n.get("id"))
        p = processed_map.get(key)
        if p and not include_processed:
            continue
        needs_out.append({
            **n,
            "processed": bool(p),
            "processed_at": p and p.get("processed_at"),
            "processed_by": p and p.get("processed_by"),
        })

    # ── 2) ACHATS validés (approved/completed) ──────────────────────────
    purchases_q = {
        "status": {"$in": ["approved", "completed"]},
        "archived": {"$ne": True},
    }
    if requested_by:
        purchases_q["requested_by"] = requested_by
    purchases_docs = await db.expenses.find(purchases_q, {"_id": 0}).sort("created_at", -1).to_list(500)
    purchases_out = []
    for p_doc in purchases_docs:
        key = ("purchase", p_doc.get("id"))
        p = processed_map.get(key)
        if p and not include_processed:
            continue
        purchases_out.append({
            **p_doc,
            "processed": bool(p),
            "processed_at": p and p.get("processed_at"),
            "processed_by": p and p.get("processed_by"),
        })

    # ── 3) BONS À CRÉDIT autorisés ──────────────────────────────────────
    credit_q = {"status": "authorized"}
    if requested_by:
        credit_q["employee_name"] = requested_by
    credit_docs = await db.employee_orders.find(credit_q, {"_id": 0}).sort("created_at", -1).to_list(500)
    credits_out = []
    for c in credit_docs:
        key = ("credit_order", c.get("id"))
        p = processed_map.get(key)
        if p and not include_processed:
            continue
        credits_out.append({
            **c,
            "processed": bool(p),
            "processed_at": p and p.get("processed_at"),
            "processed_by": p and p.get("processed_by"),
        })

    total = len(needs_out) + len(purchases_out) + len(credits_out)
    pending = sum(1 for x in needs_out + purchases_out + credits_out if not x.get("processed"))

    return {
        "needs": needs_out,
        "purchases": purchases_out,
        "credit_orders": credits_out,
        "counts": {
            "needs": len(needs_out),
            "purchases": len(purchases_out),
            "credit_orders": len(credits_out),
            "total": total,
            "pending": pending,
        },
    }


@router.post("/ops-requests/{kind}/{item_id}/process")
async def mark_processed(kind: str, item_id: str, payload: dict = Body(default={})):
    """Marque un item comme traité par l'Ops."""
    if kind not in VALID_KINDS:
        raise HTTPException(status_code=400, detail=f"kind invalide (attendu: {sorted(VALID_KINDS)})")

    processed_by = (payload or {}).get("processed_by") or "manager"
    notes = (payload or {}).get("notes") or ""

    doc = {
        "kind": kind,
        "item_id": item_id,
        "processed_by": processed_by,
        "processed_at": _iso_now(),
        "notes": notes,
    }
    await db.ops_processed.update_one(
        {"kind": kind, "item_id": item_id},
        {"$set": doc},
        upsert=True,
    )
    return {"ok": True, "marker": doc}


@router.post("/ops-requests/{kind}/{item_id}/unprocess")
async def unmark_processed(kind: str, item_id: str):
    """Annule le marquage 'Traité'."""
    if kind not in VALID_KINDS:
        raise HTTPException(status_code=400, detail=f"kind invalide")
    r = await db.ops_processed.delete_one({"kind": kind, "item_id": item_id})
    return {"ok": True, "deleted": r.deleted_count}
