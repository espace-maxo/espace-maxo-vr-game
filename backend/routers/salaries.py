"""
Salaires — Gestion RH & Paie (Espace Maxo)

Modèle OHADA / Bénin (Février 2026) :
  - Employés : identité, contact, contrat, paie, fiscal
  - Bulletins mensuels avec calcul automatique CNSS (3.6%) & ITS (barème progressif)
    APPLIQUÉS UNIQUEMENT SI l'employé est "subject_to_cnss" / "subject_to_its"
  - Signature SHA-256 & vérification publique via QR code

Routes principales :
  GET  /api/salaries              → liste des employés
  GET  /api/salaries/total        → charge mensuelle totale (actifs)
  GET  /api/salaries/dashboard    → KPI RH (moyenne, contrats, signés/mois...)
  POST /api/salaries              → créer
  PATCH /api/salaries/{id}        → modifier
  DELETE /api/salaries/{id}       → supprimer
  GET  /api/salaries/{id}/payslip/{year}/{month} → fiche calculée
  POST /api/salaries/{id}/payslip/{year}/{month} → upsert overrides
  POST /api/salaries/{id}/payslip/{y}/{m}/sign   → signer (SHA-256)
  POST /api/salaries/{id}/payslip/{y}/{m}/unsign → dévouiller
  POST /api/salaries/{id}/payslip/{y}/{m}/promote-manual/{i}
  GET  /api/verify-bulletin/{no}  → vérification publique QR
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
#  Règle métier : décalage de paiement des salaires
# ══════════════════════════════════════════════════════════════════════
# Les salaires d'un mois M sont payés le 10 du mois M+1 (règle par défaut).
# La date peut être modifiée manuellement lors du marquage "payé".
DEFAULT_PAY_DAY = 10


def default_payment_date(year: int, month: int, day: int = DEFAULT_PAY_DAY) -> str:
    """Retourne la date de paiement par défaut (le 10 du mois M+1) au format ISO YYYY-MM-DD.

    Ex : year=2026, month=6 → "2026-07-10"
    """
    if month == 12:
        y, m = year + 1, 1
    else:
        y, m = year, month + 1
    # Clamp day to end of target month if needed (ex: le 31 du mois suivant en février)
    last_day = calendar.monthrange(y, m)[1]
    d = min(max(1, day), last_day)
    return f"{y:04d}-{m:02d}-{d:02d}"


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

# ══════════════════════════════════════════════════════════════════════
#  Paramètres OHADA / Bénin — cotisations & impôts
# ══════════════════════════════════════════════════════════════════════
# CNSS employé : 3.6 % du salaire brut, plafonné à 500 000 FCFA / mois
CNSS_RATE_EMPLOYEE = 0.036
CNSS_CEILING = 500_000.0
# CNSS patronale (informatif uniquement — non déduit du net)
CNSS_RATE_EMPLOYER = 0.154

# ITS Bénin (Impôt sur Traitements & Salaires) — barème mensuel
# Basé sur le Code Général des Impôts Bénin (article 30-nouveau)
ITS_BRACKETS = [
    (60_000, 0.00),
    (150_000, 0.10),
    (250_000, 0.15),
    (500_000, 0.19),
    (float("inf"), 0.30),
]
# Abattement pour charges de famille (enfants à charge)
ITS_CHILD_ABATEMENTS = [0.00, 0.05, 0.10, 0.15, 0.20, 0.25, 0.30]  # 0..6+ enfants
ITS_MARRIED_ABATEMENT = 0.05
ITS_ABATEMENT_CAP = 0.35  # plafond total abattement

# Prime de transport : exonérée d'ITS et CNSS jusqu'à ce plafond
TRANSPORT_EXEMPTION_CEILING = 25_000.0


def compute_cnss(taxable_base: float) -> float:
    """CNSS employé = 3.6 % du salaire brut, plafonné à CNSS_CEILING."""
    if taxable_base <= 0:
        return 0.0
    base = min(taxable_base, CNSS_CEILING)
    return round(base * CNSS_RATE_EMPLOYEE, 2)


def compute_its(taxable_net: float, children_count: int = 0, is_married: bool = False) -> float:
    """ITS = barème progressif appliqué à l'assiette (net après CNSS).

    Abattements : enfants (0-6+) + situation matrimoniale, plafonné à 35 %.
    """
    if taxable_net <= 0:
        return 0.0
    tax = 0.0
    remaining = taxable_net
    prev_ceiling = 0.0
    for ceiling, rate in ITS_BRACKETS:
        if remaining <= 0:
            break
        band = min(remaining, ceiling - prev_ceiling)
        tax += band * rate
        remaining -= band
        prev_ceiling = ceiling
    # Abattements
    idx = min(max(children_count, 0), 6)
    reduction = ITS_CHILD_ABATEMENTS[idx]
    if is_married:
        reduction += ITS_MARRIED_ABATEMENT
    reduction = min(reduction, ITS_ABATEMENT_CAP)
    tax = tax * (1 - reduction)
    return round(max(tax, 0.0), 2)


# ══════════════════════════════════════════════════════════════════════
#  Modèles Pydantic
# ══════════════════════════════════════════════════════════════════════
class SalaryCreate(BaseModel):
    name: str
    role_title: Optional[str] = ""
    monthly_amount: float
    notes: Optional[str] = ""
    active: Optional[bool] = True
    start_date: Optional[str] = None
    end_date: Optional[str] = None
    work_days_per_month: Optional[int] = 26
    leave_balance_days: Optional[float] = 0
    matricule: Optional[str] = ""
    # Contact
    phone: Optional[str] = ""
    email: Optional[str] = ""
    address: Optional[str] = ""
    date_of_birth: Optional[str] = None
    cni: Optional[str] = ""            # N° pièce d'identité
    # Contrat
    contract_type: Optional[str] = "CDI"   # CDI / CDD / Stage / Journalier
    contract_end_date: Optional[str] = None
    # Paie
    mobile_money: Optional[str] = ""
    transport_allowance: Optional[float] = 0
    # Fiscal & social
    cnss_number: Optional[str] = ""
    subject_to_cnss: Optional[bool] = False   # OPTIONNEL par employé
    subject_to_its: Optional[bool] = False    # OPTIONNEL par employé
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
    phone: Optional[str] = None
    email: Optional[str] = None
    address: Optional[str] = None
    date_of_birth: Optional[str] = None
    cni: Optional[str] = None
    contract_type: Optional[str] = None
    contract_end_date: Optional[str] = None
    mobile_money: Optional[str] = None
    transport_allowance: Optional[float] = None
    cnss_number: Optional[str] = None
    subject_to_cnss: Optional[bool] = None
    subject_to_its: Optional[bool] = None
    marital_status: Optional[str] = None
    children_count: Optional[int] = None


class PayslipUpsert(BaseModel):
    """Fiche de paie mensuelle — overrides éditables au-dessus du calcul auto."""
    days_absent: Optional[int] = 0
    leave_days_taken: Optional[int] = 0
    bonuses: Optional[list] = []
    deductions: Optional[list] = []
    advance_paid: Optional[float] = 0
    notes: Optional[str] = ""
    period_start_date: Optional[str] = None
    period_end_date: Optional[str] = None
    manual_credits: Optional[list] = []
    # Overrides fiscaux (pour cas exceptionnels — sinon calcul auto)
    override_cnss: Optional[float] = None
    override_its: Optional[float] = None
    transport_allowance_override: Optional[float] = None


def _serialize(doc):
    if not doc:
        return None
    d = dict(doc)
    d.pop("_id", None)
    return d


# ══════════════════════════════════════════════════════════════════════
#  Endpoints Employés
# ══════════════════════════════════════════════════════════════════════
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


@router.get("/salaries/config")
async def get_payroll_config():
    """Paramètres OHADA / Bénin utilisés dans les calculs de paie."""
    return {
        "cnss_rate_employee": CNSS_RATE_EMPLOYEE,
        "cnss_rate_employer": CNSS_RATE_EMPLOYER,
        "cnss_ceiling": CNSS_CEILING,
        "its_brackets": [
            {"ceiling": None if c == float("inf") else c, "rate": r}
            for c, r in ITS_BRACKETS
        ],
        "its_child_abatements": ITS_CHILD_ABATEMENTS,
        "its_married_abatement": ITS_MARRIED_ABATEMENT,
        "its_abatement_cap": ITS_ABATEMENT_CAP,
        "transport_exemption_ceiling": TRANSPORT_EXEMPTION_CEILING,
    }


@router.get("/salaries/total")
async def total_active_salaries():
    docs = await db.salaries.find({"active": True}).to_list(500)
    total = sum((d.get("monthly_amount") or 0) for d in docs)
    return {"count": len(docs), "total_monthly": total}


# ══════════════════════════════════════════════════════════════════════
#  Libellés préconfigurés (presets) pour les lignes de fiche de paie
# ══════════════════════════════════════════════════════════════════════
#  L'utilisateur peut créer / supprimer ses propres libellés (primes ou retenues).
#  Le seed initial reprend les libellés du modèle GR-PLUS fourni.
_DEFAULT_LINE_PRESETS = [
    # Primes / gains
    {"kind": "bonus", "label": "IND. DÉPLACEMENT",       "default_amount": 40000, "order": 10, "system": True},
    {"kind": "bonus", "label": "PRIME RESPONSABILITÉ",   "default_amount": 60000, "order": 20, "system": True},
    {"kind": "bonus", "label": "PRIME DIVERSE",          "default_amount": 20000, "order": 30, "system": True},
    {"kind": "bonus", "label": "PRIME EXCEPTIONNELLE",   "default_amount": 0,     "order": 40, "system": True},
    {"kind": "bonus", "label": "PRIME DE BILAN",         "default_amount": 0,     "order": 50, "system": True},
    # Retenues manuelles
    {"kind": "deduction", "label": "ASSURANCE AGF",      "default_amount": 20000, "order": 10, "system": True},
    {"kind": "deduction", "label": "AVANCES ET PRÊTS",   "default_amount": 0,     "order": 20, "system": True},
]


async def _seed_line_presets():
    """Idempotent : injecte les libellés par défaut si la collection est vide."""
    count = await db.payslip_line_presets.count_documents({})
    if count == 0:
        now = datetime.now(timezone.utc).isoformat()
        docs = [{
            "id": str(uuid.uuid4()),
            **p,
            "created_at": now,
            "updated_at": now,
        } for p in _DEFAULT_LINE_PRESETS]
        await db.payslip_line_presets.insert_many(docs)


@router.get("/salaries/line-presets")
async def list_line_presets(kind: Optional[str] = None):
    """Liste des libellés préconfigurés utilisables dans les fiches de paie.

    Query : kind = "bonus" (primes / gains) ou "deduction" (retenues manuelles)
    """
    await _seed_line_presets()
    q = {}
    if kind in ("bonus", "deduction"):
        q["kind"] = kind
    docs = await db.payslip_line_presets.find(q, {"_id": 0}).sort([("kind", 1), ("order", 1), ("label", 1)]).to_list(200)
    return docs


class LinePresetCreate(BaseModel):
    kind: str                       # "bonus" ou "deduction"
    label: str
    default_amount: Optional[float] = 0


@router.post("/salaries/line-presets")
async def create_line_preset(payload: LinePresetCreate):
    kind = (payload.kind or "").strip().lower()
    if kind not in ("bonus", "deduction"):
        raise HTTPException(status_code=400, detail="kind doit être 'bonus' ou 'deduction'")
    label = (payload.label or "").strip()
    if not label:
        raise HTTPException(status_code=400, detail="Libellé requis")
    # Évite les doublons (même kind + même label, insensible à la casse)
    existing = await db.payslip_line_presets.find_one({
        "kind": kind,
        "label": {"$regex": f"^{label}$", "$options": "i"},
    })
    if existing:
        raise HTTPException(status_code=409, detail="Ce libellé existe déjà")
    now = datetime.now(timezone.utc).isoformat()
    doc = {
        "id": str(uuid.uuid4()),
        "kind": kind,
        "label": label,
        "default_amount": float(payload.default_amount or 0),
        "order": 999,
        "system": False,
        "created_at": now,
        "updated_at": now,
    }
    await db.payslip_line_presets.insert_one(doc)
    return {k: v for k, v in doc.items() if k != "_id"}


class LinePresetUpdate(BaseModel):
    label: Optional[str] = None
    default_amount: Optional[float] = None


@router.patch("/salaries/line-presets/{preset_id}")
async def update_line_preset(preset_id: str, payload: LinePresetUpdate):
    doc = await db.payslip_line_presets.find_one({"id": preset_id})
    if not doc:
        raise HTTPException(status_code=404, detail="Libellé introuvable")
    update = {"updated_at": datetime.now(timezone.utc).isoformat()}
    if payload.label is not None:
        label = payload.label.strip()
        if label:
            update["label"] = label
    if payload.default_amount is not None:
        update["default_amount"] = float(payload.default_amount)
    await db.payslip_line_presets.update_one({"id": preset_id}, {"$set": update})
    updated = await db.payslip_line_presets.find_one({"id": preset_id}, {"_id": 0})
    return updated


@router.delete("/salaries/line-presets/{preset_id}")
async def delete_line_preset(preset_id: str):
    res = await db.payslip_line_presets.delete_one({"id": preset_id})
    if res.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Libellé introuvable")
    return {"success": True}


@router.get("/salaries/history")
async def salaries_history(year: Optional[int] = None):
    """Historique mensuel de la masse salariale sur l'année demandée.

    Renvoie 12 lignes (jan-déc) avec :
      - total_brut : somme des monthly_amount des employés actifs pour ce mois
        (ou du salary_base + primes du payslip s'il existe)
      - total_net  : brut - CNSS_employé - ITS - avances - déductions manuelles
        (calcul déterministe sans les bons à crédit pour éviter des variations
         imprévisibles ; les bons à crédit apparaissent dans la fiche individuelle)
      - total_cnss / total_its : cotisations & impôts cumulés
      - nb_employes : nombre d'employés actifs pour ce mois
      - nb_payslips_signes : bulletins signés pour ce mois
    """
    now = datetime.now(timezone.utc)
    y = year or now.year
    all_emps = await db.salaries.find({}).to_list(1000)

    months_data = []
    year_gross = 0.0
    year_net = 0.0
    year_cnss = 0.0
    year_its = 0.0

    for m in range(1, 13):
        month_key = f"{y:04d}-{m:02d}"
        m_gross = 0.0
        m_net = 0.0
        m_cnss = 0.0
        m_its = 0.0
        m_bonuses = 0.0
        m_deductions = 0.0
        nb_active = 0

        # Pour vitesse : pré-charger tous les payslips signés du mois en un seul appel
        slips_map = {}
        async for s in db.payslips.find({"period": month_key}, {"_id": 0}):
            slips_map[s.get("salary_id")] = s

        for emp in all_emps:
            # Employé actif pour ce mois ?
            sd = (emp.get("start_date") or "")[:7]
            ed = (emp.get("end_date") or "")[:7]
            if sd and sd > month_key:
                continue
            if ed and ed < month_key:
                continue
            if not emp.get("active", True):
                continue
            nb_active += 1

            base = float(emp.get("monthly_amount") or 0)
            work_days = int(emp.get("work_days_per_month") or 26)
            slip = slips_map.get(emp.get("id")) or {}

            # Jours payés
            days_absent = int(slip.get("days_absent") or 0)
            days_paid = max(0, work_days - days_absent)
            salary_base = round(base * days_paid / work_days, 2) if work_days > 0 else 0.0

            # Primes / retenues
            bonuses = slip.get("bonuses") or []
            deductions = slip.get("deductions") or []
            bonus_total = sum(float(b.get("amount") or 0) for b in bonuses)
            deduction_total = sum(float(d.get("amount") or 0) for d in deductions)
            advance_paid = float(slip.get("advance_paid") or 0)

            # Prime transport
            default_transport = float(emp.get("transport_allowance") or 0)
            transport_override = slip.get("transport_allowance_override")
            transport = float(transport_override) if transport_override is not None else default_transport
            transport_exempt = min(transport, TRANSPORT_EXEMPTION_CEILING)
            transport_taxable = max(0.0, transport - transport_exempt)

            gross = round(salary_base + bonus_total + transport_taxable, 2)
            gains_total = round(gross + transport_exempt, 2)

            # CNSS + ITS
            subject_cnss = bool(emp.get("subject_to_cnss"))
            subject_its = bool(emp.get("subject_to_its"))
            override_cnss = slip.get("override_cnss")
            override_its = slip.get("override_its")

            cnss_emp = compute_cnss(gross) if subject_cnss else 0.0
            if override_cnss is not None:
                cnss_emp = float(override_cnss)

            taxable_net = round(gross - cnss_emp, 2)
            its_amt = 0.0
            if subject_its:
                its_amt = compute_its(
                    taxable_net,
                    children_count=int(emp.get("children_count") or 0),
                    is_married=(str(emp.get("marital_status") or "").lower().startswith("mari")),
                )
            if override_its is not None:
                its_amt = float(override_its)

            manual_credits = slip.get("manual_credits") or []
            manual_credits_total = sum(float(c.get("amount") or 0) for c in manual_credits)

            # Net (hors bons à crédit auto — ceux-ci sont détaillés dans la fiche individuelle)
            total_retenues = cnss_emp + its_amt + deduction_total + advance_paid + manual_credits_total
            net = round(gains_total - total_retenues, 2)

            m_gross += gains_total  # brut versé (inclut transport exonéré)
            m_net += net
            m_cnss += cnss_emp
            m_its += its_amt
            m_bonuses += bonus_total
            m_deductions += deduction_total + advance_paid + manual_credits_total

        nb_signed = await db.payslips.count_documents({
            "period": month_key,
            "signature": {"$exists": True, "$ne": ""},
        })
        # Nombre de bulletins effectivement payés pour ce mois
        nb_paid = await db.payslips.count_documents({
            "period": month_key,
            "paid_at": {"$exists": True, "$ne": ""},
        })
        # Agrégation des dates de paiement effectives + planifiées
        paid_at_dates = []
        async for pslip in db.payslips.find(
            {"period": month_key, "paid_at": {"$exists": True, "$ne": ""}},
            {"paid_at": 1, "_id": 0},
        ):
            paid_at_dates.append(pslip.get("paid_at"))
        # Bons crédit auto du mois (aligne le net avec les bulletins individuels)
        credit_auto_month = 0.0
        async for co in db.employee_orders.find({
            "month_period": month_key,
            "status": {"$in": ["authorized", "settled"]},
        }, {"total": 1, "_id": 0}):
            credit_auto_month += float(co.get("total") or 0)
        m_net -= credit_auto_month
        m_deductions += credit_auto_month
        months_data.append({
            "year": y,
            "month": m,
            "period": month_key,
            "total_brut": round(m_gross, 2),
            "total_net": round(m_net, 2),
            "total_cnss_emp": round(m_cnss, 2),
            "total_its": round(m_its, 2),
            "total_bonuses": round(m_bonuses, 2),
            "total_deductions": round(m_deductions, 2),
            "nb_employes": nb_active,
            "nb_payslips_signes": nb_signed,
            "nb_payslips_payes": nb_paid,
            # Date de paiement planifiée (règle : le 10 du mois suivant)
            "payment_planned_date": default_payment_date(y, m),
            # Statut agrégé du paiement pour ce mois
            "is_fully_paid": nb_paid >= nb_active if nb_active > 0 else False,
            "paid_at_dates": paid_at_dates,
        })
        year_gross += m_gross
        year_net += m_net
        year_cnss += m_cnss
        year_its += m_its

    return {
        "year": y,
        "months": months_data,
        "totals": {
            "brut": round(year_gross, 2),
            "net": round(year_net, 2),
            "cnss_emp": round(year_cnss, 2),
            "its": round(year_its, 2),
        },
    }


@router.get("/salaries/dashboard")
async def salaries_dashboard(year: Optional[int] = None, month: Optional[int] = None):
    """KPI RH pour l'onglet Salaires (dashboard)."""
    now = datetime.now(timezone.utc)
    y = year or now.year
    m = month or now.month
    period = f"{y:04d}-{m:02d}"
    docs = await db.salaries.find({}).to_list(500)
    active = [d for d in docs if d.get("active")]
    archived = [d for d in docs if not d.get("active")]
    total_monthly = sum((d.get("monthly_amount") or 0) for d in active)
    avg = round(total_monthly / len(active), 2) if active else 0.0
    # Contrats
    contracts = {"CDI": 0, "CDD": 0, "Stage": 0, "Journalier": 0, "Autre": 0}
    for d in active:
        ct = (d.get("contract_type") or "CDI").strip()
        if ct not in contracts:
            ct = "Autre"
        contracts[ct] += 1
    # Nouvelles embauches du mois
    new_hires = 0
    for d in active:
        sd = (d.get("start_date") or "")[:7]
        if sd == period:
            new_hires += 1
    # Fiches signées / en attente pour ce mois
    signed_slips = await db.payslips.count_documents({
        "period": period,
        "signature": {"$exists": True, "$ne": ""},
    })
    total_active = len(active)
    to_sign = max(0, total_active - signed_slips)

    # ===== Calcul RÉEL du BRUT/NET pour le mois affiché ================
    # Approche : réutilise la logique de /salaries/history pour un seul mois
    slips_map = {}
    async for s in db.payslips.find({"period": period}, {"_id": 0}):
        slips_map[s.get("salary_id")] = s

    real_brut = 0.0
    real_net = 0.0
    total_cnss_emp = 0.0
    total_its = 0.0
    total_bonuses = 0.0
    total_manual_deductions = 0.0
    total_advances = 0.0
    total_manual_credits = 0.0
    breakdown = []  # per-employee detail

    # Pre-fetch bons auto per employee (map salary_id -> total)
    credit_auto_per_emp = {}
    async for co in db.employee_orders.find({
        "month_period": period,
        "status": {"$in": ["authorized", "settled"]},
    }, {"total": 1, "salary_id": 1, "_id": 0}):
        sid = co.get("salary_id")
        if sid:
            credit_auto_per_emp[sid] = credit_auto_per_emp.get(sid, 0.0) + float(co.get("total") or 0)

    for emp in active:
        # Utilise get_payslip comme source unique de vérité pour éviter toute divergence
        # entre le breakdown affiché sur le dashboard et le bulletin réel de l'employé.
        # ⇒ Prend en compte : proration période effective (period_start/end_date), transport prorata,
        #    bons rattachés par NOM (employee_name) en plus de ceux rattachés par salary_id, etc.
        try:
            ps = await get_payslip(emp.get("id"), y, m)
        except Exception:
            ps = None

        slip = slips_map.get(emp.get("id")) or {}

        if ps:
            gains_total = float(ps.get("gains_total") or ps.get("gross") or 0)
            cnss_emp = float(ps.get("cnss_employee") or 0)
            its_amt = float(ps.get("its_amount") or 0)
            bonus_total = float(ps.get("bonus_total") or 0)
            deduction_total = float(ps.get("deduction_total") or 0)
            advance_paid = float(ps.get("advance_paid") or 0)
            emp_credit_auto = float(ps.get("credit_orders_total") or 0)
            manual_credits_total = float(ps.get("manual_credits_total") or 0)
            net = float(ps.get("net_to_pay") or 0)
        else:
            # Fallback minimal (ne devrait normalement jamais arriver)
            gains_total = float(emp.get("monthly_amount") or 0)
            cnss_emp = its_amt = 0.0
            bonus_total = deduction_total = advance_paid = 0.0
            emp_credit_auto = manual_credits_total = 0.0
            net = gains_total

        real_brut += gains_total
        real_net += net
        total_cnss_emp += cnss_emp
        total_its += its_amt
        total_bonuses += bonus_total
        total_manual_deductions += deduction_total
        total_advances += advance_paid
        total_manual_credits += manual_credits_total

        # Per-employee row for detail table
        breakdown.append({
            "id": emp.get("id"),
            "name": emp.get("name") or emp.get("full_name") or "—",
            "position": emp.get("position") or emp.get("job_title") or "",
            "contract_type": emp.get("contract_type") or "CDI",
            "matricule": emp.get("matricule") or "",
            "mobile_money": emp.get("mobile_money") or "",
            "phone": emp.get("phone") or "",
            "brut": round(gains_total, 2),
            "cnss_emp": round(cnss_emp, 2),
            "its": round(its_amt, 2),
            "bonuses": round(bonus_total, 2),
            "manual_deductions": round(deduction_total, 2),
            "advances": round(advance_paid, 2),
            "credits_auto": round(emp_credit_auto, 2),
            "credits_manual": round(manual_credits_total, 2),
            "net": round(net, 2),
            "has_payslip": bool(slip),
            "signed": bool(slip.get("signature")),
            # Statut de paiement (net du mois travaillé)
            "paid_at": slip.get("paid_at") or None,
            "paid_amount": float(slip.get("paid_amount") or 0) if slip.get("paid_at") else None,
            "paid_by": slip.get("paid_by") or None,
        })

    # Total agrégé des bons auto (déjà soustraits ligne par ligne du net)
    credit_auto_total = sum(float(b.get("credits_auto") or 0) for b in breakdown)

    # TOTAL "Bons & retenues" affiché à l'utilisateur = bons crédit (auto + manuels)
    #   + avances + retenues manuelles.
    total_bons_et_retenues = credit_auto_total + total_manual_credits + total_advances + total_manual_deductions

    return {
        "period": period,
        "counts": {
            "active": total_active,
            "archived": len(archived),
            "new_hires_month": new_hires,
        },
        # Règle de décalage : la paie du mois {period} est planifiée pour cette date
        "payment_planned_date": default_payment_date(y, m),
        "payroll": {
            "total_monthly": total_monthly,   # brut théorique (rétrocompat)
            "average_monthly": avg,
            "total_brut_month": round(real_brut, 2),
            "total_net_month": round(real_net, 2),
            "total_cnss_emp_month": round(total_cnss_emp, 2),
            "total_its_month": round(total_its, 2),
            "total_bonuses_month": round(total_bonuses, 2),
        },
        "contracts": contracts,
        "payslips": {
            "signed": signed_slips,
            "to_sign": to_sign,
            "paid": await db.payslips.count_documents({
                "period": period,
                "paid_at": {"$exists": True, "$ne": ""},
            }),
        },
        # Rétrocompat
        "credits_total_month": credit_auto_total,
        # Nouveau : détail complet des bons & retenues du mois
        "deductions": {
            "credits_auto": round(credit_auto_total, 2),
            "credits_manual": round(total_manual_credits, 2),
            "advances": round(total_advances, 2),
            "manual_deductions": round(total_manual_deductions, 2),
            "total": round(total_bons_et_retenues, 2),
        },
        # NOUVEAU : détail par employé pour la table "Par employé — Mois en cours"
        "breakdown": sorted(breakdown, key=lambda x: (x.get("name") or "").lower()),
    }


@router.get("/verify-bulletin/{bulletin_no}")
async def verify_bulletin(bulletin_no: str):
    """Vérification publique d'un bulletin de paie via son numéro MAXO-YYYY-MM-XXX."""
    try:
        parts = (bulletin_no or "").split("-")
        if len(parts) < 4 or parts[0] != "MAXO":
            raise HTTPException(status_code=400, detail="Format de bulletin invalide")
        year = int(parts[1])
        month = int(parts[2])
        matricule_suffix = "-".join(parts[3:])
    except (ValueError, IndexError):
        raise HTTPException(status_code=400, detail="Numéro de bulletin invalide")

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
        "net_to_pay": net_to_pay,
    }


