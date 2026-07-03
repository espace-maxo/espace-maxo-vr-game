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
from datetime import datetime, timezone, date, timedelta
from typing import Optional
import calendar
import hashlib
import uuid
import logging

router = APIRouter(tags=["salaries"])
db = None
logger = logging.getLogger(__name__)


def set_db(database):
    global db
    db = database


# ══════════════════════════════════════════════════════════════════════
#  Configuration entreprise (Espace Maxo SARL)
# ══════════════════════════════════════════════════════════════════════
COMPANY = {
    "name": "ESPACE MAXO SARL",
    "tagline": "Restaurant & Jeux VR",
    "address": "Fijrosse · Cotonou · Bénin",
    "ifu": "3202214184317",
    "rccm": "RB/COT/22 B 32037",
    "phone": "01 41 47 00 00",
    "email": "",
}


class SalaryCreate(BaseModel):
    name: str
    role_title: Optional[str] = ""
    monthly_amount: float
    notes: Optional[str] = ""
    active: Optional[bool] = True
    start_date: Optional[str] = None       # Date d'embauche
    end_date: Optional[str] = None
    work_days_per_month: Optional[int] = 26
    leave_balance_days: Optional[float] = 0
    matricule: Optional[str] = ""
    # Champs pro
    mobile_money: Optional[str] = ""
    marital_status: Optional[str] = ""
    children_count: Optional[int] = 0


class SalaryUpdate(BaseModel):
    name: Optional[str] = None
    role_title: Optional[str] = None
    monthly_amount: Optional[float] = None
    notes: Optional[str] = None
    active: Optional[bool] = None
    start_date: Optional[str] = None
    end_date: Optional[str] = None
    work_days_per_month: Optional[int] = None
    leave_balance_days: Optional[float] = None
    matricule: Optional[str] = None
    mobile_money: Optional[str] = None
    marital_status: Optional[str] = None
    children_count: Optional[int] = None


class PayslipUpsert(BaseModel):
    """Fiche de paie mensuelle — overrides éditables au-dessus du calcul auto."""
    days_absent: Optional[int] = 0
    leave_days_taken: Optional[int] = 0
    bonuses: Optional[list] = []      # [{label, amount}, ...]
    deductions: Optional[list] = []   # [{label, amount}, ...] hors bons crédit
    advance_paid: Optional[float] = 0 # avance déjà versée à déduire
    notes: Optional[str] = ""
    # Prorata sur période partielle du mois (embauche/départ mi-mois, congé sans solde…)
    period_start_date: Optional[str] = None  # ISO YYYY-MM-DD
    period_end_date: Optional[str] = None    # ISO YYYY-MM-DD
    # Bons à crédit saisis manuellement (en plus des employee_orders auto-fetchés)
    manual_credits: Optional[list] = []  # [{label, amount, date?}, ...]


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


@router.get("/salaries/company")
async def get_company_info():
    """Retourne les informations légales de l'entreprise (pour PDF/frontend)."""
    return COMPANY


@router.get("/verify-bulletin/{bulletin_no}")
async def verify_bulletin(bulletin_no: str):
    """Vérification publique d'un bulletin de paie via son numéro MAXO-YYYY-MM-XXX.

    Permet à quiconque scannant le QR code d'un bulletin de vérifier
    son authenticité — retourne les infos non sensibles.
    """
    try:
        # Format attendu : MAXO-{YYYY}-{MM}-{matricule_suffix}
        parts = (bulletin_no or "").split("-")
        if len(parts) < 4 or parts[0] != "MAXO":
            raise HTTPException(status_code=400, detail="Format de bulletin invalide")
        year = int(parts[1])
        month = int(parts[2])
        matricule_suffix = "-".join(parts[3:])
    except (ValueError, IndexError):
        raise HTTPException(status_code=400, detail="Numéro de bulletin invalide")

    # Cherche l'employé par matricule (suffix) et sa fiche mensuelle
    emp = await db.salaries.find_one(
        {"$or": [
            {"matricule": {"$regex": matricule_suffix + "$"}},
            {"id": {"$regex": "^" + matricule_suffix.lower()}},
        ]},
        {"_id": 0},
    )
    if not emp:
        raise HTTPException(status_code=404, detail="Bulletin introuvable")

    period = f"{year:04d}-{month:02d}"
    slip = await db.payslips.find_one({"salary_id": emp.get("id"), "period": period}, {"_id": 0})

    # Récupère aussi le statut de signature via get_payslip qui recalcule tout
    signed = False
    tampered = False
    net_to_pay = None
    if slip:
        try:
            full = await get_payslip(emp.get("id"), year, month)
            signed = bool(full.get("signed"))
            tampered = bool(full.get("tampered"))
            if signed and not tampered:
                net_to_pay = full.get("net_to_pay")
        except Exception:
            pass

    return {
        "authentic": True,
        "bulletin_number": bulletin_no,
        "period": period,
        "employee_name": emp.get("name"),
        "matricule": emp.get("matricule"),
        "role_title": emp.get("role_title"),
        "company": COMPANY.get("name"),
        "issued": bool(slip),
        "issued_at": slip.get("updated_at") if slip else None,
        "signed": signed,
        "tampered": tampered,
        "net_to_pay": net_to_pay,  # affiché seulement si signé et non altéré
    }


