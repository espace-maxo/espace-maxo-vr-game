"""
Discount Authorizations & Log — Feb 2026

L'Admin ouvre une **fenêtre d'autorisation** pour permettre au Resp. Op.
d'appliquer des réductions (taux % ou forfait F CFA) sur les commandes.

Deux modes d'autorisation supportés :
  1. **Durée depuis maintenant** — `duration_minutes` (ex: 120 = 2h)
  2. **Fenêtre horaire absolue** — `valid_from` + `valid_until` (ISO datetime)

Toute réduction appliquée est loggée dans `discount_log` pour audit.
"""
from datetime import datetime, timezone, timedelta
from typing import Optional, List
import uuid

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field
from motor.motor_asyncio import AsyncIOMotorClient
import os

# Le DB est injecté par server.py via set_db() (comme les autres routers)
db = None
def set_db(database):
    global db
    db = database

router = APIRouter(prefix="/discounts", tags=["discounts"])


# ==================== MODELS ====================
class GrantAuthBody(BaseModel):
    granted_by: str
    granted_by_role: str = "admin"
    # Option 1 : durée en minutes depuis maintenant
    duration_minutes: Optional[int] = None
    # Option 2 : fenêtre absolue (peut être combinée avec duration si les deux fournis, on prend le min)
    valid_from: Optional[str] = None
    valid_until: Optional[str] = None
    # Plafonds optionnels de sécurité
    max_percent: Optional[float] = 50.0  # % max autorisé (par défaut 50%)
    max_amount: Optional[float] = None   # F CFA max par réduction (None = illimité)
    # 🆕 Restriction produits — si vide/None : tous les produits sont éligibles.
    # Si liste non vide : seuls ces product_id peuvent recevoir une remise.
    allowed_product_ids: Optional[List[str]] = None
    # 🆕 (Fév 2026) Restriction catégories — si non vide, les items de ces catégories sont éligibles.
    # La règle est un OU logique avec allowed_product_ids.
    allowed_category_ids: Optional[List[str]] = None
    # 🆕 (Fév 2026) Restriction par département Caisse (bar, jeux, salle_jardin, etc.)
    allowed_departments: Optional[List[str]] = None
    notes: Optional[str] = ""


class RevokeBody(BaseModel):
    revoked_by: str
    reason: Optional[str] = ""


# 🆕 (Fév 2026) — Modification d'une autorisation active (élargissement des articles éligibles).
# Tous les champs sont optionnels : seuls les champs fournis sont mis à jour (écrasement silencieux).
class PatchAuthBody(BaseModel):
    updated_by: str
    updated_by_role: str = "admin"
    max_percent: Optional[float] = None
    max_amount: Optional[float] = None
    allowed_product_ids: Optional[List[str]] = None
    allowed_category_ids: Optional[List[str]] = None
    allowed_departments: Optional[List[str]] = None
    notes: Optional[str] = None
    # Extension optionnelle de la fenêtre (minutes ajoutées à valid_until)
    extend_minutes: Optional[int] = None


class LogDiscountBody(BaseModel):
    applied_by: str
    applied_by_role: str  # manager / admin
    scope: str  # "item" | "order"
    order_id: Optional[str] = None  # table_id / facture_id
    item_index: Optional[int] = None
    product_id: Optional[str] = None  # requis pour scope=item si autorisation restreinte
    product_name: Optional[str] = None
    category_id: Optional[str] = None  # 🆕 pour vérifier la restriction catégorie
    department: Optional[str] = None   # 🆕 pour vérifier la restriction département
    discount_type: str  # "percent" | "amount" | "fixed_price"
    discount_value: float
    original_price: float
    final_price: float
    reason: Optional[str] = ""


# ==================== HELPERS ====================
def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


async def _get_active_auth() -> Optional[dict]:
    """Retourne la 1ère autorisation active (non révoquée + dans sa fenêtre)."""
    now = datetime.now(timezone.utc)
    now_iso = now.isoformat()
    auth = await db.discount_authorizations.find_one(
        {
            "revoked_at": None,
            "valid_from": {"$lte": now_iso},
            "valid_until": {"$gte": now_iso},
        },
        {"_id": 0},
    )
    return auth


