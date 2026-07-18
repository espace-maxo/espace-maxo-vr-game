"""
Kitchen Orders (Fiches Techniques) — Fév 2026
=============================================
Système de bons de commande cuisine avec :
  A) Auto-remplissage via la fiche technique (recette) du plat
  E) Batch cooking (préparer N portions en une fois)
  F) Chronomètre auto (temps de préparation)
  G) Photo QC du plat fini

Workflow :
  1. Un bon est créé (POST /kitchen-orders) — par un manager/admin ou par la caisse.
  2. Le cuisinier voit le bon dans son écran "Fiche Technique" (GET status=pending).
  3. Il clique "Commencer" (POST /start) → status='in_progress', started_at, chrono démarre.
  4. Il coche/décoche chaque ingrédient au fur et à mesure (PATCH /toggle-ingredient).
     Il peut ajuster la quantité réelle utilisée (2 tomates au lieu de 1 prévue).
  5. Il valide en fin (POST /complete) avec photo optionnelle → décrément stock immédiat,
     status='completed', completed_at, prep_time_seconds.
  6. L'admin peut ANNULER un bon complété (POST /cancel-completed) → mouvements
     inverses créés dans stock (traçabilité règle 3-c).
"""
from fastapi import APIRouter, HTTPException, Body
from pydantic import BaseModel, Field
from typing import Optional, List
from datetime import datetime, timezone
import uuid
import logging

router = APIRouter(prefix="/kitchen-orders", tags=["kitchen-orders"])
logger = logging.getLogger(__name__)

db = None
def set_db(database):
    global db
    db = database


# ==================== SYNC AUTO DEPUIS CAISSE (Fév 2026) ====================
# Les bons cuisine SONT auto-créés/mis à jour à partir des tables Caisse Pro
# (`caisse_tables`). Un bon = une table active. Les items "cuisine" y sont
# aggrégés et leurs ingrédients pré-remplis via les fiches techniques liées
# aux produits (product.recipe_id).

async def _merge_ingredients_from_dishes(dishes: List[dict]) -> List[dict]:
    """Fusionne les ingrédients de plusieurs plats (chaque plat multiplié par sa qty).

    Chaque `dish` = {name, quantity, product_id, recipe_id}.
    Retourne une liste d'ingrédients aggrégés (regroupés par product_id).
    """
    merged = {}  # key=product_id, val=ingredient dict
    for dish in dishes:
        qty_dish = float(dish.get("quantity") or 1)
        recipe_id = dish.get("recipe_id")
        if not recipe_id:
            # Essayer de retrouver la recette via le product_id lié
            pid = dish.get("product_id")
            if pid:
                prod = await db.stock_products.find_one({"id": pid}, {"_id": 0})
                if prod:
                    recipe_id = prod.get("recipe_id")
        if not recipe_id:
            continue
        recipe = await db.stock_recipes.find_one({"id": recipe_id}, {"_id": 0})
        if not recipe:
            continue
        for ing in recipe.get("ingredients", []) or []:
            pid = ing.get("stock_product_id") or ing.get("product_id")
            expected = float(ing.get("quantity") or 0) * qty_dish
            if pid and pid in merged:
                merged[pid]["expected_qty"] += expected
                merged[pid]["actual_qty"] = merged[pid]["expected_qty"]
            else:
                key = pid or f"noid-{ing.get('product_name', 'x')}-{len(merged)}"
                merged[key] = {
                    "product_id": pid,
                    "product_name": ing.get("stock_product_name") or ing.get("product_name") or ing.get("name", "—"),
                    "expected_qty": expected,
                    "actual_qty": expected,
                    "unit": ing.get("unit", ""),
                    "checked": False,
                    "checked_at": None,
                }
    return list(merged.values())


