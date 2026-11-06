"""
partners.py — Comptes partenaires à crédit (Benin Restoo).

- GET  /api/partners/benin-restoo/summary?start&end   : factures à crédit, règlements, solde dû
- POST /api/partners/benin-restoo/settlements         : enregistrer un règlement reçu
- DELETE /api/partners/benin-restoo/settlements/{id}  : supprimer un règlement (admin)
"""
from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel
from typing import Optional
from datetime import datetime, timezone
import uuid

router = APIRouter()
db = None

PARTNER = "benin_restoo"
PARTNER_LABEL = "Benin Restoo"


def set_db(database):
    global db
    db = database


class SettlementIn(BaseModel):
    amount: float
    date: Optional[str] = None  # YYYY-MM-DD
    method: str = "cash"  # cash | mobile | bank
    reference: str = ""
    notes: str = ""
    actor_name: str = ""
    actor_role: str = ""


@router.get("/partners/benin-restoo/summary")
async def benin_restoo_summary(start: Optional[str] = Query(None), end: Optional[str] = Query(None)):
    inv_q = {"partner_account": PARTNER, "validation_status": {"$ne": "cancelled"}}
    all_invoices = await db.invoices.find(inv_q, {"_id": 0, "items": 0}).sort("created_at", -1).to_list(5000)
    settlements = await db.partner_settlements.find({"partner": PARTNER}, {"_id": 0}).sort("date", -1).to_list(2000)

    total_invoiced = sum(float(i.get("total") or 0) for i in all_invoices)
    total_settled = sum(float(s.get("amount") or 0) for s in settlements)

    def in_period(d: str) -> bool:
        d = (d or "")[:10]
        return (not start or d >= start) and (not end or d <= end)

    period_invoices = [i for i in all_invoices if in_period(i.get("created_at"))]
    period_settlements = [s for s in settlements if in_period(s.get("date"))]

    return {
        "partner": PARTNER,
        "label": PARTNER_LABEL,
        "balance_due": round(total_invoiced - total_settled, 2),
        "total_invoiced": total_invoiced,
        "total_settled": total_settled,
        "invoice_count": len(all_invoices),
        "period": {
            "start": start, "end": end,
            "invoiced": sum(float(i.get("total") or 0) for i in period_invoices),
            "settled": sum(float(s.get("amount") or 0) for s in period_settlements),
            "invoices": period_invoices,
            "settlements": period_settlements,
        },
    }


@router.post("/partners/benin-restoo/settlements")
async def add_settlement(data: SettlementIn):
    if data.actor_role not in ("admin", "manager"):
        raise HTTPException(403, "Action réservée à l'administrateur / responsable des opérations")
    if data.amount <= 0:
        raise HTTPException(400, "Montant invalide")
    now = datetime.now(timezone.utc)
    doc = {
        "id": str(uuid.uuid4()),
        "partner": PARTNER,
        "amount": float(data.amount),
        "date": (data.date or now.strftime("%Y-%m-%d"))[:10],
        "method": data.method or "cash",
        "reference": data.reference or "",
        "notes": data.notes or "",
        "recorded_by": data.actor_name or "—",
        "recorded_by_role": data.actor_role,
        "created_at": now.isoformat(),
    }
    await db.partner_settlements.insert_one(doc)
    doc.pop("_id", None)
    return {"success": True, "settlement": doc}


@router.delete("/partners/benin-restoo/settlements/{settlement_id}")
async def delete_settlement(settlement_id: str, actor_role: str = Query("")):
    if actor_role != "admin":
        raise HTTPException(403, "Suppression réservée à l'administrateur")
    res = await db.partner_settlements.delete_one({"id": settlement_id, "partner": PARTNER})
    if res.deleted_count == 0:
        raise HTTPException(404, "Règlement introuvable")
    return {"success": True}
