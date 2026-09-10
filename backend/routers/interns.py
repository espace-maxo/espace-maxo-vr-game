"""
Stagiaires & Non permanents — Registre & suivi de paiement.

Table simplifiée (pas de CNSS/ITS) pour :
  - Stagiaires (frais forfaitaires mensuels ou totaux)
  - Personnel occasionnel / non permanent
  - Journaliers

Routes :
  GET    /api/interns                 → liste (filtre status=active|ended|all)
  GET    /api/interns/summary?year=&month=  → tableau de paie du mois
  POST   /api/interns                 → créer
  PATCH  /api/interns/{id}            → modifier
  DELETE /api/interns/{id}            → supprimer
  POST   /api/interns/{id}/mark-paid  body {year, month, amount?} → enregistre paiement
  POST   /api/interns/{id}/unmark-paid body {year, month}         → annule paiement
"""
from fastapi import APIRouter, HTTPException, Body, Query
from datetime import datetime, timezone
from typing import Optional
import calendar
import uuid
import logging

router = APIRouter(tags=["interns"])
db = None
logger = logging.getLogger(__name__)


def set_db(database):
    global db
    db = database


# Règle : les rémunérations d'un mois M sont payées le 10 du mois M+1
DEFAULT_PAY_DAY = 10


def default_payment_date(year: int, month: int, day: int = DEFAULT_PAY_DAY) -> str:
    """Retourne la date de paiement par défaut (10 du mois M+1) au format ISO YYYY-MM-DD."""
    if month == 12:
        y, m = year + 1, 1
    else:
        y, m = year, month + 1
    last_day = calendar.monthrange(y, m)[1]
    d = min(max(1, day), last_day)
    return f"{y:04d}-{m:02d}-{d:02d}"


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _clean(doc: dict) -> dict:
    if not doc:
        return doc
    doc.pop("_id", None)
    return doc


# ==================== CRUD ====================

@router.get("/interns")
async def list_interns(status: Optional[str] = None):
    """List interns / non-permanent staff. status = active | ended | all (default active)."""
    try:
        query = {}
        s = (status or "active").lower()
        if s == "active":
            query["is_active"] = {"$ne": False}
        elif s == "ended":
            query["is_active"] = False
        items = await db.interns.find(query).sort("created_at", -1).to_list(1000)
        return {"interns": [_clean(x) for x in items]}
    except Exception as e:
        logger.error(f"Error listing interns: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/interns")
async def create_intern(body: dict = Body(...)):
    """Create a new intern / non-permanent staff record.

    Required: name. Optional: position, start_date, end_date, allowance_amount,
    allowance_type (monthly|daily|lumpsum), phone, notes.
    """
    try:
        name = (body.get("name") or "").strip()
        if not name:
            raise HTTPException(status_code=400, detail="Nom requis")
        doc = {
            "id": str(uuid.uuid4()),
            "name": name,
            "position": body.get("position") or "Stagiaire",
            "kind": body.get("kind") or "stagiaire",   # stagiaire | journalier | occasionnel
            "start_date": body.get("start_date") or _now_iso()[:10],
            "end_date": body.get("end_date") or None,
            "allowance_amount": float(body.get("allowance_amount") or 0),
            "allowance_type": body.get("allowance_type") or "monthly",
            "phone": body.get("phone") or "",
            "notes": body.get("notes") or "",
            "is_active": bool(body.get("is_active", True)),
            "created_at": _now_iso(),
            "updated_at": _now_iso(),
            "payments": [],   # list of { year, month, amount, paid_at, paid_by }
        }
        await db.interns.insert_one(doc)
        return {"success": True, "intern": _clean(doc)}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error creating intern: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.patch("/interns/{intern_id}")
async def update_intern(intern_id: str, body: dict = Body(...)):
    try:
        allowed = {"name", "position", "kind", "start_date", "end_date",
                   "allowance_amount", "allowance_type", "phone", "notes", "is_active"}
        updates = {k: v for k, v in (body or {}).items() if k in allowed}
        if "allowance_amount" in updates:
            updates["allowance_amount"] = float(updates["allowance_amount"] or 0)
        if not updates:
            return {"success": True, "changed": 0}
        updates["updated_at"] = _now_iso()
        res = await db.interns.update_one({"id": intern_id}, {"$set": updates})
        if res.matched_count == 0:
            raise HTTPException(status_code=404, detail="Stagiaire non trouvé")
        return {"success": True, "changed": res.modified_count}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error updating intern: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.delete("/interns/{intern_id}")
async def delete_intern(intern_id: str):
    try:
        res = await db.interns.delete_one({"id": intern_id})
        if res.deleted_count == 0:
            raise HTTPException(status_code=404, detail="Stagiaire non trouvé")
        return {"success": True}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error deleting intern: {e}")
        raise HTTPException(status_code=500, detail=str(e))