async def sync_kitchen_order_from_caisse_table(table: dict) -> Optional[dict]:
    """Crée ou met à jour le bon cuisine associé à une table Caisse.

    - Filtre uniquement les items "cuisine" (plats, grillades, sauces, etc.)
    - Aggrège les ingrédients de chaque plat via sa recette liée
    - Préserve les états 'checked' déjà validés côté cuisine
    - Retourne le bon (créé ou mis à jour) ou None si aucun item cuisine
    """
    try:
        from routers.cuisine import _is_cuisine_item  # noqa
    except Exception:
        _is_cuisine_item = lambda it: True  # fallback : tout est cuisine
    items = table.get("items") or []
    cui_items = [it for it in items if _is_cuisine_item(it)]

    existing = await db.kitchen_orders.find_one(
        {"caisse_table_id": table.get("id"), "status": {"$in": ["pending", "in_progress"]}},
        {"_id": 0},
    )
    if not cui_items:
        # Si un bon existait mais qu'il n'y a plus d'items cuisine, on annule doucement
        if existing and existing.get("status") == "pending":
            await db.kitchen_orders.delete_one({"id": existing["id"]})
        return None

    # Construit les plats (dishes)
    dishes = []
    for it in cui_items:
        dishes.append({
            "name": it.get("name") or it.get("product_name") or "Plat",
            "quantity": float(it.get("quantity") or 1),
            "product_id": it.get("product_id"),
            "recipe_id": it.get("recipe_id"),
        })
    # Merge ingredients
    new_ingredients = await _merge_ingredients_from_dishes(dishes)

    dish_label = " · ".join([f"{int(d['quantity'])}× {d['name']}" for d in dishes[:3]])
    if len(dishes) > 3:
        dish_label += f" · +{len(dishes) - 3}"
    table_no = table.get("table_number")
    title = f"Bon Table {table_no}" if table_no else "Bon direct"

    now_iso = datetime.now(timezone.utc).isoformat()

    if existing:
        # UPDATE : préserve les 'checked' des ingrédients qui existent déjà par product_id
        checked_map = {ing.get("product_id"): ing for ing in (existing.get("ingredients") or []) if ing.get("checked")}
        for ing in new_ingredients:
            pid = ing.get("product_id")
            if pid and pid in checked_map:
                # Garde le checked, mais actualise expected_qty (peut avoir changé)
                ing["checked"] = True
                ing["checked_at"] = checked_map[pid].get("checked_at")
                # Si l'utilisateur avait déjà mis un actual_qty custom, garde-le
                if abs(float(checked_map[pid].get("actual_qty") or 0) - float(checked_map[pid].get("expected_qty") or 0)) > 0.001:
                    ing["actual_qty"] = float(checked_map[pid].get("actual_qty") or 0)
        # Ajoute les ingrédients "manuels" ajoutés hors recette
        manual_ings = [ing for ing in (existing.get("ingredients") or []) if ing.get("added_manually")]
        new_ingredients.extend(manual_ings)

        await db.kitchen_orders.update_one(
            {"id": existing["id"]},
            {"$set": {
                "dish_name": title,
                "dishes": dishes,
                "dish_summary": dish_label,
                "ingredients": new_ingredients,
                "table_no": str(table_no) if table_no else None,
                "server_name": table.get("server_name"),
                "customer_name": table.get("client_name"),
                "updated_at": now_iso,
            }},
        )
        return await db.kitchen_orders.find_one({"id": existing["id"]}, {"_id": 0})

    # CREATE
    order_doc = {
        "id": str(uuid.uuid4()),
        "dish_name": title,
        "dish_summary": dish_label,
        "dishes": dishes,
        "caisse_table_id": table.get("id"),
        "table_no": str(table_no) if table_no else None,
        "server_name": table.get("server_name"),
        "customer_name": table.get("client_name"),
        "batch_size": 1,
        "recipe_id": None,
        "priority": "normal",
        "ingredients": new_ingredients,
        "status": "pending",
        "created_at": now_iso,
        "created_by_role": "server",
        "created_by_name": table.get("server_name"),
        "auto_created": True,
        "started_at": None,
        "completed_at": None,
        "cancelled_at": None,
        "prep_time_seconds": None,
        "cook_name": None,
        "photo_url": None,
        "stock_movements": [],
    }
    await db.kitchen_orders.insert_one(order_doc)
    order_doc.pop("_id", None)
    return order_doc


