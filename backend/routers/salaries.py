"""
Salaires — Liste des employés + gestion des salaires mensuels.

Chaque employé possède :
  - name : nom complet
  - role_title : intitulé du poste (ex: Serveur, Cuisinier, Gérante)
  - monthly_amount : salaire mensuel brut (CFA)
  - notes : commentaire libre
  - active : True si actif (compté dans les charges), False si archivé
  - start_date / end_date : optionnels — permettent de ne compter le salaire
    que sur les mois où l'employé était présent

Route principale : GET /api/salaries → liste
Total actif : GET /api/salaries/total → montant mensuel total des actifs

Le rapport /reports/monthly-history intègre automatiquement ce total mensuel
dans les dépenses du mois (catégorie "Salaires", payment_mode "other").
"""
from fastapi import APIRouter, HTTPException, Body
from pydantic import BaseModel
from datetime import datetime, timezone
from typing import Optional
import uuid
import logging

router = APIRouter(tags=["salaries"])
db = None
logger = logging.getLogger(__name__)


def set_db(database):
    global db
    db = database


class SalaryCreate(BaseModel):
    name: str
    role_title: Optional[str] = ""
    monthly_amount: float
    notes: Optional[str] = ""
    active: Optional[bool] = True
    start_date: Optional[str] = None   # YYYY-MM-DD
    end_date: Optional[str] = None     # YYYY-MM-DD (exclu du calcul dès ce mois)


class SalaryUpdate(BaseModel):
    name: Optional[str] = None
    role_title: Optional[str] = None
    monthly_amount: Optional[float] = None
    notes: Optional[str] = None
    active: Optional[bool] = None
    start_date: Optional[str] = None
    end_date: Optional[str] = None


def _serialize(doc):
    if not doc:
        return None
    d = dict(doc)
    d.pop("_id", None)
    return d


@router.get("/salaries")
async def list_salaries(active_only: bool = False):
    q = {}
    if active_only:
        q["active"] = True
    docs = await db.salaries.find(q).sort("name", 1).to_list(500)
    return [_serialize(d) for d in docs]


@router.get("/salaries/total")
async def total_active_salaries():
    docs = await db.salaries.find({"active": True}).to_list(500)
    total = sum((d.get("monthly_amount") or 0) for d in docs)
    return {"count": len(docs), "total_monthly": total}


@router.post("/salaries")
async def create_salary(payload: SalaryCreate):
    if not payload.name or not payload.name.strip():
        raise HTTPException(status_code=400, detail="Le nom est obligatoire")
    if payload.monthly_amount is None or payload.monthly_amount < 0:
        raise HTTPException(status_code=400, detail="Le montant mensuel doit être positif")
    doc = {
        "id": str(uuid.uuid4()),
        "name": payload.name.strip(),
        "role_title": (payload.role_title or "").strip(),
        "monthly_amount": float(payload.monthly_amount),
        "notes": (payload.notes or "").strip(),
        "active": bool(payload.active) if payload.active is not None else True,
        "start_date": payload.start_date,
        "end_date": payload.end_date,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.salaries.insert_one(doc)
    return _serialize(doc)


@router.patch("/salaries/{salary_id}")
async def update_salary(salary_id: str, payload: SalaryUpdate):
    doc = await db.salaries.find_one({"id": salary_id})
    if not doc:
        raise HTTPException(status_code=404, detail="Employé introuvable")
    upd = {k: v for k, v in payload.dict(exclude_unset=True).items() if v is not None or k in ("end_date", "start_date")}
    if "name" in upd and upd["name"] is not None:
        upd["name"] = upd["name"].strip()
    if "monthly_amount" in upd and upd["monthly_amount"] is not None:
        if upd["monthly_amount"] < 0:
            raise HTTPException(status_code=400, detail="Le montant doit être positif")
        upd["monthly_amount"] = float(upd["monthly_amount"])
    upd["updated_at"] = datetime.now(timezone.utc).isoformat()
    await db.salaries.update_one({"id": salary_id}, {"$set": upd})
    new_doc = await db.salaries.find_one({"id": salary_id})
    return _serialize(new_doc)


@router.delete("/salaries/{salary_id}")
async def delete_salary(salary_id: str):
    r = await db.salaries.delete_one({"id": salary_id})
    if r.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Employé introuvable")
    return {"ok": True, "deleted": salary_id}


async def compute_salaries_expense_for_month(db_ref, year: int, month: int) -> float:
    """Calcule le montant total des salaires actifs pour un mois donné.

    Prend en compte start_date / end_date si présents (l'employé n'est
    compté que si le mois cible est dans son intervalle de présence).
    """
    docs = await db_ref.salaries.find({"active": True}).to_list(500)
    total = 0.0
    month_key = f"{year:04d}-{month:02d}"
    for d in docs:
        start = (d.get("start_date") or "").strip()
        end = (d.get("end_date") or "").strip()
        if start and start[:7] > month_key:
            continue  # employé pas encore embauché
        if end and end[:7] < month_key:
            continue  # employé parti avant ce mois
        total += float(d.get("monthly_amount") or 0)
    return total
