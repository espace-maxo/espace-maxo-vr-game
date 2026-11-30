"""
Expenses Router - Gestion des dépenses/achats Caisse Pro.
Endpoints: CRUD + assign-week + bulk ops.
Le PUT status='completed' synchronise avec le module Stock (Entrées + stock_purchases).
"""
from fastapi import APIRouter, HTTPException, Body, Query
from pydantic import BaseModel
from datetime import datetime, timezone
from typing import List, Optional
import uuid
import re
import logging

try:
    from services.sms_service import send_admin_sms_notification
except Exception:  # pragma: no cover
    async def send_admin_sms_notification(_msg: str) -> bool:
        return False

# Cash closure lock helper
try:
    from routers.cash_closures import is_date_closed
except Exception:  # pragma: no cover
    async def is_date_closed(_d):
        return None

router = APIRouter(tags=["expenses"])
db = None
logger = logging.getLogger(__name__)


def set_db(database):
    global db
    db = database


# ==================== PACKAGE CONDITIONING HELPERS ====================

# Matches suffixes like "(Casier de 24 bouteilles)", "(Pack de 6 bouteilles)",
# "(Carton de 12 sachets)", etc. Captures <tag>, <count>, <inner_unit>.
_COND_RE = re.compile(
    r"\s*\((casier|pack|carton|bac|caisse|sac|bidon|pot|plateau|paquet|lot)"
    r"\s+(?:de|of)\s+(\d+)\s+([a-zéèàâêîôûçùïüœ]+)\s*\)\s*",
    re.IGNORECASE,
)


def _expand_conditioning(description: str, quantity: float, unit_price: float, unit: str):
    """Si la description contient un suffixe du type '(Casier de 24 bouteilles)',
    multiplie la quantité par 24 et divise le prix unitaire par 24 pour obtenir
    la quantité et le prix par bouteille. Force aussi l'unité sur le contenu
    (bouteille, sachet, …) si l'unité d'origine n'est pas déjà cohérente.

    Retourne (clean_description, new_quantity, new_unit_price, new_unit, expanded_flag).
    Si rien n'est détecté, retourne les valeurs inchangées et expanded_flag=False.
    """
    if not description:
        return description, quantity, unit_price, unit, False

    m = _COND_RE.search(description)
    if not m:
        return description, quantity, unit_price, unit, False

    try:
        bundle_size = int(m.group(2))
    except (TypeError, ValueError):
        return description, quantity, unit_price, unit, False
    if bundle_size <= 0:
        return description, quantity, unit_price, unit, False

    inner_unit = m.group(3).lower().rstrip("s")  # "bouteilles" -> "bouteille"
    clean_desc = _COND_RE.sub(" ", description).strip()
    # Collapse any double spaces
    clean_desc = re.sub(r"\s+", " ", clean_desc)

    new_qty = (quantity or 0) * bundle_size
    new_price = (unit_price or 0) / bundle_size if unit_price else 0.0
    # Force unit to the inner unit (so stock tracks individual items, not packages)
    new_unit = inner_unit or (unit or "unite")

    return clean_desc, new_qty, new_price, new_unit, True


# ==================== CURRENT-ACCOUNT ALLOCATION HELPERS ====================