# ==================== MODELS ====================
class KitchenIngredient(BaseModel):
    product_id: Optional[str] = None
    product_name: str
    expected_qty: float = 0            # depuis la fiche technique
    actual_qty: float = 0              # ce que le cuisinier a réellement utilisé
    unit: str = ""
    checked: bool = False              # coché ↔ prêt à décrémenter
    checked_at: Optional[str] = None


class KitchenOrderCreate(BaseModel):
    dish_name: str
    recipe_id: Optional[str] = None    # si liée à une fiche technique
    batch_size: int = 1                # (E) nombre de portions à préparer
    invoice_id: Optional[str] = None   # si issu d'une facture Caisse Pro
    table_no: Optional[str] = None
    notes: Optional[str] = None
    created_by_role: Optional[str] = None
    created_by_name: Optional[str] = None
    # Priorité affichée dans la file cuisinier
    priority: Optional[str] = "normal"  # "urgent" | "normal" | "low"


# ==================== HELPERS ====================
async def _load_recipe_ingredients(recipe_id: str, batch_size: int = 1) -> List[dict]:
    """Auto-remplit les ingrédients depuis la recette (idée A)."""
    if not recipe_id:
        return []
    recipe = await db.stock_recipes.find_one({"id": recipe_id}, {"_id": 0})
    if not recipe:
        return []
    out = []
    for ing in recipe.get("ingredients", []) or []:
        expected = float(ing.get("quantity") or 0) * max(1, int(batch_size))
        out.append({
            "product_id": ing.get("stock_product_id") or ing.get("product_id"),
            "product_name": ing.get("stock_product_name") or ing.get("product_name") or ing.get("name", "—"),
            "expected_qty": expected,
            "actual_qty": expected,          # préremplit avec le théorique
            "unit": ing.get("unit", ""),
            "checked": False,
            "checked_at": None,
        })
    return out


async def _get_product_stock(product_id: str) -> Optional[dict]:
    """Retourne les infos de stock du produit (idée D — non implémentée MVP mais utile)."""
    if not product_id:
        return None
    return await db.stock_products.find_one({"id": product_id}, {"_id": 0})


# ==================== ROUTES ====================
@router.post("")
async def create_kitchen_order(order: KitchenOrderCreate):
    """Crée un bon de commande cuisine.

    Si `recipe_id` est fourni, les ingrédients sont AUTO-remplis depuis la fiche
    technique (multipliés par batch_size). Sinon, la liste est vide et le
    cuisinier ajoutera à la main.
    """
    now_iso = datetime.now(timezone.utc).isoformat()
    ingredients = await _load_recipe_ingredients(order.recipe_id, order.batch_size)
    doc = {
        "id": str(uuid.uuid4()),
        "dish_name": order.dish_name,
        "recipe_id": order.recipe_id,
        "batch_size": max(1, int(order.batch_size)),
        "invoice_id": order.invoice_id,
        "table_no": order.table_no,
        "notes": order.notes,
        "priority": order.priority or "normal",
        "ingredients": ingredients,
        "status": "pending",           # pending | in_progress | completed | cancelled
        "created_at": now_iso,
        "created_by_role": order.created_by_role,
        "created_by_name": order.created_by_name,
        "started_at": None,
        "completed_at": None,
        "cancelled_at": None,
        "prep_time_seconds": None,
        "cook_name": None,
        "photo_url": None,
        "stock_movements": [],         # ids des mouvements créés au complete
    }
    await db.kitchen_orders.insert_one(doc)
    doc.pop("_id", None)
    return {"success": True, "order": doc}


@router.get("")
async def list_kitchen_orders(
    status: Optional[str] = None,
    limit: int = 100,
    date_from: Optional[str] = None,
):
    """Liste des bons cuisine.

    - status: 'pending' | 'in_progress' | 'completed' | 'cancelled' | None (tout)
    - date_from: ISO date (par défaut : ne pas filtrer)
    """
    q = {}
    if status:
        q["status"] = status
    if date_from:
        q["created_at"] = {"$gte": date_from}
    docs = await db.kitchen_orders.find(q, {"_id": 0}).sort("created_at", -1).to_list(limit)
    # Compteurs
    all_docs = await db.kitchen_orders.find({}, {"_id": 0, "status": 1}).to_list(1000)
    counts = {"pending": 0, "in_progress": 0, "completed": 0, "cancelled": 0, "aborted": 0}
    for d in all_docs:
        s = d.get("status")
        if s in counts:
            counts[s] += 1
    return {"orders": docs, "counts": counts, "total": sum(counts.values())}


