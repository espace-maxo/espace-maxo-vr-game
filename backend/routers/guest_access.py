"""
Guest Access — Système d'accès invité pour Caisse Pro.

Workflow :
  1. L'Admin crée un ou plusieurs CODES invité (label + actif/inactif).
  2. L'invité tape le code dans LockScreen et choisit son rôle souhaité (coach_jeux ou manager).
  3. Une `guest_access_request` est créée en `pending` côté backend.
  4. L'Admin reçoit une notification rouge clignotante dans son dashboard
     (poll toutes les 5s) avec la liste des demandes.
  5. L'Admin clique Approuver (et confirme/modifie le rôle attribué) ou Refuser.
  6. L'invité (polling sa request_id) bascule en session active jusqu'à
     - la clôture de journée
     - une révocation par l'admin
     - déconnexion manuelle

Collections :
  - guest_codes : { id, code, label, default_role, active, created_by, created_at }
  - guest_access_requests : { id, code_used, label, chosen_role, status,
        approved_role, approved_by, approved_at, revoked_at, revoked_by,
        rejected_at, created_at, expires_at, last_seen_at, device_label }
"""
from datetime import datetime, timezone, timedelta
from typing import Optional
import os
import uuid
import logging

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field
from motor.motor_asyncio import AsyncIOMotorClient

logger = logging.getLogger(__name__)
router = APIRouter(tags=["guest_access"])

db = AsyncIOMotorClient(os.environ.get("MONGO_URL"))[os.environ.get("DB_NAME")]

VALID_ROLES = {"coach_jeux", "manager"}
VALID_DEFAULT_ROLES = {"coach_jeux", "manager", "both"}  # 'both' = l'invité choisit son rôle

# ─────────────────────────── Auth admin ───────────────────────────
# Utilise le même pattern que cuisine.py / jeux.py : query param ?actor_role=admin
# (le LockScreen Caisse Pro identifie l'admin via son PIN, pas via JWT).


def _require_admin_role(actor_role: str):
    if actor_role not in ("admin", "manager"):
        raise HTTPException(403, "Action réservée à l'administrateur")


# ─────────────────────────── Schemas ───────────────────────────
class GuestCodeCreate(BaseModel):
    code: str = Field(..., min_length=3, max_length=12)
    label: str = Field("", max_length=80)
    default_role: Optional[str] = None  # coach_jeux | manager | None (laissé au choix de l'invité)
    active: bool = True
    # 🆕 Durée d'utilisation du code en heures. Si None ou 0, le code expire en fin de journée (comportement historique).
    # Pendant cette durée, le code peut être RÉUTILISÉ plusieurs fois (multi-usage).
    duration_hours: Optional[int] = Field(None, ge=1, le=720)  # max 30 jours


class GuestLoginRequest(BaseModel):
    code: str
    chosen_role: str  # coach_jeux | manager
    device_label: Optional[str] = None  # nom du téléphone/poste de l'invité


class GuestApprove(BaseModel):
    role: str  # rôle final attribué (peut différer du chosen_role)


# ─────────────────────────── Helpers ───────────────────────────
def _end_of_day_iso() -> str:
    """Fin de journée locale Bénin (UTC+1) = 23:59:59 local = 22:59:59 UTC."""
    now_utc = datetime.now(timezone.utc)
    benin_now = now_utc + timedelta(hours=1)
    end_local = benin_now.replace(hour=23, minute=59, second=59, microsecond=0)
    return (end_local - timedelta(hours=1)).isoformat()


def _compute_expires_at(code: dict) -> str:
    """🆕 Retourne l'expiration ISO d'un code invité.

    - Si `duration_hours` est défini et > 0 : created_at + duration_hours.
    - Sinon : fin de journée locale (comportement historique).
    """
    dh = code.get("duration_hours") or 0
    if dh and dh > 0:
        try:
            base = datetime.fromisoformat(code.get("created_at")).replace(tzinfo=None)
            expires = base + timedelta(hours=int(dh))
            return expires.replace(tzinfo=timezone.utc).isoformat()
        except Exception:
            pass
    return _end_of_day_iso()


