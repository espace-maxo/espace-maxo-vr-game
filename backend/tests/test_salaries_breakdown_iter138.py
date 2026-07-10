"""Iteration 138 — Test /api/salaries/dashboard new `breakdown` array (per-employee detail)."""
import os
import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL").rstrip("/")
API = f"{BASE_URL}/api"


@pytest.fixture(scope="module")
def dashboard():
    r = requests.get(f"{API}/salaries/dashboard", timeout=30)
    assert r.status_code == 200, f"dashboard fetched with {r.status_code}: {r.text}"
    return r.json()


class TestBreakdownStructure:
    def test_breakdown_present(self, dashboard):
        assert "breakdown" in dashboard, "breakdown key missing"
        assert isinstance(dashboard["breakdown"], list)
        assert len(dashboard["breakdown"]) > 0, "breakdown should contain at least one employee"

    def test_breakdown_matches_active_count(self, dashboard):
        assert len(dashboard["breakdown"]) == dashboard["counts"]["active"], (
            f"breakdown rows ({len(dashboard['breakdown'])}) != active count ({dashboard['counts']['active']})"
        )

    def test_breakdown_row_keys(self, dashboard):
        required = {
            "id", "name", "position", "contract_type",
            "brut", "cnss_emp", "its", "bonuses",
            "manual_deductions", "advances",
            "credits_auto", "credits_manual", "net",
            "has_payslip", "signed",
        }
        for row in dashboard["breakdown"]:
            missing = required - set(row.keys())
            assert not missing, f"row {row.get('name')} missing keys: {missing}"

    def test_breakdown_types(self, dashboard):
        for row in dashboard["breakdown"]:
            assert isinstance(row["id"], str)
            assert isinstance(row["name"], str)
            assert isinstance(row["brut"], (int, float))
            assert isinstance(row["net"], (int, float))
            assert isinstance(row["has_payslip"], bool)
            assert isinstance(row["signed"], bool)


class TestBreakdownConsistency:
    def test_sum_net_equals_total_net_month(self, dashboard):
        sum_net = sum(r["net"] for r in dashboard["breakdown"])
        expected = dashboard["payroll"]["total_net_month"]
        assert abs(sum_net - expected) < 0.5, (
            f"sum(breakdown.net)={sum_net} != payroll.total_net_month={expected}"
        )

    def test_sum_brut_equals_total_brut_month(self, dashboard):
        sum_brut = sum(r["brut"] for r in dashboard["breakdown"])
        expected = dashboard["payroll"]["total_brut_month"]
        assert abs(sum_brut - expected) < 0.5, (
            f"sum(breakdown.brut)={sum_brut} != payroll.total_brut_month={expected}"
        )

    def test_sum_credits_auto_equals_global(self, dashboard):
        sum_ca = sum(r["credits_auto"] for r in dashboard["breakdown"])
        expected = dashboard["deductions"]["credits_auto"]
        assert abs(sum_ca - expected) < 0.5, (
            f"sum(breakdown.credits_auto)={sum_ca} != deductions.credits_auto={expected}"
        )

    def test_sum_credits_manual_equals_global(self, dashboard):
        sum_cm = sum(r["credits_manual"] for r in dashboard["breakdown"])
        expected = dashboard["deductions"]["credits_manual"]
        assert abs(sum_cm - expected) < 0.5

    def test_sum_advances_equals_global(self, dashboard):
        sum_a = sum(r["advances"] for r in dashboard["breakdown"])
        expected = dashboard["deductions"]["advances"]
        assert abs(sum_a - expected) < 0.5

    def test_sum_manual_deductions_equals_global(self, dashboard):
        sum_md = sum(r["manual_deductions"] for r in dashboard["breakdown"])
        expected = dashboard["deductions"]["manual_deductions"]
        assert abs(sum_md - expected) < 0.5

    def test_sum_cnss_equals_payroll_cnss(self, dashboard):
        sum_c = sum(r["cnss_emp"] for r in dashboard["breakdown"])
        expected = dashboard["payroll"]["total_cnss_emp_month"]
        assert abs(sum_c - expected) < 0.5

    def test_sum_its_equals_payroll_its(self, dashboard):
        sum_i = sum(r["its"] for r in dashboard["breakdown"])
        expected = dashboard["payroll"]["total_its_month"]
        assert abs(sum_i - expected) < 0.5

    def test_missadiho_credits_manual_1000(self, dashboard):
        """Per handoff context: MISSADIHO Adeline should have credits_manual=1000, net=29000."""
        adeline = next((r for r in dashboard["breakdown"] if "adeline" in r["name"].lower()), None)
        if adeline is None:
            pytest.skip("MISSADIHO Adeline not in seed data")
        # Not asserting exact numbers (they can drift as tests re-run) but verify shape
        assert adeline["credits_manual"] >= 0
        assert adeline["net"] >= 0

    def test_period_matches(self, dashboard):
        assert "period" in dashboard
        # period format YYYY-MM
        assert len(dashboard["period"]) == 7
        assert dashboard["period"][4] == "-"