@router.get("/by-table")
async def kitchen_orders_by_table():
    """Retourne un map `{caisse_table_id: {status, dishes_count, cook_name, started_at}}`
    utilisable côté serveur/caissière pour afficher l'état cuisine sur chaque table.
    """
    docs = await db.kitchen_orders.find(
        {
            "caisse_table_id": {"$exists": True, "$ne": None},
            "status": {"$in": ["pending", "in_progress"]},
        },
        {"_id": 0, "caisse_table_id": 1, "status": 1, "dishes": 1, "cook_name": 1, "started_at": 1, "id": 1},
    ).to_list(500)
    out = {}
    for d in docs:
        tid = d.get("caisse_table_id")
        if not tid:
            continue
        out[tid] = {
            "kitchen_order_id": d.get("id"),
            "status": d.get("status"),
            "dishes_count": len(d.get("dishes") or []),
            "cook_name": d.get("cook_name"),
            "started_at": d.get("started_at"),
        }
    return {"by_table": out, "count": len(out)}


@router.post("/sync-active-tables")
async def sync_kitchen_orders_from_active_tables():
    """🆕 (Fév 2026) — Cockpit Cuisinier.

    Hydrate les kitchen_orders pour toutes les tables Caisse actives qui n'ont
    pas encore de bon cuisine lié. Idempotent — appelé au chargement du cockpit
    pour rendre l'accordéon 'Ingrédients' visible sans attendre un 'Démarrer' explicite.
    """
    # Récupère toutes les tables Caisse ouvertes/actives (non facturées et non annulées)
    tables = await db.caisse_tables.find(
        {"status": {"$nin": ["invoiced", "cancelled", "closed"]}},
        {"_id": 0},
    ).to_list(500)

    synced = 0
    skipped = 0
    errors = 0
    for t in tables:
        try:
            ko = await sync_kitchen_order_from_caisse_table(t)
            if ko:
                synced += 1
            else:
                skipped += 1
        except Exception:
            errors += 1
    return {
        "synced": synced,
        "skipped": skipped,
        "errors": errors,
        "total_tables": len(tables),
    }


@router.get("/{order_id}")
async def get_kitchen_order(order_id: str):
    d = await db.kitchen_orders.find_one({"id": order_id}, {"_id": 0})
    if not d:
        raise HTTPException(404, "Bon cuisine introuvable")
    return {"order": d}


class StartBody(BaseModel):
    cook_name: str
    cook_id: Optional[str] = None


@router.post("/{order_id}/start")
async def start_kitchen_order(order_id: str, body: StartBody):
    """Le cuisinier commence la préparation → démarre le chrono (F)."""
    order = await db.kitchen_orders.find_one({"id": order_id}, {"_id": 0})
    if not order:
        raise HTTPException(404, "Bon cuisine introuvable")
    if order.get("status") not in ("pending", "in_progress"):
        raise HTTPException(400, f"Bon déjà '{order.get('status')}'")
    now_iso = datetime.now(timezone.utc).isoformat()
    if order.get("status") == "pending":
        await db.kitchen_orders.update_one(
            {"id": order_id},
            {"$set": {"status": "in_progress", "started_at": now_iso, "cook_name": body.cook_name, "cook_id": body.cook_id}},
        )
    updated = await db.kitchen_orders.find_one({"id": order_id}, {"_id": 0})
    return {"success": True, "order": updated}


class ToggleIngredientBody(BaseModel):
    index: int                          # position de l'ingrédient dans le tableau
    checked: bool
    actual_qty: Optional[float] = None  # écart possible vs théorique


class AddIngredientBody(BaseModel):
    product_id: Optional[str] = None
    product_name: str
    quantity: float = 0                 # quantité qui sera utilisée
    unit: Optional[str] = ""
    check_now: Optional[bool] = False   # si True, la case est déjà cochée