def _compute_signature(bulletin_no: str, salary_id: str, period: str, net: float, days_paid: float, gross: float) -> str:
    """Empreinte SHA-256 des champs critiques du bulletin."""
    raw = f"{bulletin_no}|{salary_id}|{period}|{round(net, 2)}|{round(days_paid, 2)}|{round(gross, 2)}"
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


async def _generate_matricule() -> str:
    year = datetime.now(timezone.utc).year
    prefix = f"EMP-{year}-"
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
        # Contact
        "phone": (payload.phone or "").strip(),
        "email": (payload.email or "").strip(),
        "address": (payload.address or "").strip(),
        "date_of_birth": payload.date_of_birth,
        "cni": (payload.cni or "").strip(),
        # Contrat
        "contract_type": (payload.contract_type or "CDI").strip(),
        "contract_end_date": payload.contract_end_date,
        # Paie
        "mobile_money": (payload.mobile_money or "").strip(),
        "transport_allowance": float(payload.transport_allowance or 0),
        # Fiscal & social
        "cnss_number": (payload.cnss_number or "").strip(),
        "subject_to_cnss": bool(payload.subject_to_cnss),
        "subject_to_its": bool(payload.subject_to_its),
        "marital_status": (payload.marital_status or "").strip(),
        "children_count": int(payload.children_count or 0),
        # Timestamps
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
    upd = {k: v for k, v in payload.dict(exclude_unset=True).items()}
    if "name" in upd and upd["name"] is not None:
        upd["name"] = upd["name"].strip()
    if "monthly_amount" in upd and upd["monthly_amount"] is not None:
        if upd["monthly_amount"] < 0:
            raise HTTPException(status_code=400, detail="Le montant doit être positif")
        upd["monthly_amount"] = float(upd["monthly_amount"])
    if "transport_allowance" in upd and upd["transport_allowance"] is not None:
        upd["transport_allowance"] = float(upd["transport_allowance"])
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
    docs = await db_ref.salaries.find({"active": True}).to_list(500)
    total = 0.0
    month_key = f"{year:04d}-{month:02d}"
    for d in docs:
        start = (d.get("start_date") or "").strip()
        end = (d.get("end_date") or "").strip()
        if start and start[:7] > month_key:
            continue
        if end and end[:7] < month_key:
            continue
        total += float(d.get("monthly_amount") or 0)
    return total