# ==================== ENDPOINTS ====================
@router.post("/authorizations")
async def grant_authorization(body: GrantAuthBody):
    """Admin — ouvre une fenêtre d'autorisation de réduction pour le Resp. Op."""
    if body.granted_by_role not in ("admin",):
        raise HTTPException(403, "Seul un administrateur peut octroyer une autorisation")

    now = datetime.now(timezone.utc)
    # Détermine la fenêtre
    if body.duration_minutes and body.duration_minutes > 0:
        valid_from = body.valid_from or now.isoformat()
        valid_until_dt = datetime.fromisoformat(valid_from.replace("Z", "+00:00")) + timedelta(minutes=body.duration_minutes)
        valid_until = valid_until_dt.isoformat()
    elif body.valid_from and body.valid_until:
        valid_from = body.valid_from
        valid_until = body.valid_until
    else:
        raise HTTPException(400, "Fournir soit `duration_minutes` soit `valid_from`+`valid_until`")

    # Révoque toute autorisation active existante (pour éviter les cumuls)
    await db.discount_authorizations.update_many(
        {"revoked_at": None, "valid_until": {"$gte": now.isoformat()}},
        {"$set": {"revoked_at": now.isoformat(), "revoked_by": body.granted_by, "revoke_reason": "Remplacée par nouvelle autorisation"}},
    )

    doc = {
        "id": str(uuid.uuid4()),
        "granted_by": body.granted_by,
        "granted_by_role": body.granted_by_role,
        "granted_at": now.isoformat(),
        "valid_from": valid_from,
        "valid_until": valid_until,
        "max_percent": body.max_percent,
        "max_amount": body.max_amount,
        "allowed_product_ids": body.allowed_product_ids or [],
        "allowed_category_ids": body.allowed_category_ids or [],
        "allowed_departments": body.allowed_departments or [],
        "notes": body.notes or "",
        "revoked_at": None,
        "revoked_by": None,
        "revoke_reason": None,
    }
    await db.discount_authorizations.insert_one(doc)
    doc.pop("_id", None)
    return {"success": True, "authorization": doc}


@router.post("/authorizations/{auth_id}/revoke")
async def revoke_authorization(auth_id: str, body: RevokeBody):
    """Admin — révoque immédiatement une autorisation."""
    auth = await db.discount_authorizations.find_one({"id": auth_id}, {"_id": 0})
    if not auth:
        raise HTTPException(404, "Autorisation introuvable")
    if auth.get("revoked_at"):
        return {"success": True, "already_revoked": True}
    await db.discount_authorizations.update_one(
        {"id": auth_id},
        {"$set": {"revoked_at": _now_iso(), "revoked_by": body.revoked_by, "revoke_reason": body.reason or ""}},
    )
    return {"success": True}


@router.patch("/authorizations/{auth_id}")
async def update_authorization(auth_id: str, body: PatchAuthBody):
    """Admin — met à jour silencieusement une autorisation active
    (élargissement des articles, ajustement des plafonds, extension de durée).

    Écrase les champs fournis sans historiser (pas de log).
    """
    if body.updated_by_role not in ("admin",):
        raise HTTPException(403, "Seul un administrateur peut modifier une autorisation")

    auth = await db.discount_authorizations.find_one({"id": auth_id}, {"_id": 0})
    if not auth:
        raise HTTPException(404, "Autorisation introuvable")
    if auth.get("revoked_at"):
        raise HTTPException(400, "Cette autorisation est déjà révoquée")

    updates = {}
    if body.max_percent is not None:
        updates["max_percent"] = body.max_percent
    if body.max_amount is not None:
        updates["max_amount"] = body.max_amount
    if body.allowed_product_ids is not None:
        updates["allowed_product_ids"] = body.allowed_product_ids
    if body.allowed_category_ids is not None:
        updates["allowed_category_ids"] = body.allowed_category_ids
    if body.allowed_departments is not None:
        updates["allowed_departments"] = body.allowed_departments
    if body.notes is not None:
        updates["notes"] = body.notes
    # Extension éventuelle de la fenêtre
    if body.extend_minutes and body.extend_minutes > 0:
        cur_until = datetime.fromisoformat(auth["valid_until"].replace("Z", "+00:00"))
        new_until = cur_until + timedelta(minutes=body.extend_minutes)
        updates["valid_until"] = new_until.isoformat()

    if not updates:
        return {"success": True, "no_changes": True, "authorization": auth}

    updates["last_updated_at"] = _now_iso()
    updates["last_updated_by"] = body.updated_by

    await db.discount_authorizations.update_one({"id": auth_id}, {"$set": updates})
    fresh = await db.discount_authorizations.find_one({"id": auth_id}, {"_id": 0})
    return {"success": True, "authorization": fresh}