@router.post("/{order_id}/add-ingredient")
async def add_ingredient(order_id: str, body: AddIngredientBody):
    """(Fév 2026) Ajoute un ingrédient à un bon existant.

    Utile quand la fiche technique était incomplète ou que le cuisinier utilise
    un produit non prévu par la recette. Autorisé tant que le bon n'est pas
    complété ou annulé.
    """
    order = await db.kitchen_orders.find_one({"id": order_id}, {"_id": 0})
    if not order:
        raise HTTPException(404, "Bon cuisine introuvable")
    if order.get("status") in ("completed", "cancelled"):
        raise HTTPException(400, f"Bon déjà '{order.get('status')}'")

    # Récupère les infos produit si un product_id est fourni
    unit = body.unit or ""
    name = body.product_name
    if body.product_id:
        sp = await db.stock_products.find_one({"id": body.product_id}, {"_id": 0})
        if sp:
            name = sp.get("name") or name
            unit = unit or sp.get("unit", "")

    now_iso = datetime.now(timezone.utc).isoformat()
    new_ing = {
        "product_id": body.product_id,
        "product_name": name,
        "expected_qty": float(body.quantity or 0),
        "actual_qty": float(body.quantity or 0),
        "unit": unit,
        "checked": bool(body.check_now),
        "checked_at": now_iso if body.check_now else None,
        "added_manually": True,     # trace pour l'admin
    }
    ings = order.get("ingredients", []) or []
    ings.append(new_ing)
    await db.kitchen_orders.update_one(
        {"id": order_id},
        {"$set": {"ingredients": ings}},
    )
    return {"success": True, "ingredient": new_ing, "index": len(ings) - 1}


@router.delete("/{order_id}/ingredient/{index}")
async def remove_ingredient(order_id: str, index: int):
    """(Fév 2026) Retire un ingrédient d'un bon existant.

    Autorisé tant que le bon n'est pas complété ou annulé.
    """
    order = await db.kitchen_orders.find_one({"id": order_id}, {"_id": 0})
    if not order:
        raise HTTPException(404, "Bon cuisine introuvable")
    if order.get("status") in ("completed", "cancelled"):
        raise HTTPException(400, f"Bon déjà '{order.get('status')}'")

    ings = order.get("ingredients", []) or []
    if index < 0 or index >= len(ings):
        raise HTTPException(400, f"Index invalide (0-{len(ings)-1})")
    removed = ings.pop(index)
    await db.kitchen_orders.update_one(
        {"id": order_id},
        {"$set": {"ingredients": ings}},
    )
    return {"success": True, "removed": removed}


@router.patch("/{order_id}/toggle-ingredient")
async def toggle_ingredient(order_id: str, body: ToggleIngredientBody):
    """Coche/décoche un ingrédient. Ajuste éventuellement la quantité réelle."""
    order = await db.kitchen_orders.find_one({"id": order_id}, {"_id": 0})
    if not order:
        raise HTTPException(404, "Bon cuisine introuvable")
    if order.get("status") in ("completed", "cancelled"):
        raise HTTPException(400, f"Bon déjà '{order.get('status')}'")

    ings = order.get("ingredients", [])
    if body.index < 0 or body.index >= len(ings):
        raise HTTPException(400, f"Index ingrédient invalide (0-{len(ings)-1})")

    ings[body.index]["checked"] = bool(body.checked)
    ings[body.index]["checked_at"] = datetime.now(timezone.utc).isoformat() if body.checked else None
    if body.actual_qty is not None:
        ings[body.index]["actual_qty"] = float(body.actual_qty)

    await db.kitchen_orders.update_one(
        {"id": order_id},
        {"$set": {"ingredients": ings}},
    )
    return {"success": True, "ingredient": ings[body.index]}


class CompleteBody(BaseModel):
    cook_name: Optional[str] = None
    photo_url: Optional[str] = None    # (G) photo QC du plat fini
    force: Optional[bool] = False      # valider même si tous les ingrédients ne sont pas cochés
    notes: Optional[str] = None


