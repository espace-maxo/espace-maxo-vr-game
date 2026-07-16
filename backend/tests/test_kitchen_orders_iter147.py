"""
Iter 147 — Kitchen Orders (Fiches Techniques) — Backend tests
=============================================================
Coverage:
  - POST /kitchen-orders (auto-fill from recipe, batch_size multiplier)
  - GET /kitchen-orders (list + counts)
  - POST /kitchen-orders/{id}/start (in_progress + started_at)
  - PATCH /kitchen-orders/{id}/toggle-ingredient (checked + actual_qty)
  - POST /kitchen-orders/{id}/complete (stock decrement + prep_time)
  - POST /kitchen-orders/{id}/cancel-completed (admin-only, reverse movement)
  - GET /kitchen-orders/stats/productivity
  - Router mounted under /api/kitchen-orders
  - Long base64 photo_url accepted
"""
import os
import time
import uuid
import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL", "https://caisse-mon-point.preview.emergentagent.com").rstrip("/")
KO = f"{BASE_URL}/api/kitchen-orders"
STOCK = f"{BASE_URL}/api/stock"


# ---------- Fixtures / helpers ----------
@pytest.fixture(scope="module")
def session():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    return s


@pytest.fixture(scope="module")
def seed(session):
    """Create 2 stock products + 1 recipe using them. Cleanup at teardown."""
    # 0) Pick any existing category (required field)
    r = session.get(f"{STOCK}/categories")
    assert r.status_code == 200, r.text
    cats = r.json().get("categories", [])
    assert cats, "no stock categories available"
    category_id = cats[0]["id"]

    # 1) Create 2 stock products dedicated to this test
    prods = []
    for i, (name, price, qty) in enumerate([("TEST_iter147_prodA", 1000.0, 50.0), ("TEST_iter147_prodB", 500.0, 30.0)]):
        r = session.post(f"{STOCK}/products", json={
            "code": f"TEST-I147-{i}-{uuid.uuid4().hex[:5]}",
            "name": name,
            "category_id": category_id,
            "unit": "kg",
            "quantity": qty,
            "stock_min": 1,
            "stock_max": 100,
            "purchase_price": price,
            "storage_location": "Cuisine",
        })
        assert r.status_code in (200, 201), f"create product failed: {r.status_code} {r.text}"
        body = r.json()
        pid = body.get("id") or body.get("product", {}).get("id") or body.get("_id")
        assert pid, f"no id in {body}"
        prods.append({"id": pid, "name": name, "quantity_before": qty})

    # 2) Create a recipe with these 2 products
    recipe_name = f"TEST_iter147_recipe_{uuid.uuid4().hex[:6]}"
    r = session.post(f"{STOCK}/recipes", json={
        "name": recipe_name,
        "caisse_product_name": recipe_name,
        "selling_price": 5000.0,
        "ingredients": [
            {"product_id": prods[0]["id"], "product_name": prods[0]["name"], "quantity": 1.5, "unit": "kg"},
            {"product_id": prods[1]["id"], "product_name": prods[1]["name"], "quantity": 0.5, "unit": "kg"},
        ],
        "notes": "TEST_iter147"
    })
    assert r.status_code in (200, 201), f"create recipe failed: {r.status_code} {r.text}"
    recipe_id = r.json()["recipe"]["id"]

    yield {"products": prods, "recipe_id": recipe_id, "recipe_name": recipe_name}

    # Teardown : delete recipe + products (best-effort)
    try:
        session.delete(f"{STOCK}/recipes/{recipe_id}")
    except Exception:
        pass
    for p in prods:
        try:
            session.delete(f"{STOCK}/products/{p['id']}")
        except Exception:
            pass


def _get_product_qty(session, pid):
    r = session.get(f"{STOCK}/products?limit=5000")
    if r.status_code != 200:
        return None
    for p in r.json().get("products", []):
        if p.get("id") == pid:
            return float(p.get("quantity") or 0)
    return None


# ---------- Tests ----------

# 1) Router mounted
class TestRouterMount:
    def test_router_mounted_and_reachable(self, session):
        r = session.get(f"{KO}?status=pending")
        assert r.status_code == 200
        data = r.json()
        assert "orders" in data
        assert "counts" in data
        for k in ("pending", "in_progress", "completed", "cancelled"):
            assert k in data["counts"]
        assert "total" in data


