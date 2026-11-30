# Tests: PUT /api/expenses/{id}/items — line-by-line edit of approved purchases + stock resync
import os
import uuid
import pytest
import requests
from pymongo import MongoClient


def _env(path, key):
    for line in open(path):
        if line.startswith(key + "="):
            return line.split("=", 1)[1].strip().strip('"')


BASE_URL = (os.environ.get("REACT_APP_BACKEND_URL") or _env("/app/frontend/.env", "REACT_APP_BACKEND_URL")).rstrip("/")
mdb = MongoClient(_env("/app/backend/.env", "MONGO_URL"))[_env("/app/backend/.env", "DB_NAME")]

TAG = uuid.uuid4().hex[:6].upper()
A = f"ZZQA {TAG} Tomate"
B = f"ZZQA {TAG} Oignon"
C = f"ZZQA {TAG} Poivron"
D = f"ZZQA {TAG} Ail"

created_ids = []


@pytest.fixture(scope="module")
def s():
    ss = requests.Session()
    ss.headers.update({"Content-Type": "application/json"})
    yield ss
    for eid in created_ids:
        ss.delete(f"{BASE_URL}/api/expenses/{eid}")
    # cleanup only stock products auto-created from our expenses
    for eid in created_ids:
        prods = list(mdb.stock_products.find({"auto_created_from_expense": eid}, {"id": 1}))
        pids = [p["id"] for p in prods]
        if pids:
            mdb.stock_movements.delete_many({"product_id": {"$in": pids}})
            mdb.stock_products.delete_many({"id": {"$in": pids}})


def _create(s, items, approve=True):
    amount = sum(i["quantity"] * i["unit_price"] for i in items)
    r = s.post(f"{BASE_URL}/api/expenses", json={
        "category": "cuisine", "description": f"ZZQA {TAG} achat commun", "amount": amount,
        "requested_by": "Administrateur", "is_group": True,
        "items": [dict(i, category="cuisine", amount=i["quantity"] * i["unit_price"]) for i in items],
    })
    assert r.status_code in (200, 201), r.text
    d = r.json()
    eid = d.get("id") or (d.get("expense") or {}).get("id")
    assert eid
    created_ids.append(eid)
    if approve:
        r = s.put(f"{BASE_URL}/api/expenses/{eid}", json={"status": "approved", "approved_by": "Administrateur"})
        assert r.status_code == 200, r.text
        assert r.json()["expense"]["status"] == "approved"
    return eid


def _qty(name):
    p = mdb.stock_products.find_one({"name": name, "is_active": True})
    return None if p is None else float(p.get("quantity") or 0)


class TestItemsEdit:
    def test_full_edit_flow(self, s):
        eid = _create(s, [
            {"description": A, "quantity": 2, "unit_price": 1000},
            {"description": B, "quantity": 3, "unit_price": 500},
            {"description": C, "quantity": 1, "unit_price": 2000},
        ])
        assert _qty(A) == 2 and _qty(B) == 3 and _qty(C) == 1
        new_items = [
            {"description": A, "quantity": 5, "unit_price": 1200},
            {"description": B, "quantity": 3, "unit_price": 600},
            {"description": D, "quantity": 4, "unit_price": 250},
        ]
        r = s.put(f"{BASE_URL}/api/expenses/{eid}/items", json={"items": new_items, "edited_by": "Administrateur", "reason": "QA"})
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["success"] is True
        exp = d["expense"]
        assert exp["amount"] == 5 * 1200 + 3 * 600 + 4 * 250
        assert len(exp["items_edit_history"]) == 1
        assert exp["items_edit_history"][0]["before_amount"] == 2000 + 1500 + 2000
        assert len(exp["original_items"]) == 3
        assert {i["description"] for i in exp["original_items"]} == {A, B, C}
        assert d["stock_synced"] == 3
        assert "_id" not in exp
        # stock reflects new quantities
        assert _qty(A) == 5
        assert _qty(B) == 3
        assert _qty(C) == 0  # removed line → back to previous (0, auto-created)
        assert _qty(D) == 4
        # persisted via GET list
        g = s.get(f"{BASE_URL}/api/expenses")
        assert g.status_code == 200
        data = g.json()
        lst = data if isinstance(data, list) else data.get("expenses", [])
        found = [e for e in lst if e.get("id") == eid]
        if found:
            assert found[0]["amount"] == 8800

        # second edit keeps original_items, history grows
        r2 = s.put(f"{BASE_URL}/api/expenses/{eid}/items", json={"items": [{"description": A, "quantity": 1, "unit_price": 1000}]})
        assert r2.status_code == 200
        e2 = r2.json()["expense"]
        assert len(e2["items_edit_history"]) == 2
        assert len(e2["original_items"]) == 3
        assert e2["amount"] == 1000
        assert _qty(A) == 1 and _qty(B) == 0 and _qty(D) == 0

    def test_struck_line_excluded(self, s):
        eid = _create(s, [{"description": f"ZZQA {TAG} Sel", "quantity": 1, "unit_price": 100}])
        r = s.put(f"{BASE_URL}/api/expenses/{eid}/items", json={"items": [
            {"description": f"ZZQA {TAG} Sel", "quantity": 2, "unit_price": 100},
            {"description": f"ZZQA {TAG} Sucre", "quantity": 2, "unit_price": 300, "struck": True},
        ]})
        assert r.status_code == 200
        assert r.json()["expense"]["amount"] == 200

    def test_pending_returns_400(self, s):
        eid = _create(s, [{"description": f"ZZQA {TAG} Pend", "quantity": 1, "unit_price": 100}], approve=False)
        r = s.put(f"{BASE_URL}/api/expenses/{eid}/items", json={"items": [{"description": "x", "quantity": 1, "unit_price": 1}]})
        assert r.status_code == 400

    def test_unknown_returns_404(self, s):
        r = s.put(f"{BASE_URL}/api/expenses/{uuid.uuid4()}/items", json={"items": [{"description": "x", "quantity": 1, "unit_price": 1}]})
        assert r.status_code == 404

    def test_empty_items_400(self, s):
        eid = _create(s, [{"description": f"ZZQA {TAG} Empty", "quantity": 1, "unit_price": 100}])
        r = s.put(f"{BASE_URL}/api/expenses/{eid}/items", json={"items": []})
        assert r.status_code == 400
        r = s.put(f"{BASE_URL}/api/expenses/{eid}/items", json={"items": [{"description": "   ", "quantity": 1, "unit_price": 1}]})
        assert r.status_code == 400
