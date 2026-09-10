"""
Backend regression tests for PDF export feature in SALAIRES menu (iter150).
- Verifies /api/interns/summary contains new payment_note field.
- Verifies /api/salaries/payment-schedule regression (entries/totals/counts/work_period/payment_planned_date).
"""
import os
import requests
from datetime import datetime
from pathlib import Path

def _load_env():
    for p in ("/app/frontend/.env",):
        try:
            for line in Path(p).read_text().splitlines():
                if line.startswith("REACT_APP_BACKEND_URL="):
                    return line.split("=", 1)[1].strip()
        except Exception:
            pass
    return None

BASE_URL = (os.environ.get("REACT_APP_BACKEND_URL") or _load_env() or "").rstrip("/")
API = f"{BASE_URL}/api"

NOW = datetime.now()
YEAR = NOW.year
MONTH = NOW.month


def test_interns_summary_has_payment_note_field():
    r = requests.get(f"{API}/interns/summary", params={"year": YEAR, "month": MONTH}, timeout=20)
    assert r.status_code == 200, r.text
    data = r.json()
    for key in ("interns", "count", "total_due", "total_paid", "total_unpaid"):
        assert key in data, f"missing key {key}"
    for i in data["interns"]:
        for f in ("paid_this_month", "paid_amount", "payment_date", "paid_by", "payment_note"):
            assert f in i, f"intern {i.get('name')} missing field {f}"
        # When not paid, payment_note must be None
        if not i["paid_this_month"]:
            assert i["payment_note"] is None
            assert i["payment_date"] is None
            assert i["paid_by"] is None


def test_payment_schedule_regression():
    r = requests.get(f"{API}/salaries/payment-schedule", params={"year": YEAR, "month": MONTH}, timeout=20)
    assert r.status_code == 200, r.text
    data = r.json()
    for key in ("entries", "totals", "counts", "work_period", "payment_planned_date"):
        assert key in data, f"missing key {key}"
    for tk in ("planned", "paid", "unpaid"):
        assert tk in data["totals"]
    for ck in ("total", "paid", "unpaid"):
        assert ck in data["counts"]
    # work_period must be YYYY-MM
    assert "-" in data["work_period"]


def test_intern_crud_and_mark_paid_flow():
    # Create test intern
    payload = {
        "name": "TEST_PDF_Intern",
        "position": "Stagiaire test",
        "kind": "stagiaire",
        "start_date": f"{YEAR}-{MONTH:02d}-01",
        "allowance_amount": 30000,
        "allowance_type": "monthly",
        "is_active": True,
    }
    r = requests.post(f"{API}/interns", json=payload, timeout=20)
    assert r.status_code in (200, 201), r.text
    created = r.json()
    iid = (created.get("intern") or {}).get("id") or created.get("id")
    assert iid, f"no id in {created}"

    try:
        # Mark paid
        mp = requests.post(
            f"{API}/interns/{iid}/mark-paid",
            json={"year": YEAR, "month": MONTH, "amount": 30000, "paid_by": "TEST_AUTO", "note": "PDF test"},
            timeout=20,
        )
        assert mp.status_code == 200, mp.text

        # Verify summary reflects payment fields
        s = requests.get(f"{API}/interns/summary", params={"year": YEAR, "month": MONTH}, timeout=20).json()
        found = next((x for x in s["interns"] if x["id"] == iid), None)
        assert found is not None
        assert found["paid_this_month"] is True
        assert found["paid_amount"] == 30000
        assert found["payment_date"]
        assert found["paid_by"] == "TEST_AUTO"
        assert found["payment_note"] == "PDF test"
    finally:
        # Cleanup
        requests.delete(f"{API}/interns/{iid}", timeout=20)