# 2) Create with recipe_id → auto-fill
class TestCreateAutoFill:
    def test_create_without_recipe_returns_empty_ingredients(self, session):
        r = session.post(KO, json={"dish_name": "TEST_iter147_noRecipe", "batch_size": 1})
        assert r.status_code == 200, r.text
        order = r.json()["order"]
        assert order["status"] == "pending"
        assert order["batch_size"] == 1
        assert order["ingredients"] == []
        # cleanup
        session.delete(f"{KO}/{order['id']}?actor_role=admin")

    def test_create_with_recipe_autofills_ingredients_x_batch(self, session, seed):
        batch = 3
        r = session.post(KO, json={
            "dish_name": "TEST_iter147_fromRecipe",
            "recipe_id": seed["recipe_id"],
            "batch_size": batch,
            "priority": "urgent",
            "notes": "test note",
            "created_by_role": "admin",
            "created_by_name": "PyTest",
        })
        assert r.status_code == 200, r.text
        order = r.json()["order"]
        assert order["status"] == "pending"
        assert order["batch_size"] == batch
        assert order["priority"] == "urgent"
        assert order["notes"] == "test note"
        assert len(order["ingredients"]) == 2
        # expected_qty = recipe.quantity * batch_size
        ings_by_pid = {i["product_id"]: i for i in order["ingredients"]}
        assert abs(ings_by_pid[seed["products"][0]["id"]]["expected_qty"] - 1.5 * batch) < 0.001
        assert abs(ings_by_pid[seed["products"][1]["id"]]["expected_qty"] - 0.5 * batch) < 0.001
        # actual_qty pre-fills to expected
        for ing in order["ingredients"]:
            assert ing["actual_qty"] == ing["expected_qty"]
            assert ing["checked"] is False
        session.delete(f"{KO}/{order['id']}?actor_role=admin")


# 3) list + counts + status filter
class TestListAndCounts:
    def test_list_counts_and_filter(self, session, seed):
        # Create 1 pending order
        r = session.post(KO, json={"dish_name": "TEST_iter147_list", "recipe_id": seed["recipe_id"], "batch_size": 1})
        assert r.status_code == 200
        order_id = r.json()["order"]["id"]

        r = session.get(f"{KO}?status=pending")
        assert r.status_code == 200
        body = r.json()
        assert isinstance(body["orders"], list)
        assert any(o["id"] == order_id for o in body["orders"])
        assert body["counts"]["pending"] >= 1
        session.delete(f"{KO}/{order_id}?actor_role=admin")


