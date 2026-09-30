"""
Iteration 157 regression tests
Covers:
  1) PUT /api/caisse/tables/{id} — adding a new (unready) kitchen item after
     a previous all-ready mark must reset all_ready_at/all_ready_by so the
     cook sees the table again in GET /api/cuisine/orders?actor_role=cuisinier.
  2) POST /api/invoices with table_number pointing to no active caisse_table
     but containing a kitchen item must create a virtual "virt-inv-{id}"
     table visible to the cook.
  3) POST /api/field-stock/reports items with 'unit' field are persisted and
     enriched with system_unit on GET detail.
"""
import os
import uuid
import time
import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL").rstrip("/")
API = f"{BASE_URL}/api"


# ---------------- helpers ----------------

@pytest.fixture(scope="module")
def session():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    return s


@pytest.fixture(scope="module")
def kitchen_product(session):
    """Pick a kitchen (salle_jardin) product from catalog"""
    r = session.get(f"{API}/caisse/products", params={"department": "salle_jardin"})
    assert r.status_code == 200, r.text
    body = r.json()
    items = body.get("products", body) if isinstance(body, dict) else body
    kitchen = [
        it for it in items
        if str(it.get("department") or "").lower() in ("salle_jardin", "accompagnements")
        and it.get("is_available", True)
    ]
    assert kitchen, "no kitchen product found in menu"
    return kitchen[0]


@pytest.fixture(scope="module")
def cook_user(session):
    r = session.get(f"{API}/caisse/users")
    assert r.status_code == 200
    body = r.json()
    users = body.get("users", body) if isinstance(body, dict) else body
    cooks = [u for u in users if u.get("role") == "cuisinier"]
    assert cooks, "no cuisinier user"
    return cooks[0]


def _list(body, key):
    if isinstance(body, list):
        return body
    if isinstance(body, dict):
        for k in (key, "orders", "tables", "items", "results"):
            if k in body and isinstance(body[k], list):
                return body[k]
    return []


def _cleanup_table(session, tid):
    try:
        session.delete(f"{API}/caisse/tables/{tid}", params={"actor_role": "admin"})
    except Exception:
        pass


def _cleanup_invoice(session, iid):
    try:
        session.delete(f"{API}/invoices/{iid}", params={"actor_role": "admin"})
    except Exception:
        pass


def _cleanup_report(session, rid):
    try:
        session.delete(f"{API}/field-stock/reports/{rid}", params={"x_user_role": "admin"})
    except Exception:
        pass


# ---------------- 1) PUT caisse/tables all_ready reset ----------------

class TestTableAllReadyReset:
    def test_add_unready_item_returns_table_to_cook(self, session, kitchen_product, cook_user):
        # create table with 1 kitchen item
        tnum = int(str(uuid.uuid4().int)[:6])  # random 6-digit int
        item = {
            "product_id": kitchen_product["id"],
            "product_name": kitchen_product["name"],
            "quantity": 1,
            "unit_price": kitchen_product.get("price", 1000),
            "department": kitchen_product.get("department", "salle_jardin"),
            "is_free": False,
        }
        payload = {
            "table_number": tnum,
            "server_id": cook_user["id"],
            "server_name": cook_user.get("full_name") or cook_user.get("name") or "test",
            "items": [item],
        }
        r = session.post(f"{API}/caisse/tables", json=payload)
        assert r.status_code in (200, 201), r.text
        tbl = r.json()
        tbl = tbl.get("table", tbl)
        tid = tbl["id"]

        try:
            # cook fetches active orders → should see it
            r = session.get(f"{API}/cuisine/orders", params={"actor_role": "cuisinier"})
            assert r.status_code == 200
            ids = [o["id"] for o in _list(r.json(), "orders")]
            assert tid in ids, "new table missing from cook queue"

            # mark item ready via PATCH /cuisine/orders/{id}/ready
            item_id = tbl["items"][0].get("id") or tbl["items"][0].get("product_id")
            r = session.patch(
                f"{API}/cuisine/orders/{tid}/ready",
                params={"actor_role": "cuisinier", "actor_name": cook_user.get("full_name") or "cuisinier"},
            )
            assert r.status_code == 200, f"mark ready failed: {r.status_code} {r.text}"

            # After all items ready, table should have all_ready_at set
            r = session.get(f"{API}/caisse/tables")
            t = next((tt for tt in _list(r.json(), "tables") if tt.get("id") == tid), None)
            assert t and t.get("all_ready_at"), f"all_ready_at not set after ready: {t}"

            # Now PUT the table with a NEW extra kitchen item (unready)
            new_items = list(t["items"]) + [{
                "product_id": kitchen_product["id"],
                "product_name": kitchen_product["name"] + " (2nd)",
                "quantity": 1,
                "unit_price": kitchen_product.get("price", 1000),
                "department": kitchen_product.get("department", "salle_jardin"),
                "is_free": False,
            }]
            r = session.put(
                f"{API}/caisse/tables/{tid}",
                json={"items": new_items, "actor_role": "manager",
                      "actor_id": cook_user["id"], "actor_name": "tester"},
            )
            assert r.status_code == 200, r.text

            # Verify all_ready reset
            r = session.get(f"{API}/caisse/tables")
            t2 = next((tt for tt in _list(r.json(), "tables") if tt.get("id") == tid), None)
            assert t2 is not None
            assert not t2.get("all_ready_at"), f"all_ready_at should be reset, got {t2.get('all_ready_at')}"
            assert not t2.get("all_ready_by"), "all_ready_by should be reset"

            # Cook queue must include it again
            r = session.get(f"{API}/cuisine/orders", params={"actor_role": "cuisinier"})
            assert tid in [o["id"] for o in _list(r.json(), "orders")], "table missing from cook queue after adding unready item"
        finally:
            _cleanup_table(session, tid)