def _is_code_expired(code: dict) -> bool:
    """🆕 True si le code est expiré (au-delà de sa durée d'utilisation)."""
    dh = code.get("duration_hours") or 0
    if not dh:
        return False  # fin de journée gérée par le workflow existant
    try:
        expires = datetime.fromisoformat(_compute_expires_at(code))
        return datetime.now(timezone.utc) > expires
    except Exception:
        return False


# ─────────────────────────── Public endpoints (LockScreen) ───────────────────────────
@router.post("/guest/login-request")
async def create_login_request(body: GuestLoginRequest):
    """Invité : crée une demande de connexion en attente d'approbation."""
    if body.chosen_role not in VALID_ROLES:
        raise HTTPException(400, "Rôle invalide")
    code = await db.guest_codes.find_one({"code": body.code, "active": True}, {"_id": 0})
    if not code:
        raise HTTPException(403, "Code invité invalide ou déjà utilisé")

    # 🆕 Vérifier l'expiration du code multi-usage
    if _is_code_expired(code):
        # Auto-désactivation à la première tentative post-expiration
        await db.guest_codes.update_one(
            {"id": code["id"]},
            {"$set": {"active": False, "consumed_at": datetime.now(timezone.utc).isoformat(), "consumed_by": "auto_expired"}},
        )
        raise HTTPException(403, "Ce code a expiré et n'est plus utilisable")

    # ── Contrôle de cohérence : si le code est restreint à un rôle, on le vérifie
    default_role = code.get("default_role")
    if default_role and default_role != "both" and body.chosen_role != default_role:
        raise HTTPException(
            403,
            f"Ce code est réservé au rôle {default_role}. Choisis ce rôle pour continuer.",
        )

    now_iso = datetime.now(timezone.utc).isoformat()
    # 🆕 Expiration de la session : min(code expiration, fin de journée) pour un code duré, sinon fin de journée.
    session_expires = _compute_expires_at(code) if (code.get("duration_hours") or 0) > 0 else _end_of_day_iso()

    req_doc = {
        "id": str(uuid.uuid4()),
        "code_used": body.code,
        "code_id": code["id"],
        "label": code.get("label") or "Invité",
        "chosen_role": body.chosen_role,
        "device_label": (body.device_label or "")[:80],
        "status": "pending",
        "approved_role": None,
        "approved_by": None,
        "approved_at": None,
        "revoked_at": None,
        "revoked_by": None,
        "rejected_at": None,
        "rejected_by": None,
        "created_at": now_iso,
        "expires_at": session_expires,
        "last_seen_at": now_iso,
    }
    await db.guest_access_requests.insert_one(dict(req_doc))
    req_doc.pop("_id", None)
    return {"success": True, "request_id": req_doc["id"], "request": req_doc}


@router.get("/guest/request-status/{request_id}")
async def get_request_status(request_id: str):
    """Invité : polling du statut de sa demande."""
    doc = await db.guest_access_requests.find_one({"id": request_id}, {"_id": 0})
    if not doc:
        raise HTTPException(404, "Demande introuvable")
    # Touch last_seen_at pour permettre à l'admin de voir si l'invité est toujours connecté
    await db.guest_access_requests.update_one(
        {"id": request_id},
        {"$set": {"last_seen_at": datetime.now(timezone.utc).isoformat()}},
    )
    # Auto-expire si dépassé
    try:
        if doc.get("status") == "approved" and doc.get("expires_at"):
            exp = datetime.fromisoformat(doc["expires_at"])
            if datetime.now(timezone.utc) > exp.replace(tzinfo=timezone.utc):
                await db.guest_access_requests.update_one(
                    {"id": request_id},
                    {"$set": {"status": "expired"}},
                )
                doc["status"] = "expired"
    except Exception:
        pass
    return doc


@router.post("/guest/logout/{request_id}")
async def guest_logout(request_id: str):
    """Invité : déconnexion manuelle (révoque sa propre session)."""
    doc = await db.guest_access_requests.find_one({"id": request_id}, {"_id": 0})
    if not doc:
        return {"success": True}
    await db.guest_access_requests.update_one(
        {"id": request_id},
        {"$set": {"status": "logged_out", "revoked_at": datetime.now(timezone.utc).isoformat()}},
    )
    return {"success": True}


