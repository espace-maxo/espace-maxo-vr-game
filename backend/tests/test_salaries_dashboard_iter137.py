"""Iteration 137 — Verify /api/salaries/dashboard new fields.

Focus:
- Payroll totals include: total_brut_month, total_net_month, total_cnss_emp_month,
  total_its_month, total_bonuses_month.
- Deductions object: credits_auto, credits_manual, advances, manual_deductions, total.
- Formula: total_net_month == sum(individual net_to_pay) computed via
  /api/salaries/{id}/payslip/{y}/{m} for each active employee, using the *same*
  gains_total - (cnss + its + advance + manual_deductions + manual_credits)
  formula (i.e. WITHOUT the credit_orders_total which is only reflected in
  the individual bulletin, not in the dashboard net).
- Retrocompat: total_monthly still present.
- deductions.total == credits_auto + credits_manual + advances + manual_deductions.
"""
import os
import datetime as _dt
import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL").rstrip("/")


@pytest.fixture(scope="module")
def api():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    return s


@pytest.fixture(scope="module")
def dashboard(api):
    r = api.get(f"{BASE_URL}/api/salaries/dashboard", timeout=15)
    assert r.status_code == 200, r.text
    return r.json()


@pytest.fixture(scope="module")
def current_period():
    now = _dt.datetime.now(_dt.timezone.utc)
    return now.year, now.month


class TestDashboardSchema:
    def test_has_payroll_new_fields(self, dashboard):
        p = dashboard["payroll"]
        for key in [
            "total_monthly",
            "average_monthly",
            "total_brut_month",
            "total_net_month",
            "total_cnss_emp_month",
            "total_its_month",
            "total_bonuses_month",
        ]:
            assert key in p, f"missing payroll key: {key}"
            assert isinstance(p[key], (int, float)), f"{key} not numeric"

    def test_has_deductions_object(self, dashboard):
        d = dashboard["deductions"]
        for key in ["credits_auto", "credits_manual", "advances",
                    "manual_deductions", "total"]:
            assert key in d, f"missing deductions key: {key}"
            assert isinstance(d[key], (int, float)), f"{key} not numeric"

    def test_retrocompat_credits_total(self, dashboard):
        # Ancienne clé toujours présente
        assert "credits_total_month" in dashboard
        # Correspond aux bons AUTO uniquement
        assert dashboard["credits_total_month"] == dashboard["deductions"]["credits_auto"]

    def test_deductions_total_sum(self, dashboard):
        d = dashboard["deductions"]
        expected = round(d["credits_auto"] + d["credits_manual"] +
                         d["advances"] + d["manual_deductions"], 2)
        assert abs(d["total"] - expected) < 0.01, (
            f"deductions.total {d['total']} != sum {expected}"
        )


class TestNetFormulaConsistency:
    """Verify total_net_month equals the sum of per-employee bulletin nets
    (using the same simplified formula — NOT the individual net_to_pay which
    also subtracts credit_orders_total)."""

    def test_net_equals_sum_of_individual_nets(self, api, dashboard, current_period):
        y, m = current_period
        emps = api.get(f"{BASE_URL}/api/salaries?active_only=true", timeout=10).json()
        assert isinstance(emps, list) and len(emps) > 0, "no active employees"

        sum_net = 0.0
        sum_brut = 0.0
        sum_cnss = 0.0
        sum_its = 0.0
        sum_advances = 0.0
        sum_manual_ded = 0.0
        sum_manual_credits = 0.0
        for emp in emps:
            r = api.get(
                f"{BASE_URL}/api/salaries/{emp['id']}/payslip/{y}/{m}",
                timeout=10,
            )
            assert r.status_code == 200, r.text
            p = r.json()
            gains_total = float(p["gains_total"])
            cnss = float(p["cnss_employee"])
            its = float(p["its_amount"])
            adv = float(p["advance_paid"])
            manual_ded = float(p["deduction_total"])
            manual_credits = float(p["manual_credits_total"])
            # Formule dashboard (SANS credit_orders_total)
            emp_net = round(
                gains_total - (cnss + its + adv + manual_ded + manual_credits), 2
            )
            sum_net += emp_net
            sum_brut += gains_total
            sum_cnss += cnss
            sum_its += its
            sum_advances += adv
            sum_manual_ded += manual_ded
            sum_manual_credits += manual_credits

        payroll = dashboard["payroll"]
        assert abs(payroll["total_net_month"] - round(sum_net, 2)) < 0.5, (
            f"total_net_month={payroll['total_net_month']} vs "
            f"sum(individual)={round(sum_net, 2)}"
        )
        assert abs(payroll["total_brut_month"] - round(sum_brut, 2)) < 0.5
        assert abs(payroll["total_cnss_emp_month"] - round(sum_cnss, 2)) < 0.5
        assert abs(payroll["total_its_month"] - round(sum_its, 2)) < 0.5
        # deductions object
        d = dashboard["deductions"]
        assert abs(d["advances"] - round(sum_advances, 2)) < 0.5
        assert abs(d["manual_deductions"] - round(sum_manual_ded, 2)) < 0.5
        assert abs(d["credits_manual"] - round(sum_manual_credits, 2)) < 0.5

    def test_net_matches_manual_formula(self, dashboard):
        p = dashboard["payroll"]
        d = dashboard["deductions"]
        # total_net = brut - CNSS - ITS - advances - manual_ded - credits_manual
        expected_net = round(
            p["total_brut_month"]
            - p["total_cnss_emp_month"]
            - p["total_its_month"]
            - d["advances"]
            - d["manual_deductions"]
            - d["credits_manual"],
            2,
        )
        assert abs(p["total_net_month"] - expected_net) < 0.5, (
            f"total_net_month={p['total_net_month']} vs formula={expected_net}"
        )


class TestRetrocompatTotalMonthly:
    def test_total_monthly_is_sum_of_monthly_amount(self, api, dashboard):
        emps = api.get(f"{BASE_URL}/api/salaries?active_only=true", timeout=10).json()
        expected = sum(float(e.get("monthly_amount") or 0) for e in emps)
        assert abs(dashboard["payroll"]["total_monthly"] - expected) < 0.5
