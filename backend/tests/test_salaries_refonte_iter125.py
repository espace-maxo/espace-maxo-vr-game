"""
Test suite for the Salaires (HR & Payroll) refactor — Iteration 125
Tests: OHADA/Benin formulas (CNSS 3.6%, ITS progressive), employee CRUD with new fields,
       signature/verification, backward-compat with old employees, transport exemption cap.
"""
import os
import uuid
import pytest
import requests
from pathlib import Path


def _load_backend_url() -> str:
    url = os.environ.get("REACT_APP_BACKEND_URL", "").strip()
    if not url:
        env_path = Path("/app/frontend/.env")
        if env_path.exists():
            for line in env_path.read_text().splitlines():
                if line.startswith("REACT_APP_BACKEND_URL="):
                    url = line.split("=", 1)[1].strip()
                    break
    if not url:
        raise RuntimeError("REACT_APP_BACKEND_URL not set")
    return url.rstrip("/")


BASE_URL = _load_backend_url()
API = f"{BASE_URL}/api"

# Cleanup registry
_CREATED_IDS: list[str] = []


@pytest.fixture(scope="session")
def client():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    yield s
    # Teardown: delete every employee created during tests
    for sid in _CREATED_IDS:
        try:
            s.delete(f"{API}/salaries/{sid}", timeout=10)
        except Exception:
            pass


def _create_employee(client, **overrides) -> dict:
    payload = {
        "name": overrides.pop("name", f"TEST_Emp_{uuid.uuid4().hex[:8]}"),
        "monthly_amount": 200_000,
        "role_title": "Testeur",
        "active": True,
    }
    payload.update(overrides)
    r = client.post(f"{API}/salaries", json=payload, timeout=15)
    assert r.status_code == 200, f"create failed: {r.status_code} {r.text}"
    doc = r.json()
    _CREATED_IDS.append(doc["id"])
    return doc


# ══════════════════════════════════════════════════════════════════════
# 1. Configuration endpoint
# ══════════════════════════════════════════════════════════════════════
class TestConfig:
    def test_config_returns_ohada_parameters(self, client):
        r = client.get(f"{API}/salaries/config", timeout=10)
        assert r.status_code == 200
        cfg = r.json()
        assert cfg["cnss_rate_employee"] == 0.036
        assert cfg["cnss_ceiling"] == 500_000.0
        assert cfg["transport_exemption_ceiling"] == 25_000.0
        brackets = cfg["its_brackets"]
        assert len(brackets) == 5
        # Expected [(60000,0), (150000,0.1), (250000,0.15), (500000,0.19), (inf/None, 0.30)]
        assert brackets[0]["ceiling"] == 60_000 and brackets[0]["rate"] == 0.0
        assert brackets[1]["ceiling"] == 150_000 and brackets[1]["rate"] == 0.10
        assert brackets[2]["ceiling"] == 250_000 and brackets[2]["rate"] == 0.15
        assert brackets[3]["ceiling"] == 500_000 and brackets[3]["rate"] == 0.19
        assert brackets[4]["ceiling"] is None and brackets[4]["rate"] == 0.30
        # Abatements
        assert cfg["its_child_abatements"] == [0.0, 0.05, 0.10, 0.15, 0.20, 0.25, 0.30]
        assert cfg["its_married_abatement"] == 0.05
        assert cfg["its_abatement_cap"] == 0.35


# ══════════════════════════════════════════════════════════════════════
# 2. Dashboard KPI
# ══════════════════════════════════════════════════════════════════════
class TestDashboard:
    def test_dashboard_structure(self, client):
        r = client.get(f"{API}/salaries/dashboard", timeout=10)
        assert r.status_code == 200
        d = r.json()
        # top-level keys
        for k in ("period", "counts", "payroll", "contracts", "payslips", "credits_total_month"):
            assert k in d, f"missing key {k}"
        assert "active" in d["counts"] and "new_hires_month" in d["counts"]
        assert "total_monthly" in d["payroll"] and "average_monthly" in d["payroll"]
        assert set(d["contracts"].keys()) >= {"CDI", "CDD", "Stage", "Journalier"}
        assert "signed" in d["payslips"] and "to_sign" in d["payslips"]
        assert isinstance(d["credits_total_month"], (int, float))


