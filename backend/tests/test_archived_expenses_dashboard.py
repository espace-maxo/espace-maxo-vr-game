"""
Regression test for archived-expenses visibility fix (Feb 2026).

Context: Users reported that past achats no longer appeared after the Historique
tab removal. The fix ensured:
  - Frontend calls GET /expenses?include_archived=true
  - Backend /expenses/dashboard and /expenses/dashboard/detail no longer exclude
    docs with archived=true.

These tests seed 2 test expenses (1 archived + 1 non-archived) in the target
month via direct Mongo insertion (using the same MONGO_URL/DB_NAME as backend)
and validate that:
  * /expenses/dashboard KPIs include the archived doc's amount
  * /expenses/dashboard/detail?kpi=total_month lists the archived doc
  * /expenses (default) HIDES archived
  * /expenses?include_archived=true SHOWS archived
"""
import os
import uuid
import pytest
import requests
from datetime import datetime, timezone
from pymongo import MongoClient

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL", "").rstrip("/")
# Fallback: read from frontend/.env
if not BASE_URL:
    with open("/app/frontend/.env") as f:
        for line in f:
            if line.startswith("REACT_APP_BACKEND_URL="):
                BASE_URL = line.split("=", 1)[1].strip().rstrip("/")
                break

MONGO_URL = os.environ.get("MONGO_URL", "mongodb://localhost:27017")
DB_NAME = os.environ.get("DB_NAME", "test_database")

# Read from backend .env if not in env
if not os.environ.get("DB_NAME"):
    with open("/app/backend/.env") as f:
        for line in f:
            if line.startswith("DB_NAME="):
                DB_NAME = line.split("=", 1)[1].strip().strip('"')
            if line.startswith("MONGO_URL="):
                MONGO_URL = line.split("=", 1)[1].strip().strip('"')


TEST_YEAR = 2025
TEST_MONTH = 11  # Past month (guaranteed strictly before Jan 2026 current)
TEST_MARKER = f"TEST_ARCHIVED_REGR_{uuid.uuid4().hex[:8]}"


@pytest.fixture(scope="module")
def mongo_db():
    client = MongoClient(MONGO_URL)
    db = client[DB_NAME]
    yield db
    # Cleanup
    db.expenses.delete_many({"description": {"$regex": TEST_MARKER}})
    client.close()


@pytest.fixture(scope="module")
def seeded_expenses(mongo_db):
    """Insert 2 test docs into the target month:
      - one with archived=true (simulating past auto-archived achat)
      - one with archived=false (normal achat, same month)
    """
    now_iso = datetime.now(timezone.utc).isoformat()
    # created_at set inside TEST_YEAR-TEST_MONTH so it matches the dashboard's
    # month filter (which uses posting_date or first 7 chars of created_at).
    fake_created = f"{TEST_YEAR:04d}-{TEST_MONTH:02d}-15T10:00:00+00:00"
    archived_id = str(uuid.uuid4())
    normal_id = str(uuid.uuid4())
    docs = [
        {
            "id": archived_id,
            "category": "Boissons",
            "description": f"{TEST_MARKER} archived",
            "amount": 12345.0,
            "quantity": 1,
            "unit_price": 12345.0,
            "supplier": "TEST Supplier A",
            "requested_by": "TEST",
            "status": "completed",
            "expense_type": "achat",
            "is_group": False,
            "created_at": fake_created,
            "completed_at": fake_created,
            "archived": True,
            "archive_reason": "month_end",
            "archived_at": now_iso,
        },
        {
            "id": normal_id,
            "category": "Boissons",
            "description": f"{TEST_MARKER} normal",
            "amount": 6789.0,
            "quantity": 1,
            "unit_price": 6789.0,
            "supplier": "TEST Supplier B",
            "requested_by": "TEST",
            "status": "completed",
            "expense_type": "achat",
            "is_group": False,
            "created_at": fake_created,
            "completed_at": fake_created,
            "archived": False,
        },
    ]
    mongo_db.expenses.insert_many(docs)
    yield {"archived_id": archived_id, "normal_id": normal_id, "docs": docs}


class TestArchivedDashboardVisibility:
    """The dashboard endpoints must include archived docs (fix applied)."""

    def test_dashboard_includes_archived(self, seeded_expenses):
        r = requests.get(
            f"{BASE_URL}/api/expenses/dashboard",
            params={"year": TEST_YEAR, "month": TEST_MONTH},
            timeout=30,
        )
        assert r.status_code == 200, r.text
        data = r.json()
        assert data["period"] == f"{TEST_YEAR:04d}-{TEST_MONTH:02d}"
        # Both docs are 'achat' → total_month must include archived amount
        # (12345 + 6789 = 19134). Other real seed data may add to it,
        # so we assert it's AT LEAST the sum of our two seeds.
        assert data["total_month"] >= 12345.0 + 6789.0, (
            f"total_month={data['total_month']} did not include archived doc (expected >= 19134)"
        )
        assert data["count_month"] >= 2

    def test_dashboard_detail_total_month_lists_archived(self, seeded_expenses):
        r = requests.get(
            f"{BASE_URL}/api/expenses/dashboard/detail",
            params={"kpi": "total_month", "year": TEST_YEAR, "month": TEST_MONTH},
            timeout=30,
        )
        assert r.status_code == 200, r.text
        data = r.json()
        ids = {d["id"] for d in data.get("items", [])}
        assert seeded_expenses["archived_id"] in ids, (
            "Archived expense missing from /dashboard/detail?kpi=total_month"
        )
        assert seeded_expenses["normal_id"] in ids


class TestExpensesListArchivedToggle:
    """GET /expenses defaults to hiding archived; include_archived=true reveals them."""

    def test_default_hides_archived(self, seeded_expenses):
        r = requests.get(
            f"{BASE_URL}/api/expenses",
            params={"status": "completed"},
            timeout=30,
        )
        assert r.status_code == 200
        ids = {e["id"] for e in r.json().get("expenses", [])}
        assert seeded_expenses["archived_id"] not in ids, (
            "Default GET /expenses should hide archived docs"
        )
        # Note: normal_id might or might not appear because response is limited to 500.

    def test_include_archived_shows_archived(self, seeded_expenses):
        r = requests.get(
            f"{BASE_URL}/api/expenses",
            params={"include_archived": "true", "status": "completed"},
            timeout=30,
        )
        assert r.status_code == 200
        ids = {e["id"] for e in r.json().get("expenses", [])}
        assert seeded_expenses["archived_id"] in ids, (
            "GET /expenses?include_archived=true should include archived docs"
        )
        assert seeded_expenses["normal_id"] in ids