async def _allocate_expense_to_account(expense_doc: dict, account_id: str) -> None:
    """Register an 'expense_allocation' repayment on the given current account.

    Idempotent: if a previous allocation exists for this expense on this account, do nothing.
    The allocation has:
      method='expense_allocation', reference='EXP-{expense_id}', amount=expense.amount
    """
    if not account_id or not expense_doc:
        return
    expense_id = expense_doc.get("id")
    if not expense_id:
        return
    # Remove any prior allocations for this expense (across accounts) to avoid duplicates
    await db.current_accounts.update_many(
        {"repayments.reference": f"EXP-{expense_id}"},
        {"$pull": {"repayments": {"reference": f"EXP-{expense_id}"}}},
    )
    repayment = {
        "id": str(uuid.uuid4()),
        "repayment_date": datetime.now(timezone.utc).date().isoformat(),
        "amount": float(expense_doc.get("amount") or 0),
        "method": "expense_allocation",
        "reference": f"EXP-{expense_id}",
        "notes": f"Achat: {(expense_doc.get('description') or '')[:80]}",
        "expense_id": expense_id,
        "auto": False,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.current_accounts.update_one(
        {"id": account_id},
        {"$push": {"repayments": repayment}},
    )


async def _unallocate_expense_from_accounts(expense_id: str) -> None:
    """Remove any 'expense_allocation' repayment linked to this expense, on any account."""
    if not expense_id:
        return
    await db.current_accounts.update_many(
        {"repayments.reference": f"EXP-{expense_id}"},
        {"$pull": {"repayments": {"reference": f"EXP-{expense_id}"}}},
    )


# ==================== MODELS ====================

class ExpenseItem(BaseModel):
    category: str
    description: str
    quantity: float = 1
    unit_price: float
    amount: float
    struck: Optional[bool] = False
    strike_reason: Optional[str] = None
    expense_type: Optional[str] = None  # 'achat' | 'paiement'
    destination: Optional[str] = None  # 'cuisine'|'bar'|'salle'|'jeux_vr'|'jardin'|'administratif'
    # === DRINKS PURCHASE LINK === (added 20/05/2026)
    # Si renseigné, la synchro stock se fait DIRECTEMENT par id (plus de matching nom).
    stock_product_id: Optional[str] = None
    unit: Optional[str] = None  # ex: "bouteille", "casier"
    # === STOCK FLOW FLAG === (added 21/05/2026)
    # Override par item : si None (non spécifié), on suit la valeur globale `to_stock`.
    # Si True/False, override explicite.
    passer_en_stock: Optional[bool] = None


class ExpenseCreate(BaseModel):
    category: str
    description: str
    quantity: Optional[float] = 1
    unit_price: Optional[float] = None
    amount: float
    supplier: Optional[str] = None
    planned_date: Optional[str] = None
    receipt_image: Optional[str] = None
    requested_by: str
    is_group: Optional[bool] = False
    group_id: Optional[str] = None
    items: Optional[List[ExpenseItem]] = None
    assigned_week: Optional[str] = None
    # Funding source — optional link to a current account
    funded_by_account_id: Optional[str] = None
    funded_by_account_name: Optional[str] = None
    funded_affects_ca: Optional[bool] = True  # if True, expense still deducted from daily CA
    # Type & destination (added 29/04/2026)
    expense_type: Optional[str] = "achat"  # 'achat' | 'paiement'
    destination: Optional[str] = None  # 'cuisine' | 'bar' | 'salle' | 'jeux_vr' | 'jardin' | 'administratif'
    # === STOCK FLOW (added 21/05/2026) ===
    # Toggle GLOBAL "Passer en stock" — par défaut False.
    # Si True, tous les items sans override iront en stock à l'approbation/complétion.
    # Les items peuvent overrider via leur champ `passer_en_stock`.
    to_stock: Optional[bool] = False
    # === RÉGULARISATION (added 15/02/2026) ===
    # Le Responsable des Op. peut créer un bon "rétroactif" pour régulariser un
    # oubli ou un ticket retrouvé tardivement. `posting_date` est la date
    # comptable effective (utilisée pour les filtres par mois), tandis que
    # `created_at` conserve la date réelle de saisie (audit).
    is_regularization: Optional[bool] = False
    posting_date: Optional[str] = None  # ISO date "YYYY-MM-DD"
    regularization_reason: Optional[str] = None  # obligatoire si is_regularization=True


class ExpenseUpdate(BaseModel):
    category: Optional[str] = None
    description: Optional[str] = None
    quantity: Optional[float] = None
    unit_price: Optional[float] = None
    amount: Optional[float] = None
    supplier: Optional[str] = None
    planned_date: Optional[str] = None
    receipt_image: Optional[str] = None
    admin_notes: Optional[str] = None
    status: Optional[str] = None
    is_group: Optional[bool] = None
    items: Optional[List[ExpenseItem]] = None
    funded_by_account_id: Optional[str] = None
    funded_by_account_name: Optional[str] = None
    funded_affects_ca: Optional[bool] = None
    is_paid: Optional[bool] = None
    paid_at: Optional[str] = None
    paid_by: Optional[str] = None
    approved_by: Optional[str] = None
    # Admin can re-classify (added 29/04/2026)
    expense_type: Optional[str] = None
    destination: Optional[str] = None
    # Stock flow (added 21/05/2026)
    to_stock: Optional[bool] = None
    # Achats Manager — mode de paiement (24/05/2026)
    # payment_mode ∈ {"fonds_propres", "caisse_restau", None}
    payment_mode: Optional[str] = None
    reimbursed: Optional[bool] = None
    reimbursed_at: Optional[str] = None
    reimbursed_by: Optional[str] = None


# ==================== CRUD ====================

@router.get("/expenses")
async def get_expenses(
    status: Optional[str] = None,
    category: Optional[str] = None,
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
    respect_assigned_week: Optional[bool] = None,
    include_archived: bool = False,
    only_archived: bool = False,
):
    """Get all expenses with optional filters. If respect_assigned_week=true, excludes expenses transferred to another week.

    Par défaut, les expenses archivés (par la fonction "Remise à zéro" Admin) sont exclus.
    Passer include_archived=true pour les voir aussi.
    Passer only_archived=true pour ne voir QUE les archivés (dossier Archives Admin).
    """
    try:
        query = {}
        if only_archived:
            query["archived"] = True
        elif not include_archived:
            query["archived"] = {"$ne": True}
        if status:
            query["status"] = status
        if category:
            query["category"] = category
        if start_date:
            query["created_at"] = {"$gte": start_date}
        if end_date:
            if "created_at" in query:
                query["created_at"]["$lte"] = end_date + "T23:59:59"
            else:
                query["created_at"] = {"$lte": end_date + "T23:59:59"}

        expenses = await db.expenses.find(query, {"_id": 0}).sort("created_at", -1).to_list(500)

        if respect_assigned_week and (start_date or end_date):
            filtered = []
            for exp in expenses:
                aw = exp.get("assigned_week")
                if aw and aw != "" and aw is not None:
                    if start_date and end_date:
                        if aw < start_date or aw > end_date:
                            continue
                    elif start_date:
                        if aw < start_date:
                            continue
                filtered.append(exp)
            expenses = filtered

        return {"expenses": expenses}
    except Exception as e:
        logger.error(f"Error fetching expenses: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/expenses")
async def create_expense(
    expense: ExpenseCreate,
    actor_name: Optional[str] = Query(None),
    actor_role: Optional[str] = Query(None),
):
    """Create a new expense request (by manager) or Direct purchase (by admin, auto-approved)"""
    try:
        # 🆕 (Feb 2026) — Admin bypass : achat direct sans validation préalable.
        # Quand le créateur est admin, la dépense est directement approuvée
        # (elle apparait dans "Validés/Terminés" au lieu de "À traiter").
        is_admin_direct = (actor_role or "").lower() == "admin"
        now_iso = datetime.now(timezone.utc).isoformat()

        expense_doc = {
            "id": str(uuid.uuid4()),
            "category": expense.category,
            "description": expense.description,
            "quantity": expense.quantity or 1,
            "unit_price": expense.unit_price or expense.amount,
            "amount": expense.amount,
            "supplier": expense.supplier,
            "planned_date": expense.planned_date,
            "receipt_image": expense.receipt_image,
            "requested_by": expense.requested_by,
            "is_group": expense.is_group or False,
            "group_id": expense.group_id,
            "items": [item.model_dump() for item in expense.items] if expense.items else None,
            # Achat direct admin : validé ET réglé immédiatement (aucune étape de validation).
            "status": "completed" if is_admin_direct else "pending",
            "admin_notes": "Achat direct — validé immédiatement (admin)" if is_admin_direct else None,
            "approved_by": (actor_name or expense.requested_by) if is_admin_direct else None,
            "approved_at": now_iso if is_admin_direct else None,
            "completed_at": now_iso if is_admin_direct else None,
            "is_paid": True if is_admin_direct else False,
            "paid_at": now_iso if is_admin_direct else None,
            "paid_by": (actor_name or expense.requested_by) if is_admin_direct else None,
            "auto_approved": is_admin_direct or False,
            "assigned_week": expense.assigned_week,
            "funded_by_account_id": expense.funded_by_account_id,
            "funded_by_account_name": expense.funded_by_account_name,
            "funded_affects_ca": bool(expense.funded_affects_ca) if expense.funded_affects_ca is not None else True,
            # Type & destination
            "expense_type": expense.expense_type or "achat",
            "destination": expense.destination,
            # Stock : toute marchandise entre en stock à la validation (toggle hérité)
            "to_stock": True if (expense.expense_type or "achat") != "paiement" else bool(expense.to_stock),
            # === RÉGULARISATION (15/02/2026) ===
            "is_regularization": bool(expense.is_regularization),
            "posting_date": expense.posting_date,
            "regularization_reason": (expense.regularization_reason or "").strip() if expense.is_regularization else None,
            "regularization_target_month": (expense.posting_date or "")[:7] if expense.is_regularization and expense.posting_date else None,
            "created_at": now_iso,
        }

        # Validation métier : régularisation nécessite date + motif
        if expense_doc.get("is_regularization"):
            if not expense_doc.get("posting_date"):
                raise HTTPException(400, "Régularisation : la date comptable (posting_date) est requise.")
            if not expense_doc.get("regularization_reason"):
                raise HTTPException(400, "Régularisation : le motif est obligatoire (Ticket retrouvé, oubli, etc.).")
            # posting_date doit être antérieure à aujourd'hui (sinon ce n'est pas une régularisation)
            try:
                today_iso = datetime.now(timezone.utc).date().isoformat()
                if expense_doc["posting_date"] > today_iso:
                    raise HTTPException(400, "La date de régularisation ne peut pas être postérieure à aujourd'hui.")
            except HTTPException:
                raise
            except Exception:
                pass

        await db.expenses.insert_one(expense_doc)
        expense_doc.pop("_id", None)

        if is_admin_direct and expense_doc.get("expense_type") != "paiement":
            try:
                await sync_expense_to_stock(expense_doc["id"])
            except Exception as _se:
                logger.error(f"Immediate stock sync on admin-direct creation failed: {_se}")
            try:
                from .purchase_price_history import record_expense_completion as _record_pph
                await _record_pph(expense_doc)
            except Exception as _pe:
                logger.warning(f"purchase_price_history hook failed for admin-direct expense: {_pe}")

        # Audit trail (visible by admin only)
        try:
            from routers.invoices import _log_audit as _log_audit_fn
            snapshot_doc = {
                "id": expense_doc["id"],
                "invoice_number": (expense_doc.get("description") or "")[:40],
                "total": expense_doc.get("amount"),
                "items": [],
                "client_name": expense_doc.get("supplier"),
                "validation_status": expense_doc.get("status"),
            }
            await _log_audit_fn(
                "expense", snapshot_doc, "create",
                {"name": actor_name or expense_doc.get("requested_by"), "role": actor_role or "manager"},
                {"amount": {"from": None, "to": expense_doc.get("amount")},
                 "category": {"from": None, "to": expense_doc.get("category")},
                 "supplier": {"from": None, "to": expense_doc.get("supplier")},
                 "expense_type": {"from": None, "to": expense_doc.get("expense_type")}},
            )
        except Exception as _e:
            logger.error(f"expense audit failed: {_e}")

        # If funding source set → allocate on that current account now
        if expense_doc.get("funded_by_account_id"):
            try:
                await _allocate_expense_to_account(expense_doc, expense_doc["funded_by_account_id"])
            except Exception as alloc_err:
                logger.warning(f"Expense allocation failed: {alloc_err}")

        # SMS admin notification (new purchase request)
        try:
            items_lines = []
            for it in expense_doc.get("items") or []:
                q = it.get("quantity") or 1
                desc = (it.get("description") or "").strip()[:40]
                if desc:
                    items_lines.append(f"- {desc} x{q}")
            items_block = "\n".join(items_lines[:6]) or "(demande simple)"
            extra_count = max(0, len(expense_doc.get("items") or []) - 6)
            extra = f"\n+ {extra_count} autre(s)..." if extra_count > 0 else ""

            msg = (
                "[ACHATS] Nouvelle demande Espace Maxo\n"
                f"Categorie: {expense_doc.get('category', '-')}\n"
                f"Demande: {(expense_doc.get('description') or '')[:80]}\n"
                f"Par: {expense_doc.get('requested_by', '-')}\n"
                f"Montant: {(expense_doc.get('amount') or 0):,.0f} F".replace(",", " ")
                + f"\nArticles ({len(expense_doc.get('items') or [])}):\n"
                + f"{items_block}{extra}"
            )
            if expense_doc.get("supplier"):
                msg += f"\nFournisseur: {expense_doc['supplier'][:40]}"
            await send_admin_sms_notification(msg)
        except Exception as notif_err:
            logger.error(f"SMS new expense notification failed: {notif_err}")

        return {"success": True, "expense": expense_doc}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error creating expense: {e}")
        raise HTTPException(status_code=500, detail=str(e))


async def reverse_expense_stock(expense_id: str, reason: str = "Annulation achat Caisse") -> int:
    """Annule l'entrée en stock d'un achat (rejet / suppression) : mouvements de sortie
    compensatoires, mise à jour des quantités, suppression du stock_purchase lié."""
    reversed_count = 0
    now_iso = datetime.now(timezone.utc).isoformat()
    movements = await db.stock_movements.find(
        {"expense_id": expense_id, "movement_type": "entree", "reversed": {"$ne": True}}, {"_id": 0}
    ).to_list(500)
    for mov in movements:
        product = await db.stock_products.find_one({"id": mov.get("product_id")})
        if not product:
            continue
        qty = float(mov.get("quantity") or 0)
        old_qty = float(product.get("quantity") or 0)
        new_qty = max(0.0, old_qty - qty)
        smin = product.get("stock_min", 5)
        new_statut = "rupture" if new_qty <= 0 else ("faible" if new_qty <= smin else "normal")
        await db.stock_movements.insert_one({
            "id": str(uuid.uuid4()),
            "product_id": product["id"],
            "product_name": product.get("name", ""),
            "product_code": product.get("code", ""),
            "movement_type": "sortie",
            "quantity": qty,
            "previous_quantity": old_qty,
            "new_quantity": new_qty,
            "unit": product.get("unit", ""),
            "unit_price": mov.get("unit_price", 0),
            "total_value": qty * float(mov.get("unit_price") or 0),
            "reason": reason,
            "user_name": "Caisse",
            "expense_id": expense_id,
            "reversal_of": mov.get("id"),
            "created_at": now_iso,
        })
        await db.stock_movements.update_one({"id": mov.get("id")}, {"$set": {"reversed": True, "reversed_at": now_iso}})
        await db.stock_products.update_one(
            {"id": product["id"]},
            {"$set": {
                "quantity": new_qty,
                "valeur_stock": new_qty * float(product.get("purchase_price") or 0),
                "statut": new_statut,
                "updated_at": now_iso,
            }},
        )
        reversed_count += 1
    await db.stock_purchases.delete_many({"source": "caisse", "expense_id": expense_id})
    await db.expenses.update_one(
        {"id": expense_id},
        {"$set": {"stock_received": False, "stock_reception_status": "reversed", "stock_reversed_at": now_iso},
         "$unset": {"stock_received_at": "", "stock_reception_at": ""}},
    )
    if reversed_count:
        logger.info(f"Expense {expense_id}: stock reversed ({reversed_count} movements)")
    return reversed_count


async def sync_expense_to_stock(expense_id: str, force_all: bool = True) -> int:
    """Entrée en stock immédiate d'un achat (idempotent). force_all=True : tous les
    items de marchandises entrent en stock, sans tenir compte du toggle « passer en stock »."""
    stock_synced_total = 0
    try:
        # Idempotency guard: skip if this expense was already synced (e.g. on hot-reload replay)
        already_synced = await db.stock_purchases.find_one({
            "source": "caisse",
            "expense_id": expense_id,
        })
        if already_synced:
            logger.info(f"Expense {expense_id} already synced to stock, skipping")
        else:
            updated_expense = await db.expenses.find_one({"id": expense_id})

            # STOCK FLOW GUARD (21/05/2026) :
            # Le toggle GLOBAL `to_stock` ou les overrides par item décident si
            # cet achat doit aller en stock. Si tout est False → on saute la sync.
            global_to_stock = bool(updated_expense.get("to_stock"))

            if updated_expense.get("is_group") and updated_expense.get("items"):
                raw_items = updated_expense["items"]
            else:
                raw_items = [{
                    "description": updated_expense.get("description", ""),
                    "quantity": updated_expense.get("quantity", 1),
                    "unit_price": updated_expense.get("unit_price") or updated_expense.get("amount", 0),
                    "amount": updated_expense.get("amount", 0),
                    "category": updated_expense.get("category", ""),
                    "stock_product_id": updated_expense.get("stock_product_id"),
                }]

            # Garde les items qui doivent passer en stock : override par item
            # sinon valeur du toggle global.
            def _item_to_stock(it):
                if it.get("category") == "paiement" or it.get("expense_type") == "paiement":
                    return False
                if force_all:
                    return True
                v = it.get("passer_en_stock")
                return bool(global_to_stock) if v is None else bool(v)

            expense_items = [it for it in raw_items if _item_to_stock(it)]
            if not expense_items:
                logger.info(f"Expense {expense_id}: aucun item marqué 'passer_en_stock' — sync stock ignorée")

            stock_synced = 0
            purchase_items_for_stock = []
            now_iso = datetime.now(timezone.utc).isoformat()

            for exp_item in expense_items:
                # Skip lines marked as struck (rejected during admin validation)
                if exp_item.get("struck"):
                    continue
                item_desc = exp_item.get("description", "").strip()
                item_qty = exp_item.get("quantity", 1) or 1
                item_price = exp_item.get("unit_price", 0) or 0
                item_unit_hint = exp_item.get("unit") or ""

                if not item_desc and not exp_item.get("stock_product_id"):
                    continue

                # === FAST-PATH : item lié à un produit Stock (Achat Boissons) ===
                # Si stock_product_id est fourni, on saute le matching nom et on
                # utilise directement l'id du produit (fiabilité 100%).
                stock_product = None
                if exp_item.get("stock_product_id"):
                    stock_product = await db.stock_products.find_one({
                        "id": exp_item["stock_product_id"],
                        "is_active": True,
                    })

                if not stock_product:
                    # Expand package conditioning: "(Casier de 24 bouteilles)" → qty × 24
                    item_desc, item_qty, item_price, item_unit_hint, was_expanded = _expand_conditioning(
                        item_desc, item_qty, item_price, item_unit_hint
                    )
                    if was_expanded:
                        logger.info(
                            f"Conditioning expanded: '{exp_item.get('description')}' "
                            f"→ '{item_desc}' qty={item_qty} pu={item_price} unit={item_unit_hint}"
                        )

                    escaped = re.escape(item_desc)
                    stock_product = await db.stock_products.find_one({
                        "name": {"$regex": f"^{escaped}$", "$options": "i"},
                        "is_active": True,
                    })
                    if not stock_product:
                        stock_product = await db.stock_products.find_one({
                            "name": {"$regex": f"^{escaped}", "$options": "i"},
                            "is_active": True,
                        })
                    if not stock_product:
                        _loose = await db.stock_products.find(
                            {"name": {"$regex": escaped, "$options": "i"}, "is_active": True}
                        ).to_list(3)
                        stock_product = _loose[0] if len(_loose) == 1 else None

                if stock_product:
                    # Produit déjà portionné : l'achat (kg, carton…) est converti en portions
                    # avec le facteur mémorisé ; la confirmation réelle se fait dans « Arrivages ».
                    _purchase_meta = {}
                    if (stock_product.get("unit") or "") == "portion":
                        _ov = await db.portion_product_overrides.find_one({"stock_product_id": stock_product["id"]}, {"_id": 0})
                        _ppu = float((_ov or {}).get("portions_per_unit") or 0)
                        if _ppu > 1 and not (_ov or {}).get("is_liquid"):
                            _purchase_meta = {
                                "purchase_qty": item_qty,
                                "purchase_unit": item_unit_hint or (_ov or {}).get("purchase_unit") or stock_product.get("purchase_unit", ""),
                                "purchase_unit_price": item_price,
                                "portions_per_unit": _ppu,
                            }
                            item_qty = item_qty * _ppu
                            item_price = item_price / _ppu if item_price else 0
                    old_qty = stock_product.get("quantity", 0)
                    new_qty = old_qty + item_qty
                    new_price = item_price if item_price > 0 else stock_product.get("purchase_price", 0)
                    new_valeur = new_qty * new_price
                    smin = stock_product.get("stock_min", 5)
                    new_statut = "rupture" if new_qty <= 0 else ("faible" if new_qty <= smin else "normal")

                    stock_mov = {
                        "id": str(uuid.uuid4()),
                        "product_id": stock_product["id"],
                        "product_name": stock_product["name"],
                        "product_code": stock_product.get("code", ""),
                        "movement_type": "entree",
                        "quantity": item_qty,
                        "previous_quantity": old_qty,
                        "new_quantity": new_qty,
                        "unit": stock_product.get("unit", ""),
                        "unit_price": new_price,
                        "total_value": item_qty * new_price,
                        "reason": f"Achat Caisse - {updated_expense.get('supplier', 'N/A')}",
                        "user_name": updated_expense.get("requested_by", "Caisse"),
                        "expense_id": expense_id,
                        "created_at": now_iso,
                        **_purchase_meta,
                    }
                    await db.stock_movements.insert_one(stock_mov)

                    await db.stock_products.update_one(
                        {"id": stock_product["id"]},
                        {"$set": {
                            "quantity": new_qty,
                            "purchase_price": new_price,
                            "valeur_stock": new_valeur,
                            "statut": new_statut,
                            "updated_at": now_iso,
                        }}
                    )
                    purchase_items_for_stock.append({
                        "product_id": stock_product["id"],
                        "product_name": stock_product["name"],
                        "quantity": item_qty,
                        "unit_price": new_price,
                        "unit": stock_product.get("unit", ""),
                    })
                    stock_synced += 1
                    logger.info(f"Stock entree: {stock_product['name']} {old_qty} -> {new_qty} (expense {expense_id})")

                    # 🆕 Enqueue portionnement si le produit est en mode 'queue'
                    try:
                        from routers.stock import enqueue_portionnement
                        await enqueue_portionnement(
                            product_id=stock_product["id"],
                            product_name=stock_product["name"],
                            product_code=stock_product.get("code", ""),
                            purchase_qty=item_qty,
                            purchase_unit=stock_product.get("unit", ""),
                            portions_per_unit=0,
                            expense_id=expense_id,
                            movement_id=stock_mov["id"],
                            supplier=updated_expense.get("supplier"),
                        )
                    except Exception as _pe:
                        logger.warning(f"enqueue_portionnement failed: {_pe}")
                else:
                    # Auto-create stock product (from 24/04/2026 onwards per user request)
                    # Ensure "Non classé" category exists
                    nonclass_cat = await db.stock_categories.find_one({
                        "name": {"$regex": "^Non classé$", "$options": "i"}
                    })
                    if not nonclass_cat:
                        nonclass_cat = {
                            "id": str(uuid.uuid4()),
                            "name": "Non classé",
                            "description": "Catégorie par défaut pour les produits auto-créés depuis la Caisse",
                            "color": "#64748b",
                            "icon": "Package",
                            "subcategories": [],
                            "created_at": now_iso,
                        }
                        await db.stock_categories.insert_one(nonclass_cat)
                        logger.info("Auto-created stock category 'Non classé' for Caisse sync")

                    exp_unit = item_unit_hint or exp_item.get("unit") or "unite"
                    new_product = {
                        "id": str(uuid.uuid4()),
                        "code": f"AUTO-{str(uuid.uuid4())[:6].upper()}",
                        "name": item_desc,
                        "category_id": nonclass_cat["id"],
                        "subcategory": "",
                        "unit": exp_unit,
                        "quantity": item_qty,
                        "stock_min": 5,
                        "stock_max": max(100, item_qty * 4),
                        "purchase_price": item_price,
                        "valeur_stock": item_qty * item_price,
                        "supplier_id": "",
                        "storage_location": "",
                        "is_active": True,
                        "photo_url": "",
                        "date_achat": datetime.now(timezone.utc).strftime("%Y-%m-%d"),
                        "date_peremption": "",
                        "observation": f"Auto-créé depuis Achat Caisse ({updated_expense.get('supplier', 'N/A')})",
                        "statut": "rupture" if item_qty <= 0 else ("faible" if item_qty <= 5 else "normal"),
                        "auto_created_from_expense": expense_id,
                        "created_at": now_iso,
                        "updated_at": now_iso,
                    }
                    await db.stock_products.insert_one(new_product)
                    logger.info(f"Auto-created stock product '{item_desc}' (qty={item_qty}, price={item_price}) from expense {expense_id}")

                    # Movement linked to the new product
                    linked_mov = {
                        "id": str(uuid.uuid4()),
                        "product_id": new_product["id"],
                        "product_name": new_product["name"],
                        "product_code": new_product["code"],
                        "movement_type": "entree",
                        "quantity": item_qty,
                        "previous_quantity": 0,
                        "new_quantity": item_qty,
                        "unit": exp_unit,
                        "unit_price": item_price,
                        "total_value": item_qty * item_price,
                        "reason": f"Achat Caisse (produit auto-créé) - {updated_expense.get('supplier', 'N/A')}",
                        "user_name": updated_expense.get("requested_by", "Caisse"),
                        "expense_id": expense_id,
                        "created_at": now_iso,
                    }
                    await db.stock_movements.insert_one(linked_mov)
                    purchase_items_for_stock.append({
                        "product_id": new_product["id"],
                        "product_name": new_product["name"],
                        "quantity": item_qty,
                        "unit_price": item_price,
                        "unit": exp_unit,
                    })
                    stock_synced += 1

            # Si rien n'a été synchronisé (aucun item to_stock), on saute la
            # création du stock_purchase ET on ne marque pas la réception.
            if stock_synced == 0:
                logger.info(f"Expense {expense_id}: 0 items à passer en stock → aucun stock_purchase créé")
            else:
                total_amount = sum(i.get("quantity", 0) * i.get("unit_price", 0) for i in purchase_items_for_stock)
                stock_purchase = {
                    "id": str(uuid.uuid4()),
                    "supplier_id": "",
                    "supplier_name": updated_expense.get("supplier", "") or updated_expense.get("description", "Caisse"),
                    "purchase_date": datetime.now(timezone.utc).strftime("%Y-%m-%d"),
                    "items": purchase_items_for_stock,
                    "total_amount": total_amount,
                    "notes": f"Achat depuis la Caisse - {updated_expense.get('description', '')}",
                    "user_name": updated_expense.get("requested_by", "Caisse"),
                    "status": "validated",
                    "source": "caisse",
                    "expense_id": expense_id,
                    "created_at": now_iso,
                }
                await db.stock_purchases.insert_one(stock_purchase)
                stock_purchase.pop("_id", None)

                logger.info(f"Expense {expense_id} synced to stock: {stock_synced} products matched")
                stock_synced_total = stock_synced
                # Marque la réception comme validée (passage attendu → reçu)
                try:
                    await db.expenses.update_one(
                        {"id": expense_id},
                        {"$set": {
                            "stock_reception_status": "received",
                            "stock_reception_at": now_iso,
                        }},
                    )
                except Exception as _e:
                    logger.warning(f"Stock reception=received flag failed: {_e}")
    except Exception as stock_err:
        logger.error(f"Error syncing expense to stock: {stock_err}")
    return stock_synced_total


@router.put("/expenses/{expense_id}")
async def update_expense(expense_id: str, update: ExpenseUpdate):
    """Update an expense (admin can modify and request revision)"""
    try:
        expense = await db.expenses.find_one({"id": expense_id})
        if not expense:
            raise HTTPException(status_code=404, detail="Expense not found")

        # Cash closure lock : block edits if the expense's effective day is closed.
        # We protect modification of completed expenses on closed days; pending edits remain free.
        ref_date = (expense.get("completed_at") or expense.get("created_at") or "")[:10]
        closure = await is_date_closed(ref_date) if ref_date else None
        if closure and expense.get("status") == "completed":
            raise HTTPException(
                status_code=423,
                detail=f"Caisse clôturée pour le {ref_date}. Rouvrez le Z avant de modifier cette dépense."
            )

        was_completed_before = expense.get("status") == "completed"

        update_data = {}
        for k, v in update.model_dump().items():
            if v is not None:
                if k == "items" and v:
                    update_data[k] = [item if isinstance(item, dict) else item.model_dump() for item in v]
                else:
                    update_data[k] = v

        if update.status == "admin_review":
            # First validation by admin: snapshot the manager's original list (only once),
            # so the manager can keep seeing the original list in read-only.
            if not expense.get("original_items") and expense.get("is_group") and expense.get("items"):
                update_data["original_items"] = expense.get("items")
                update_data["original_amount"] = expense.get("amount")
            update_data["admin_review_at"] = datetime.now(timezone.utc).isoformat()
            # Recompute "working" amount excluding struck items, so admin sees the running total.
            try:
                items_for_total = update_data.get("items") or expense.get("items") or []
                if items_for_total:
                    kept_total = sum(
                        float(it.get("amount") or 0)
                        for it in items_for_total
                        if not it.get("struck")
                    )
                    if kept_total > 0:
                        update_data["amount"] = kept_total
            except Exception as recalc_err:
                logger.warning(f"Admin-review amount recompute failed: {recalc_err}")
        elif update.status == "approved":
            update_data["approved_at"] = datetime.now(timezone.utc).isoformat()
            # If grouped expense with items, recompute amount excluding struck items.
            # This guarantees the approved total matches what will actually be purchased.
            try:
                items_for_total = update_data.get("items")
                if items_for_total is None and expense.get("is_group"):
                    items_for_total = expense.get("items") or []
                if items_for_total:
                    kept_total = sum(
                        float(it.get("amount") or 0)
                        for it in items_for_total
                        if not it.get("struck")
                    )
                    if kept_total > 0:
                        update_data["amount"] = kept_total
            except Exception as recalc_err:
                logger.warning(f"Approval amount recompute failed: {recalc_err}")

            # === SUIVI COURSES (auto-import dans shopping_list_items) ===
            # Lors de l'approbation par l'admin, on crée automatiquement les
            # entrées dans la liste de courses (Restaurant) pour que la
            # Responsable Op. & Log puisse cocher au fur et à mesure des achats.
            try:
                _src = update_data.get("items") if update_data.get("items") is not None else expense.get("items") or []
                _items_for_courses = []
                for idx, it in enumerate(_src):
                    if it.get("struck"):
                        continue
                    if it.get("category") == "paiement" or it.get("expense_type") == "paiement":
                        continue
                    _items_for_courses.append((idx, it))
                if not _items_for_courses and not expense.get("is_group"):
                    # Legacy single-item expense
                    _items_for_courses = [(0, {
                        "description": expense.get("description") or "",
                        "quantity": expense.get("quantity") or 1,
                        "unit_price": expense.get("unit_price") or expense.get("amount") or 0,
                        "category": expense.get("category", ""),
                    })]
                # Skip already-imported (idempotent)
                _existing = []
                async for e in db.shopping_list_items.find(
                    {"expense_id": expense_id}, {"_id": 0, "expense_item_index": 1}
                ):
                    _existing.append(e.get("expense_item_index"))
                existing_idx_set = set(_existing)
                now_iso = datetime.now(timezone.utc).isoformat()
                docs = []
                for idx, it in _items_for_courses:
                    if idx in existing_idx_set:
                        continue
                    qty = float(it.get("quantity") or 1)
                    unit = float(it.get("unit_price") or 0)
                    docs.append({
                        "id": str(uuid.uuid4()),
                        "name": (it.get("description") or "").strip() or "Article",
                        "quantity": qty,
                        "unit": "",
                        "estimated_unit_price": unit,
                        "estimated_total": qty * unit,
                        "scope": "restaurant",
                        "reservation_id": None,
                        "reservation_label": None,
                        "expense_id": expense_id,
                        "expense_item_index": idx,
                        "category": (it.get("category") or "").strip(),
                        "notes": "",
                        "status": "pending",
                        "done_by": None,
                        "done_at": None,
                        "real_unit_price": None,
                        "real_supplier": "",
                        "real_total": None,
                        "created_at": now_iso,
                        "created_by": (update_data.get("approved_by") or expense.get("approved_by") or "admin"),
                    })
                if docs:
                    await db.shopping_list_items.insert_many(docs)
                    logger.info(f"Auto-imported {len(docs)} items into shopping_list for expense {expense_id}")
            except Exception as _e:
                logger.warning(f"shopping_list auto-import failed for expense {expense_id}: {_e}")

            # === STOCK FLOW : marquer "réception attendue" si au moins 1 item va en stock ===
            try:
                is_paiement = (update_data.get("expense_type") or expense.get("expense_type")) == "paiement"
                if not is_paiement:
                    global_to_stock = bool(update_data.get("to_stock", expense.get("to_stock", False)))
                    items_check = update_data.get("items") or expense.get("items") or [{
                        "passer_en_stock": None,
                        "struck": False,
                    }]
                    def _need_stock(it):
                        if it.get("struck"):
                            return False
                        v = it.get("passer_en_stock")
                        return bool(global_to_stock) if v is None else bool(v)
                    if any(_need_stock(it) for it in items_check):
                        update_data["stock_reception_status"] = "expected"
                        update_data["stock_reception_expected_at"] = datetime.now(timezone.utc).isoformat()
            except Exception as _e:
                logger.warning(f"Stock reception flag failed: {_e}")
        elif update.status == "completed":
            update_data["completed_at"] = datetime.now(timezone.utc).isoformat()

        update_data["updated_at"] = datetime.now(timezone.utc).isoformat()

        await db.expenses.update_one({"id": expense_id}, {"$set": update_data})

        # === Handle funding-source (current-account) allocation ===
        try:
            old_account = expense.get("funded_by_account_id")
            # Did the client request a change? Note: None in update means no-op; empty string means clear.
            new_account = update_data.get("funded_by_account_id", old_account)
            # Amount might have changed as well
            if new_account != old_account or "amount" in update_data:
                # Always unallocate first (idempotent)
                await _unallocate_expense_from_accounts(expense_id)
                if new_account:
                    refreshed = await db.expenses.find_one({"id": expense_id}, {"_id": 0})
                    if refreshed:
                        await _allocate_expense_to_account(refreshed, new_account)
        except Exception as alloc_err:
            logger.warning(f"Expense funding-alloc sync failed: {alloc_err}")

        # === SYNC WITH STOCK MODULE (Achats Caisse → Entrées Stock) ===
        # Skip stock sync for "paiement" expenses (charges/services without inventory impact).
        is_paiement = (update_data.get("expense_type") or expense.get("expense_type")) == "paiement"
        # Rejet / annulation d'un achat déjà validé → annulation de l'entrée en stock.
        if update.status in ("rejected", "cancelled", "annule") and expense.get("status") in ("approved", "completed") and not is_paiement:
            try:
                await reverse_expense_stock(expense_id, reason=f"Achat {update.status} — annulation entrée stock")
            except Exception as _re:
                logger.error(f"Stock reversal on {update.status} failed for {expense_id}: {_re}")
        # Entrée en stock immédiate dès la validation admin (toutes marchandises).
        if update.status == "approved" and expense.get("status") != "approved" and not is_paiement:
            try:
                await db.expenses.update_one({"id": expense_id}, {"$set": {"to_stock": True}})
                await sync_expense_to_stock(expense_id)
            except Exception as _se:
                logger.error(f"Immediate stock sync on approval failed for {expense_id}: {_se}")
        if update.status == "completed" and not was_completed_before and not is_paiement:
            # === RÉPERTOIRE DES PRIX D'ACHAT (22/05/2026) ===
            # Alimente automatiquement purchase_price_history avec une entrée par item.
            try:
                from .purchase_price_history import record_expense_completion as _record_pph
                refreshed = await db.expenses.find_one({"id": expense_id}, {"_id": 0})
                if refreshed:
                    await _record_pph(refreshed)
            except Exception as _e:
                logger.warning(f"purchase_price_history hook failed for expense {expense_id}: {_e}")
            await sync_expense_to_stock(expense_id)

        updated = await db.expenses.find_one({"id": expense_id}, {"_id": 0})
        return {"success": True, "expense": updated}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error updating expense: {e}")
        raise HTTPException(status_code=500, detail=str(e))


class ExpenseLineEdit(BaseModel):
    category: Optional[str] = None
    description: str
    quantity: Optional[float] = 1
    unit_price: Optional[float] = 0
    unit: Optional[str] = None
    stock_product_id: Optional[str] = None
    struck: Optional[bool] = False
    strike_reason: Optional[str] = None
    strike_note: Optional[str] = None


class ExpenseItemsEdit(BaseModel):
    items: List[ExpenseLineEdit]
    edited_by: Optional[str] = None
    reason: Optional[str] = None


@router.put("/expenses/{expense_id}/items")
async def edit_expense_items(expense_id: str, body: ExpenseItemsEdit):
    """Modification ligne par ligne d'un achat déjà validé (admin). Recalcule le
    montant, trace l'historique et resynchronise l'entrée en stock."""
    expense = await db.expenses.find_one({"id": expense_id}, {"_id": 0})
    if not expense:
        raise HTTPException(status_code=404, detail="Achat introuvable")
    if expense.get("status") not in ("approved", "completed"):
        raise HTTPException(status_code=400, detail="Seuls les achats validés peuvent être modifiés ligne par ligne")
    ref_date = (expense.get("completed_at") or expense.get("created_at") or "")[:10]
    if ref_date and expense.get("status") == "completed" and await is_date_closed(ref_date):
        raise HTTPException(status_code=423, detail=f"Caisse clôturée pour le {ref_date}. Rouvrez le Z avant de modifier cet achat.")

    default_cat = expense.get("category") or "autres"
    items = []
    for line in body.items:
        desc = (line.description or "").strip()
        if not desc:
            continue
        qty = float(line.quantity if line.quantity is not None else 1) or 1
        pu = float(line.unit_price or 0)
        item = {
            "category": (line.category or default_cat).strip() or default_cat,
            "description": desc,
            "quantity": qty,
            "unit_price": pu,
            "amount": round(qty * pu, 2),
            "struck": bool(line.struck),
            "strike_reason": line.strike_reason,
            "strike_note": line.strike_note,
            "unit": line.unit,
            "stock_product_id": line.stock_product_id,
            "expense_type": expense.get("expense_type") or "achat",
        }
        items.append(item)
    if not items:
        raise HTTPException(status_code=400, detail="Au moins une ligne est requise")

    now_iso = datetime.now(timezone.utc).isoformat()
    new_amount = round(sum(it["amount"] for it in items if not it["struck"]), 2)
    before_items = expense.get("items") if expense.get("is_group") else [{
        "category": expense.get("category", ""),
        "description": expense.get("description", ""),
        "quantity": expense.get("quantity") or 1,
        "unit_price": expense.get("unit_price") or expense.get("amount") or 0,
        "amount": expense.get("amount") or 0,
    }]

    update_data = {
        "items": items,
        "amount": new_amount,
        "updated_at": now_iso,
        "items_edited_at": now_iso,
        "items_edited_by": body.edited_by or "Administrateur",
    }
    if expense.get("is_group") or len(items) > 1:
        update_data["is_group"] = True
    else:
        only = items[0]
        update_data.update({
            "description": only["description"],
            "quantity": only["quantity"],
            "unit_price": only["unit_price"],
        })
    if not expense.get("original_items"):
        update_data["original_items"] = before_items
        update_data["original_amount"] = expense.get("amount")

    history_entry = {
        "at": now_iso,
        "by": body.edited_by or "Administrateur",
        "reason": (body.reason or "").strip() or None,
        "before_amount": expense.get("amount"),
        "after_amount": new_amount,
        "before_items": before_items,
    }
    await db.expenses.update_one(
        {"id": expense_id},
        {"$set": update_data, "$push": {"items_edit_history": {"$each": [history_entry], "$slice": -20}}},
    )

    if expense.get("funded_by_account_id"):
        try:
            await _unallocate_expense_from_accounts(expense_id)
            refreshed = await db.expenses.find_one({"id": expense_id}, {"_id": 0})
            await _allocate_expense_to_account(refreshed, expense["funded_by_account_id"])
        except Exception as alloc_err:
            logger.warning(f"Funding re-alloc after items edit failed: {alloc_err}")

    stock_synced = 0
    if (expense.get("expense_type") or "achat") != "paiement":
        try:
            await reverse_expense_stock(expense_id, reason="Correction lignes achat — annulation entrée initiale")
            await db.stock_portionnement_queue.delete_many({"expense_id": expense_id, "status": "awaiting"})
            await db.expenses.update_one({"id": expense_id}, {"$set": {"to_stock": True}})
            stock_synced = await sync_expense_to_stock(expense_id)
        except Exception as _se:
            logger.error(f"Stock resync after items edit failed for {expense_id}: {_se}")

    updated = await db.expenses.find_one({"id": expense_id}, {"_id": 0})
    return {"success": True, "expense": updated, "stock_synced": stock_synced}


@router.delete("/expenses/{expense_id}")
async def delete_expense(expense_id: str):
    """Delete an expense"""
    try:
        # Cash closure lock for completed expenses
        existing = await db.expenses.find_one({"id": expense_id})
        if existing and existing.get("status") == "completed":
            ref_date = (existing.get("completed_at") or existing.get("created_at") or "")[:10]
            closure = await is_date_closed(ref_date) if ref_date else None
            if closure:
                raise HTTPException(
                    status_code=423,
                    detail=f"Caisse clôturée pour le {ref_date}. Rouvrez le Z avant de supprimer cette dépense."
                )

        # Unallocate from current account first (if any)
        try:
            await _unallocate_expense_from_accounts(expense_id)
        except Exception as alloc_err:
            logger.warning(f"Expense unalloc on delete failed: {alloc_err}")
        if existing and existing.get("expense_type") != "paiement":
            try:
                await reverse_expense_stock(expense_id, reason="Achat supprimé — annulation entrée stock")
            except Exception as _re:
                logger.warning(f"Stock reversal on delete failed for {expense_id}: {_re}")
        result = await db.expenses.delete_one({"id": expense_id})
        if result.deleted_count == 0:
            raise HTTPException(status_code=404, detail="Expense not found")
        return {"success": True}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error deleting expense: {e}")
        raise HTTPException(status_code=500, detail=str(e))


# ==================== ASSIGN WEEK ====================

@router.put("/expenses/{expense_id}/assign-week")
async def assign_expense_to_week(expense_id: str, week_start: str = Body(..., embed=True)):
    """Assign an expense to a specific week (week_start = Monday's YYYY-MM-DD)"""
    try:
        expense = await db.expenses.find_one({"id": expense_id})
        if not expense:
            raise HTTPException(status_code=404, detail="Expense not found")

        await db.expenses.update_one({"id": expense_id}, {"$set": {"assigned_week": week_start}})

        updated = await db.expenses.find_one({"id": expense_id}, {"_id": 0})
        return {"success": True, "expense": updated}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error assigning expense to week: {e}")
        raise HTTPException(status_code=500, detail=str(e))


# ==================== ARCHIVAGE PAR MOIS (Fév 2026) ====================
# Permet d'isoler les montants du mois en cours en archivant automatiquement
# les achats des mois terminés. Réutilise le flag `archived` existant + ajoute
# `archive_reason` pour distinguer :
#   - "month_end"     : archivage périodique (mois terminé)
#   - "manual_reset"  : "Remise à zéro" Admin (voir routers/maintenance.py)
#   - "manual"        : archivage individuel par l'utilisateur


class ArchiveToggleBody(BaseModel):
    archived: bool = True
    reason: Optional[str] = "manual"  # "manual" | "month_end"
    actor_name: Optional[str] = None
    actor_role: Optional[str] = None


@router.patch("/expenses/{expense_id}/archive")
async def toggle_expense_archive(expense_id: str, body: ArchiveToggleBody):
    """Toggle l'archivage d'un achat individuel.

    - archived=true  → marque comme archivé (avec `archive_reason`, `archived_at`, `archived_by`)
    - archived=false → désarchive (retire les 3 champs)

    Réservé aux administrateurs pour le désarchivage (règle métier 3-a).
    """
    exp = await db.expenses.find_one({"id": expense_id}, {"_id": 0})
    if not exp:
        raise HTTPException(404, "Achat introuvable")

    if body.archived is False and (body.actor_role or "").lower() != "admin":
        raise HTTPException(403, "Seul l'administrateur peut désarchiver un achat")

    now_iso = datetime.now(timezone.utc).isoformat()
    if body.archived:
        await db.expenses.update_one(
            {"id": expense_id},
            {"$set": {
                "archived": True,
                "archive_reason": body.reason or "manual",
                "archived_at": now_iso,
                "archived_by": body.actor_name or "Utilisateur",
            }},
        )
    else:
        await db.expenses.update_one(
            {"id": expense_id},
            {"$unset": {"archived": "", "archive_reason": "",
                        "archived_at": "", "archived_by": ""}},
        )
    updated = await db.expenses.find_one({"id": expense_id}, {"_id": 0})
    return {"success": True, "expense": updated}


class ArchivePastMonthsBody(BaseModel):
    actor_name: Optional[str] = None
    actor_role: Optional[str] = None
    # Optional cutoff (YYYY-MM). Défaut : 1er jour du mois courant (tout ce qui
    # est strictement antérieur sera archivé).
    cutoff_month: Optional[str] = None


@router.post("/expenses/archive-past-months")
async def archive_past_months(body: Optional[ArchivePastMonthsBody] = None):
    """Archive automatiquement tous les achats des mois TERMINÉS.

    Règle : `created_at` (ou `completed_at` s'il existe) < 1er du mois courant.
    Non destructif : les archives restent consultables dans le dossier Archives.
    Idempotent : n'archive pas ce qui l'est déjà (`archived=true`).

    Cette route peut être appelée automatiquement à l'ouverture de l'onglet Achats,
    sans mot de passe, car la logique est réversible et informative.
    """
    body = body or ArchivePastMonthsBody()
    now = datetime.now(timezone.utc)
    if body.cutoff_month and re.match(r"^\d{4}-\d{2}$", body.cutoff_month):
        cutoff = body.cutoff_month + "-01"
    else:
        cutoff = f"{now.year:04d}-{now.month:02d}-01"

    now_iso = now.isoformat()
    by = body.actor_name or "Système (auto)"

    # On archive tout ce qui est daté d'un mois strictement antérieur au mois courant.
    # Utilise `posting_date` s'il existe (bons régularisés) sinon `created_at`.
    # Les régularisations sont EXCLUES de l'auto-archivage (règle métier :
    # décision manuelle de l'admin — cf. Iter 141).
    query = {
        "archived": {"$ne": True},
        "is_regularization": {"$ne": True},
        "$expr": {
            "$lt": [
                {"$ifNull": ["$posting_date", "$created_at"]},
                cutoff,
            ]
        },
    }
    total_before = await db.expenses.count_documents(query)
    if total_before == 0:
        return {"success": True, "archived_count": 0, "cutoff": cutoff, "archived_by": by}

    res = await db.expenses.update_many(
        query,
        {"$set": {
            "archived": True,
            "archive_reason": "month_end",
            "archived_at": now_iso,
            "archived_by": by,
        }},
    )
    logger.info(
        "MONTH-ARCHIVE: %d expenses archived (cutoff=%s, by=%s)",
        res.modified_count, cutoff, by,
    )
    return {
        "success": True,
        "archived_count": res.modified_count,
        "cutoff": cutoff,
        "archived_by": by,
    }


@router.post("/expenses/assign-week-bulk")
async def assign_expenses_bulk(ids: List[str] = Body(...), week_start: str = Body(...)):
    """Assign multiple expenses to a specific week"""
    result = await db.expenses.update_many({"id": {"$in": ids}}, {"$set": {"assigned_week": week_start}})
    return {"success": True, "modified": result.modified_count}


@router.post("/expenses/unassign-week-bulk")
async def unassign_expenses_bulk(ids: List[str] = Body(..., embed=True)):
    """Remove week assignment from expenses"""
    result = await db.expenses.update_many({"id": {"$in": ids}}, {"$unset": {"assigned_week": ""}})
    return {"success": True, "modified": result.modified_count}


@router.post("/expenses/exclude-from-week-bulk")
async def exclude_expenses_from_week_bulk(
    ids: List[str] = Body(...),
    week_start: str = Body(...),
):
    """Hide expenses from a specific week's report WITHOUT deleting them from the global expense list.
    The expense remains intact (any 'assigned_week' is preserved); we just push the
    week_start into excluded_from_weeks[]. The /reports/weekly endpoint filters this out.
    """
    if not week_start:
        raise HTTPException(400, "week_start requis")
    result = await db.expenses.update_many(
        {"id": {"$in": ids}},
        {"$addToSet": {"excluded_from_weeks": week_start}},
    )
    return {"success": True, "modified": result.modified_count}


@router.post("/expenses/include-in-week-bulk")
async def include_expenses_in_week_bulk(
    ids: List[str] = Body(...),
    week_start: str = Body(...),
):
    """Reverse exclusion: re-include expenses in the given week's report."""
    if not week_start:
        raise HTTPException(400, "week_start requis")
    result = await db.expenses.update_many(
        {"id": {"$in": ids}},
        {"$pull": {"excluded_from_weeks": week_start}},
    )
    return {"success": True, "modified": result.modified_count}



# ==================== ALLOCATE EXPENSE TO CURRENT ACCOUNT ====================

class AllocateExpenseBody(BaseModel):
    account_id: str
    account_name: Optional[str] = None
    affects_ca: Optional[bool] = True


@router.post("/expenses/{expense_id}/allocate-account")
async def allocate_expense_to_current_account(expense_id: str, body: AllocateExpenseBody):
    """Link an expense to a current account as funding source. Works on any status
    (including 'completed' for retroactive assignment). Idempotent."""
    try:
        expense = await db.expenses.find_one({"id": expense_id}, {"_id": 0})
        if not expense:
            raise HTTPException(404, "Dépense non trouvée")
        account = await db.current_accounts.find_one({"id": body.account_id}, {"_id": 0})
        if not account:
            raise HTTPException(404, "Compte courant non trouvé")

        # Update expense with funding info
        await db.expenses.update_one(
            {"id": expense_id},
            {"$set": {
                "funded_by_account_id": body.account_id,
                "funded_by_account_name": body.account_name or account.get("name"),
                "funded_affects_ca": bool(body.affects_ca) if body.affects_ca is not None else True,
                "updated_at": datetime.now(timezone.utc).isoformat(),
            }},
        )
        # Re-fetch with new values, then allocate
        refreshed = await db.expenses.find_one({"id": expense_id}, {"_id": 0})
        await _allocate_expense_to_account(refreshed, body.account_id)

        return {"success": True, "expense": refreshed}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Allocate expense error: {e}")
        raise HTTPException(500, str(e))


# ==================== SMART ALLOCATE (handles insufficient balance) ====================

class SmartAllocateBody(BaseModel):
    account_id: Optional[str] = None  # required for 'topup_existing' & 'allow_negative'
    new_account_name: Optional[str] = None  # used for 'create_new'
    mode: str  # 'topup_existing' | 'create_new' | 'allow_negative'
    affects_ca: Optional[bool] = True


@router.post("/expenses/{expense_id}/allocate-account-smart")
async def smart_allocate_expense_to_account(expense_id: str, body: SmartAllocateBody):
    """Smart-allocate an approved/completed expense to a current account.

    Modes when the chosen account does NOT have enough balance:
      - 'topup_existing': bumps the account's `total_advance` by the missing amount
        and records a top_up entry "Recharge auto pour {description}".
      - 'create_new': creates a fresh dedicated current account with total_advance =
        expense.amount, named "Recharge auto pour {description}".
      - 'allow_negative': just performs the allocation; the account balance can go
        negative (records a debt against the account).
    """
    try:
        if body.mode not in ("topup_existing", "create_new", "allow_negative"):
            raise HTTPException(400, "Mode invalide")

        expense = await db.expenses.find_one({"id": expense_id}, {"_id": 0})
        if not expense:
            raise HTTPException(404, "Dépense non trouvée")
        amount = float(expense.get("amount") or 0)
        description = (expense.get("description") or "").strip()
        now_iso = datetime.now(timezone.utc).isoformat()
        today_iso = datetime.now(timezone.utc).date().isoformat()
        target_account_id = body.account_id
        topped_up_amount = 0.0
        created_account = None

        if body.mode == "create_new":
            label = (body.new_account_name or f"Recharge auto pour {description[:80]}").strip()
            new_account = {
                "id": str(uuid.uuid4()),
                "name": label or "Recharge auto",
                "total_advance": amount,
                "received_date": today_iso,
                "description": f"Compte créé automatiquement pour financer : {description}"[:240],
                "notes": "",
                "schedule": [],
                "repayments": [],
                "top_ups": [{
                    "id": str(uuid.uuid4()),
                    "amount": amount,
                    "label": f"Recharge auto pour {description[:80]}",
                    "expense_id": expense_id,
                    "created_at": now_iso,
                }],
                "is_closed": False,
                "auto_top_up": True,
                "created_at": now_iso,
            }
            await db.current_accounts.insert_one(new_account.copy())
            target_account_id = new_account["id"]
            created_account = {**new_account}
            created_account.pop("_id", None)
            topped_up_amount = amount
        else:
            if not target_account_id:
                raise HTTPException(400, "account_id requis")
            account = await db.current_accounts.find_one({"id": target_account_id}, {"_id": 0})
            if not account:
                raise HTTPException(404, "Compte courant non trouvé")
            if body.mode == "topup_existing":
                # Compute current available balance (excluding this expense if already allocated)
                repayments = account.get("repayments") or []
                allocated_for_self = sum(
                    float(r.get("amount") or 0)
                    for r in repayments
                    if r.get("reference") == f"EXP-{expense_id}"
                )
                total_repaid = sum(float(r.get("amount") or 0) for r in repayments) - allocated_for_self
                balance_available = float(account.get("total_advance") or 0) - total_repaid
                missing = max(0.0, amount - balance_available)
                if missing > 0:
                    await db.current_accounts.update_one(
                        {"id": target_account_id},
                        {
                            "$inc": {"total_advance": missing},
                            "$push": {"top_ups": {
                                "id": str(uuid.uuid4()),
                                "amount": missing,
                                "label": f"Recharge auto pour {description[:80]}",
                                "expense_id": expense_id,
                                "created_at": now_iso,
                            }},
                        },
                    )
                    topped_up_amount = missing
            # 'allow_negative' falls through with no top-up

        # Persist the funding link on the expense
        target_account = await db.current_accounts.find_one({"id": target_account_id}, {"_id": 0})
        await db.expenses.update_one(
            {"id": expense_id},
            {"$set": {
                "funded_by_account_id": target_account_id,
                "funded_by_account_name": (target_account or {}).get("name"),
                "funded_affects_ca": bool(body.affects_ca) if body.affects_ca is not None else True,
                "updated_at": now_iso,
            }},
        )
        refreshed = await db.expenses.find_one({"id": expense_id}, {"_id": 0})
        await _allocate_expense_to_account(refreshed, target_account_id)

        return {
            "success": True,
            "expense": refreshed,
            "account_id": target_account_id,
            "topped_up_amount": topped_up_amount,
            "mode": body.mode,
            "created_account": created_account,
        }
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Smart-allocate expense error: {e}")
        raise HTTPException(500, str(e))


@router.delete("/expenses/{expense_id}/allocate-account")
async def unallocate_expense_from_current_account(expense_id: str):
    """Remove the funding-source link for an expense (restores default = recettes)."""
    try:
        expense = await db.expenses.find_one({"id": expense_id}, {"_id": 0})
        if not expense:
            raise HTTPException(404, "Dépense non trouvée")
        await _unallocate_expense_from_accounts(expense_id)
        await db.expenses.update_one(
            {"id": expense_id},
            {"$set": {
                "funded_by_account_id": None,
                "funded_by_account_name": None,
                "updated_at": datetime.now(timezone.utc).isoformat(),
            }},
        )
        return {"success": True}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Unallocate expense error: {e}")
        raise HTTPException(500, str(e))


# ============================================================================
# === ACHAT BOISSONS — flux dédié avec lien direct au stock ===
# ============================================================================

class DrinkPurchaseItem(BaseModel):
    stock_product_id: str
    quantity: float = 1  # nombre total de bouteilles (4b)
    unit_price: float = 0  # prix unitaire (par bouteille)


class DrinkPurchaseCreate(BaseModel):
    items: List[DrinkPurchaseItem]
    supplier: Optional[str] = ""
    planned_date: Optional[str] = ""
    requested_by: str
    funded_by_account_id: Optional[str] = None
    funded_by_account_name: Optional[str] = None
    funded_affects_ca: Optional[bool] = True
    notes: Optional[str] = ""


@router.post("/expenses/drinks")
async def create_drinks_purchase(data: DrinkPurchaseCreate):
    """Crée un achat de boissons rattaché DIRECTEMENT à des produits Stock (id-based).

    Le statut initial est "pending". Une fois validé (status=completed), les bouteilles
    sont automatiquement ajoutées au stock via la logique existante (qui utilise
    stock_product_id en priorité).
    """
    try:
        if not data.items:
            raise HTTPException(400, "Aucun article")

        # Vérifie et enrichit chaque ligne avec le nom + unité du produit
        items_payload = []
        total_amount = 0.0
        for it in data.items:
            prod = await db.stock_products.find_one({
                "id": it.stock_product_id, "is_active": True
            }, {"_id": 0})
            if not prod:
                raise HTTPException(404, f"Produit Stock introuvable : {it.stock_product_id}")
            qty = it.quantity or 1
            pu = it.unit_price if (it.unit_price and it.unit_price > 0) else (prod.get("purchase_price", 0) or 0)
            amount = qty * pu
            total_amount += amount
            items_payload.append({
                "category": "Boissons",
                "description": prod["name"],
                "quantity": qty,
                "unit_price": pu,
                "amount": amount,
                "stock_product_id": prod["id"],
                "unit": prod.get("unit", "bouteille"),
                "destination": "bar",
                "expense_type": "achat",
            })

        expense_id = str(uuid.uuid4())
        now = datetime.now(timezone.utc).isoformat()
        expense = {
            "id": expense_id,
            "category": "Boissons",
            "description": f"Achat boissons ({len(items_payload)} article(s))",
            "quantity": 1,
            "unit_price": total_amount,
            "amount": total_amount,
            "supplier": data.supplier or "",
            "planned_date": data.planned_date or datetime.now(timezone.utc).strftime("%Y-%m-%d"),
            "requested_by": data.requested_by,
            "status": "pending",
            "is_group": True,
            "items": items_payload,
            "expense_type": "achat",
            "destination": "bar",
            "is_drinks_purchase": True,  # marqueur pour l'UI
            "funded_by_account_id": data.funded_by_account_id,
            "funded_by_account_name": data.funded_by_account_name,
            "funded_affects_ca": data.funded_affects_ca if data.funded_affects_ca is not None else True,
            "notes": data.notes or "",
            "created_at": now,
            "updated_at": now,
        }
        await db.expenses.insert_one(expense)
        expense.pop("_id", None)
        logger.info(f"Drinks purchase created: {expense_id} by {data.requested_by} total={total_amount}")
        return {"success": True, "expense": expense}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Drinks purchase create error: {e}")
        raise HTTPException(500, str(e))


@router.post("/expenses/{expense_id}/receive-stock")
async def receive_stock_for_expense(expense_id: str, body: dict = Body(default={})):
    """Bouton "Recevoir en stock" — Force la mise en stock d'un achat sans changer son
    status. Idempotent : si déjà reçu, ne refait rien.
    Utile pour les achats de boissons reçus physiquement avant validation admin.
    """
    try:
        expense = await db.expenses.find_one({"id": expense_id}, {"_id": 0})
        if not expense:
            raise HTTPException(404, "Achat introuvable")
        if expense.get("expense_type") == "paiement":
            raise HTTPException(400, "Les paiements ne génèrent pas d'entrée en stock")

        already_synced = await db.stock_purchases.find_one({
            "source": "caisse", "expense_id": expense_id,
        })
        if already_synced:
            return {"success": True, "already_received": True, "purchase_id": already_synced.get("id")}

        # Réutilise la logique de sync en passant par PUT status=completed sans changer le statut visible
        items = expense.get("items") if expense.get("is_group") else [{
            "description": expense.get("description", ""),
            "quantity": expense.get("quantity", 1),
            "unit_price": expense.get("unit_price") or expense.get("amount", 0),
            "amount": expense.get("amount", 0),
            "category": expense.get("category", ""),
            "stock_product_id": expense.get("stock_product_id"),
        }]

        now_iso = datetime.now(timezone.utc).isoformat()
        received_by = (body or {}).get("user_name") or expense.get("requested_by", "Caisse")
        purchase_items = []
        for ei in items:
            if ei.get("struck"):
                continue
            qty = ei.get("quantity", 1) or 1
            pu = ei.get("unit_price", 0) or 0
            stock_product = None
            if ei.get("stock_product_id"):
                stock_product = await db.stock_products.find_one({"id": ei["stock_product_id"], "is_active": True})
            if not stock_product:
                # Fallback name match
                desc = (ei.get("description") or "").strip()
                if desc:
                    stock_product = await db.stock_products.find_one({
                        "name": {"$regex": f"^{re.escape(desc)}$", "$options": "i"},
                        "is_active": True,
                    })
            if not stock_product:
                logger.warning(f"receive-stock: product not found for item {ei}")
                continue

            old_qty = stock_product.get("quantity", 0)
            new_qty = old_qty + qty
            smin = stock_product.get("stock_min", 5)
            new_statut = "rupture" if new_qty <= 0 else ("faible" if new_qty <= smin else "normal")

            await db.stock_products.update_one({"id": stock_product["id"]}, {"$set": {
                "quantity": new_qty,
                "purchase_price": pu if pu > 0 else stock_product.get("purchase_price", 0),
                "valeur_totale": new_qty * (pu if pu > 0 else stock_product.get("purchase_price", 0)),
                "statut": new_statut,
                "updated_at": now_iso,
            }})

            await db.stock_movements.insert_one({
                "id": str(uuid.uuid4()),
                "product_id": stock_product["id"],
                "product_name": stock_product["name"],
                "product_code": stock_product.get("code", ""),
                "movement_type": "entree",
                "quantity": qty,
                "previous_quantity": old_qty,
                "new_quantity": new_qty,
                "unit": stock_product.get("unit", ""),
                "unit_price": pu or stock_product.get("purchase_price", 0),
                "total_value": qty * (pu or stock_product.get("purchase_price", 0)),
                "reason": f"Réception manuelle - {expense.get('supplier', 'N/A')}",
                "user_name": received_by,
                "expense_id": expense_id,
                "source": "caisse_manual",
                "created_at": now_iso,
            })
            purchase_items.append({
                "product_id": stock_product["id"],
                "product_name": stock_product["name"],
                "quantity": qty,
                "unit_price": pu,
                "total": qty * pu,
            })

            # 🆕 Enqueue portionnement si le produit est en mode 'queue'
            try:
                from routers.stock import enqueue_portionnement
                await enqueue_portionnement(
                    product_id=stock_product["id"],
                    product_name=stock_product["name"],
                    product_code=stock_product.get("code", ""),
                    purchase_qty=qty,
                    purchase_unit=stock_product.get("unit", ""),
                    portions_per_unit=0,
                    expense_id=expense_id,
                    movement_id=None,
                    supplier=expense.get("supplier"),
                )
            except Exception as _pe:
                logger.warning(f"enqueue_portionnement (receive-stock) failed: {_pe}")

        if not purchase_items:
            raise HTTPException(400, "Aucun article rattaché au stock")

        # Idempotency record
        purchase_doc = {
            "id": str(uuid.uuid4()),
            "expense_id": expense_id,
            "source": "caisse",
            "supplier": expense.get("supplier", ""),
            "purchase_date": datetime.now(timezone.utc).strftime("%Y-%m-%d"),
            "items": purchase_items,
            "total_amount": sum(i["total"] for i in purchase_items),
            "user_name": received_by,
            "received_manually": True,
            "created_at": now_iso,
        }
        await db.stock_purchases.insert_one(purchase_doc)

        # Marque l'expense comme reçu sans changer son statut
        await db.expenses.update_one({"id": expense_id}, {"$set": {
            "stock_received": True,
            "stock_received_at": now_iso,
            "stock_received_by": received_by,
            "updated_at": now_iso,
        }})

        return {"success": True, "received_items": len(purchase_items), "purchase_id": purchase_doc["id"]}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Receive stock error: {e}")
        raise HTTPException(500, str(e))


# ==================== ACHATS MANAGER — Payment mode flow (24/05/2026) ====================

class MarkBoughtBody(BaseModel):
    payment_mode: str  # "fonds_propres" | "caisse_restau"
    paid_by: Optional[str] = None


class ReimburseBody(BaseModel):
    reimbursed_by: Optional[str] = None


@router.post("/expenses/{expense_id}/mark-bought")
async def mark_expense_bought(expense_id: str, body: MarkBoughtBody):
    """Marque une dépense (typiquement issue d'Appro Manager) comme achetée.

    Renseigne payment_mode + paid_at + status="completed" + is_paid=true.
    Le mode de paiement est choisi par l'admin au moment du transfert "À acheter → Acheté".
    """
    if body.payment_mode not in ("fonds_propres", "caisse_restau"):
        raise HTTPException(400, "payment_mode invalide (fonds_propres | caisse_restau)")
    expense = await db.expenses.find_one({"id": expense_id})
    if not expense:
        raise HTTPException(404, "Dépense introuvable")
    now_iso = datetime.now(timezone.utc).isoformat()
    update = {
        "payment_mode": body.payment_mode,
        "is_paid": True,
        "paid_at": now_iso,
        "paid_by": body.paid_by or "Administrateur",
        "status": "completed",
        "completed_at": now_iso,
        "updated_at": now_iso,
    }
    # Si Fonds Propres → flag remboursable, pas encore remboursé.
    if body.payment_mode == "fonds_propres":
        update["reimbursed"] = False
    await db.expenses.update_one({"id": expense_id}, {"$set": update})
    doc = await db.expenses.find_one({"id": expense_id}, {"_id": 0})
    return {"success": True, "expense": doc}


@router.post("/expenses/{expense_id}/reimburse-fonds-propres")
async def reimburse_fonds_propres(expense_id: str, body: ReimburseBody):
    """Marque une dépense Fonds Propres comme remboursée par la caisse.
    Apparaîtra dans le Point de la Caisse du jour (cf cash_closures snapshot).
    """
    expense = await db.expenses.find_one({"id": expense_id})
    if not expense:
        raise HTTPException(404, "Dépense introuvable")
    if expense.get("payment_mode") != "fonds_propres":
        raise HTTPException(400, "Cette dépense n'est pas en Fonds Propres")
    if expense.get("reimbursed"):
        raise HTTPException(400, "Déjà remboursée")
    now_iso = datetime.now(timezone.utc).isoformat()
    await db.expenses.update_one({"id": expense_id}, {"$set": {
        "reimbursed": True,
        "reimbursed_at": now_iso,
        "reimbursed_by": body.reimbursed_by or "Administrateur",
        "updated_at": now_iso,
    }})
    return {"success": True}


@router.post("/expenses/reimburse-all-fonds-propres")
async def reimburse_all_fonds_propres(body: ReimburseBody):
    """Rembourse en bloc toutes les dépenses Fonds Propres encore non remboursées."""
    now_iso = datetime.now(timezone.utc).isoformat()
    by = body.reimbursed_by or "Administrateur"
    cursor = db.expenses.find(
        {"payment_mode": "fonds_propres", "reimbursed": {"$ne": True}},
        {"_id": 0},
    )
    docs = await cursor.to_list(5000)
    if not docs:
        return {"success": True, "count": 0, "total_amount": 0}
    ids = [d["id"] for d in docs]
    total = sum(float(d.get("amount") or 0) for d in docs)
    await db.expenses.update_many(
        {"id": {"$in": ids}},
        {"$set": {
            "reimbursed": True,
            "reimbursed_at": now_iso,
            "reimbursed_by": by,
            "updated_at": now_iso,
        }},
    )
    return {"success": True, "count": len(ids), "total_amount": total}


@router.get("/expenses/payment-mode-cumul")
async def payment_mode_cumul(
    source: Optional[str] = Query(None, description="Filtre par source (ex: appro_manager)"),
):
    """Retourne le cumul des dépenses par mode de paiement.
    Si source fourni, filtre uniquement ces dépenses (ex: appro_manager).
    Les dépenses archivées (Remise à zéro Admin) sont exclues."""
    q = {"payment_mode": {"$in": ["fonds_propres", "caisse_restau"]}, "archived": {"$ne": True}}
    if source:
        q["source"] = source
    rows = await db.expenses.find(q, {"_id": 0}).to_list(5000)
    fonds = [r for r in rows if r.get("payment_mode") == "fonds_propres"]
    caisse = [r for r in rows if r.get("payment_mode") == "caisse_restau"]
    fonds_reimb = [r for r in fonds if r.get("reimbursed")]
    fonds_pending = [r for r in fonds if not r.get("reimbursed")]
    return {
        "fonds_propres": {
            "total": sum(float(r.get("amount") or 0) for r in fonds),
            "count": len(fonds),
            "reimbursed_total": sum(float(r.get("amount") or 0) for r in fonds_reimb),
            "reimbursed_count": len(fonds_reimb),
            "pending_total": sum(float(r.get("amount") or 0) for r in fonds_pending),
            "pending_count": len(fonds_pending),
        },
        "caisse_restau": {
            "total": sum(float(r.get("amount") or 0) for r in caisse),
            "count": len(caisse),
        },
    }



# ==================== Agrégation par produit ====================

def _normalize_product_name(raw: str) -> str:
    """Normalise un nom de produit pour le regroupement.

    - Trim, lowercase
    - Supprime accents simples (à é è ê î ô ù ç) pour fusionner "Tomate" et "tomâte"
    - Réduit espaces multiples
    """
    if not raw:
        return ""
    s = str(raw).strip().lower()
    table = str.maketrans({
        "á": "a", "à": "a", "â": "a", "ä": "a", "ã": "a",
        "é": "e", "è": "e", "ê": "e", "ë": "e",
        "í": "i", "ì": "i", "î": "i", "ï": "i",
        "ó": "o", "ò": "o", "ô": "o", "ö": "o", "õ": "o",
        "ú": "u", "ù": "u", "û": "u", "ü": "u",
        "ç": "c", "ñ": "n",
    })
    s = s.translate(table)
    s = re.sub(r"\s+", " ", s)
    return s


@router.get("/expenses/by-product")
async def get_expenses_by_product(
    include_archived: bool = True,
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
    limit: int = 5000,
):
    """Agrège les achats par produit (par nom normalisé).

    Pour chaque produit unique :
      - count : nombre d'achats
      - total_quantity : somme des quantités achetées
      - total_amount : somme des montants dépensés
      - last_purchase_date : date du dernier achat
      - history[] : liste chronologique (la plus récente en premier) {date, quantity, unit_price, amount, supplier, category, expense_id, description}
      - display_name : un nom "joli" (titre du premier élément rencontré)

    Inclut les expenses ARCHIVÉS par défaut (l'historique d'achat est important).
    """
    from server import db
    q = {}
    if not include_archived:
        q["archived"] = {"$ne": True}
    if start_date and end_date:
        q["created_at"] = {"$gte": start_date, "$lte": end_date + "T23:59:59"}
    expenses = await db.expenses.find(q, {"_id": 0}).sort("created_at", -1).to_list(limit)

    products: dict = {}

    def _add_entry(key: str, display: str, entry: dict):
        if key not in products:
            products[key] = {
                "key": key,
                "display_name": display,
                "count": 0,
                "total_quantity": 0.0,
                "total_amount": 0.0,
                "last_purchase_date": None,
                "first_purchase_date": None,
                "history": [],
            }
        p = products[key]
        p["count"] += 1
        p["total_quantity"] += float(entry.get("quantity") or 0)
        p["total_amount"] += float(entry.get("amount") or 0)
        d = entry.get("date") or ""
        if d and (p["last_purchase_date"] is None or d > p["last_purchase_date"]):
            p["last_purchase_date"] = d
        if d and (p["first_purchase_date"] is None or d < p["first_purchase_date"]):
            p["first_purchase_date"] = d
        p["history"].append(entry)

    for exp in expenses:
        created = exp.get("created_at") or exp.get("planned_date") or ""
        supplier = exp.get("supplier") or ""
        archived = bool(exp.get("archived"))
        status = exp.get("status")
        items = exp.get("items") or []

        if items and exp.get("is_group"):
            for it in items:
                name_raw = (it.get("description") or it.get("name") or "").strip()
                if not name_raw:
                    continue
                key = _normalize_product_name(name_raw)
                qty = float(it.get("quantity") or 0)
                up = float(it.get("unit_price") or 0)
                amt = float(it.get("amount") or (qty * up))
                _add_entry(key, name_raw, {
                    "date": created,
                    "quantity": qty,
                    "unit_price": up,
                    "amount": amt,
                    "supplier": supplier,
                    "category": it.get("category") or exp.get("category"),
                    "expense_id": exp.get("id"),
                    "description": name_raw,
                    "archived": archived,
                    "status": status,
                })
        else:
            name_raw = (exp.get("description") or "").strip()
            if not name_raw:
                continue
            key = _normalize_product_name(name_raw)
            qty = float(exp.get("quantity") or 0)
            up = float(exp.get("unit_price") or 0)
            amt = float(exp.get("amount") or (qty * up))
            _add_entry(key, name_raw, {
                "date": created,
                "quantity": qty,
                "unit_price": up,
                "amount": amt,
                "supplier": supplier,
                "category": exp.get("category"),
                "expense_id": exp.get("id"),
                "description": name_raw,
                "archived": archived,
                "status": status,
            })

    # Sort history desc + compute avg unit price + sort products by total_amount desc
    out = []
    for p in products.values():
        p["history"].sort(key=lambda e: e.get("date") or "", reverse=True)
        p["avg_unit_price"] = (p["total_amount"] / p["total_quantity"]) if p["total_quantity"] else 0
        p["last_unit_price"] = p["history"][0]["unit_price"] if p["history"] else 0
        out.append(p)
    out.sort(key=lambda p: p["total_amount"], reverse=True)

    grand_total_amount = sum(p["total_amount"] for p in out)
    grand_total_quantity = sum(p["total_quantity"] for p in out)
    grand_total_purchases = sum(p["count"] for p in out)

    return {
        "total_products": len(out),
        "total_purchases": grand_total_purchases,
        "total_quantity": grand_total_quantity,
        "total_amount": grand_total_amount,
        "products": out,
    }



# ==================== 🆕 DASHBOARD & PRO ENDPOINTS (Feb 2026) ====================

@router.get("/expenses/dashboard")
async def expenses_dashboard(
    year: Optional[int] = None,
    month: Optional[int] = None,
    start_date: Optional[str] = None,   # 🆕 YYYY-MM-DD (mode plage personnalisée)
    end_date: Optional[str] = None,     # 🆕 YYYY-MM-DD (inclus)
):
    """KPI Achats pour le dashboard : total, à payer, à réceptionner, top catégorie/fournisseur.

    Modes de filtrage :
    - `start_date` + `end_date` (prioritaire) → plage personnalisée (inclus des deux côtés)
    - Sinon `year`/`month` → mois précis
    - Sinon → mois courant
    """
    now = datetime.now(timezone.utc)
    if start_date and end_date:
        # Mode plage personnalisée
        # 🆕 Utilise posting_date en priorité (régularisations comptables) — fallback created_at
        # 🆕 Inclut les archivés (auto-archive désactivé mais historique DB à ne pas cacher)
        period = f"{start_date} → {end_date}"
        docs = await db.expenses.find(
            {
                "$expr": {
                    "$and": [
                        {"$gte": [{"$ifNull": ["$posting_date", {"$substr": ["$created_at", 0, 10]}]}, start_date]},
                        {"$lte": [{"$ifNull": ["$posting_date", {"$substr": ["$created_at", 0, 10]}]}, end_date]},
                    ]
                },
            },
            {"_id": 0},
        ).to_list(5000)
        # Nb jours pour moyenne
        try:
            d0 = datetime.strptime(start_date, "%Y-%m-%d").date()
            d1 = datetime.strptime(end_date, "%Y-%m-%d").date()
            days_elapsed = max(1, (d1 - d0).days + 1)
        except Exception:
            days_elapsed = 30
    else:
        # Mode mois
        y = year or now.year
        m = month or now.month
        period = f"{y:04d}-{m:02d}"
        # 🆕 Utilise posting_date en priorité (régularisations) — fallback created_at
        # 🆕 Inclut les archivés (voir dashboard : ne rien cacher côté historique)
        docs = await db.expenses.find(
            {
                "$expr": {
                    "$eq": [
                        {"$substr": [{"$ifNull": ["$posting_date", "$created_at"]}, 0, 7]},
                        period,
                    ]
                },
            },
            {"_id": 0},
        ).to_list(5000)
        days_elapsed = min(now.day, 31) if (y == now.year and m == now.month) else 30

    achats = [d for d in docs if (d.get("expense_type") or "achat") == "achat"]
    total_month = sum(float(d.get("amount") or 0) for d in achats)
    count_month = len(achats)

    # À traiter (pending, admin_review, revision_requested)
    to_process = [d for d in docs if d.get("status") in ("pending", "admin_review", "revision_requested")]
    to_process_total = sum(float(d.get("amount") or 0) for d in to_process)

    # À payer (approved & non payée) — pour dépenses payantes
    to_pay = [d for d in docs if d.get("status") == "approved" and not d.get("is_paid")]
    to_pay_total = sum(float(d.get("amount") or 0) for d in to_pay)

    # Entrés en stock : achats validés dont l'entrée en stock a été effectuée
    to_receive = [
        d for d in docs
        if d.get("status") in ("approved", "completed")
        and (d.get("stock_received_at") or d.get("stock_reception_status") == "received")
    ]
    to_receive_total = sum(float(d.get("amount") or 0) for d in to_receive)

    # Top catégorie
    cat_totals: dict = {}
    for d in achats:
        c = (d.get("category") or "autres").lower()
        cat_totals[c] = cat_totals.get(c, 0) + float(d.get("amount") or 0)
    top_cat = max(cat_totals.items(), key=lambda x: x[1]) if cat_totals else ("—", 0.0)

    # Top fournisseur
    supp_totals: dict = {}
    for d in achats:
        s = (d.get("supplier") or "").strip()
        if not s:
            continue
        supp_totals[s] = supp_totals.get(s, 0) + float(d.get("amount") or 0)
    top_supp = max(supp_totals.items(), key=lambda x: x[1]) if supp_totals else ("—", 0.0)

    # Moyenne journalière (jours écoulés dans la période)
    avg_daily = total_month / days_elapsed if days_elapsed > 0 else 0

    return {
        "period": period,
        "total_month": round(total_month, 2),
        "count_month": count_month,
        "avg_daily": round(avg_daily, 2),
        "to_process": {"count": len(to_process), "total": round(to_process_total, 2)},
        "to_pay": {"count": len(to_pay), "total": round(to_pay_total, 2)},
        "to_receive": {"count": len(to_receive), "total": round(to_receive_total, 2)},
        "top_category": {"name": top_cat[0], "total": round(top_cat[1], 2)},
        "top_supplier": {"name": top_supp[0], "total": round(top_supp[1], 2)},
        "categories_breakdown": [
            {"category": k, "total": round(v, 2)}
            for k, v in sorted(cat_totals.items(), key=lambda x: -x[1])
        ],
    }


# 🆕 Fév 2026 — Détail par KPI (clic sur bulle du dashboard)
def _slim_expense(d: dict) -> dict:
    """Version light d'un doc expenses pour l'UI (évite les champs volumineux)."""
    return {
        "id": d.get("id"),
        "invoice_number": d.get("invoice_number") or "",
        "supplier": d.get("supplier") or "",
        "category": d.get("category") or "",
        "description": (d.get("description") or "")[:120],
        "amount": float(d.get("amount") or 0),
        "status": d.get("status") or "",
        "expense_type": d.get("expense_type") or "achat",
        "is_paid": bool(d.get("is_paid")),
        "to_stock": bool(d.get("to_stock")),
        "stock_received_at": d.get("stock_received_at") or None,
        "created_at": (d.get("created_at") or "")[:19],
    }


@router.get("/expenses/dashboard/detail")
async def expenses_dashboard_detail(
    kpi: str,
    year: Optional[int] = None,
    month: Optional[int] = None,
    start_date: Optional[str] = None,   # 🆕 YYYY-MM-DD (mode plage)
    end_date: Optional[str] = None,     # 🆕 YYYY-MM-DD (inclus)
):
    """Liste détaillée des documents comptés dans un KPI du dashboard.
    kpi ∈ { "total_month", "to_process", "to_pay", "to_receive" }.
    Filtrage identique à `/expenses/dashboard` (plage prioritaire sur mois).
    """
    if kpi not in ("total_month", "to_process", "to_pay", "to_receive"):
        raise HTTPException(400, "kpi invalide")
    now = datetime.now(timezone.utc)
    if start_date and end_date:
        period = f"{start_date} → {end_date}"
        # 🆕 posting_date > created_at (régularisations) + inclut archivés (historique)
        docs = await db.expenses.find(
            {
                "$expr": {
                    "$and": [
                        {"$gte": [{"$ifNull": ["$posting_date", {"$substr": ["$created_at", 0, 10]}]}, start_date]},
                        {"$lte": [{"$ifNull": ["$posting_date", {"$substr": ["$created_at", 0, 10]}]}, end_date]},
                    ]
                },
            },
            {"_id": 0},
        ).sort("created_at", -1).to_list(5000)
    else:
        y = year or now.year
        m = month or now.month
        period = f"{y:04d}-{m:02d}"
        # 🆕 posting_date > created_at + inclut archivés (historique)
        docs = await db.expenses.find(
            {
                "$expr": {
                    "$eq": [
                        {"$substr": [{"$ifNull": ["$posting_date", "$created_at"]}, 0, 7]},
                        period,
                    ]
                },
            },
            {"_id": 0},
        ).sort("created_at", -1).to_list(5000)

    if kpi == "total_month":
        matched = [d for d in docs if (d.get("expense_type") or "achat") == "achat"]
        title = "Total du mois — Achats uniquement"
        hint = "Somme des dépenses de type 'achat' du mois (les 'paiements' sont exclus pour éviter le double comptage)."
    elif kpi == "to_process":
        matched = [d for d in docs if d.get("status") in ("pending", "admin_review", "revision_requested")]
        title = "À traiter — demandes en attente"
        hint = "Dépenses en attente de validation (pending, admin_review, revision_requested)."
    elif kpi == "to_pay":
        matched = [d for d in docs if d.get("status") == "approved" and not d.get("is_paid")]
        title = "À payer — factures approuvées non réglées"
        hint = "Toutes catégories confondues (achats + paiements). Compte 57 vs 51 pour Total : les 6 différences sont des dépenses de type 'paiement'."
    elif kpi == "to_receive":
        matched = [
            d for d in docs
            if d.get("status") in ("approved", "completed")
            and (d.get("stock_received_at") or d.get("stock_reception_status") == "received")
        ]
        title = "Entrés en stock — achats validés passés en stock"
        hint = "Chaque achat de marchandises entre en stock automatiquement dès sa validation."

    total = sum(float(d.get("amount") or 0) for d in matched)
    return {
        "period": period,
        "kpi": kpi,
        "title": title,
        "hint": hint,
        "count": len(matched),
        "total": round(total, 2),
        "items": [_slim_expense(d) for d in matched],
    }


@router.get("/expenses/suppliers")
async def list_suppliers():
    """Liste distincte des fournisseurs déjà utilisés (pour auto-complétion), avec compteur."""
    pipeline = [
        {"$match": {"supplier": {"$exists": True, "$nin": ["", None]}}},
        {"$group": {"_id": "$supplier", "count": {"$sum": 1}, "last_used": {"$max": "$created_at"}, "total": {"$sum": {"$ifNull": ["$amount", 0]}}}},
        {"$sort": {"last_used": -1}},
        {"$limit": 200},
    ]
    out = []
    async for row in db.expenses.aggregate(pipeline):
        out.append({
            "name": row.get("_id"),
            "count": row.get("count", 0),
            "last_used": row.get("last_used"),
            "total": round(float(row.get("total") or 0), 2),
        })
    return {"suppliers": out}


@router.get("/expenses/price-check")
async def price_check(description: str, supplier: Optional[str] = None):
    """Vérifie si le prix unitaire pour un article donné est cohérent avec l'historique.

    Retourne : { last_price, avg_price, min_price, max_price, count, occurrences[] }
    Le frontend décide de déclencher l'alerte au-delà d'un seuil (par défaut +20 %).
    """
    desc = (description or "").strip().lower()
    if not desc:
        return {"count": 0}

    # Normalise
    def _norm(s: str) -> str:
        import unicodedata
        s = unicodedata.normalize("NFD", (s or "").lower())
        s = "".join(c for c in s if not unicodedata.combining(c))
        return re.sub(r"[^a-z0-9\s]", " ", s).strip()

    norm_desc = _norm(desc)
    if not norm_desc:
        return {"count": 0}

    # Charge les dernières N dépenses non archivées, cherche des items correspondants
    docs = await db.expenses.find(
        {"items": {"$exists": True, "$ne": None}, "archived": {"$ne": True}},
        {"_id": 0, "items": 1, "supplier": 1, "created_at": 1},
    ).sort("created_at", -1).to_list(1500)

    occurrences = []
    for d in docs:
        items = d.get("items") or []
        for it in items:
            item_desc = _norm(it.get("description", ""))
            if not item_desc:
                continue
            # Match si norm_desc est inclus ou l'inverse (mots communs)
            if norm_desc in item_desc or item_desc in norm_desc:
                up = float(it.get("unit_price") or 0)
                if up <= 0:
                    continue
                if supplier and (d.get("supplier") or "").lower() != supplier.lower():
                    # Note : on garde quand même, mais on marque
                    pass
                occurrences.append({
                    "date": d.get("created_at", "")[:10],
                    "unit_price": up,
                    "quantity": float(it.get("quantity") or 0),
                    "supplier": d.get("supplier") or "",
                    "description": it.get("description", ""),
                })
                if len(occurrences) >= 20:
                    break
        if len(occurrences) >= 20:
            break

    if not occurrences:
        return {"count": 0}

    prices = [o["unit_price"] for o in occurrences]
    last = occurrences[0]["unit_price"]
    return {
        "count": len(occurrences),
        "last_price": last,
        "avg_price": round(sum(prices) / len(prices), 2),
        "min_price": min(prices),
        "max_price": max(prices),
        "occurrences": occurrences[:8],
    }


@router.get("/expenses/descriptions-hint")
async def descriptions_hint(q: str = ""):
    """Suggère jusqu'à 10 descriptions d'articles fréquentes (auto-complétion saisie)."""
    q = (q or "").strip().lower()
    pipeline = [
        {"$match": {"items": {"$exists": True, "$ne": None}, "archived": {"$ne": True}}},
        {"$unwind": "$items"},
        {"$match": {"items.description": {"$exists": True, "$ne": ""}}},
    ]
    if q:
        pipeline.append({"$match": {"items.description": {"$regex": q, "$options": "i"}}})
    pipeline += [
        {"$group": {
            "_id": {"$toLower": "$items.description"},
            "count": {"$sum": 1},
            "display": {"$first": "$items.description"},
            "last_price": {"$last": "$items.unit_price"},
            "last_supplier": {"$last": "$supplier"},
        }},
        {"$sort": {"count": -1}},
        {"$limit": 10},
    ]
    out = []
    async for row in db.expenses.aggregate(pipeline):
        out.append({
            "description": row.get("display"),
            "count": row.get("count", 0),
            "last_price": row.get("last_price"),
            "last_supplier": row.get("last_supplier") or "",
        })
    return {"suggestions": out}