@router.get("/salaries/total")
async def total_active_salaries():
    docs = await db.salaries.find({"active": True}).to_list(500)
    total = sum((d.get("monthly_amount") or 0) for d in docs)
    return {"count": len(docs), "total_monthly": total}


def _compute_signature(bulletin_no: str, salary_id: str, period: str, net: float, days_paid: float, gross: float) -> str:
    """Empreinte SHA-256 des champs critiques du bulletin.

    Utilisé pour détecter toute modification après signature ("verrouillage").
    """
    raw = f"{bulletin_no}|{salary_id}|{period}|{round(net, 2)}|{round(days_paid, 2)}|{round(gross, 2)}"
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


async def _generate_matricule() -> str:
    """Génère un matricule unique EMP-YYYY-XXXX (séquentiel sur l'année courante)."""
    year = datetime.now(timezone.utc).year
    prefix = f"EMP-{year}-"
    # Cherche le plus grand suffixe déjà utilisé pour cette année
    cursor = db.salaries.find(
        {"matricule": {"$regex": f"^{prefix}\\d{{4}}$"}},
        {"matricule": 1, "_id": 0},
    )
    max_seq = 0
    async for d in cursor:
        try:
            seq = int((d.get("matricule") or "").split("-")[-1])
            if seq > max_seq:
                max_seq = seq
        except (ValueError, IndexError):
            continue
    return f"{prefix}{max_seq + 1:04d}"