# ==================== PAYMENTS ====================

@router.post("/interns/{intern_id}/mark-paid")
async def mark_intern_paid(intern_id: str, body: dict = Body(...)):
    """Register a payment for a given (year, month).

    - year/month = mois de travail
    - payment_date (optional) = date effective de paiement (défaut : 10 du mois suivant)
    """
    try:
        year = int(body.get("year"))
        month = int(body.get("month"))
        if not (1 <= month <= 12):
            raise HTTPException(status_code=400, detail="Mois invalide")
        intern = await db.interns.find_one({"id": intern_id})
        if not intern:
            raise HTTPException(status_code=404, detail="Stagiaire non trouvé")
        # Date de paiement effective (défaut = 10 du mois M+1)
        payment_date = (body.get("payment_date") or "").strip() or default_payment_date(year, month)
        # remove any existing payment for that (year, month)
        payments = [p for p in (intern.get("payments") or []) if not (int(p.get("year", 0)) == year and int(p.get("month", 0)) == month)]
        payments.append({
            "year": year,
            "month": month,
            "amount": float(body.get("amount") if body.get("amount") is not None else intern.get("allowance_amount", 0)),
            "payment_date": payment_date,
            "paid_at": _now_iso(),
            "paid_by": body.get("paid_by") or "Administrateur",
            "note": body.get("note") or "",
        })
        await db.interns.update_one({"id": intern_id}, {"$set": {"payments": payments, "updated_at": _now_iso()}})
        return {"success": True, "payment_date": payment_date}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error marking intern paid: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/interns/{intern_id}/unmark-paid")
async def unmark_intern_paid(intern_id: str, body: dict = Body(...)):
    try:
        year = int(body.get("year"))
        month = int(body.get("month"))
        intern = await db.interns.find_one({"id": intern_id})
        if not intern:
            raise HTTPException(status_code=404, detail="Stagiaire non trouvé")
        payments = [p for p in (intern.get("payments") or []) if not (int(p.get("year", 0)) == year and int(p.get("month", 0)) == month)]
        await db.interns.update_one({"id": intern_id}, {"$set": {"payments": payments, "updated_at": _now_iso()}})
        return {"success": True}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error unmarking intern paid: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/interns/summary")
async def interns_summary(year: int = Query(...), month: int = Query(...)):
    """Tableau de paie mensuel : chaque stagiaire actif avec statut de paiement du mois."""
    try:
        if not (1 <= month <= 12):
            raise HTTPException(status_code=400, detail="Mois invalide")
        # Include all interns whose start_date <= end-of-month AND (no end_date or end_date >= 1st of month)
        cursor = db.interns.find({}).sort("name", 1)
        items = []
        total_due = 0.0
        total_paid = 0.0
        async for x in cursor:
            _clean(x)
            payments = x.get("payments") or []
            paid = next((p for p in payments if int(p.get("year", 0)) == year and int(p.get("month", 0)) == month), None)
            # active during month?
            sd = (x.get("start_date") or "")[:10]
            ed = (x.get("end_date") or "")[:10]
            month_end_iso = f"{year:04d}-{month:02d}-31"
            month_start_iso = f"{year:04d}-{month:02d}-01"
            active_this_month = (not sd or sd <= month_end_iso) and (not ed or ed >= month_start_iso)
            if not active_this_month and not paid:
                continue
            # Lumpsum : dû UNE seule fois tant qu'il n'a jamais été payé
            allowance_type = x.get("allowance_type") or "monthly"
            base_amount = float(x.get("allowance_amount") or 0)
            if allowance_type == "lumpsum":
                already_paid_anywhere = any(p for p in payments)
                due = 0.0 if already_paid_anywhere and not paid else base_amount
            else:
                due = base_amount
            total_due += due if active_this_month else 0
            total_paid += float(paid.get("amount", 0)) if paid else 0
            items.append({
                **x,
                "paid_this_month": bool(paid),
                "paid_amount": float(paid.get("amount", 0)) if paid else 0,
                "paid_at": paid.get("paid_at") if paid else None,
                "payment_date": paid.get("payment_date") if paid else None,
                "paid_by": paid.get("paid_by") if paid else None,
                "payment_note": paid.get("note") if paid else None,
                "due_this_month": due if active_this_month else 0,
                "active_this_month": active_this_month,
                # Date de paiement planifiée par défaut (10 du mois M+1)
                "payment_planned_date": default_payment_date(year, month),
            })
        return {
            "year": year, "month": month,
            "count": len(items),
            "total_due": total_due,
            "total_paid": total_paid,
            "total_unpaid": max(0.0, total_due - total_paid),
            "payment_planned_date": default_payment_date(year, month),
            "interns": items,
        }
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error interns summary: {e}")
        raise HTTPException(status_code=500, detail=str(e))