@router.post("/{order_id}/complete")
async def complete_kitchen_order(order_id: str, body: CompleteBody):
    """Valide le bon cuisine → décrément stock immédiat pour chaque ingrédient coché.

    Idée F : calcule automatiquement `prep_time_seconds` (started_at → completed_at).
    Idée G : enregistre `photo_url` si fournie.
    """
    order = await db.kitchen_orders.find_one({"id": order_id}, {"_id": 0})
    if not order:
        raise HTTPException(404, "Bon cuisine introuvable")
    if order.get("status") == "completed":
        raise HTTPException(400, "Bon déjà complété")
    if order.get("status") == "cancelled":
        raise HTTPException(400, "Bon annulé — impossible à compléter")

    ings = order.get("ingredients", []) or []
    checked_ings = [i for i in ings if i.get("checked") and (i.get("actual_qty") or 0) > 0]
    if not checked_ings and not body.force:
        raise HTTPException(400, "Aucun ingrédient coché — cochez au moins un ingrédient utilisé ou utilisez force=true")

    now = datetime.now(timezone.utc)
    now_iso = now.isoformat()

    # Prep time (F)
    prep_time = None
    started = order.get("started_at")
    if started:
        try:
            started_dt = datetime.fromisoformat(started.replace("Z", "+00:00"))
            prep_time = int((now - started_dt).total_seconds())
        except Exception:
            pass

    # Décrémente le stock (idée 3c : immédiat mais réversible)
    created_movement_ids = []
    for ing in checked_ings:
        pid = ing.get("product_id")
        actual = float(ing.get("actual_qty") or 0)
        if not pid or actual <= 0:
            continue
        sp = await db.stock_products.find_one({"id": pid})
        if not sp:
            logger.warning(f"kitchen-order.complete: produit {pid} introuvable, skip")
            continue
        old_qty = float(sp.get("quantity") or 0)
        new_qty = max(0.0, old_qty - actual)
        # variance vs théorique
        expected = float(ing.get("expected_qty") or 0)
        variance = actual - expected

        mov = {
            "id": str(uuid.uuid4()),
            "product_id": pid,
            "product_name": sp.get("name", ing.get("product_name")),
            "product_code": sp.get("code", ""),
            "movement_type": "sortie",
            "quantity": actual,
            "previous_quantity": old_qty,
            "new_quantity": new_qty,
            "unit": sp.get("unit", ing.get("unit", "")),
            "unit_price": float(sp.get("purchase_price") or 0),
            "total_value": actual * float(sp.get("purchase_price") or 0),
            "reason": (
                f"Cuisine — {order.get('dish_name')} "
                f"(x{order.get('batch_size', 1)})"
                + (f" · écart {variance:+.2f}" if abs(variance) > 0.001 else "")
            ),
            "user_name": body.cook_name or order.get("cook_name") or "Cuisinier",
            "kitchen_order_id": order_id,
            "invoice_id": order.get("invoice_id"),
            "source": "kitchen_order",
            "created_at": now_iso,
        }
        await db.stock_movements.insert_one(mov)
        await db.stock_products.update_one(
            {"id": pid},
            {"$set": {"quantity": new_qty, "updated_at": now_iso}},
        )
        created_movement_ids.append(mov["id"])

    await db.kitchen_orders.update_one(
        {"id": order_id},
        {"$set": {
            "status": "completed",
            "completed_at": now_iso,
            "prep_time_seconds": prep_time,
            "photo_url": body.photo_url,
            "stock_movements": created_movement_ids,
            "cook_name": body.cook_name or order.get("cook_name"),
            "notes": body.notes if body.notes is not None else order.get("notes"),
        }},
    )
    updated = await db.kitchen_orders.find_one({"id": order_id}, {"_id": 0})
    return {
        "success": True,
        "order": updated,
        "decremented_count": len(created_movement_ids),
        "prep_time_seconds": prep_time,
    }


class CancelBody(BaseModel):
    actor_role: str
    actor_name: str
    reason: Optional[str] = ""