# ══════════════════════════════════════════════════════════════════════
#  Fiches de paie (payslips)
# ══════════════════════════════════════════════════════════════════════
async def _fetch_employee_credit_total(name: str, month_key: str, employee_id: str = None) -> tuple[float, list]:
    if not name and not employee_id:
        return 0.0, []
    or_clauses = []
    if employee_id:
        or_clauses.append({"employee_id": employee_id})
    if name:
        or_clauses.append({"employee_name": name, "employee_id": {"$in": [None, ""]}})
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
    slip = await db.payslips.find_one({"salary_id": salary_id, "period": month_key}, {"_id": 0}) or {}

    base = float(emp.get("monthly_amount") or 0)
    work_days = int(emp.get("work_days_per_month") or 26)
    daily_rate = round(base / work_days, 2) if work_days > 0 else 0.0

    days_absent = int(slip.get("days_absent") or 0)
    leave_days_taken = int(slip.get("leave_days_taken") or 0)

    # ── Période effective ─────────────────────────────────────────────
    period_start_date = slip.get("period_start_date") or ""
    period_end_date = slip.get("period_end_date") or ""
    _days_in_month = calendar.monthrange(year, month)[1]
    _month_start = date(year, month, 1)
    _month_end = date(year, month, _days_in_month)
    days_in_period = work_days
    calendar_days_worked = _days_in_month
    if period_start_date or period_end_date:
        try:
            ps = date.fromisoformat(period_start_date) if period_start_date else _month_start
            pe = date.fromisoformat(period_end_date) if period_end_date else _month_end
            ps = max(ps, _month_start)
            pe = min(pe, _month_end)
            if pe >= ps:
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
            pass

    days_paid = max(0, round(days_in_period - days_absent, 2))
    # Calcul sans dérive d'arrondi : on divise directement le brut par le nombre de jours ouvrés
    salary_base = round(base * days_paid / work_days, 2) if work_days > 0 else 0.0

    bonuses = slip.get("bonuses") or []
    deductions = slip.get("deductions") or []
    bonus_total = sum(float(b.get("amount") or 0) for b in bonuses)
    deduction_total = sum(float(d.get("amount") or 0) for d in deductions)
    advance_paid = float(slip.get("advance_paid") or 0)

    # Prime de transport — mensuelle fixe (peut être override sur la fiche)
    default_transport = float(emp.get("transport_allowance") or 0)
    transport_override = slip.get("transport_allowance_override")
    transport_allowance = float(transport_override) if transport_override is not None else default_transport
    # Proration transport sur période effective si dates saisies
    if (period_start_date or period_end_date) and work_days > 0:
        transport_allowance = round(transport_allowance * (days_paid / work_days), 2)
    # Part exonérée d'ITS/CNSS
    transport_exempt = min(transport_allowance, TRANSPORT_EXEMPTION_CEILING)
    transport_taxable = max(0.0, transport_allowance - transport_exempt)

    # ── Brut = salaire base + primes + partie imposable transport ──────
    gross = round(salary_base + bonus_total + transport_taxable, 2)
    # Gains totaux (versés) = brut + transport exonéré
    gains_total = round(gross + transport_exempt, 2)

    # ── Cotisations sociales OHADA (SI SOUMIS) ─────────────────────────
    subject_to_cnss = bool(emp.get("subject_to_cnss"))
    subject_to_its = bool(emp.get("subject_to_its"))
    override_cnss = slip.get("override_cnss")
    override_its = slip.get("override_its")

    cnss_employee = 0.0
    cnss_employer = 0.0
    if subject_to_cnss:
        cnss_employee = compute_cnss(gross)
        cnss_employer = round(min(gross, CNSS_CEILING) * CNSS_RATE_EMPLOYER, 2)
    if override_cnss is not None:
        cnss_employee = float(override_cnss)

    # Assiette ITS = brut - CNSS employé (CNSS déductible)
    taxable_net = round(gross - cnss_employee, 2)
    its_amount = 0.0
    if subject_to_its:
        its_amount = compute_its(
            taxable_net,
            children_count=int(emp.get("children_count") or 0),
            is_married=(str(emp.get("marital_status") or "").lower().startswith("mari")),
        )
    if override_its is not None:
        its_amount = float(override_its)

    # ── Bons à crédit ─────────────────────────────────────────────────
    credit_total, credit_bons = await _fetch_employee_credit_total(
        emp.get("name"), month_key, employee_id=emp.get("id"),
    )
    manual_credits = slip.get("manual_credits") or []
    manual_credits_total = sum(float(c.get("amount") or 0) for c in manual_credits)

    # ── Net à payer ────────────────────────────────────────────────────
    total_retenues = round(
        cnss_employee + its_amount + deduction_total + advance_paid + credit_total + manual_credits_total, 2
    )
    net_to_pay = round(gains_total - total_retenues, 2)

    # ── N° bulletin & signature ────────────────────────────────────────
    mat_suffix = (emp.get("matricule") or "").replace("EMP-", "").replace(f"{year}-", "").replace("-", "")
    if not mat_suffix:
        mat_suffix = (emp.get("id", "")[:4] or "0001").upper()
    bulletin_no = f"MAXO-{year:04d}-{month:02d}-{mat_suffix}"
    current_signature = _compute_signature(bulletin_no, salary_id, month_key, net_to_pay, days_paid, gross)
    stored_signature = slip.get("signature")
    signed = bool(stored_signature)
    tampered = signed and (stored_signature != current_signature)

    # ── Ancienneté (info) ──────────────────────────────────────────────
    seniority_years = None
    if emp.get("start_date"):
        try:
            sd = date.fromisoformat(str(emp["start_date"])[:10])
            ref = date(year, month, min(_days_in_month, 28))
            delta = ref - sd
            seniority_years = round(delta.days / 365.25, 2)
        except ValueError:
            pass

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
            "start_date": emp.get("start_date"),
            "phone": emp.get("phone"),
            "email": emp.get("email"),
            "address": emp.get("address"),
            "date_of_birth": emp.get("date_of_birth"),
            "cni": emp.get("cni"),
            "cnss_number": emp.get("cnss_number"),
            "contract_type": emp.get("contract_type"),
            "contract_end_date": emp.get("contract_end_date"),
            "mobile_money": emp.get("mobile_money"),
            "marital_status": emp.get("marital_status"),
            "children_count": emp.get("children_count") or 0,
            "seniority_years": seniority_years,
        },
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
        # Période effective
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
        # ── GAINS ─────────────────────────────────────────────
        "salary_base": salary_base,
        "bonuses": bonuses,
        "bonus_total": bonus_total,
        "transport_allowance": transport_allowance,
        "transport_exempt": transport_exempt,
        "transport_taxable": transport_taxable,
        "gross": gross,                    # brut imposable
        "gains_total": gains_total,        # brut + transport exonéré
        # ── RETENUES OBLIGATOIRES (OHADA) ─────────────────────
        "subject_to_cnss": subject_to_cnss,
        "subject_to_its": subject_to_its,
        "cnss_employee": cnss_employee,
        "cnss_employer": cnss_employer,   # info uniquement
        "taxable_net": taxable_net,       # assiette ITS
        "its_amount": its_amount,
        # ── AUTRES RETENUES ───────────────────────────────────
        "deductions": deductions,
        "deduction_total": deduction_total,
        "advance_paid": advance_paid,
        "credit_orders_total": credit_total,
        "credit_orders": credit_bons,
        "manual_credits": manual_credits,
        "manual_credits_total": manual_credits_total,
        "total_retenues": total_retenues,
        # ── NET ───────────────────────────────────────────────
        "net_to_pay": net_to_pay,
        # ── PAIEMENT (règle : salaire mois M → payé le 10 M+1) ─
        "payment_planned_date": default_payment_date(year, month),
        "paid_at": slip.get("paid_at") or None,
        "paid_amount": float(slip.get("paid_amount") or 0) if slip.get("paid_at") else None,
        "paid_by": slip.get("paid_by") or None,
        "paid_notes": slip.get("paid_notes") or "",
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
    if payload.override_cnss is not None:
        doc["override_cnss"] = float(payload.override_cnss)
    if payload.override_its is not None:
        doc["override_its"] = float(payload.override_its)
    if payload.transport_allowance_override is not None:
        doc["transport_allowance_override"] = float(payload.transport_allowance_override)
    await db.payslips.update_one(
        {"salary_id": salary_id, "period": period},
        {"$set": doc},
        upsert=True,
    )
    return await get_payslip(salary_id, year, month)