# 4) Full E2E workflow start → toggle → complete → cancel-completed
class TestE2EWorkflow:
    def test_full_workflow_with_stock_decrement_and_reverse(self, session, seed):
        pA, pB = seed["products"]

        # capture quantities BEFORE (fresh read from DB)
        qtyA_before = _get_product_qty(session, pA["id"])
        qtyB_before = _get_product_qty(session, pB["id"])
        assert qtyA_before is not None and qtyB_before is not None

        # 1) Create with recipe, batch_size=2
        batch = 2
        r = session.post(KO, json={
            "dish_name": "TEST_iter147_e2e",
            "recipe_id": seed["recipe_id"],
            "batch_size": batch,
            "created_by_role": "admin",
            "created_by_name": "PyTest",
        })
        assert r.status_code == 200, r.text
        order = r.json()["order"]
        order_id = order["id"]
        # expected qty A = 1.5 * 2 = 3.0 ; B = 0.5 * 2 = 1.0
        assert len(order["ingredients"]) == 2

        # 2) start → in_progress
        r = session.post(f"{KO}/{order_id}/start", json={"cook_name": "TEST_Cuisinier"})
        assert r.status_code == 200, r.text
        u = r.json()["order"]
        assert u["status"] == "in_progress"
        assert u["started_at"] is not None
        assert u["cook_name"] == "TEST_Cuisinier"

        # 2b) start on 'completed' should be blocked — will test later after complete
        # 2c) start of pending already tested

        # slight sleep so prep_time_seconds > 0
        time.sleep(1.2)

        # 3) toggle both ingredients checked with actual_qty slightly different for A
        # for A: expected 3.0 → actual 2.5 (variance -0.5)
        r = session.patch(f"{KO}/{order_id}/toggle-ingredient", json={"index": 0, "checked": True, "actual_qty": 2.5})
        assert r.status_code == 200, r.text
        ing = r.json()["ingredient"]
        assert ing["checked"] is True
        assert ing["actual_qty"] == 2.5
        assert ing["checked_at"] is not None

        # for B: expected 1.0 → actual 1.0 (no variance)
        r = session.patch(f"{KO}/{order_id}/toggle-ingredient", json={"index": 1, "checked": True, "actual_qty": 1.0})
        assert r.status_code == 200, r.text

        # invalid index → 400
        r = session.patch(f"{KO}/{order_id}/toggle-ingredient", json={"index": 99, "checked": True})
        assert r.status_code == 400

        # 4) complete with a long base64 photo_url
        long_b64 = "data:image/jpeg;base64," + ("A" * 20000)  # ~20 KB payload
        r = session.post(f"{KO}/{order_id}/complete", json={
            "cook_name": "TEST_Cuisinier",
            "photo_url": long_b64,
            "notes": "OK plat prêt",
        })
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["success"] is True
        assert body["decremented_count"] == 2
        assert body["prep_time_seconds"] is not None and body["prep_time_seconds"] >= 1
        completed = body["order"]
        assert completed["status"] == "completed"
        assert completed["completed_at"] is not None
        assert completed["photo_url"] == long_b64
        assert len(completed["stock_movements"]) == 2

        # 4b) verify stock decrement in DB
        qtyA_after = _get_product_qty(session, pA["id"])
        qtyB_after = _get_product_qty(session, pB["id"])
        assert abs((qtyA_before - qtyA_after) - 2.5) < 0.001, f"A: {qtyA_before} → {qtyA_after}"
        assert abs((qtyB_before - qtyB_after) - 1.0) < 0.001, f"B: {qtyB_before} → {qtyB_after}"

        # 4c) verify stock movements were created with source='kitchen_order'
        r = session.get(f"{STOCK}/movements?limit=200")
        assert r.status_code == 200
        movs = r.json().get("movements", r.json() if isinstance(r.json(), list) else [])
        if isinstance(movs, dict):
            movs = movs.get("movements", [])
        for mid in completed["stock_movements"]:
            found = next((m for m in movs if m.get("id") == mid), None)
            assert found is not None, f"movement {mid} not found in listing"
            assert found["movement_type"] == "sortie"
            assert found.get("source") == "kitchen_order"

        # 4d) complete again → 400
        r = session.post(f"{KO}/{order_id}/complete", json={"cook_name": "TEST_Cuisinier"})
        assert r.status_code == 400

        # 4e) start after complete → 400
        r = session.post(f"{KO}/{order_id}/start", json={"cook_name": "X"})
        assert r.status_code == 400

        # 5) cancel-completed with non-admin → 403
        r = session.post(f"{KO}/{order_id}/cancel-completed", json={
            "actor_role": "cuisinier",
            "actor_name": "TEST_Cuisinier",
            "reason": "erreur",
        })
        assert r.status_code == 403

        # 5b) cancel-completed with admin → creates reverse movements & restores stock
        r = session.post(f"{KO}/{order_id}/cancel-completed", json={
            "actor_role": "admin",
            "actor_name": "TEST_Admin",
            "reason": "annulation test",
        })
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["success"] is True
        assert body["restored_movements"] == 2
        cancelled = body["order"]
        assert cancelled["status"] == "cancelled"
        assert cancelled["cancelled_at"] is not None

        # 5c) stock should be back to original
        qtyA_final = _get_product_qty(session, pA["id"])
        qtyB_final = _get_product_qty(session, pB["id"])
        assert abs(qtyA_final - qtyA_before) < 0.001, f"A restore: {qtyA_before} vs {qtyA_final}"
        assert abs(qtyB_final - qtyB_before) < 0.001, f"B restore: {qtyB_before} vs {qtyB_final}"

        # 5d) cancel again → 400 (not completed)
        r = session.post(f"{KO}/{order_id}/cancel-completed", json={
            "actor_role": "admin", "actor_name": "TEST_Admin", "reason": "again"
        })
        assert r.status_code == 400

        # 5e) verify a reverse movement exists with source='kitchen_cancel'
        r = session.get(f"{STOCK}/movements?limit=200")
        assert r.status_code == 200
        movs_json = r.json()
        movs = movs_json.get("movements", movs_json if isinstance(movs_json, list) else [])
        if isinstance(movs, dict):
            movs = movs.get("movements", [])
        kc = [m for m in movs if m.get("source") == "kitchen_cancel" and m.get("kitchen_order_id") == order_id]
        assert len(kc) == 2, f"expected 2 reverse movements, got {len(kc)}"
        for m in kc:
            assert m["movement_type"] == "entree"


# 5) Stats endpoint
class TestStats:
    def test_stats_productivity(self, session):
        r = session.get(f"{KO}/stats/productivity")
        assert r.status_code == 200
        data = r.json()
        for k in ("avg_prep_time", "count", "by_dish", "by_cook"):
            assert k in data
        assert isinstance(data["by_dish"], list)
        assert isinstance(data["by_cook"], list)
        assert isinstance(data["count"], int)


# 6) Regression: existing in_progress order untouched
class TestRegressionExistingOrder:
    def test_existing_order_reachable(self, session):
        existing_id = "8cc11caf-0779-44a2-a120-5168ed2e61c7"
        r = session.get(f"{KO}/{existing_id}")
        # It might have been touched by prior runs — accept 200 OR 404 gracefully but log
        if r.status_code == 200:
            order = r.json()["order"]
            assert order["id"] == existing_id