class AbortBody(BaseModel):
    actor_role: str = "cuisinier"
    actor_name: str
    reason: str  # obligatoire — motif d'archivage
    cascade_table: bool = True  # 🆕 par défaut : supprime aussi la table Caisse liée pour éviter la ré-création par le sync


@router.post("/{order_id}/abort")
async def abort_kitchen_order(order_id: str, body: AbortBody):
    """🆕 (Fév 2026) — Arrêter la préparation SANS déstocker et archiver avec motif.

    Contrairement à `/complete` : aucun mouvement de stock n'est créé.
    Contrairement à `/cancel-completed` : le bon n'a pas besoin d'être 'completed'.
    Statuts acceptés : pending, in_progress.
    Le bon est archivé en status='aborted' avec le motif et l'auteur.

    Par défaut, la table Caisse liée est SUPPRIMÉE (cascade) pour éviter que le
    sync automatique ne recrée un nouveau bon cuisine à la prochaine hydratation.
    """
    if not (body.reason or "").strip():
        raise HTTPException(400, "Un motif d'archivage est obligatoire")
    order = await db.kitchen_orders.find_one({"id": order_id}, {"_id": 0})
    if not order:
        raise HTTPException(404, "Bon cuisine introuvable")
    if order.get("status") not in ("pending", "in_progress"):
        raise HTTPException(400, f"Le bon ne peut être arrêté (status={order.get('status')})")

    now_iso = datetime.now(timezone.utc).isoformat()
    await db.kitchen_orders.update_one(
        {"id": order_id},
        {"$set": {
            "status": "aborted",
            "aborted_at": now_iso,
            "aborted_by": body.actor_name,
            "aborted_by_role": body.actor_role,
            "abort_reason": body.reason.strip(),
            "updated_at": now_iso,
        }},
    )
    # 🆕 Cascade : supprime la table Caisse liée pour empêcher la ré-hydratation
    cascade_deleted = False
    if body.cascade_table and order.get("caisse_table_id"):
        try:
            r = await db.caisse_tables.delete_one({"id": order["caisse_table_id"]})
            cascade_deleted = r.deleted_count > 0
        except Exception:
            pass
    updated = await db.kitchen_orders.find_one({"id": order_id}, {"_id": 0})
    return {"success": True, "order": updated, "caisse_table_deleted": cascade_deleted}


@router.post("/{order_id}/cancel-completed")
async def cancel_completed_order(order_id: str, body: CancelBody):
    """(3c) Annulation d'un bon COMPLÉTÉ par l'admin → crée les mouvements inverses.

    Traçable dans Stock › Mouvements comme "entree" avec source='kitchen_cancel'.
    """
    if body.actor_role != "admin":
        raise HTTPException(403, "Seul l'administrateur peut annuler un bon complété")
    order = await db.kitchen_orders.find_one({"id": order_id}, {"_id": 0})
    if not order:
        raise HTTPException(404, "Bon cuisine introuvable")
    if order.get("status") != "completed":
        raise HTTPException(400, f"Le bon n'est pas complété (status={order.get('status')})")

    now_iso = datetime.now(timezone.utc).isoformat()
    mov_ids = order.get("stock_movements") or []
    restored_count = 0
    for mid in mov_ids:
        mov = await db.stock_movements.find_one({"id": mid}, {"_id": 0})
        if not mov:
            continue
        # Mouvement inverse (entrée)
        pid = mov.get("product_id")
        qty = float(mov.get("quantity") or 0)
        sp = await db.stock_products.find_one({"id": pid})
        if not sp or qty <= 0:
            continue
        old_qty = float(sp.get("quantity") or 0)
        new_qty = old_qty + qty
        reverse_mov = {
            "id": str(uuid.uuid4()),
            "product_id": pid,
            "product_name": sp.get("name", mov.get("product_name")),
            "product_code": sp.get("code", ""),
            "movement_type": "entree",
            "quantity": qty,
            "previous_quantity": old_qty,
            "new_quantity": new_qty,
            "unit": mov.get("unit", ""),
            "unit_price": mov.get("unit_price", 0),
            "total_value": qty * float(mov.get("unit_price") or 0),
            "reason": f"ANNULATION bon cuisine — {order.get('dish_name')} · {body.reason or 'sans motif'}",
            "user_name": body.actor_name or "Admin",
            "kitchen_order_id": order_id,
            "source": "kitchen_cancel",
            "reverses_movement_id": mid,
            "created_at": now_iso,
        }
        await db.stock_movements.insert_one(reverse_mov)
        await db.stock_products.update_one(
            {"id": pid},
            {"$set": {"quantity": new_qty, "updated_at": now_iso}},
        )
        restored_count += 1

    await db.kitchen_orders.update_one(
        {"id": order_id},
        {"$set": {
            "status": "cancelled",
            "cancelled_at": now_iso,
            "cancelled_by": body.actor_name,
            "cancel_reason": body.reason,
        }},
    )
    updated = await db.kitchen_orders.find_one({"id": order_id}, {"_id": 0})
    return {
        "success": True,
        "order": updated,
        "restored_movements": restored_count,
    }