# ---------------- 2) POST /invoices creates virt table ----------------

class TestInvoiceVirtualTable:
    def test_invoice_without_active_table_creates_virt(self, session, kitchen_product, cook_user):
        tnum = int(str(uuid.uuid4().int)[:6])
        price = kitchen_product.get("price", 1000)
        payload = {
            "table_number": tnum,
            "server_id": cook_user["id"],
            "server_name": cook_user.get("full_name") or cook_user.get("name") or "test",
            "items": [{
                "product_id": kitchen_product["id"],
                "product_name": kitchen_product["name"],
                "quantity": 1,
                "unit_price": price,
                "department": kitchen_product.get("department", "salle_jardin"),
                "is_free": False,
            }],
            "payment_method": "cash",
            "subtotal": price,
            "total": price,
            "total_amount": price,
            "actor_role": "manager",
        }
        r = session.post(f"{API}/invoices", json=payload)
        assert r.status_code in (200, 201), r.text
        inv = r.json()
        inv = inv.get("invoice", inv)
        iid = inv.get("id") or inv.get("invoice_id")
        assert iid, f"no invoice id in {inv}"
        try:
            # look for virt-inv-{id} in cook queue
            r = session.get(f"{API}/cuisine/orders", params={"actor_role": "cuisinier"})
            assert r.status_code == 200
            orders = _list(r.json(), "orders")
            virt_id = f"virt-inv-{iid}"
            match = [o for o in orders if o["id"] == virt_id]
            assert match, f"virt table {virt_id} not visible to cook. Orders ids: {[o['id'] for o in orders][:20]}"
        finally:
            _cleanup_invoice(session, iid)


# ---------------- 3) Field-stock report with unit ----------------

class TestFieldStockUnit:
    def test_report_item_unit_persisted_and_system_unit_enriched(self, session, cook_user):
        # find a product with a known unit via /api/products
        r = session.get(f"{API}/stock/products")
        assert r.status_code == 200
        body = r.json()
        prods = body.get("products", body) if isinstance(body, dict) else body
        # pick one with a unit field
        product = next((p for p in prods if p.get("unit")), None)
        assert product, "no product with unit"

        headers = {
            "X-User-Id": cook_user["id"],
            "X-User-Name": cook_user.get("name") or "tester",
            "X-User-Role": "cuisinier",
        }
        payload = {
            "kind": "kitchen",
            "role": "cuisinier",
            "items": [{
                "product_id": product["id"],
                "counted_qty": 2,
                "unit": "kg",
            }],
        }
        r = session.post(f"{API}/field-stock/reports", json=payload, headers=headers)
        assert r.status_code in (200, 201), r.text
        rep = r.json()
        rid = rep.get("id") or rep.get("_id")
        assert rid
        try:
            r = session.get(f"{API}/field-stock/reports/{rid}", headers=headers)
            assert r.status_code == 200
            doc = r.json()
            items = doc.get("items") or (doc.get("report") or {}).get("items") or []
            assert items, f"no items in report {doc}"
            it0 = items[0]
            assert it0.get("unit") == "kg", f"unit not persisted: {it0}"
            assert it0.get("system_unit") == product["unit"], f"system_unit mismatch: {it0}"
        finally:
            _cleanup_report(session, rid)
