# Achat direct admin (iter 166): admin-created expense is completed+paid+stocked immediately; manager stays pending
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
PERIOD = datetime.now(timezone.utc).strftime("%Y-%m")

CREATED = []


def _name():
    return f"TEST_iter166_{uuid.uuid4().hex[:6]}"


def _create(name, role, actor, qty=2, pu=1000):
    items = [{"category": "cuisine", "description": name, "quantity": qty, "unit_price": pu,
              "amount": qty * pu, "expense_type": "achat"}]
    payload = {"category": "cuisine", "description": name, "amount": qty * pu, "quantity": 1,
               "unit_price": qty * pu, "requested_by": actor, "is_group": True, "items": items,
               "expense_type": "achat", "destination": "cuisine", "to_stock": False,
               "supplier": "TEST_iter166_supplier"}
    r = requests.post(f"{API}/expenses", params={"actor_name": actor, "actor_role": role}, json=payload)
    assert r.status_code == 200, r.text
    exp = r.json()["expense"]
    CREATED.append(exp["id"])
    return exp


def _products(name):
    r = requests.get(f"{API}/stock/products", params={"search": name})
    assert r.status_code == 200
    return [p for p in r.json()["products"] if p["name"] == name]


def _dash():
    r = requests.get(f"{API}/expenses/dashboard", params={"period": PERIOD})
    assert r.status_code == 200, r.text
    return r.json()


@pytest.fixture(scope="module", autouse=True)
def cleanup():
    yield
    from motor.motor_asyncio import AsyncIOMotorClient

    async def _clean():
        c = AsyncIOMotorClient(os.environ["MONGO_URL"])
        db = c[os.environ["DB_NAME"]]
        ids = list(CREATED)
        prod_ids = [p["id"] async for p in db.stock_products.find(
            {"auto_created_from_expense": {"$in": ids}}, {"id": 1})]
        for coll in ("stock_movements", "stock_purchases", "shopping_list_items",
                     "purchase_price_history", "stock_portionnement_queue"):
            await db[coll].delete_many({"expense_id": {"$in": ids}})
        await db.stock_movements.delete_many({"product_id": {"$in": prod_ids}})
        await db.stock_products.delete_many({"id": {"$in": prod_ids}})
        await db.expenses.delete_many({"id": {"$in": ids}})
        c.close()
    asyncio.run(_clean())


class TestAdminDirect:
    def test_admin_completed_paid_stocked_and_kpis(self):
        before = _dash()
        name = _name()
        exp = _create(name, "admin", "Admin")
        assert exp["status"] == "completed"
        assert exp["is_paid"] is True
        assert exp["completed_at"] and exp["paid_at"]
        assert exp["to_stock"] is True
        prods = _products(name)
        assert len(prods) == 1 and prods[0]["quantity"] == 2
        after = _dash()
        print("before", before["kpis"] if "kpis" in before else before.get("to_receive"))
        kb = before.get("kpis", before)
        ka = after.get("kpis", after)
        assert ka["to_receive"]["count"] == kb["to_receive"]["count"] + 1
        assert ka["to_pay"]["count"] == kb["to_pay"]["count"]
        assert ka["to_process"]["count"] == kb["to_process"]["count"]

    def test_delete_reverses_stock(self):
        name = _name()
        exp = _create(name, "admin", "Admin", qty=3)
        assert _products(name)[0]["quantity"] == 3
        r = requests.delete(f"{API}/expenses/{exp['id']}")
        assert r.status_code == 200, r.text
        prods = _products(name)
        assert len(prods) == 1 and prods[0]["quantity"] == 0
        pid = prods[0]["id"]
        CREATED.append(exp["id"])  # keep id for cleanup of related data
        from motor.motor_asyncio import AsyncIOMotorClient

        async def _mv():
            c = AsyncIOMotorClient(os.environ["MONGO_URL"])
            db = c[os.environ["DB_NAME"]]
            mv = [m async for m in db.stock_movements.find({"product_id": pid}, {"_id": 0})]
            c.close()
            return mv
        mvs = asyncio.run(_mv())
        types = [m.get("type") or m.get("movement_type") for m in mvs]
        print("movements", types)
        assert any(t == "sortie" for t in types), types


class TestManager:
    def test_manager_pending_no_stock(self):
        name = _name()
        exp = _create(name, "manager", "gerante")
        assert exp["status"] == "pending"
        assert exp["is_paid"] is False
        assert not exp.get("completed_at")
        assert _products(name) == []