@router.delete("/{order_id}")
async def delete_kitchen_order(order_id: str, actor_role: str = "admin", cascade_table: bool = False):
    """Suppression d'un bon cuisine.

    Autorisé pour : cuisinier, manager, admin (sur bons `pending` ou `cancelled`).
    Un bon `in_progress` ou `completed` doit d'abord être annulé.

    Si `cascade_table=true`, la caisse_table liée est aussi supprimée.
    """
    if actor_role not in ("admin", "manager", "cuisinier", "chef"):
        raise HTTPException(403, "Rôle non autorisé à supprimer un bon cuisine")
    order = await db.kitchen_orders.find_one({"id": order_id}, {"_id": 0})
    if not order:
        raise HTTPException(404, "Bon introuvable")
    if order.get("status") in ("in_progress", "completed"):
        raise HTTPException(400, "Impossible de supprimer un bon en cours ou complété (annuler d'abord)")
    await db.kitchen_orders.delete_one({"id": order_id})
    # Cascade optionnelle : retirer aussi la caisse_table associée
    if cascade_table and order.get("caisse_table_id"):
        try:
            await db.caisse_tables.delete_one({"id": order.get("caisse_table_id")})
        except Exception:
            pass
    return {"success": True, "cascaded_table": bool(cascade_table and order.get("caisse_table_id"))}


@router.get("/stats/productivity")
async def kitchen_productivity_stats(
    date_from: Optional[str] = None,
    cook_name: Optional[str] = None,
):
    """Stats de productivité (idée F) : temps moyen par plat, par cuisinier."""
    q = {"status": "completed"}
    if date_from:
        q["completed_at"] = {"$gte": date_from}
    if cook_name:
        q["cook_name"] = cook_name
    docs = await db.kitchen_orders.find(q, {"_id": 0}).to_list(500)
    if not docs:
        return {"avg_prep_time": 0, "count": 0, "by_dish": [], "by_cook": []}

    times = [d.get("prep_time_seconds") for d in docs if d.get("prep_time_seconds")]
    avg = sum(times) / len(times) if times else 0

    by_dish = {}
    by_cook = {}
    for d in docs:
        dish = d.get("dish_name", "—")
        cook = d.get("cook_name", "—")
        t = d.get("prep_time_seconds") or 0
        by_dish.setdefault(dish, {"count": 0, "total_time": 0})
        by_dish[dish]["count"] += 1
        by_dish[dish]["total_time"] += t
        by_cook.setdefault(cook, {"count": 0, "total_time": 0})
        by_cook[cook]["count"] += 1
        by_cook[cook]["total_time"] += t

    return {
        "avg_prep_time": int(avg),
        "count": len(docs),
        "by_dish": [
            {"dish": k, "count": v["count"], "avg_prep_time": int(v["total_time"] / v["count"]) if v["count"] else 0}
            for k, v in sorted(by_dish.items(), key=lambda x: -x[1]["count"])
        ],
        "by_cook": [
            {"cook": k, "count": v["count"], "avg_prep_time": int(v["total_time"] / v["count"]) if v["count"] else 0}
            for k, v in sorted(by_cook.items(), key=lambda x: -x[1]["count"])
        ],
    }
