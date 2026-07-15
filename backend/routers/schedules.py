"""
Planning hebdomadaire du personnel — Espace Maxo.

Structure :
- 4 sections : cuisine, salle, entretien, jeux (salle de jeux)
- 2 équipes par jour : morning (9h-17h) & evening (17h-23h)
- Une entrée = 1 employé assigné pour un jour donné dans une section + équipe.

Endpoints :
- GET  /schedules?week_start=YYYY-MM-DD           → liste des entrées + employés dispo
- POST /schedules                                 → créer une entrée
- DELETE /schedules/{entry_id}                    → supprimer une entrée
- POST /schedules/copy-previous?week_start=...    → dupliquer la semaine précédente
- GET  /schedules/weeks?limit=12                  → liste des semaines déjà planifiées

Idempotence : contrainte (week_start, day, team, section, salary_id) unique — évite les doublons.
"""
from fastapi import APIRouter, HTTPException, Header
from pydantic import BaseModel
from datetime import datetime, timezone, date, timedelta
from typing import Optional
import uuid
import logging

router = APIRouter(tags=["schedules"])
db = None
logger = logging.getLogger(__name__)


def set_db(database):
    global db
    db = database


SECTIONS = {"cuisine", "salle", "entretien", "jeux"}
TEAMS = {"morning", "evening"}
TEAM_HOURS = {
    "morning": ("09:00", "17:00"),
    "evening": ("17:00", "23:00"),
}


def _monday_of(iso_date: str) -> str:
    """Retourne le lundi de la semaine (ISO YYYY-MM-DD) contenant la date fournie."""
    try:
        d = date.fromisoformat(iso_date)
    except Exception as e:
        raise HTTPException(400, f"Date invalide : {e}") from e
    monday = d - timedelta(days=d.weekday())
    return monday.isoformat()


class ScheduleEntryCreate(BaseModel):
    week_start: str            # YYYY-MM-DD (sera normalisé en lundi de la semaine)
    day: int                   # 0=lundi ... 6=dimanche
    team: str                  # "morning" ou "evening"
    section: str               # "cuisine" | "salle" | "entretien" | "jeux"
    salary_id: str
    notes: Optional[str] = ""


@router.post("/schedules")
async def create_entry(
    payload: ScheduleEntryCreate,
    x_user_role: Optional[str] = Header(None),
    x_user_name: Optional[str] = Header(None),
):
    """Crée une entrée. Workflow de validation :
    - Un Admin crée directement en statut 'validated' (visible/officiel).
    - Un Manager (Resp. Op.) crée en statut 'pending' (en attente de validation Admin).
    """
    if payload.section not in SECTIONS:
        raise HTTPException(400, f"Section invalide (attendu : {sorted(SECTIONS)})")
    if payload.team not in TEAMS:
        raise HTTPException(400, f"Équipe invalide (attendu : morning/evening)")
    if not (0 <= payload.day <= 6):
        raise HTTPException(400, "Jour invalide (0-6)")
    ws = _monday_of(payload.week_start)

    # Vérifie que l'employé existe
    emp = await db.salaries.find_one({"id": payload.salary_id})
    if not emp:
        raise HTTPException(404, "Employé introuvable")

    # Anti-doublon (même semaine + même jour + même équipe + même section + même employé)
    existing = await db.schedules.find_one({
        "week_start": ws,
        "day": payload.day,
        "team": payload.team,
        "section": payload.section,
        "salary_id": payload.salary_id,
    })
    if existing:
        return {"success": True, "already_exists": True, "id": existing["id"]}

    now_iso = datetime.now(timezone.utc).isoformat()
    is_admin = (x_user_role or "").lower() == "admin"
    author = x_user_name or ("Admin" if is_admin else "Responsable Op.")
    doc = {
        "id": str(uuid.uuid4()),
        "week_start": ws,
        "day": payload.day,
        "team": payload.team,
        "section": payload.section,
        "salary_id": payload.salary_id,
        "salary_name": emp.get("name") or emp.get("full_name") or "—",
        "role_title": emp.get("role_title") or emp.get("position") or "",
        "notes": (payload.notes or "").strip(),
        # ── Workflow de validation ──────────────────────────────────
        "status": "validated" if is_admin else "pending",
        "created_by": author,
        "created_by_role": (x_user_role or "manager").lower(),
        "created_at": now_iso,
        "updated_at": now_iso,
        "validated_by": author if is_admin else None,
        "validated_at": now_iso if is_admin else None,
    }
    await db.schedules.insert_one(doc)
    return {"success": True, "id": doc["id"], "entry": {k: v for k, v in doc.items() if k != "_id"}}


@router.get("/schedules")
async def list_schedules(week_start: Optional[str] = None):
    """Liste toutes les entrées d'une semaine + la liste des employés disponibles."""
    ws = _monday_of(week_start or date.today().isoformat())
    entries = await db.schedules.find({"week_start": ws}, {"_id": 0}).to_list(500)
    # Employés actifs : liste des candidats à assigner
    emps = await db.salaries.find(
        {"active": True},
        {"_id": 0, "id": 1, "name": 1, "role_title": 1, "position": 1, "matricule": 1, "phone": 1},
    ).sort("name", 1).to_list(500)
    employees = [{
        "id": e.get("id"),
        "name": e.get("name") or "—",
        "role_title": e.get("role_title") or e.get("position") or "",
        "matricule": e.get("matricule") or "",
        "phone": e.get("phone") or "",
    } for e in emps]

    return {
        "week_start": ws,
        "sections": sorted(SECTIONS),
        "teams": {t: {"label": t, "hours": f"{TEAM_HOURS[t][0]} – {TEAM_HOURS[t][1]}"} for t in TEAMS},
        "entries": entries,
        "employees": employees,
        "count": len(entries),
    }


