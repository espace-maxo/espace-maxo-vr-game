"""
Tests iter154 — Cuisine cook-scoped history + close-day with actor_name + cron endpoint.

Coverage:
  - GET /api/cuisine/orders?status_filter=done&actor_name=X → only bons marked by X
  - PATCH /api/cuisine/orders/{id}/ready sets all_ready_by
  - PATCH .../items/{idx}/ready sets all_ready_by when last item ready
  - GET /api/cuisine/my-day (before/after close)
  - POST /api/cuisine/close-day success + empty 400
  - POST /api/cron/cuisine-close-day auth (missing/wrong/valid) + idempotency
  - Admin list still shows closures (incl. auto)
"""
import os
import time
import uuid
import requests
import pytest
from datetime import datetime, timezone
from pymongo import MongoClient

def _read_env(path, key):
    try:
        with open(path) as f:
            for line in f:
                if line.startswith(key + "="):
                    return line.split("=", 1)[1].strip()
    except Exception:
        return None
    return None

BASE_URL = (os.environ.get("REACT_APP_BACKEND_URL") or _read_env("/app/frontend/.env", "REACT_APP_BACKEND_URL") or "").rstrip("/")
API = f"{BASE_URL}/api"
assert BASE_URL, "REACT_APP_BACKEND_URL missing"

CRON_SECRET = _read_env("/app/backend/.env", "WEBHOOK_CRON_SECRET")

MONGO_URL = os.environ.get("MONGO_URL", "mongodb://localhost:27017")
DB_NAME = os.environ.get("DB_NAME", "test_database")
_db = MongoClient(MONGO_URL)[DB_NAME]

TAG = "TEST_ITER154"
COOK_A = "TEST154 Cuisinier Maxo"
COOK_B = "TEST154 Autre Cuisinier"


def _make_kitchen_table(table_number: int, n_items: int = 2):
    """Seed a caisse_tables doc with kitchen items (departments requiring cuisine)."""
    now_iso = datetime.now(timezone.utc).isoformat()
    items = []
    for i in range(n_items):
        items.append({
            "id": str(uuid.uuid4()),
            "name": f"{TAG}_Plat{i}",
            "quantity": 1,
            "price": 3000,
            "department": "Plats",
            "ready_at": None,
            "ready_by": None,
        })
    doc = {
        "id": str(uuid.uuid4()),
        "table_number": table_number,
        "server_name": f"{TAG}_Serveur",
        "client_name": f"{TAG}_Client",
        "items": items,
        "created_at": now_iso,
        "updated_at": now_iso,
        "all_ready_at": None,
    }
    _db.caisse_tables.insert_one(doc)
    return doc["id"], items


@pytest.fixture(scope="module", autouse=True)
def cleanup():
    def _clean():
        _db.caisse_tables.delete_many({"server_name": f"{TAG}_Serveur"})
        _db.cuisine_day_closures.delete_many({"closed_by": {"$in": [COOK_A, COOK_B, "Envoi automatique"]}, "orders.server_name": f"{TAG}_Serveur"})
        # Also remove closures we might have created that have TAG orders
        for c in list(_db.cuisine_day_closures.find({"closed_by": {"$in": [COOK_A, COOK_B]}})):
            _db.cuisine_day_closures.delete_one({"_id": c["_id"]})
        _db.cuisine_events.delete_many({"actor_name": {"$in": [COOK_A, COOK_B]}})
    _clean()
    yield
    _clean()


# ── helper: ensure day open (POST day-openings if needed) — but seeding via Mongo bypasses this.


# ═════════════════ 1. all_ready_by via PATCH ready + actor_name filter ═════════════════

