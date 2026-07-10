"""Backend tests for /api/interns router (Stagiaires & Non permanents)."""
import os
import pytest
import requests
from datetime import datetime

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL", "").rstrip("/")
if not BASE_URL:
    # fallback for local runs — read from frontend/.env
    try:
        with open("/app/frontend/.env") as fh:
            for line in fh:
                if line.startswith("REACT_APP_BACKEND_URL="):
                    BASE_URL = line.split("=", 1)[1].strip().rstrip("/")
                    break
    except Exception:
        pass

API = f"{BASE_URL}/api"

# Track created ids for cleanup
CREATED_IDS = []


@pytest.fixture(scope="module", autouse=True)
def cleanup():
    yield
    # teardown: delete every intern we created
    for iid in CREATED_IDS:
        try:
            requests.delete(f"{API}/interns/{iid}", timeout=10)
        except Exception:
            pass


# ---------------- LIST ----------------
def test_list_interns_returns_list():
    r = requests.get(f"{API}/interns", timeout=10)
    assert r.status_code == 200, r.text
    data = r.json()
    assert "interns" in data
    assert isinstance(data["interns"], list)


# ---------------- CREATE ----------------
def test_create_intern_success():
    payload = {
        "name": "TEST_Intern Alpha",
        "position": "Serveur stagiaire",
        "kind": "stagiaire",
        "start_date": "2026-01-05",
        "allowance_amount": 25000,
        "allowance_type": "monthly",
        "phone": "+22997000001",
    }
    r = requests.post(f"{API}/interns", json=payload, timeout=10)
    assert r.status_code == 200, r.text
    data = r.json()
    assert data.get("success") is True
    intern = data.get("intern")
    assert intern and intern.get("id")
    assert intern["name"] == "TEST_Intern Alpha"
    assert intern["position"] == "Serveur stagiaire"
    assert intern["allowance_amount"] == 25000
    assert intern["kind"] == "stagiaire"
    assert intern["is_active"] is True
    assert "_id" not in intern  # mongo _id must be excluded
    CREATED_IDS.append(intern["id"])


def test_create_intern_missing_name_returns_400():
    r = requests.post(f"{API}/interns", json={"position": "Test"}, timeout=10)
    assert r.status_code == 400


def test_created_intern_visible_in_list():
    r = requests.get(f"{API}/interns", timeout=10)
    assert r.status_code == 200
    ids = {x["id"] for x in r.json()["interns"]}
    assert any(iid in ids for iid in CREATED_IDS)


# ---------------- UPDATE ----------------
def test_patch_intern():
    assert CREATED_IDS, "need created intern"
    iid = CREATED_IDS[0]
    r = requests.patch(f"{API}/interns/{iid}", json={"allowance_amount": 30000, "position": "Serveur senior"}, timeout=10)
    assert r.status_code == 200, r.text
    assert r.json().get("success") is True
    # Verify via list (no direct GET-by-id but list is fine)
    r2 = requests.get(f"{API}/interns", timeout=10)
    updated = next(x for x in r2.json()["interns"] if x["id"] == iid)
    assert updated["allowance_amount"] == 30000
    assert updated["position"] == "Serveur senior"


def test_patch_unknown_intern_returns_404():
    r = requests.patch(f"{API}/interns/nonexistent-id-xxx", json={"position": "X"}, timeout=10)
    assert r.status_code == 404


# ---------------- MARK PAID / UNMARK ----------------
def test_mark_paid_and_summary_reflects_it():
    assert CREATED_IDS, "need created intern"
    iid = CREATED_IDS[0]
    now = datetime.utcnow()
    y, m = now.year, now.month
    r = requests.post(
        f"{API}/interns/{iid}/mark-paid",
        json={"year": y, "month": m, "amount": 30000, "paid_by": "TESTER"},
        timeout=10,
    )
    assert r.status_code == 200, r.text
    assert r.json().get("success") is True

    # Summary should mark this intern as paid
    rs = requests.get(f"{API}/interns/summary", params={"year": y, "month": m}, timeout=10)
    assert rs.status_code == 200, rs.text
    s = rs.json()
    for k in ("count", "total_due", "total_paid", "total_unpaid", "interns"):
        assert k in s
    match = next((x for x in s["interns"] if x["id"] == iid), None)
    assert match is not None, "created intern must appear in summary"
    assert match["paid_this_month"] is True
    assert match["paid_amount"] == 30000
    assert match["paid_by"] == "TESTER"
    assert s["total_paid"] >= 30000


def test_mark_paid_idempotent_same_month():
    """Re-mark same (y,m) should replace not duplicate."""
    iid = CREATED_IDS[0]
    now = datetime.utcnow()
    y, m = now.year, now.month
    r = requests.post(
        f"{API}/interns/{iid}/mark-paid",
        json={"year": y, "month": m, "amount": 20000, "paid_by": "TESTER2"},
        timeout=10,
    )
    assert r.status_code == 200
    rs = requests.get(f"{API}/interns/summary", params={"year": y, "month": m}, timeout=10)
    match = next(x for x in rs.json()["interns"] if x["id"] == iid)
    assert match["paid_amount"] == 20000
    assert match["paid_by"] == "TESTER2"


def test_unmark_paid():
    iid = CREATED_IDS[0]
    now = datetime.utcnow()
    y, m = now.year, now.month
    r = requests.post(
        f"{API}/interns/{iid}/unmark-paid",
        json={"year": y, "month": m},
        timeout=10,
    )
    assert r.status_code == 200
    rs = requests.get(f"{API}/interns/summary", params={"year": y, "month": m}, timeout=10)
    match = next(x for x in rs.json()["interns"] if x["id"] == iid)
    assert match["paid_this_month"] is False
    assert match["paid_amount"] == 0


def test_mark_paid_bad_month_returns_400():
    iid = CREATED_IDS[0]
    r = requests.post(
        f"{API}/interns/{iid}/mark-paid",
        json={"year": 2026, "month": 13, "amount": 1000},
        timeout=10,
    )
    assert r.status_code == 400


def test_mark_paid_unknown_returns_404():
    r = requests.post(
        f"{API}/interns/nope-id-xyz/mark-paid",
        json={"year": 2026, "month": 1, "amount": 100},
        timeout=10,
    )
    assert r.status_code == 404


# ---------------- SUMMARY EDGE ----------------
def test_summary_requires_year_and_month():
    r = requests.get(f"{API}/interns/summary", timeout=10)
    assert r.status_code == 422  # FastAPI validation error


def test_summary_bad_month():
    r = requests.get(f"{API}/interns/summary", params={"year": 2026, "month": 0}, timeout=10)
    assert r.status_code == 400


# ---------------- DELETE ----------------
def test_delete_intern():
    # Create dedicated intern for delete
    payload = {"name": "TEST_ToDelete", "allowance_amount": 5000}
    r = requests.post(f"{API}/interns", json=payload, timeout=10)
    assert r.status_code == 200
    iid = r.json()["intern"]["id"]
    d = requests.delete(f"{API}/interns/{iid}", timeout=10)
    assert d.status_code == 200
    assert d.json().get("success") is True
    # Verify gone
    r2 = requests.get(f"{API}/interns", timeout=10)
    ids = {x["id"] for x in r2.json()["interns"]}
    assert iid not in ids
    # Delete again -> 404
    d2 = requests.delete(f"{API}/interns/{iid}", timeout=10)
    assert d2.status_code == 404