# ══════════════════════════════════════════════════════════════════════
# 3. Create employee with new fields + backward-compat legacy employee
# ══════════════════════════════════════════════════════════════════════
class TestCreateAndUpdateEmployee:
    def test_create_full_fields(self, client):
        emp = _create_employee(
            client,
            name=f"TEST_Full_{uuid.uuid4().hex[:6]}",
            phone="+229 01 23 45 67",
            email="test@example.com",
            address="Fidjrossè, Cotonou",
            date_of_birth="1990-05-14",
            cni="CNI-BJ-99887",
            contract_type="CDD",
            contract_end_date="2027-01-31",
            transport_allowance=20_000,
            cnss_number="CNSS-123456",
            subject_to_cnss=True,
            subject_to_its=True,
            marital_status="Marié",
            children_count=2,
        )
        # Data assertions
        assert emp["phone"] == "+229 01 23 45 67"
        assert emp["email"] == "test@example.com"
        assert emp["address"] == "Fidjrossè, Cotonou"
        assert emp["date_of_birth"] == "1990-05-14"
        assert emp["cni"] == "CNI-BJ-99887"
        assert emp["contract_type"] == "CDD"
        assert emp["contract_end_date"] == "2027-01-31"
        assert emp["transport_allowance"] == 20_000
        assert emp["cnss_number"] == "CNSS-123456"
        assert emp["subject_to_cnss"] is True
        assert emp["subject_to_its"] is True
        assert emp["marital_status"] == "Marié"
        assert emp["children_count"] == 2
        assert emp["matricule"].startswith("EMP-")  # auto-generated

        # Verify persistence via GET list
        r = client.get(f"{API}/salaries", timeout=10)
        assert r.status_code == 200
        found = next((e for e in r.json() if e["id"] == emp["id"]), None)
        assert found is not None
        assert found["subject_to_cnss"] is True
        assert found["subject_to_its"] is True

    def test_create_legacy_no_new_fields(self, client):
        """Backward-compat: old-style creation with only classic fields."""
        emp = _create_employee(
            client,
            name=f"TEST_Legacy_{uuid.uuid4().hex[:6]}",
            monthly_amount=150_000,
        )
        # Defaults
        assert emp["subject_to_cnss"] is False
        assert emp["subject_to_its"] is False
        assert emp["transport_allowance"] == 0
        assert emp["children_count"] == 0
        assert emp["contract_type"] == "CDI"

    def test_patch_updates_new_fields(self, client):
        emp = _create_employee(client, name=f"TEST_Patch_{uuid.uuid4().hex[:6]}")
        r = client.patch(
            f"{API}/salaries/{emp['id']}",
            json={
                "subject_to_cnss": True,
                "subject_to_its": True,
                "transport_allowance": 30_000,
                "children_count": 3,
                "marital_status": "Marié",
                "phone": "+229 55 55 55 55",
            },
            timeout=10,
        )
        assert r.status_code == 200, r.text
        updated = r.json()
        assert updated["subject_to_cnss"] is True
        assert updated["subject_to_its"] is True
        assert updated["transport_allowance"] == 30_000
        assert updated["children_count"] == 3
        assert updated["marital_status"] == "Marié"
        assert updated["phone"] == "+229 55 55 55 55"


