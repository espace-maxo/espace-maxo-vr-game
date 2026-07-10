"""Iteration 139 — Backend tests for the new payment scheduling rule
   (salaires du mois M payés le 10 du mois M+1) applied to both Salaries
   and Interns modules."""
import os
import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL", "https://caisse-mon-point.preview.emergentagent.com").rstrip("/")


@pytest.fixture(scope="module")
def client():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    return s


@pytest.fixture(scope="module")
def salary_id(client):
    # Pick any existing active employee
    r = client.get(f"{BASE_URL}/api/salaries?active_only=true", timeout=30)
    assert r.status_code == 200
    lst = r.json()
    assert isinstance(lst, list) and len(lst) > 0, "No active salaries in DB"
    return lst[0]["id"]


@pytest.fixture(scope="module")
def intern_id(client):
    r = client.get(f"{BASE_URL}/api/interns?status=all", timeout=30)
    assert r.status_code == 200
    data = r.json()
    interns = data.get("interns", [])
    if not interns:
        # Create one to make the test suite runnable
        payload = {"name": "TEST_intern_iter139", "allowance_amount": 30000, "allowance_type": "monthly"}
        rc = client.post(f"{BASE_URL}/api/interns", json=payload, timeout=30)
        assert rc.status_code == 200
        return rc.json()["intern"]["id"]
    return interns[0]["id"]


# ---------- Salaries payment schedule --------------------------------
class TestPaymentSchedule:
    def test_1_schedule_july_2026(self, client):
        r = client.get(f"{BASE_URL}/api/salaries/payment-schedule?year=2026&month=7", timeout=30)
        assert r.status_code == 200
        d = r.json()
        assert d["work_period"] == "2026-06"
        assert d["payment_planned_date"] == "2026-07-10"
        assert d["payment_period"] == "2026-07"
        assert isinstance(d["entries"], list)
        assert len(d["entries"]) >= 4, f"Expected 4+ active employees, got {len(d['entries'])}"
        for e in d["entries"]:
            assert "net" in e and isinstance(e["net"], (int, float))
            assert e["work_period"] == "2026-06"
            assert e["payment_planned_date"] == "2026-07-10"
            # initially may or may not be paid based on prior tests
            assert "is_paid" in e

    def test_2_schedule_january_2027_wraps_year(self, client):
        r = client.get(f"{BASE_URL}/api/salaries/payment-schedule?year=2027&month=1", timeout=30)
        assert r.status_code == 200
        d = r.json()
        assert d["work_period"] == "2026-12"
        assert d["payment_planned_date"] == "2027-01-10"


class TestMarkPaid:
    def test_3_mark_paid_defaults(self, client, salary_id):
        # First unmark to have deterministic state
        client.post(f"{BASE_URL}/api/salaries/{salary_id}/payslip/2026/6/unmark-paid", timeout=30)
        r = client.post(f"{BASE_URL}/api/salaries/{salary_id}/payslip/2026/6/mark-paid", json={}, timeout=30)
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["paid_at"] == "2026-07-10"
        assert d["paid_by"] == "admin"
        assert d["paid_amount"] is not None
        # Should equal net_to_pay when no amount supplied
        assert float(d["paid_amount"]) == float(d["net_to_pay"])

    def test_4_mark_paid_custom(self, client, salary_id):
        payload = {
            "payment_date": "2026-07-15",
            "amount": 75000,
            "paid_by": "Direction",
            "notes": "Virement UBA",
        }
        r = client.post(f"{BASE_URL}/api/salaries/{salary_id}/payslip/2026/6/mark-paid", json=payload, timeout=30)
        assert r.status_code == 200
        d = r.json()
        assert d["paid_at"] == "2026-07-15"
        assert float(d["paid_amount"]) == 75000.0
        assert d["paid_by"] == "Direction"
        assert d["paid_notes"] == "Virement UBA"

    def test_5_unmark_paid(self, client, salary_id):
        r = client.post(f"{BASE_URL}/api/salaries/{salary_id}/payslip/2026/6/unmark-paid", timeout=30)
        assert r.status_code == 200
        d = r.json()
        assert d["paid_at"] is None

    def test_6_get_payslip_includes_planned_date(self, client, salary_id):
        r = client.get(f"{BASE_URL}/api/salaries/{salary_id}/payslip/2026/6", timeout=30)
        assert r.status_code == 200
        d = r.json()
        assert d["payment_planned_date"] == "2026-07-10"


class TestDashboardAndHistory:
    def test_7_dashboard_includes_planned_date(self, client, salary_id):
        # Ensure at least one paid slip exists
        client.post(f"{BASE_URL}/api/salaries/{salary_id}/payslip/2026/6/mark-paid", json={}, timeout=30)
        r = client.get(f"{BASE_URL}/api/salaries/dashboard?year=2026&month=6", timeout=30)
        assert r.status_code == 200
        d = r.json()
        assert d["payment_planned_date"] == "2026-07-10"
        assert "payslips" in d and "paid" in d["payslips"]
        assert d["payslips"]["paid"] >= 1
        # cleanup
        client.post(f"{BASE_URL}/api/salaries/{salary_id}/payslip/2026/6/unmark-paid", timeout=30)

    def test_8_history_month_has_planned_date(self, client):
        r = client.get(f"{BASE_URL}/api/salaries/history?year=2026", timeout=30)
        assert r.status_code == 200
        d = r.json()
        months = d.get("months", [])
        assert len(months) == 12
        june = next(m for m in months if m["month"] == 6)
        assert june["payment_planned_date"] == "2026-07-10"
        assert "nb_payslips_payes" in june
        assert isinstance(june["nb_payslips_payes"], int)

    def test_12_history_december_wraps_year(self, client):
        r = client.get(f"{BASE_URL}/api/salaries/history?year=2026", timeout=30)
        assert r.status_code == 200
        d = r.json()
        december = next(m for m in d["months"] if m["month"] == 12)
        assert december["payment_planned_date"] == "2027-01-10"


# ---------- Interns --------------------------------------------------
class TestInterns:
    def test_9_mark_intern_paid_default_date(self, client, intern_id):
        r = client.post(
            f"{BASE_URL}/api/interns/{intern_id}/mark-paid",
            json={"year": 2026, "month": 6},
            timeout=30,
        )
        assert r.status_code == 200
        d = r.json()
        assert d.get("payment_date") == "2026-07-10"

    def test_10_mark_intern_paid_custom_date(self, client, intern_id):
        r = client.post(
            f"{BASE_URL}/api/interns/{intern_id}/mark-paid",
            json={"year": 2026, "month": 6, "payment_date": "2026-07-20"},
            timeout=30,
        )
        assert r.status_code == 200
        d = r.json()
        assert d.get("payment_date") == "2026-07-20"

    def test_11_intern_summary_has_planned_date(self, client, intern_id):
        r = client.get(f"{BASE_URL}/api/interns/summary?year=2026&month=6", timeout=30)
        assert r.status_code == 200
        d = r.json()
        assert d["payment_planned_date"] == "2026-07-10"
        assert isinstance(d.get("interns"), list)
        for it in d["interns"]:
            assert it.get("payment_planned_date") == "2026-07-10"
        # The one we just paid should have payment_date returned
        paid = next((i for i in d["interns"] if i.get("id") == intern_id), None)
        assert paid is not None
        assert paid.get("paid_this_month") is True
        assert paid.get("payment_date") == "2026-07-20"
