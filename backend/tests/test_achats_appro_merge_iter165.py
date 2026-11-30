# Achats & Appro merge: purchases enter stock immediately on admin validation (iter 165)
import os
import uuid
import asyncio
from datetime import datetime, timezone

import pytest
import requests
from dotenv import load_dotenv

load_dotenv("/app/frontend/.env")
load_dotenv("/app/backend/.env")
BASE_URL = os.environ.get("REACT_APP_BACKEND_URL").rstrip("/")
API = f"{BASE_URL}/api"

CREATED_EXPENSES = []
CREATED_NAMES = []


def _rand():
    return uuid.uuid4().hex[:6]


def _item(desc, cat="cuisine", etype="achat", qty=2, pu=1000):
    return {"category": cat, "description": desc, "quantity": qty, "unit_price": pu,
            "amount": qty * pu, "expense_type": etype}


def _create(items, actor_role="manager", actor_name="gerante", etype="achat", cat="cuisine"):
    total = sum(i["amount"] for i in items)
    payload = {
        "category": cat, "description": items[0]["description"], "amount": total,
        "quantity": 1, "unit_price": total, "requested_by": actor_name, "is_group": True,
        "items": items, "expense_type": etype, "to_stock": False, "supplier": "TEST_merge_supplier",
    }
    r = requests.post(f"{API}/expenses", params={"actor_name": actor_name, "actor_role": actor_role}, json=payload)
    assert r.status_code == 200, r.text
    exp = r.json()["expense"]
    CREATED_EXPENSES.append(exp["id"])
    return exp


def _products(name):
    r = requests.get(f"{API}/stock/products", params={"search": name})
    assert r.status_code == 200
    return [p for p in r.json()["products"] if p["name"] == name]


@pytest.fixture(scope="module", autouse=True)
def cleanup():
    yield
    from motor.motor_asyncio import AsyncIOMotorClient

    async def _clean():
        c = AsyncIOMotorClient(os.environ["MONGO_URL"])
        db = c[os.environ["DB_NAME"]]
        ids = list(CREATED_EXPENSES)
        prod_ids = [p["id"] async for p in db.stock_products.find(
            {"auto_created_from_expense": {"$in": ids}}, {"id": 1})]
        await db.stock_movements.delete_many({"expense_id": {"$in": ids}})
        await db.stock_purchases.delete_many({"expense_id": {"$in": ids}})
        await db.shopping_list_items.delete_many({"expense_id": {"$in": ids}})
        await db.purchase_price_history.delete_many({"expense_id": {"$in": ids}})
        await db.stock_portionnement_queue.delete_many({"expense_id": {"$in": ids}})
        await db.stock_products.delete_many({"id": {"$in": prod_ids}})
        await db.expenses.delete_many({"id": {"$in": ids}})
        c.close()
    asyncio.run(_clean())


class TestManagerApprovalFlow:
    def test_pending_then_approve_then_complete(self):
        name = f"TEST_merge_{_rand()}"
        exp = _create([_item(name)])
        assert exp["status"] == "pending"
        assert _products(name) == []

        r = requests.put(f"{API}/expenses/{exp['id']}", json={"status": "approved", "approved_by": "Admin"})
        assert r.status_code == 200, r.text
        e = r.json()["expense"]
        assert e["status"] == "approved"
        assert e.get("stock_reception_status") == "received"
        prods = _products(name)
        assert len(prods) == 1 and prods[0]["quantity"] == 2

        aw = requests.get(f"{API}/stock/receptions/awaiting").json()
        assert exp["id"] not in [x["id"] for x in aw["expenses"]]

        r = requests.put(f"{API}/expenses/{exp['id']}", json={"status": "completed"})
        assert r.status_code == 200
        assert r.json()["expense"]["status"] == "completed"
        prods = _products(name)
        assert len(prods) == 1 and prods[0]["quantity"] == 2  # idempotent

    def test_reapprove_no_double(self):
        name = f"TEST_merge_{_rand()}"
        exp = _create([_item(name, qty=3)])
        requests.put(f"{API}/expenses/{exp['id']}", json={"status": "approved", "approved_by": "Admin"})
        requests.put(f"{API}/expenses/{exp['id']}", json={"status": "admin_review"})
        requests.put(f"{API}/expenses/{exp['id']}", json={"status": "approved", "approved_by": "Admin"})
        prods = _products(name)
        assert len(prods) == 1 and prods[0]["quantity"] == 3


class TestAdminDirect:
    def test_admin_direct_enters_stock(self):
        name = f"TEST_merge_{_rand()}"
        exp = _create([_item(name)], actor_role="admin", actor_name="Admin")
        assert exp["status"] == "completed"  # iter166: admin direct = completed
        prods = _products(name)
        assert len(prods) == 1 and prods[0]["quantity"] == 2
        g = requests.get(f"{API}/expenses").json()
        lst = g if isinstance(g, list) else g.get("expenses", [])
        found = [x for x in lst if x["id"] == exp["id"]]
        if found:
            assert found[0].get("stock_reception_status") == "received"


class TestPaiementExcluded:
    def test_paiement_expense_no_stock(self):
        name = f"TEST_merge_pay_{_rand()}"
        exp = _create([_item(name, cat="paiement", etype="paiement")], etype="paiement", cat="paiement")
        r = requests.put(f"{API}/expenses/{exp['id']}", json={"status": "approved", "approved_by": "Admin"})
        assert r.status_code == 200
        assert r.json()["expense"].get("stock_reception_status") != "received"
        assert _products(name) == []

    def test_mixed_group_only_achat(self):
        pay = f"TEST_merge_pay_{_rand()}"
        ach = f"TEST_merge_{_rand()}"
        exp = _create([_item(pay, cat="paiement", etype="paiement", qty=1), _item(ach, qty=4)])
        r = requests.put(f"{API}/expenses/{exp['id']}", json={"status": "approved", "approved_by": "Admin"})
        assert r.status_code == 200
        assert _products(pay) == []
        p = _products(ach)
        assert len(p) == 1 and p[0]["quantity"] == 4

    def test_struck_item_not_stocked(self):
        a = f"TEST_merge_{_rand()}"
        b = f"TEST_merge_{_rand()}"
        exp = _create([_item(a), _item(b)])
        items = exp["items"]
        items[1]["struck"] = True
        r = requests.put(f"{API}/expenses/{exp['id']}", json={"status": "approved", "approved_by": "Admin", "items": items})
        assert r.status_code == 200
        assert len(_products(a)) == 1
        assert _products(b) == []


class TestDashboardKpi:
    def test_dashboard_to_receive(self):
        now = datetime.now(timezone.utc)
        name = f"TEST_merge_{_rand()}"
        exp = _create([_item(name)], actor_role="admin", actor_name="Admin")
        r = requests.get(f"{API}/expenses/dashboard", params={"year": now.year, "month": now.month})
        assert r.status_code == 200, r.text
        d = r.json()
        assert "to_receive" in d and d["to_receive"]["count"] >= 1
        r2 = requests.get(f"{API}/expenses/dashboard/detail", params={"kpi": "to_receive", "year": now.year, "month": now.month})
        assert r2.status_code == 200, r2.text
        dd = r2.json()
        assert dd["title"].startswith("Entrés en stock")
        lst = dd.get("documents") or dd.get("items") or dd.get("expenses") or []
        assert exp["id"] in [x.get("id") for x in lst], list(dd.keys())
        assert len(lst) == d["to_receive"]["count"]