@router.post("/salaries")
async def create_salary(payload: SalaryCreate):
    if not payload.name or not payload.name.strip():
        raise HTTPException(status_code=400, detail="Le nom est obligatoire")
    if payload.monthly_amount is None or payload.monthly_amount < 0:
        raise HTTPException(status_code=400, detail="Le montant mensuel doit être positif")
    matricule = (payload.matricule or "").strip()
    if not matricule:
        matricule = await _generate_matricule()
    doc = {
        "id": str(uuid.uuid4()),
        "name": payload.name.strip(),
        "role_title": (payload.role_title or "").strip(),
        "matricule": matricule,
        "monthly_amount": float(payload.monthly_amount),
        "work_days_per_month": int(payload.work_days_per_month or 26),
        "leave_balance_days": float(payload.leave_balance_days or 0),
        "notes": (payload.notes or "").strip(),
        "active": bool(payload.active) if payload.active is not None else True,
        "start_date": payload.start_date,
        "end_date": payload.end_date,
        "mobile_money": (payload.mobile_money or "").strip(),
        "marital_status": (payload.marital_status or "").strip(),
        "children_count": int(payload.children_count or 0),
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


# ═════════════════════════════════════════════════════════════════════
#  Fiches de paie (payslips)
# ═════════════════════════════════════════════════════════════════════

async def _fetch_employee_credit_total(name: str, month_key: str, employee_id: str = None) -> tuple[float, list]:
    """Récupère les bons à crédit d'un employé pour un mois (status=authorized).

    Priorité de matching :
      1. `employee_id` (lien fort depuis salaries.id) — si fourni
      2. Fallback sur `employee_name` (compatibilité rétro pour les bons créés
         avant l'introduction du lien fort).

    Retourne (total, liste_bons) où chaque bon = {id, date, total, description}.
    """
    if not name and not employee_id:
        return 0.0, []
    # OR entre lien fort et nom (couvre les 2 populations)
    or_clauses = []
    if employee_id:
        or_clauses.append({"employee_id": employee_id})
    if name:
        or_clauses.append({"employee_name": name, "employee_id": {"$in": [None, ""]}})
        # Aussi : anciens bons sans employee_id du tout
        or_clauses.append({"employee_name": name, "employee_id": {"$exists": False}})
    q = {
        "$or": or_clauses,
        "month_period": month_key,
        "status": {"$in": ["authorized", "settled"]},
    }
    total = 0.0
    lst = []
    async for o in db.employee_orders.find(q, {"_id": 0}).sort("created_at", 1):
        amt = float(o.get("total") or 0)
        total += amt
        lst.append({
            "id": o.get("id"),
            "date": (o.get("created_at") or "")[:10],
            "total": amt,
            "description": o.get("description") or o.get("notes") or "Bon à crédit",
            "status": o.get("status"),
        })
    return total, lst


@router.get("/salaries/{salary_id}/payslip/{year}/{month}")
async def get_payslip(salary_id: str, year: int, month: int):
    emp = await db.salaries.find_one({"id": salary_id}, {"_id": 0})
    if not emp:
        raise HTTPException(status_code=404, detail="Employé introuvable")

    month_key = f"{year:04d}-{month:02d}"
    # Chargement de la fiche override si déjà éditée
    slip = await db.payslips.find_one({"salary_id": salary_id, "period": month_key}, {"_id": 0}) or {}

    base = float(emp.get("monthly_amount") or 0)
    work_days = int(emp.get("work_days_per_month") or 26)
    daily_rate = round(base / work_days, 2) if work_days > 0 else 0.0

    days_absent = int(slip.get("days_absent") or 0)
    leave_days_taken = int(slip.get("leave_days_taken") or 0)

    # ── Période effective de travail dans le mois ───────────────────────
    # Formule utilisateur : Net = jours de travail effectif × (salaire mensuel / 26)
    # → daily_rate = salaire / work_days_per_month (26 par défaut = jours ouvrés)
    # → jours travaillés = jours calendaires entre start/end EXCLUANT les DIMANCHES
    # → si dates non fournies : mois complet (work_days_per_month jours = 26)
    period_start_date = slip.get("period_start_date") or ""
    period_end_date = slip.get("period_end_date") or ""
    _days_in_month = calendar.monthrange(year, month)[1]
    _month_start = date(year, month, 1)
    _month_end = date(year, month, _days_in_month)
    days_in_period = work_days  # défaut : mois complet
    calendar_days_worked = _days_in_month
    if period_start_date or period_end_date:
        try:
            ps = date.fromisoformat(period_start_date) if period_start_date else _month_start
            pe = date.fromisoformat(period_end_date) if period_end_date else _month_end
            # Clamp dans le mois
            ps = max(ps, _month_start)
            pe = min(pe, _month_end)
            if pe >= ps:
                # Compte les jours ouvrés hors dimanches (Sunday = weekday 6)
                calendar_days_worked = (pe - ps).days + 1
                working_days = sum(
                    1 for i in range((pe - ps).days + 1)
                    if (ps + timedelta(days=i)).weekday() != 6
                )
                days_in_period = working_days
            else:
                calendar_days_worked = 0
                days_in_period = 0
        except ValueError:
            pass  # dates invalides → on ignore, on garde le mois complet

    days_paid = max(0, round(days_in_period - days_absent, 2))
    gross = round(daily_rate * days_paid, 2)

    bonuses = slip.get("bonuses") or []
    deductions = slip.get("deductions") or []
    bonus_total = sum(float(b.get("amount") or 0) for b in bonuses)
    deduction_total = sum(float(d.get("amount") or 0) for d in deductions)
    advance_paid = float(slip.get("advance_paid") or 0)

    # Bons à crédit — récupérés depuis employee_orders (source de vérité)
    credit_total, credit_bons = await _fetch_employee_credit_total(
        emp.get("name"), month_key, employee_id=emp.get("id"),
    )
    # Bons à crédit saisis manuellement dans la fiche (en plus des auto)
    manual_credits = slip.get("manual_credits") or []
    manual_credits_total = sum(float(c.get("amount") or 0) for c in manual_credits)

    net_to_pay = round(gross + bonus_total - deduction_total - credit_total - manual_credits_total - advance_paid, 2)

    # N° bulletin : MAXO-YYYY-MM-XXX
    # Priorité : matricule employé (ex EMP-2026-0001 → "0001"), sinon 3 premiers caractères ID upper
    mat_suffix = (emp.get("matricule") or "").replace("EMP-", "").replace(f"{year}-", "").replace("-", "")
    if not mat_suffix:
        mat_suffix = (emp.get("id", "")[:4] or "0001").upper()
    bulletin_no = f"MAXO-{year:04d}-{month:02d}-{mat_suffix}"
    # ── Signature SHA-256 : intégrité du bulletin ────────────────────────
    # Génère toujours le hash actuel. Si un hash est stocké (fiche signée),
    # on compare pour détecter toute altération post-signature.
    current_signature = _compute_signature(bulletin_no, salary_id, month_key, net_to_pay, days_paid, gross)
    stored_signature = slip.get("signature")
    signed = bool(stored_signature)
    tampered = signed and (stored_signature != current_signature)

    return {
        "salary_id": salary_id,
        "period": month_key,
        "year": year,
        "month": month,
        "employee": {
            "id": emp.get("id"),
            "name": emp.get("name"),
            "role_title": emp.get("role_title"),
            "matricule": emp.get("matricule"),
            "start_date": emp.get("start_date"),   # date embauche
            "mobile_money": emp.get("mobile_money"),
            "marital_status": emp.get("marital_status"),
            "children_count": emp.get("children_count") or 0,
        },
        # N° bulletin MAXO-YYYY-MM-XXX (basé sur l'ordre alphabétique dans le mois)
        "bulletin_number": bulletin_no,
        "company": COMPANY,
        # Intégrité
        "signature": current_signature,
        "signed": signed,
        "signed_at": slip.get("signed_at"),
        "signed_by": slip.get("signed_by"),
        "tampered": tampered,
        "stored_signature": stored_signature,
        # Base
        "base_monthly": base,
        "work_days_per_month": work_days,
        "daily_rate": daily_rate,
        # Période effective (prorata)
        "period_start_date": period_start_date,
        "period_end_date": period_end_date,
        "days_in_month": _days_in_month,
        "calendar_days_worked": calendar_days_worked,
        "days_in_period": days_in_period,
        # Présence
        "days_absent": days_absent,
        "leave_days_taken": leave_days_taken,
        "leave_balance_days": float(emp.get("leave_balance_days") or 0),
        "days_worked": days_paid,
        "days_paid": days_paid,
        # Montants
        "gross": gross,
        "bonuses": bonuses,
        "bonus_total": bonus_total,
        "deductions": deductions,
        "deduction_total": deduction_total,
        "advance_paid": advance_paid,
        "credit_orders_total": credit_total,
        "credit_orders": credit_bons,
        "manual_credits": manual_credits,
        "manual_credits_total": manual_credits_total,
        "net_to_pay": net_to_pay,
        # Meta
        "notes": slip.get("notes") or "",
        "updated_at": slip.get("updated_at"),
    }


@router.post("/salaries/{salary_id}/payslip/{year}/{month}")
async def upsert_payslip(salary_id: str, year: int, month: int, payload: PayslipUpsert):
    emp = await db.salaries.find_one({"id": salary_id})
    if not emp:
        raise HTTPException(status_code=404, detail="Employé introuvable")
    period = f"{year:04d}-{month:02d}"
    doc = {
        "salary_id": salary_id,
        "period": period,
        "days_absent": int(payload.days_absent or 0),
        "leave_days_taken": int(payload.leave_days_taken or 0),
        "bonuses": payload.bonuses or [],
        "deductions": payload.deductions or [],
        "advance_paid": float(payload.advance_paid or 0),
        "notes": (payload.notes or "").strip(),
        "period_start_date": (payload.period_start_date or "").strip() or None,
        "period_end_date": (payload.period_end_date or "").strip() or None,
        "manual_credits": payload.manual_credits or [],
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.payslips.update_one(
        {"salary_id": salary_id, "period": period},
        {"$set": doc},
        upsert=True,
    )
    return await get_payslip(salary_id, year, month)


@router.post("/salaries/{salary_id}/payslip/{year}/{month}/promote-manual/{index}")
async def promote_manual_credit(salary_id: str, year: int, month: int, index: int):
    """Convertit un bon manuel en bon officiel du système (`employee_orders`).

    Crée un employee_order avec status='settled' (déjà réglé via déduction sur salaire),
    puis retire le bon manuel de la fiche et enregistre le lien via employee_order_id.
    """
    emp = await db.salaries.find_one({"id": salary_id}, {"_id": 0})
    if not emp:
        raise HTTPException(status_code=404, detail="Employé introuvable")

    period = f"{year:04d}-{month:02d}"
    slip = await db.payslips.find_one({"salary_id": salary_id, "period": period}, {"_id": 0}) or {}
    manuals = list(slip.get("manual_credits") or [])
    if index < 0 or index >= len(manuals):
        raise HTTPException(status_code=400, detail="Index de bon manuel invalide")

    bon = manuals[index]
    amount = float(bon.get("amount") or 0)
    label = (bon.get("label") or "Bon manuel de paie").strip()
    bon_date = (bon.get("date") or f"{period}-01") + "T00:00:00+00:00"

    # Création du employee_order officiel
    new_order = {
        "id": str(uuid.uuid4()),
        "employee_id": salary_id,
        "employee_name": emp.get("name") or "",
        "employee_position": emp.get("role_title") or "",
        "items": [{
            "product_id": "manual",
            "name": label,
            "category": "Divers",
            "price": amount,
            "quantity": 1,
        }],
        "total": amount,
        "notes": f"Promu depuis fiche de paie {period}",
        "created_by": "salaries-promotion",
        "created_at": bon_date,
        "month_period": period,
        "status": "settled",  # déjà réglé via déduction sur salaire
        "manager_authorized_by": "auto (promu depuis paie)",
        "director_authorized_by": "auto (promu depuis paie)",
        "authorized_at": datetime.now(timezone.utc).isoformat(),
        "settled_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.employee_orders.insert_one(new_order)

    # Retire le bon manuel de la fiche (il est maintenant tracé côté employee_orders)
    manuals.pop(index)
    await db.payslips.update_one(
        {"salary_id": salary_id, "period": period},
        {"$set": {"manual_credits": manuals, "updated_at": datetime.now(timezone.utc).isoformat()}},
    )
    return {
        "ok": True,
        "employee_order_id": new_order["id"],
        "payslip": await get_payslip(salary_id, year, month),
    }




class PayslipSign(BaseModel):
    signed_by: Optional[str] = None
    notes: Optional[str] = None


@router.post("/salaries/{salary_id}/payslip/{year}/{month}/sign")
async def sign_payslip(salary_id: str, year: int, month: int, payload: PayslipSign):
    """Verrouille la fiche en calculant et stockant sa signature SHA-256.

    Une fois signée, toute modification ultérieure des montants ou jours sera
    détectée par recalcul du hash (`tampered=true`).
    """
    payslip = await get_payslip(salary_id, year, month)
    if payslip.get("signed"):
        raise HTTPException(status_code=400, detail="Bulletin déjà signé")

    signature = payslip.get("signature")
    period = payslip.get("period")
    await db.payslips.update_one(
        {"salary_id": salary_id, "period": period},
        {"$set": {
            "signature": signature,
            "signed_at": datetime.now(timezone.utc).isoformat(),
            "signed_by": (payload.signed_by or "admin").strip(),
        }},
        upsert=True,
    )
    return await get_payslip(salary_id, year, month)


@router.post("/salaries/{salary_id}/payslip/{year}/{month}/unsign")
async def unsign_payslip(salary_id: str, year: int, month: int):
    """Retire le verrouillage (usage exceptionnel — admin only côté frontend)."""
    period = f"{year:04d}-{month:02d}"
    await db.payslips.update_one(
        {"salary_id": salary_id, "period": period},
        {"$unset": {"signature": "", "signed_at": "", "signed_by": ""}},
    )
    return await get_payslip(salary_id, year, month)