# ══════════════════════════════════════════════════════════════════════
# 4. Payslip OHADA calculations
# ══════════════════════════════════════════════════════════════════════
class TestPayslipCalculations:
    YEAR = 2026
    MONTH = 3  # deterministic month (not too far in future)

    def test_non_subject_employee_has_zero_cnss_its(self, client):
        emp = _create_employee(
            client,
            name=f"TEST_NoSub_{uuid.uuid4().hex[:6]}",
            monthly_amount=200_000,
            transport_allowance=20_000,
            subject_to_cnss=False,
            subject_to_its=False,
        )
        r = client.get(
            f"{API}/salaries/{emp['id']}/payslip/{self.YEAR}/{self.MONTH}", timeout=15
        )
        assert r.status_code == 200, r.text
        ps = r.json()
        assert ps["subject_to_cnss"] is False
        assert ps["subject_to_its"] is False
        assert ps["cnss_employee"] == 0.0
        assert ps["its_amount"] == 0.0
        # Transport 20000 ≤ 25000 → fully exempt
        assert ps["transport_exempt"] == 20_000
        assert ps["transport_taxable"] == 0
        # net = gains_total - deductions - credits - advance (all zero)
        expected_net = ps["gains_total"]
        assert ps["net_to_pay"] == pytest.approx(expected_net, abs=0.05)

    def test_subject_employee_cnss_and_its(self, client):
        emp = _create_employee(
            client,
            name=f"TEST_Sub_{uuid.uuid4().hex[:6]}",
            monthly_amount=200_000,
            transport_allowance=20_000,
            subject_to_cnss=True,
            subject_to_its=True,
            marital_status="Marié",
            children_count=1,
        )
        r = client.get(
            f"{API}/salaries/{emp['id']}/payslip/{self.YEAR}/{self.MONTH}", timeout=15
        )
        assert r.status_code == 200, r.text
        ps = r.json()

        # Salary base rounding: daily=round(200000/26,2)=7692.31; base=7692.31*26=200000.06
        assert ps["salary_base"] == pytest.approx(200_000, abs=0.10)
        # Transport 20000 < 25000 → fully exempt, no taxable transport
        assert ps["transport_exempt"] == 20_000
        assert ps["transport_taxable"] == 0
        # Brut = salary_base + 0 + 0
        assert ps["gross"] == pytest.approx(200_000, abs=0.10)
        # CNSS = 3.6% * gross ≈ 7200
        assert ps["cnss_employee"] == pytest.approx(7_200, abs=0.10)
        # Taxable net ≈ 192800
        assert ps["taxable_net"] == pytest.approx(192_800, abs=0.10)
        # ITS: (0-60000)*0=0 + (60000-150000)*0.1=9000 + (150000-192800)*0.15=6420
        # sum=15420 → abatements 5%(married) + 5%(1 child) = 10%
        # ITS = 15420 * 0.9 ≈ 13878
        assert ps["its_amount"] == pytest.approx(13_878, abs=1)
        # gains_total = gross + exempt = 220000
        assert ps["gains_total"] == pytest.approx(220_000, abs=0.10)
        # net = gains_total - cnss - its ≈ 220000 - 7200 - 13878 ≈ 198922
        assert ps["net_to_pay"] == pytest.approx(198_922, abs=2)

    def test_transport_exemption_cap(self, client):
        """Transport > 25000 must be split: exempt=25000, taxable=excess."""
        emp = _create_employee(
            client,
            name=f"TEST_Transp_{uuid.uuid4().hex[:6]}",
            monthly_amount=100_000,
            transport_allowance=40_000,   # 15 000 above cap
            subject_to_cnss=True,
            subject_to_its=True,
        )
        r = client.get(
            f"{API}/salaries/{emp['id']}/payslip/{self.YEAR}/{self.MONTH}", timeout=15
        )
        assert r.status_code == 200
        ps = r.json()
        assert ps["transport_exempt"] == 25_000
        assert ps["transport_taxable"] == pytest.approx(15_000, abs=0.10)
        # gross includes salary_base (~100000) + taxable transport (15000)
        assert ps["gross"] == pytest.approx(115_000, abs=1.0)

    def test_transport_at_exact_ceiling(self, client):
        emp = _create_employee(
            client,
            name=f"TEST_TranspCap_{uuid.uuid4().hex[:6]}",
            monthly_amount=100_000,
            transport_allowance=25_000,
        )
        r = client.get(
            f"{API}/salaries/{emp['id']}/payslip/{self.YEAR}/{self.MONTH}", timeout=15
        )
        ps = r.json()
        assert ps["transport_exempt"] == 25_000
        assert ps["transport_taxable"] == 0


