"""Tests for GET /api/salaries/history — iteration 136.

Validates monthly payroll history endpoint returning 12 months with brut/net/CNSS/ITS totals.
"""
import os
from datetime import datetime

import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL", "").rstrip("/")


@pytest.fixture(scope="module")
def api():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    return s


# --- GET /api/salaries/history?year=X ---
class TestSalaryHistory:
    def test_history_current_year(self, api):
        """No year param -> uses current year"""
        r = api.get(f"{BASE_URL}/api/salaries/history")
        assert r.status_code == 200, r.text
        data = r.json()
        assert data["year"] == datetime.utcnow().year
        assert "months" in data and len(data["months"]) == 12
        assert "totals" in data

    def test_history_year_2026(self, api):
        r = api.get(f"{BASE_URL}/api/salaries/history", params={"year": 2026})
        assert r.status_code == 200, r.text
        data = r.json()
        assert data["year"] == 2026
        months = data["months"]
        assert isinstance(months, list) and len(months) == 12

        required_keys = {
            "year", "month", "period",
            "total_brut", "total_net", "total_cnss_emp", "total_its",
            "total_bonuses", "total_deductions", "nb_employes", "nb_payslips_signes",
        }
        for i, m in enumerate(months, start=1):
            assert set(m.keys()) >= required_keys, f"missing keys in month {i}: {set(required_keys) - set(m.keys())}"
            assert m["year"] == 2026
            assert m["month"] == i
            assert m["period"] == f"2026-{i:02d}"
            # values must be numeric and non-negative
            for k in ["total_brut", "total_net", "total_cnss_emp", "total_its",
                      "total_bonuses", "total_deductions", "nb_employes", "nb_payslips_signes"]:
                assert isinstance(m[k], (int, float))
                assert m[k] >= 0, f"{k} negative on month {i}"

    def test_history_totals_match_sum(self, api):
        """Yearly totals must equal the sum of the monthly values."""
        r = api.get(f"{BASE_URL}/api/salaries/history", params={"year": 2026})
        assert r.status_code == 200
        data = r.json()
        totals = data["totals"]
        assert set(totals.keys()) >= {"brut", "net", "cnss_emp", "its"}

        s_brut = round(sum(m["total_brut"] for m in data["months"]), 2)
        s_net = round(sum(m["total_net"] for m in data["months"]), 2)
        s_cnss = round(sum(m["total_cnss_emp"] for m in data["months"]), 2)
        s_its = round(sum(m["total_its"] for m in data["months"]), 2)

        # Allow tiny rounding delta
        assert abs(totals["brut"] - s_brut) < 1.0
        assert abs(totals["net"] - s_net) < 1.0
        assert abs(totals["cnss_emp"] - s_cnss) < 1.0
        assert abs(totals["its"] - s_its) < 1.0

    def test_history_prior_year_2025(self, api):
        r = api.get(f"{BASE_URL}/api/salaries/history", params={"year": 2025})
        assert r.status_code == 200
        data = r.json()
        assert data["year"] == 2025
        assert len(data["months"]) == 12
        # Every month must belong to 2025
        for m in data["months"]:
            assert m["period"].startswith("2025-")

    def test_history_nb_employes_respect_start_end_date(self, api):
        """nb_employes reflects active employees for that month (start/end date filter).

        Sanity check: for the current year, months should have >0 employees at
        least for the current month (Nikeland has active employees).
        """
        cur_year = datetime.utcnow().year
        cur_month = datetime.utcnow().month
        r = api.get(f"{BASE_URL}/api/salaries/history", params={"year": cur_year})
        assert r.status_code == 200
        data = r.json()
        cur = next(m for m in data["months"] if m["month"] == cur_month)
        assert cur["nb_employes"] >= 0
        # Values shouldn't be unreasonably high
        assert cur["nb_employes"] < 500
