# Race fix: PUT /caisse/tables/{id} must preserve cook's ready_at / all_ready_at (iter 163)
import os
from datetime import datetime, timezone, timedelta
import pytest
import requests

BASE_URL = os.environ.get('REACT_APP_BACKEND_URL').rstrip('/')
TODAY = datetime.now(timezone.utc).strftime("%Y-%m-%d")
TODAY_P1 = (datetime.now(timezone.utc) + timedelta(hours=1)).strftime("%Y-%m-%d")
SERVER_ID = "TEST_srv_iter163"
created = []


@pytest.fixture(scope="module")
def s():
    sess = requests.Session()
    for d in {TODAY, TODAY_P1}:
        sess.post(f"{BASE_URL}/api/day-openings/{d}/open", json={"opened_by": "Admin", "opened_by_role": "admin"})
    yield sess
    for tid in created:
        sess.delete(f"{BASE_URL}/api/caisse/tables/{tid}", params={"actor_role": "admin", "actor_name": "A", "force": "true", "reason": "TEST cleanup"})


def _dish(name, q=1):
    return {"id": f"TEST_{name}", "name": name, "price": 1000, "quantity": q, "department": "cuisine"}


def _get(s, tid):
    ts = s.get(f"{BASE_URL}/api/caisse/tables", params={"server_id": SERVER_ID}).json()["tables"]
    return next(t for t in ts if t["id"] == tid)


def _mk(s, num):
    r = s.post(f"{BASE_URL}/api/caisse/tables", json={"table_number": num, "server_id": SERVER_ID, "server_name": "TEST_srv",
                                                       "items": [_dish("TEST_Poulet"), {"id": "b", "name": "TEST_Biere", "price": 500, "quantity": 1, "department": "bar"}]})
    assert r.status_code == 200, r.text
    tid = r.json()["table"]["id"]
    created.append(tid)
    return tid


@pytest.mark.parametrize("num", [99, 88])
class TestReadyMerge:
    def test_stale_put_keeps_ready(self, s, num):
        tid = _mk(s, num)
        stale_items = _get(s, tid)["items"]
        r = s.patch(f"{BASE_URL}/api/cuisine/orders/{tid}/ready", params={"actor_role": "cuisinier", "actor_name": "cuisinier"})
        assert r.status_code == 200, r.text
        # manager autosave with stale items (no ready_at)
        for _ in range(3):
            r = s.put(f"{BASE_URL}/api/caisse/tables/{tid}", json={"items": stale_items}, params={"actor_role": "manager", "actor_name": "M"})
            assert r.status_code == 200, r.text
        t = _get(s, tid)
        assert t["all_ready_at"], "all_ready_at wiped by stale PUT"
        assert t["items"][0].get("ready_at"), "item ready_at wiped"
        assert t["items"][0].get("ready_by") == "cuisinier"
        done = s.get(f"{BASE_URL}/api/cuisine/orders", params={"status_filter": "active", "actor_role": "cuisinier"}).json()
        ids = [o.get("id") or o.get("table_id") for o in done.get("orders", [])]
        assert tid not in ids

        # add new dish → all_ready reset, only new dish unready
        r = s.put(f"{BASE_URL}/api/caisse/tables/{tid}", json={"items": stale_items + [_dish("TEST_Riz")]})
        assert r.status_code == 200
        t = _get(s, tid)
        assert t.get("all_ready_at") is None
        assert t["items"][0].get("ready_at")
        assert not t["items"][2].get("ready_at")
        act = s.get(f"{BASE_URL}/api/cuisine/orders", params={"status_filter": "active", "actor_role": "cuisinier"}).json()
        o = next((o for o in act.get("orders", []) if (o.get("id") or o.get("table_id")) == tid), None)
        assert o is not None, "bon did not reappear in active"