# ─────────────────────────── Admin endpoints ───────────────────────────
@router.get("/admin/guest-requests")
async def list_guest_requests(actor_role: str = "", status: Optional[str] = None, limit: int = 60):
    """Admin : liste des demandes (pending par défaut pour le badge clignotant)."""
    _require_admin_role(actor_role)
    q = {}
    if status:
        q["status"] = status
    docs = await db.guest_access_requests.find(q, {"_id": 0}).sort("created_at", -1).to_list(min(int(limit), 200))
    return {"total": len(docs), "requests": docs}


@router.get("/admin/guest-requests/pending-count")
async def pending_count(actor_role: str = ""):
    """Admin : compteur pour le badge clignotant."""
    _require_admin_role(actor_role)
    n = await db.guest_access_requests.count_documents({"status": "pending"})
    return {"pending": n}


@router.post("/admin/guest-requests/{req_id}/approve")
async def approve_request(req_id: str, body: GuestApprove, actor_role: str = ""):
    """Admin : approuve une demande en attribuant un rôle final."""
    _require_admin_role(actor_role)
    if body.role not in VALID_ROLES:
        raise HTTPException(400, "Rôle invalide")
    doc = await db.guest_access_requests.find_one({"id": req_id}, {"_id": 0})
    if not doc:
        raise HTTPException(404, "Demande introuvable")
    if doc.get("status") != "pending":
        raise HTTPException(400, f"Demande déjà {doc.get('status')}")
    now_iso = datetime.now(timezone.utc).isoformat()
    # 🆕 Récupère le code pour connaître sa durée d'utilisation
    code_id = doc.get("code_id")
    code = await db.guest_codes.find_one({"id": code_id}, {"_id": 0}) if code_id else None
    is_reusable = bool(code and (code.get("duration_hours") or 0) > 0)
    session_expires = _compute_expires_at(code) if is_reusable else _end_of_day_iso()

    update = {
        "status": "approved",
        "approved_role": body.role,
        "approved_at": now_iso,
        "approved_by": "Admin",
        "expires_at": session_expires,
    }
    await db.guest_access_requests.update_one({"id": req_id}, {"$set": update})
    # 🆕 Code réutilisable : on ne le désactive PAS (le code reste actif jusqu'à expiration temporelle).
    # Code à usage unique (comportement historique) : on désactive après approbation.
    if code_id and not is_reusable:
        await db.guest_codes.update_one(
            {"id": code_id},
            {"$set": {"active": False, "consumed_at": now_iso, "consumed_by": req_id}},
        )
    updated = await db.guest_access_requests.find_one({"id": req_id}, {"_id": 0})
    return {"success": True, "request": updated}


@router.post("/admin/guest-requests/{req_id}/reject")
async def reject_request(req_id: str, actor_role: str = ""):
    """Admin : refuse une demande."""
    _require_admin_role(actor_role)
    doc = await db.guest_access_requests.find_one({"id": req_id}, {"_id": 0})
    if not doc:
        raise HTTPException(404, "Demande introuvable")
    now_iso = datetime.now(timezone.utc).isoformat()
    await db.guest_access_requests.update_one(
        {"id": req_id},
        {"$set": {"status": "rejected", "rejected_at": now_iso, "rejected_by": "Admin"}},
    )
    return {"success": True}


@router.post("/admin/guest-requests/{req_id}/revoke")
async def revoke_request(req_id: str, actor_role: str = ""):
    """Admin : révoque une session approuvée à tout moment."""
    _require_admin_role(actor_role)
    doc = await db.guest_access_requests.find_one({"id": req_id}, {"_id": 0})
    if not doc:
        raise HTTPException(404, "Demande introuvable")
    now_iso = datetime.now(timezone.utc).isoformat()
    await db.guest_access_requests.update_one(
        {"id": req_id},
        {"$set": {"status": "revoked", "revoked_at": now_iso, "revoked_by": "Admin"}},
    )
    return {"success": True}


