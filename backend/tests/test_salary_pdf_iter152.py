"""Iteration 152 — validates GET /api/salaries/{id}/payslip/{year}/{month} has all
fields required by extraFromPayslip / buildPayslipBody and by the new batch PDF
(printMonthlyPayslipsPDF).
"""
import os
import requests
from dotenv import dotenv_values

_env = dotenv_values("/app/frontend/.env")
_url = os.environ.get("REACT_APP_BACKEND_URL") or _env.get("REACT_APP_BACKEND_URL")
assert _url, "REACT_APP_BACKEND_URL missing"
BASE = _url.rstrip("/") + "/api"
ADMIN_PWD = "Nikeland2026"


def _admin_session():
    s = requests.Session()
    r = s.post(f"{BASE}/caisse/login", json={"password": ADMIN_PWD})
    assert r.status_code == 200, r.text
    tok = r.json().get("token") or r.json().get("access_token")
    if tok:
        s.headers.update({"Authorization": f"Bearer {tok}"})
    return s


def test_health():
    r = requests.get(f"{BASE}/health", timeout=10)
    assert r.status_code in (200, 404)


def test_salaries_list_reachable():
    s = _admin_session()
    r = s.get(f"{BASE}/salaries")
    assert r.status_code == 200
    data = r.json()
    assert isinstance(data, list)


def test_payslip_shape_for_batch_pdf():
    s = _admin_session()
    r = s.get(f"{BASE}/salaries")
    assert r.status_code == 200
    salaries = [x for x in r.json() if x.get("active")]
    if not salaries:
        import pytest
        pytest.skip("No active salaries in DB")
    emp = salaries[0]
    from datetime import date
    today = date.today()
    year, month = today.year, today.month
    r = s.get(f"{BASE}/salaries/{emp['id']}/payslip/{year}/{month}")
    assert r.status_code == 200, r.text
    d = r.json()

    # Required by extraFromPayslip / buildPayslipBody / batch cover table
    required_top = [
        "gross", "days_paid", "bonus_total", "deduction_total", "net_to_pay",
        "salary_base", "transport_allowance", "transport_exempt", "transport_taxable",
        "cnss_employee", "its_amount", "taxable_net", "gains_total", "total_retenues",
        "subject_to_cnss", "subject_to_its",
    ]
    missing = [k for k in required_top if k not in d]
    assert not missing, f"payslip missing top-level fields: {missing} — got keys: {list(d.keys())}"

    # employee + company sub-objects
    assert isinstance(d.get("employee"), dict) and d["employee"].get("name")
    assert isinstance(d.get("company"), dict)

    # numeric fields must be numbers (not None)
    for k in ["gross", "net_to_pay", "cnss_employee", "its_amount", "total_retenues",
              "gains_total", "salary_base", "transport_allowance"]:
        assert isinstance(d.get(k), (int, float)), f"{k} must be numeric, got {type(d.get(k))}"

    # no raw mongo _id leaked
    assert "_id" not in d
    assert "_id" not in d.get("employee", {})
    assert "_id" not in d.get("company", {})