@router.get("/authorizations/active")
async def get_active_authorization():
    """Retourne l'autorisation active courante (ou None)."""
    auth = await _get_active_auth()
    if not auth:
        return {"active": False, "authorization": None}
    # Ajoute des champs calculés pour le frontend
    now = datetime.now(timezone.utc)
    valid_until_dt = datetime.fromisoformat(auth["valid_until"].replace("Z", "+00:00"))
    remaining_seconds = max(0, int((valid_until_dt - now).total_seconds()))
    return {
        "active": True,
        "authorization": auth,
        "remaining_seconds": remaining_seconds,
    }


@router.get("/authorizations")
async def list_authorizations(limit: int = 50):
    """Liste des autorisations (historique)."""
    docs = await db.discount_authorizations.find({}, {"_id": 0}).sort("granted_at", -1).to_list(limit)
    return {"authorizations": docs, "count": len(docs)}


@router.post("/log")
async def log_discount(body: LogDiscountBody):
    """Enregistre une réduction appliquée (audit trail)."""
    # Vérifie l'autorisation si non-admin
    if body.applied_by_role != "admin":
        auth = await _get_active_auth()
        if not auth:
            raise HTTPException(403, "Aucune autorisation active — demandez à l'administrateur")
        # Vérifie les plafonds
        max_pct = auth.get("max_percent")
        max_amt = auth.get("max_amount")
        if body.discount_type == "percent" and max_pct is not None and body.discount_value > max_pct:
            raise HTTPException(400, f"Taux maximum autorisé : {max_pct}%")
        if body.discount_type == "amount" and max_amt is not None and body.discount_value > max_amt:
            raise HTTPException(400, f"Forfait maximum autorisé : {max_amt} F")
        # 🆕 (Fév 2026) fixed_price : on vérifie que l'économie ne dépasse pas les plafonds
        if body.discount_type == "fixed_price":
            if body.discount_value < 0:
                raise HTTPException(400, "Prix fixe négatif interdit")
            if body.discount_value >= body.original_price:
                raise HTTPException(400, "Le prix fixe doit être inférieur au prix d'origine")
            saved = body.original_price - body.discount_value
            if max_amt is not None and saved > max_amt:
                raise HTTPException(400, f"Économie ({int(saved)} F) dépasse le forfait max autorisé ({max_amt} F)")
            if max_pct is not None and body.original_price > 0:
                saved_pct = (saved / body.original_price) * 100
                if saved_pct > max_pct:
                    raise HTTPException(400, f"Économie ({saved_pct:.1f}%) dépasse le taux max autorisé ({max_pct}%)")
        # Vérifie la restriction produits/catégories/départements (OU logique)
        allowed_p = auth.get("allowed_product_ids") or []
        allowed_c = auth.get("allowed_category_ids") or []
        allowed_d = auth.get("allowed_departments") or []
        has_restriction = bool(allowed_p) or bool(allowed_c) or bool(allowed_d)
        if has_restriction and body.scope == "item":
            product_ok = bool(body.product_id and body.product_id in allowed_p)
            category_ok = bool(body.category_id and body.category_id in allowed_c)
            department_ok = bool(body.department and body.department in allowed_d)
            if not (product_ok or category_ok or department_ok):
                raise HTTPException(
                    403,
                    "Ce produit ne fait pas partie des articles/catégories/groupes autorisés. "
                    "Contactez l'administrateur pour élargir l'autorisation."
                )
        if has_restriction and body.scope == "order":
            raise HTTPException(
                403,
                "L'autorisation active est restreinte — les remises sur facture entière sont désactivées."
            )
    # Log
    doc = {
        "id": str(uuid.uuid4()),
        "applied_at": _now_iso(),
        "applied_by": body.applied_by,
        "applied_by_role": body.applied_by_role,
        "scope": body.scope,
        "order_id": body.order_id,
        "item_index": body.item_index,
        "product_id": body.product_id,
        "product_name": body.product_name,
        "category_id": body.category_id,
        "department": body.department,
        "discount_type": body.discount_type,
        "discount_value": body.discount_value,
        "original_price": body.original_price,
        "final_price": body.final_price,
        "amount_saved": max(0, body.original_price - body.final_price),
        "reason": body.reason or "",
    }
    await db.discount_log.insert_one(doc)
    doc.pop("_id", None)
    return {"success": True, "log": doc}


@router.get("/log")
async def list_discount_log(limit: int = 200, date_from: Optional[str] = None):
    """Historique des réductions appliquées."""
    q = {}
    if date_from:
        q["applied_at"] = {"$gte": date_from}
    docs = await db.discount_log.find(q, {"_id": 0}).sort("applied_at", -1).to_list(limit)
    # Totaux
    total_saved = sum(d.get("amount_saved", 0) for d in docs)
    return {"log": docs, "count": len(docs), "total_saved": total_saved}