@router.post("/salaries/{salary_id}/payslip/{year}/{month}/promote-manual/{index}")
async def promote_manual_credit(salary_id: str, year: int, month: int, index: int):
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
        "status": "settled",
        "manager_authorized_by": "auto (promu depuis paie)",
        "director_authorized_by": "auto (promu depuis paie)",
        "authorized_at": datetime.now(timezone.utc).isoformat(),
        "settled_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.employee_orders.insert_one(new_order)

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
    period = f"{year:04d}-{month:02d}"
    await db.payslips.update_one(
        {"salary_id": salary_id, "period": period},
        {"$unset": {"signature": "", "signed_at": "", "signed_by": ""}},
    )
    return await get_payslip(salary_id, year, month)


# ══════════════════════════════════════════════════════════════════════
#  Marquage "payé" — Règle : salaire du mois M payé le 10 du mois M+1
# ══════════════════════════════════════════════════════════════════════
class PayslipMarkPaid(BaseModel):
    payment_date: Optional[str] = None   # ISO YYYY-MM-DD ; défaut = 10 du mois suivant
    amount: Optional[float] = None       # Montant réellement versé (défaut = net calculé)
    paid_by: Optional[str] = None
    notes: Optional[str] = None


@router.post("/salaries/{salary_id}/payslip/{year}/{month}/mark-paid")
async def mark_payslip_paid(salary_id: str, year: int, month: int, payload: PayslipMarkPaid):
    """Enregistre le paiement effectif du net du mois travaillé.

    Par défaut, la date de paiement est le 10 du mois suivant (règle métier).
    L'utilisateur peut passer une date custom pour couvrir les cas exceptionnels.
    """
    emp = await db.salaries.find_one({"id": salary_id})
    if not emp:
        raise HTTPException(status_code=404, detail="Employé introuvable")

    # Résout la date de paiement — défaut = 10 du mois M+1
    pay_date = (payload.payment_date or "").strip() or default_payment_date(year, month)
    try:
        date.fromisoformat(pay_date)  # valide le format
    except ValueError:
        raise HTTPException(status_code=400, detail="Date de paiement invalide (attendu YYYY-MM-DD)")

    # Résout le montant — défaut = net calculé du bulletin
    if payload.amount is None:
        payslip = await get_payslip(salary_id, year, month)
        amount = float(payslip.get("net_to_pay") or 0)
    else:
        amount = float(payload.amount)

    period = f"{year:04d}-{month:02d}"
    now = datetime.now(timezone.utc).isoformat()
    await db.payslips.update_one(
        {"salary_id": salary_id, "period": period},
        {"$set": {
            "salary_id": salary_id,
            "period": period,
            "paid_at": pay_date,
            "paid_amount": amount,
            "paid_by": (payload.paid_by or "admin").strip(),
            "paid_notes": (payload.notes or "").strip(),
            "paid_recorded_at": now,
            "updated_at": now,
        }},
        upsert=True,
    )
    return await get_payslip(salary_id, year, month)