# ══════════════════════════════════════════════════════════════════════
# 5. Upsert with overrides + signature workflow
# ══════════════════════════════════════════════════════════════════════
class TestPayslipUpsertAndSignature:
    YEAR = 2026
    MONTH = 4

    def test_transport_override_applied(self, client):
        emp = _create_employee(
            client,
            name=f"TEST_TrOver_{uuid.uuid4().hex[:6]}",
            monthly_amount=150_000,
            transport_allowance=10_000,
        )
        r = client.post(
            f"{API}/salaries/{emp['id']}/payslip/{self.YEAR}/{self.MONTH}",
            json={"transport_allowance_override": 22_000},
            timeout=15,
        )
        assert r.status_code == 200, r.text
        ps = r.json()
        # 22000 becomes the transport for this slip, fully exempt (< 25000)
        assert ps["transport_allowance"] == pytest.approx(22_000, abs=0.10)
        assert ps["transport_exempt"] == pytest.approx(22_000, abs=0.10)

    def test_sign_unsign_and_tamper_detection(self, client):
        emp = _create_employee(
            client,
            name=f"TEST_Sign_{uuid.uuid4().hex[:6]}",
            monthly_amount=180_000,
            subject_to_cnss=True,
            subject_to_its=True,
        )
        y, m = self.YEAR, self.MONTH
        # Upsert an initial payslip
        r = client.post(
            f"{API}/salaries/{emp['id']}/payslip/{y}/{m}",
            json={"days_absent": 0},
            timeout=15,
        )
        assert r.status_code == 200
        # Sign
        r = client.post(
            f"{API}/salaries/{emp['id']}/payslip/{y}/{m}/sign",
            json={"signed_by": "TEST_admin"},
            timeout=15,
        )
        assert r.status_code == 200, r.text
        signed = r.json()
        assert signed["signed"] is True
        assert signed["tampered"] is False
        assert isinstance(signed["signature"], str) and len(signed["signature"]) == 64  # SHA-256
        assert signed["signed_by"] == "TEST_admin"

        bulletin_no = signed["bulletin_number"]
        # Public verify
        vr = client.get(f"{API}/verify-bulletin/{bulletin_no}", timeout=15)
        assert vr.status_code == 200, vr.text
        v = vr.json()
        assert v["authentic"] is True
        assert v["issued"] is True
        assert v["signed"] is True
        assert v["tampered"] is False
        assert v["employee_name"] == emp["name"]

        # Tamper: modify days_absent → same slip, new upsert
        r = client.post(
            f"{API}/salaries/{emp['id']}/payslip/{y}/{m}",
            json={"days_absent": 5},
            timeout=15,
        )
        assert r.status_code == 200, r.text
        tampered = r.json()
        assert tampered["signed"] is True  # still signed
        assert tampered["tampered"] is True  # but hash differs
        assert tampered["stored_signature"] != tampered["signature"]

        # Public verify reflects tamper
        vr = client.get(f"{API}/verify-bulletin/{bulletin_no}", timeout=15)
        assert vr.status_code == 200
        v2 = vr.json()
        assert v2["signed"] is True
        assert v2["tampered"] is True
        # net_to_pay hidden when tampered
        assert v2["net_to_pay"] is None

        # Unsign
        r = client.post(
            f"{API}/salaries/{emp['id']}/payslip/{y}/{m}/unsign", timeout=15
        )
        assert r.status_code == 200
        after_unsign = r.json()
        assert after_unsign["signed"] is False
        assert after_unsign["tampered"] is False


# ══════════════════════════════════════════════════════════════════════
# 6. Backward-compat: fresh employee without any of the new fields
#    → payslip must still compute (cnss/its = 0)
# ══════════════════════════════════════════════════════════════════════
class TestBackwardCompat:
    def test_legacy_employee_payslip(self, client):
        emp = _create_employee(
            client,
            name=f"TEST_LegacySlip_{uuid.uuid4().hex[:6]}",
            monthly_amount=120_000,
        )
        r = client.get(
            f"{API}/salaries/{emp['id']}/payslip/2026/2", timeout=15
        )
        assert r.status_code == 200, r.text
        ps = r.json()
        assert ps["subject_to_cnss"] is False
        assert ps["subject_to_its"] is False
        assert ps["cnss_employee"] == 0
        assert ps["its_amount"] == 0
        # Employee had no new fields but payslip yields plausible net
        assert ps["gross"] == pytest.approx(120_000, abs=1.0)
        assert ps["net_to_pay"] == pytest.approx(120_000, abs=1.0)


# ══════════════════════════════════════════════════════════════════════
# 7. Proration on period_start/end_date (Sundays excluded)
# ══════════════════════════════════════════════════════════════════════
class TestProration:
    def test_period_proration_excludes_sundays(self, client):
        emp = _create_employee(
            client,
            name=f"TEST_Prorate_{uuid.uuid4().hex[:6]}",
            monthly_amount=260_000,     # daily_rate=10000 with work_days_per_month=26
            work_days_per_month=26,
            transport_allowance=26_000,
        )
        # March 2026: 1st = Sunday, 2-8 = Mon-Sun → we pick 2026-03-02..2026-03-08
        # 2026-03-02 (Mon) .. 2026-03-08 (Sun): 7 calendar days, 6 working (excl. Sunday 08)
        r = client.post(
            f"{API}/salaries/{emp['id']}/payslip/2026/3",
            json={
                "period_start_date": "2026-03-02",
                "period_end_date": "2026-03-08",
            },
            timeout=15,
        )
        assert r.status_code == 200, r.text
        ps = r.json()
        assert ps["calendar_days_worked"] == 7
        assert ps["days_in_period"] == 6  # Sunday excluded
        assert ps["days_paid"] == 6
        # salary_base = daily_rate * 6 = 10000 * 6 = 60000
        assert ps["salary_base"] == pytest.approx(60_000, abs=0.10)
        # Transport prorated: 26000 * (6/26) = 6000
        assert ps["transport_allowance"] == pytest.approx(6_000, abs=0.10)