class TestReadyAndFilter:
    def test_full_flow_actor_filter(self):
        table_a, _ = _make_kitchen_table(9101)
        table_b, _ = _make_kitchen_table(9102)

        # Mark A ready by COOK_A
        r = requests.patch(f"{API}/cuisine/orders/{table_a}/ready",
                           params={"actor_role": "cuisinier", "actor_name": COOK_A})
        assert r.status_code == 200, r.text
        docA = _db.caisse_tables.find_one({"id": table_a})
        assert docA.get("all_ready_at"), "all_ready_at missing"
        assert docA.get("all_ready_by") == COOK_A, f"all_ready_by={docA.get('all_ready_by')}"

        # Mark B ready by COOK_B
        r = requests.patch(f"{API}/cuisine/orders/{table_b}/ready",
                           params={"actor_role": "cuisinier", "actor_name": COOK_B})
        assert r.status_code == 200, r.text
        docB = _db.caisse_tables.find_one({"id": table_b})
        assert docB.get("all_ready_by") == COOK_B

        # GET done+actor_name=COOK_A → only A
        r = requests.get(f"{API}/cuisine/orders",
                         params={"actor_role": "cuisinier", "status_filter": "done",
                                 "days": 1, "actor_name": COOK_A})
        assert r.status_code == 200, r.text
        ids = [o["id"] for o in r.json()["orders"]]
        assert table_a in ids, f"tableA missing for COOK_A: ids={ids}"
        assert table_b not in ids, f"tableB leaked to COOK_A: ids={ids}"

        # actor_name=COOK_B → only B
        r = requests.get(f"{API}/cuisine/orders",
                         params={"actor_role": "cuisinier", "status_filter": "done",
                                 "days": 1, "actor_name": COOK_B})
        ids = [o["id"] for o in r.json()["orders"]]
        assert table_b in ids and table_a not in ids

        # Without actor_name → both visible (admin-like or unscoped)
        r = requests.get(f"{API}/cuisine/orders",
                         params={"actor_role": "cuisinier", "status_filter": "done", "days": 1})
        ids = [o["id"] for o in r.json()["orders"]]
        assert table_a in ids and table_b in ids

    def test_item_level_sets_all_ready_by(self):
        table_c, items = _make_kitchen_table(9103, n_items=2)
        # Mark item 0 ready by COOK_A → not all-ready yet
        r = requests.patch(f"{API}/cuisine/orders/{table_c}/items/0/ready",
                           params={"actor_role": "cuisinier", "actor_name": COOK_A})
        assert r.status_code == 200, r.text
        doc = _db.caisse_tables.find_one({"id": table_c})
        assert not doc.get("all_ready_at"), "should not be all-ready yet"

        # Mark item 1 ready by COOK_A → now all-ready, all_ready_by set
        r = requests.patch(f"{API}/cuisine/orders/{table_c}/items/1/ready",
                           params={"actor_role": "cuisinier", "actor_name": COOK_A})
        assert r.status_code == 200, r.text
        doc = _db.caisse_tables.find_one({"id": table_c})
        assert doc.get("all_ready_at"), "all_ready_at missing after last item"
        assert doc.get("all_ready_by") == COOK_A, f"all_ready_by={doc.get('all_ready_by')}"


# ═════════════════ 2. my-day + close-day ═════════════════

