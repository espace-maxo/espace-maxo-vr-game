"""Iter 153 — Bon-Client blocage manager tant que bons production non imprimés."""
import os
import requests
from datetime import datetime, timezone

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL", "https://caisse-mon-point.preview.emergentagent.com").rstrip("/")
API = f"{BASE_URL}/api"

TODAY = datetime.now(timezone.utc).strftime("%Y-%m-%d")


def _ensure_day_open():
    r = requests.get(f"{API}/day-openings/today", timeout=15)
    if r.status_code == 200 and r.json().get("status") == "open":
        return
    # Ouvrir en admin (aucun password requis)
    payload = {
        "opened_by": "TEST_admin",
        "opened_by_role": "admin",
        "initial_cash": 0,
        "notes": "TEST iter153",
        "force": True,
    }
    rr = requests.post(f"{API}/day-openings/{TODAY}/open", json=payload, timeout=15)
    assert rr.status_code in (200, 201), f"open day failed: {rr.status_code} {rr.text}"


def _cleanup(ids):
    for iid in ids:
        try:
            requests.delete(f"{API}/invoices/{iid}?actor_role=admin&actor_name=TEST", timeout=10)
        except Exception:
            pass


def _create_invoice(items, validation_status="pending", actor_role="manager"):
    body = {
        "customer_name": "TEST_Client",
        "customer_phone": "",
        "items": items,
        "subtotal": sum(i["price"] * i["quantity"] for i in items),
        "discount": 0,
        "discount_amount": 0,
        "total": sum(i["price"] * i["quantity"] for i in items),
        "payment_method": "cash",
        "totals_by_department": {},
        "notes": "TEST_iter153",
        "created_by": "TEST_manager",
        "validation_status": validation_status,
    }
    return requests.post(
        f"{API}/invoices?actor_name=TEST&actor_role={actor_role}",
        json=body,
        timeout=15,
    )


def _mk_item(dept, price=1000, qty=1, name=None):
    return {
        "id": f"prd-{dept}",
        "name": name or f"Item_{dept}",
        "price": price,
        "quantity": qty,
        "department": dept,
        "unit": "unité",
    }


# ---------- TESTS ----------

def test_00_day_is_open():
    _ensure_day_open()
    r = requests.get(f"{API}/day-openings/{TODAY}", timeout=10)
    assert r.status_code == 200
    assert r.json().get("status") == "open"


def test_01_manager_validate_pending_blocked_409():
    _ensure_day_open()
    items = [_mk_item("bar"), _mk_item("jeux"), _mk_item("salle_jardin")]
    r = _create_invoice(items, "pending", "manager")
    assert r.status_code == 200, r.text
    inv = r.json()["invoice"]
    try:
        rp = requests.put(
            f"{API}/invoices/{inv['id']}?actor_role=manager&actor_name=TEST",
            json={"validation_status": "validated"},
            timeout=15,
        )
        assert rp.status_code == 409, f"expected 409 got {rp.status_code}: {rp.text}"
        detail = rp.json().get("detail", "")
        assert "Bon-Client bloqu" in detail, detail
        for label in ("Cuisine", "Bar", "Jeux"):
            assert label in detail, f"label {label} missing in {detail}"
    finally:
        _cleanup([inv["id"]])


def test_02_mark_bon_flow_then_validate():
    _ensure_day_open()
    items = [_mk_item("bar"), _mk_item("jeux"), _mk_item("salle_jardin")]
    r = _create_invoice(items, "pending", "manager")
    assert r.status_code == 200
    inv = r.json()["invoice"]
    iid = inv["id"]
    try:
        # mark bar
        rb = requests.post(
            f"{API}/invoices/{iid}/mark-bon-printed?actor_name=TEST&actor_role=manager",
            json={"department": "bar"}, timeout=15,
        )
        assert rb.status_code == 200, rb.text
        data = rb.json()
        assert "printed_at" in data["production_bons"]["bar"]
        assert set(data["required"]) == {"cuisine", "bar", "jeux"}
        assert set(data["missing"]) == {"cuisine", "jeux"}

        # Validation still blocked, mentions Cuisine + Jeux only, not Bar
        rp = requests.put(
            f"{API}/invoices/{iid}?actor_role=manager&actor_name=TEST",
            json={"validation_status": "validated"}, timeout=15,
        )
        assert rp.status_code == 409, rp.text
        det = rp.json().get("detail", "")
        assert "Cuisine" in det and "Jeux" in det, det
        assert "Bar" not in det.replace("Bar-Client", "").replace("Bon-Client", ""), det

        # mark cuisine + jeux
        for dept in ("cuisine", "jeux"):
            rr = requests.post(
                f"{API}/invoices/{iid}/mark-bon-printed?actor_name=TEST&actor_role=manager",
                json={"department": dept}, timeout=15,
            )
            assert rr.status_code == 200
        final = rr.json()
        assert final["missing"] == []

        # validation success
        rv = requests.put(
            f"{API}/invoices/{iid}?actor_role=manager&actor_name=TEST",
            json={"validation_status": "validated"}, timeout=15,
        )
        assert rv.status_code == 200, rv.text
    finally:
        _cleanup([iid])


def test_03_invalid_department_400():
    _ensure_day_open()
    r = _create_invoice([_mk_item("bar")], "pending", "manager")
    iid = r.json()["invoice"]["id"]
    try:
        rr = requests.post(
            f"{API}/invoices/{iid}/mark-bon-printed?actor_role=manager",
            json={"department": "x"}, timeout=10,
        )
        assert rr.status_code == 400, rr.text
    finally:
        _cleanup([iid])


def test_04_mark_bon_unknown_invoice_404():
    rr = requests.post(
        f"{API}/invoices/does-not-exist/mark-bon-printed?actor_role=manager",
        json={"department": "bar"}, timeout=10,
    )
    assert rr.status_code == 404


def test_05_admin_bypass_validate():
    _ensure_day_open()
    r = _create_invoice([_mk_item("bar")], "pending", "manager")
    iid = r.json()["invoice"]["id"]
    try:
        rv = requests.put(
            f"{API}/invoices/{iid}?actor_role=admin&actor_name=TEST_admin",
            json={"validation_status": "validated"}, timeout=15,
        )
        assert rv.status_code == 200, rv.text
    finally:
        _cleanup([iid])


def test_06_manager_create_validated_with_prod_item_blocked_409():
    _ensure_day_open()
    r = _create_invoice([_mk_item("bar")], "validated", "manager")
    assert r.status_code == 409, f"expected 409 got {r.status_code}: {r.text}"
    assert "Bon-Client bloqu" in r.json().get("detail", "")


def test_07_admin_create_validated_success():
    _ensure_day_open()
    r = _create_invoice([_mk_item("bar")], "validated", "admin")
    assert r.status_code == 200, r.text
    _cleanup([r.json()["invoice"]["id"]])


def test_08_no_production_dept_manager_validate_ok():
    _ensure_day_open()
    r = _create_invoice([_mk_item("autres")], "pending", "manager")
    iid = r.json()["invoice"]["id"]
    try:
        rv = requests.put(
            f"{API}/invoices/{iid}?actor_role=manager&actor_name=TEST",
            json={"validation_status": "validated"}, timeout=15,
        )
        assert rv.status_code == 200, rv.text
    finally:
        _cleanup([iid])