@router.delete("/schedules/{entry_id}")
async def delete_entry(
    entry_id: str,
    x_user_role: Optional[str] = Header(None),
    x_user_name: Optional[str] = Header(None),
):
    """Supprime une entrée. Règles :
    - Admin : peut supprimer n'importe quelle entrée.
    - Manager : peut supprimer uniquement les entrées 'pending' (non-validées).
    """
    doc = await db.schedules.find_one({"id": entry_id}, {"_id": 0})
    if not doc:
        raise HTTPException(404, "Entrée introuvable")
    is_admin = (x_user_role or "").lower() == "admin"
    if not is_admin and doc.get("status") == "validated":
        raise HTTPException(403, "Cette entrée est déjà validée par l'Admin — seul l'Admin peut la supprimer")
    await db.schedules.delete_one({"id": entry_id})
    return {"success": True}


# ══════════════════════════════════════════════════════════════════════
#  Validation — Admin uniquement
# ══════════════════════════════════════════════════════════════════════
@router.post("/schedules/{entry_id}/validate")
async def validate_entry(
    entry_id: str,
    x_user_role: Optional[str] = Header(None),
    x_user_name: Optional[str] = Header(None),
):
    """Valide une entrée en attente. Admin uniquement."""
    if (x_user_role or "").lower() != "admin":
        raise HTTPException(403, "Seul l'Administrateur peut valider une entrée")
    doc = await db.schedules.find_one({"id": entry_id}, {"_id": 0})
    if not doc:
        raise HTTPException(404, "Entrée introuvable")
    now_iso = datetime.now(timezone.utc).isoformat()
    await db.schedules.update_one({"id": entry_id}, {"$set": {
        "status": "validated",
        "validated_by": x_user_name or "Admin",
        "validated_at": now_iso,
        "updated_at": now_iso,
    }})
    return {"success": True, "status": "validated"}


@router.post("/schedules/{entry_id}/unvalidate")
async def unvalidate_entry(
    entry_id: str,
    x_user_role: Optional[str] = Header(None),
):
    """Repasser une entrée validée en 'pending' (Admin uniquement)."""
    if (x_user_role or "").lower() != "admin":
        raise HTTPException(403, "Seul l'Administrateur peut modifier le statut")
    doc = await db.schedules.find_one({"id": entry_id})
    if not doc:
        raise HTTPException(404, "Entrée introuvable")
    await db.schedules.update_one({"id": entry_id}, {"$set": {
        "status": "pending",
        "validated_by": None,
        "validated_at": None,
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }})
    return {"success": True, "status": "pending"}


@router.post("/schedules/validate-week")
async def validate_week(
    week_start: str,
    x_user_role: Optional[str] = Header(None),
    x_user_name: Optional[str] = Header(None),
):
    """Valide TOUTES les entrées 'pending' d'une semaine en un clic (Admin uniquement)."""
    if (x_user_role or "").lower() != "admin":
        raise HTTPException(403, "Seul l'Administrateur peut valider une semaine")
    ws = _monday_of(week_start)
    now_iso = datetime.now(timezone.utc).isoformat()
    res = await db.schedules.update_many(
        {"week_start": ws, "status": "pending"},
        {"$set": {
            "status": "validated",
            "validated_by": x_user_name or "Admin",
            "validated_at": now_iso,
            "updated_at": now_iso,
        }},
    )
    return {"success": True, "validated": res.modified_count}


@router.post("/schedules/copy-previous")
async def copy_previous(week_start: str):
    """Copie toutes les entrées de la semaine précédente vers la semaine courante.

    Utile pour dupliquer le planning d'une semaine sur la suivante sans tout re-saisir.
    Les entrées existantes de la semaine cible sont conservées (pas d'écrasement).
    """
    ws = _monday_of(week_start)
    prev_ws = (date.fromisoformat(ws) - timedelta(days=7)).isoformat()
    prev_entries = await db.schedules.find({"week_start": prev_ws}, {"_id": 0}).to_list(500)
    if not prev_entries:
        return {"success": True, "copied": 0, "message": "Aucune entrée à copier"}

    now_iso = datetime.now(timezone.utc).isoformat()
    copied = 0
    for e in prev_entries:
        # skip si déjà présent dans la semaine cible
        exists = await db.schedules.find_one({
            "week_start": ws,
            "day": e["day"],
            "team": e["team"],
            "section": e["section"],
            "salary_id": e["salary_id"],
        })
        if exists:
            continue
        new_doc = {
            **e,
            "id": str(uuid.uuid4()),
            "week_start": ws,
            "created_at": now_iso,
            "updated_at": now_iso,
        }
        await db.schedules.insert_one(new_doc)
        copied += 1
    return {"success": True, "copied": copied, "from_week": prev_ws}


@router.delete("/schedules/week/{week_start}")
async def clear_week(week_start: str):
    """Vide toutes les entrées d'une semaine (dangereux — utilisé pour repartir de zéro)."""
    ws = _monday_of(week_start)
    res = await db.schedules.delete_many({"week_start": ws})
    return {"success": True, "deleted": res.deleted_count}


@router.get("/schedules/weeks")
async def list_weeks(limit: int = 12):
    """Liste des semaines ayant au moins 1 entrée (pour la navigation historique)."""
    pipeline = [
        {"$group": {"_id": "$week_start", "count": {"$sum": 1}}},
        {"$sort": {"_id": -1}},
        {"$limit": limit},
        {"$project": {"_id": 0, "week_start": "$_id", "count": 1}},
    ]
    weeks = await db.schedules.aggregate(pipeline).to_list(limit)
    return {"weeks": weeks}