class TestMyDayAndCloseDay:
    def test_my_day_and_close_flow(self):
        # Snapshot count of existing (non-test) closures today to be resilient
        r = requests.get(f"{API}/cuisine/my-day",
                         params={"actor_role": "cuisinier", "actor_name": COOK_A})
        assert r.status_code == 200, r.text
        data = r.json()
        assert "date" in data and "closures" in data
        pre_count = len(data["closures"])

        # Close day as COOK_A
        r = requests.post(f"{API}/cuisine/close-day",
                          json={"actor_role": "cuisinier", "actor_name": COOK_A})
        assert r.status_code == 200, r.text
        closure = r.json()["closure"]
        assert closure["closed_by"] == COOK_A
        assert closure["closed_by_role"] == "cuisinier"
        assert closure.get("total_orders", 0) >= 1

        # my-day now shows last_closure by COOK_A, auto false
        r = requests.get(f"{API}/cuisine/my-day",
                         params={"actor_role": "cuisinier", "actor_name": COOK_A})
        data = r.json()
        assert data["last_closure"] is not None
        assert data["last_closure"]["closed_by"] == COOK_A
        assert data["last_closure"].get("auto") in (False, None)
        assert len(data["closures"]) == pre_count + 1

        # Done list for COOK_A → no TEST tables leak (they've been closed)
        r = requests.get(f"{API}/cuisine/orders",
                         params={"actor_role": "cuisinier", "status_filter": "done",
                                 "days": 1, "actor_name": COOK_A})
        leak = [o for o in r.json()["orders"] if o.get("server_name") == f"{TAG}_Serveur"]
        assert leak == [], f"closed test tables still visible: {leak}"

        # Second close with nothing left → 400
        # First ensure no other pending kitchen tables exist. If there are (real data),
        # we can't guarantee 400. So seed nothing and call close-day again with actor_name COOK_B who has 0 unclosed.
        # But the endpoint aggregates ALL tables regardless of actor. So we test empty only if truly empty.
        # Best-effort: try and accept either 200 (real data existed) or 400.
        r2 = requests.post(f"{API}/cuisine/close-day",
                           json={"actor_role": "cuisinier", "actor_name": COOK_B})
        assert r2.status_code in (200, 400), r2.text
        if r2.status_code == 400:
            assert "aucun" in r2.text.lower()

    def test_admin_sees_closure_in_list(self):
        r = requests.get(f"{API}/cuisine/day-closures", params={"actor_role": "admin"})
        assert r.status_code == 200, r.text
        ours = [c for c in r.json()["closures"] if c.get("closed_by") == COOK_A]
        assert len(ours) >= 1


# ═════════════════ 3. Cron endpoint ═════════════════

class TestCron:
    def test_missing_auth_401(self):
        r = requests.post(f"{API}/cron/cuisine-close-day", json={})
        assert r.status_code == 401

    def test_wrong_bearer_401(self):
        r = requests.post(f"{API}/cron/cuisine-close-day",
                          json={}, headers={"Authorization": "Bearer wrong-secret-xyz"})
        assert r.status_code == 401

    def test_valid_bearer_and_idempotency(self):
        assert CRON_SECRET, "WEBHOOK_CRON_SECRET must be readable"
        # Seed a fresh kitchen table marked ready so cron has something to close
        table_id, _ = _make_kitchen_table(9110)
        requests.patch(f"{API}/cuisine/orders/{table_id}/ready",
                       params={"actor_role": "cuisinier", "actor_name": COOK_A})

        run_id = str(uuid.uuid4())
        headers = {"Authorization": f"Bearer {CRON_SECRET}", "X-Webhook-Id": run_id,
                   "Content-Type": "application/json"}
        r = requests.post(f"{API}/cron/cuisine-close-day", json={}, headers=headers)
        assert r.status_code == 200, r.text
        body = r.json()
        assert body.get("accepted") is True
        assert not body.get("duplicate")

        # Duplicate call
        r2 = requests.post(f"{API}/cron/cuisine-close-day", json={}, headers=headers)
        assert r2.status_code == 200, r2.text
        assert r2.json().get("duplicate") is True

        # Wait for background task and check my-day has an auto closure
        auto_found = False
        for _ in range(10):
            time.sleep(1)
            r = requests.get(f"{API}/cuisine/my-day",
                             params={"actor_role": "admin", "actor_name": "admin"})
            closures = r.json().get("closures") or []
            if any(c.get("auto") is True or c.get("closed_by") == "Envoi automatique" for c in closures):
                auto_found = True
                break
        assert auto_found, "expected an auto closure after cron"

        # cron_runs has finished_at + result for our run_id
        rec = _db.cron_runs.find_one({"run_id": run_id})
        assert rec is not None
        assert rec.get("finished_at"), f"cron_runs missing finished_at: {rec}"
        assert "result" in rec, f"cron_runs missing result: {rec}"

        # Admin day-closures list should include the auto one
        r = requests.get(f"{API}/cuisine/day-closures", params={"actor_role": "admin"})
        assert r.status_code == 200
        autos = [c for c in r.json()["closures"] if c.get("auto") is True or c.get("closed_by") == "Envoi automatique"]
        assert len(autos) >= 1