@router.post("/salaries/{salary_id}/payslip/{year}/{month}/unmark-paid")
async def unmark_payslip_paid(salary_id: str, year: int, month: int):
    period = f"{year:04d}-{month:02d}"
    await db.payslips.update_one(
        {"salary_id": salary_id, "period": period},
        {"$unset": {
            "paid_at": "",
            "paid_amount": "",
            "paid_by": "",
            "paid_notes": "",
            "paid_recorded_at": "",
        }},
    )
    return await get_payslip(salary_id, year, month)


@router.get("/salaries/payment-schedule")
async def payment_schedule(year: Optional[int] = None, month: Optional[int] = None):
    """Retourne les paies "planifiées" ou "à payer" pour un mois de paiement donné.

    Ex : si year=2026 & month=7 (juillet 2026), retourne les nets du travail
         de juin 2026 avec leur statut de paiement.
    """
    now = datetime.now(timezone.utc)
    py = year or now.year
    pm = month or now.month
    # Le mois de travail = M-1 par rapport au mois de paiement
    if pm == 1:
        wy, wm = py - 1, 12
    else:
        wy, wm = py, pm - 1
    work_period = f"{wy:04d}-{wm:02d}"
    planned_date = default_payment_date(wy, wm)

    # Employés actifs à cette période de travail
    all_emps = await db.salaries.find({}).to_list(1000)
    slips_map = {}
    async for s in db.payslips.find({"period": work_period}, {"_id": 0}):
        slips_map[s.get("salary_id")] = s

    entries = []
    total_planned = 0.0
    total_paid = 0.0
    nb_paid = 0
    nb_unpaid = 0

    for emp in all_emps:
        sd = (emp.get("start_date") or "")[:7]
        ed = (emp.get("end_date") or "")[:7]
        if sd and sd > work_period:
            continue
        if ed and ed < work_period:
            continue
        if not emp.get("active", True):
            continue

        # Calcule le net pour ce mois de travail via get_payslip (déjà robuste)
        payslip = await get_payslip(emp.get("id"), wy, wm)
        net = float(payslip.get("net_to_pay") or 0)
        slip = slips_map.get(emp.get("id")) or {}
        paid_at = slip.get("paid_at")
        paid_amount = float(slip.get("paid_amount") or 0) if paid_at else 0.0

        total_planned += net
        total_paid += paid_amount
        if paid_at:
            nb_paid += 1
        else:
            nb_unpaid += 1

        entries.append({
            "salary_id": emp.get("id"),
            "name": emp.get("name"),
            "matricule": emp.get("matricule"),
            "role_title": emp.get("role_title"),
            "mobile_money": emp.get("mobile_money") or "",
            "phone": emp.get("phone") or "",
            "work_period": work_period,
            "net": round(net, 2),
            "payment_planned_date": planned_date,
            "paid_at": paid_at or None,
            "paid_amount": paid_amount if paid_at else None,
            "paid_by": slip.get("paid_by") if paid_at else None,
            "is_paid": bool(paid_at),
        })

    entries.sort(key=lambda x: (x.get("name") or "").lower())
    return {
        "payment_period": f"{py:04d}-{pm:02d}",
        "work_period": work_period,
        "payment_planned_date": planned_date,
        "counts": {
            "total": len(entries),
            "paid": nb_paid,
            "unpaid": nb_unpaid,
        },
        "totals": {
            "planned": round(total_planned, 2),
            "paid": round(total_paid, 2),
            "unpaid": round(max(0.0, total_planned - total_paid), 2),
        },
        "entries": entries,
    }