# ─────── Gestion des codes invité ───────
@router.get("/admin/guest-codes")
async def list_codes(actor_role: str = ""):
    _require_admin_role(actor_role)
    codes = await db.guest_codes.find({}, {"_id": 0}).sort("created_at", -1).to_list(100)
    # 🆕 Enrichit chaque code avec son expiration calculée + son statut (expired/active)
    for c in codes:
        if c.get("duration_hours"):
            c["expires_at"] = _compute_expires_at(c)
            c["is_expired"] = _is_code_expired(c)
        else:
            c["expires_at"] = None
            c["is_expired"] = False
    return {"total": len(codes), "codes": codes}


@router.post("/admin/guest-codes")
async def create_code(body: GuestCodeCreate, actor_role: str = ""):
    _require_admin_role(actor_role)
    if body.default_role and body.default_role not in VALID_DEFAULT_ROLES:
        raise HTTPException(400, "default_role invalide (coach_jeux | manager | both)")
    existing = await db.guest_codes.find_one({"code": body.code})
    if existing:
        raise HTTPException(409, "Ce code existe déjà")
    doc = {
        "id": str(uuid.uuid4()),
        "code": body.code.strip(),
        "label": body.label.strip(),
        "default_role": body.default_role,
        "active": bool(body.active),
        "duration_hours": int(body.duration_hours) if body.duration_hours else None,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "created_by": "Admin",
        "consumed_at": None,
        "consumed_by": None,
    }
    await db.guest_codes.insert_one(dict(doc))
    doc.pop("_id", None)
    return {"success": True, "code": doc}


@router.post("/admin/guest-codes/generate")
async def generate_random_code(body: dict, actor_role: str = ""):
    """Génère un code aléatoire à 6 chiffres et le persiste comme nouveau code invité.

    Body attendu : { label?: str, default_role?: 'coach_jeux'|'manager'|'both', duration_hours?: int }
    """
    _require_admin_role(actor_role)
    import secrets
    default_role = (body or {}).get("default_role") or None
    label = ((body or {}).get("label") or "").strip()[:80]
    duration_hours = (body or {}).get("duration_hours")
    try:
        duration_hours = int(duration_hours) if duration_hours else None
        if duration_hours is not None and (duration_hours < 1 or duration_hours > 720):
            raise ValueError()
    except (ValueError, TypeError):
        raise HTTPException(400, "duration_hours doit être un entier entre 1 et 720 heures (30 jours max)")
    if default_role and default_role not in VALID_DEFAULT_ROLES:
        raise HTTPException(400, "default_role invalide (coach_jeux | manager | both)")
    # Génère un code unique
    for _ in range(8):
        candidate = "".join(secrets.choice("0123456789") for _ in range(6))
        if not await db.guest_codes.find_one({"code": candidate}):
            break
    else:
        raise HTTPException(500, "Impossible de générer un code unique")
    doc = {
        "id": str(uuid.uuid4()),
        "code": candidate,
        "label": label,
        "default_role": default_role,
        "active": True,
        "duration_hours": duration_hours,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "created_by": "Admin",
        "consumed_at": None,
        "consumed_by": None,
    }
    await db.guest_codes.insert_one(dict(doc))
    doc.pop("_id", None)
    return {"success": True, "code": doc}


@router.patch("/admin/guest-codes/{code_id}")
async def toggle_code(code_id: str, body: dict, actor_role: str = ""):
    _require_admin_role(actor_role)
    update = {}
    if "active" in body:
        update["active"] = bool(body["active"])
    if "label" in body:
        update["label"] = str(body["label"])[:80]
    if not update:
        raise HTTPException(400, "Aucune modification fournie")
    r = await db.guest_codes.update_one({"id": code_id}, {"$set": update})
    if r.matched_count == 0:
        raise HTTPException(404, "Code introuvable")
    return {"success": True}


@router.delete("/admin/guest-codes/{code_id}")
async def delete_code(code_id: str, actor_role: str = ""):
    _require_admin_role(actor_role)
    r = await db.guest_codes.delete_one({"id": code_id})
    if r.deleted_count == 0:
        raise HTTPException(404, "Code introuvable")
    return {"success": True}
