# Stock simplifié (iter168): Arrivages (purchases -> portion) + Déstockage manuel
import os
import pytest
import requests
from dotenv import load_dotenv
from pymongo import MongoClient

load_dotenv('/app/frontend/.env')
load_dotenv('/app/backend/.env')
BASE_URL = os.environ.get('REACT_APP_BACKEND_URL').rstrip('/')
API = f"{BASE_URL}/api"
NAME = "TEST_iter168 poulet"

_mongo = MongoClient(os.environ.get('MONGO_URL'))[os.environ.get('DB_NAME')]
STATE = {"expense_ids": [], "product_id": None, "movement_ids": []}


def _create_purchase(name, qty, unit, price):
    r = requests.post(f"{API}/expenses", params={"actor_name": "Admin", "actor_role": "admin"}, json={
        "category": "cuisine", "description": f"{name} achat", "amount": qty * price, "requested_by": "Admin",
        "is_group": True, "supplier": "TEST_iter168_supplier",
        "items": [{"category": "cuisine", "description": name, "quantity": qty, "unit": unit,
                   "unit_price": price, "amount": qty * price}],
    }, timeout=30)
    assert r.status_code == 200, r.text
    eid = r.json()["expense"]["id"]
    STATE["expense_ids"].append(eid)
    return eid


def _arrival_for(eid):
    r = requests.get(f"{API}/stock/arrivals", timeout=30)
    assert r.status_code == 200
    arr = [a for a in r.json()["arrivals"] if a["expense_id"] == eid]
    return arr[0] if arr else None


@pytest.fixture(scope="module", autouse=True)
def cleanup():
    yield
    eids = STATE["expense_ids"]
    pids = list({m["product_id"] for m in _mongo.stock_movements.find({"expense_id": {"$in": eids}}, {"product_id": 1})})
    if STATE["product_id"]:
        pids.append(STATE["product_id"])
    _mongo.stock_movements.delete_many({"product_id": {"$in": pids}})
    _mongo.stock_movements.delete_many({"expense_id": {"$in": eids}})
    _mongo.stock_purchases.delete_many({"expense_id": {"$in": eids}})
    _mongo.stock_portionnement_queue.delete_many({"expense_id": {"$in": eids}})
    _mongo.portion_product_overrides.delete_many({"stock_product_id": {"$in": pids}})
    _mongo.purchase_price_history.delete_many({"expense_id": {"$in": eids}})
    _mongo.stock_products.delete_many({"id": {"$in": pids}})
    _mongo.expenses.delete_many({"id": {"$in": eids}})
    _mongo.audit_logs.delete_many({"$or": [{"doc_id": {"$in": eids}}, {"entity_id": {"$in": eids}}, {"snapshot.id": {"$in": eids}}]})


class TestArrivalsAndManual:
    def test_01_first_purchase_listed(self):
        eid = _create_purchase(NAME, 8, "kg", 1500)
        a = _arrival_for(eid)
        assert a, "arrival not listed"
        assert a["portioned"] is False and a["manual_destock"] is False
        assert a["product_unit"] == "kg" and a["quantity"] == 8
        STATE["product_id"] = a["product_id"]
        STATE["mov1"] = a["movement_id"]

    def test_02_portion_first(self):
        r = requests.post(f"{API}/stock/arrivals/{STATE['mov1']}/portion", json={"portions_obtained": 40})
        assert r.status_code == 200, r.text
        p = r.json()["product"]
        assert p["unit"] == "portion" and p["quantity"] == 40 and p["purchase_price"] == 300
        assert r.json()["portions_per_unit"] == 5
        a = _arrival_for(STATE["expense_ids"][0])
        assert a["portioned"] is True and a["portions_obtained"] == 40
        assert _mongo.stock_movements.find_one({"product_id": STATE["product_id"], "movement_type": "conversion"})
        ov = _mongo.portion_product_overrides.find_one({"stock_product_id": STATE["product_id"]})
        assert ov and ov["portions_per_unit"] == 5

    def test_03_portion_twice_400(self):
        r = requests.post(f"{API}/stock/arrivals/{STATE['mov1']}/portion", json={"portions_obtained": 40})
        assert r.status_code == 400

    def test_04_portion_zero_400(self):
        r = requests.post(f"{API}/stock/arrivals/{STATE['mov1']}/portion", json={"portions_obtained": 0})
        assert r.status_code == 400

    def test_05_second_purchase_adjust(self):
        eid = _create_purchase(NAME, 2, "kg", 1500)
        a = _arrival_for(eid)
        assert a and a["product_id"] == STATE["product_id"] and a["portioned"] is False
        r = requests.post(f"{API}/stock/arrivals/{a['movement_id']}/portion", json={"portions_obtained": 10})
        assert r.status_code == 200, r.text
        p = r.json()["product"]
        assert p["quantity"] == 50
        # L'achat a été converti automatiquement (2 kg × 5 = 10 portions attendues) : pas d'écart → pas d'ajustement
        mv = _mongo.stock_movements.find_one({"id": a["movement_id"]})
        assert mv["purchase_qty"] == 2 and mv["quantity"] == 10 and mv["portioned"] is True
        STATE["price_after_second"] = p["purchase_price"]

    def test_06_price_per_portion_kept_after_second_purchase(self):
        # purchase_price should stay per-portion (300), not per-kg (1500)
        assert STATE.get("price_after_second") == 300, f"purchase_price={STATE.get('price_after_second')}"

    def test_07_manual_flag_and_consume(self):
        pid = STATE["product_id"]
        r = requests.patch(f"{API}/stock/products/{pid}/manual-destock", json={"manual": True})
        assert r.status_code == 200
        lst = requests.get(f"{API}/stock/manual-destock").json()
        assert any(i["id"] == pid for i in lst["items"])
        r = requests.post(f"{API}/stock/manual-destock/{pid}/consume", json={"quantity": 10})
        assert r.status_code == 200 and r.json()["new_quantity"] == 40
        mv = r.json()["movement"]
        assert mv["movement_type"] == "sortie" and mv["manual_destock"] is True
        it = [i for i in requests.get(f"{API}/stock/manual-destock").json()["items"] if i["id"] == pid][0]
        cc = it["current_cycle"]
        assert cc["start_qty"] == 50 and cc["end_qty"] == 40 and cc["days"] == 1
        assert it["avg_daily"] == 10 and it["coverage_days"] == 4

    def test_08_consume_zero_400(self):
        r = requests.post(f"{API}/stock/manual-destock/{STATE['product_id']}/consume", json={"quantity": 0})
        assert r.status_code == 400

    def test_09_unflag(self):
        pid = STATE["product_id"]
        r = requests.patch(f"{API}/stock/products/{pid}/manual-destock", json={"manual": False})
        assert r.status_code == 200
        lst = requests.get(f"{API}/stock/manual-destock").json()
        assert not any(i["id"] == pid for i in lst["items"])

    def test_10_404s(self):
        assert requests.patch(f"{API}/stock/products/nope/manual-destock", json={"manual": True}).status_code == 404
        assert requests.post(f"{API}/stock/arrivals/nope/portion", json={"portions_obtained": 3}).status_code == 404
        assert requests.post(f"{API}/stock/manual-destock/nope/consume", json={"quantity": 1}).status_code == 404
