"""
Test Suite for Canadian adaptation audit (Fiscus - Ottawa)
- Canadian categories (Hydro-Ottawa, OC Transpo, etc.)
- Account types: comptant, credit, banque (NOT momo/especes)
- Default user profile: 'Utilisateur' (NOT Omolade)
- Currency: CAD
- Transfers between accounts
"""
import pytest
import requests
import os

BASE_URL = os.environ.get('REACT_APP_BACKEND_URL', '').rstrip('/')


@pytest.fixture(scope="module")
def api_client():
    return requests.Session()


CANADIAN_CATEGORIES = [
    "Hydro-Ottawa", "OC Transpo", "Épicerie", "Loyer / Hypothèque",
    "Chauffage / Gaz", "Impôts / Taxes", "Garderie / Éducation"
]


class TestCanadianCategories:
    def test_seed_and_get_categories(self, api_client):
        api_client.post(f"{BASE_URL}/api/seed-categories")
        r = api_client.get(f"{BASE_URL}/api/categories")
        assert r.status_code == 200
        cats = r.json()
        names = [c["name"] for c in cats]
        for expected in CANADIAN_CATEGORIES:
            assert expected in names, f"Missing Canadian category: {expected}. Found: {names}"

    def test_no_old_african_categories(self, api_client):
        r = api_client.get(f"{BASE_URL}/api/categories")
        cats = r.json()
        names = [c["name"].lower() for c in cats]
        # Old FCFA-era names should not appear
        forbidden = ["sbee", "soneb", "taxi-moto", "tontine"]
        for f in forbidden:
            assert not any(f in n for n in names), f"Old category {f} still present"


class TestAccountTypes:
    created_ids = []

    def test_create_comptant_account(self, api_client):
        payload = {"name": "TEST_Comptant", "account_type": "comptant", "initial_balance": 100}
        r = api_client.post(f"{BASE_URL}/api/accounts", json=payload)
        assert r.status_code == 200, r.text
        data = r.json()
        assert data["account_type"] == "comptant"
        assert data["current_balance"] == 100
        TestAccountTypes.created_ids.append(data["id"])

    def test_create_credit_account(self, api_client):
        payload = {"name": "TEST_Visa", "account_type": "credit", "initial_balance": 0}
        r = api_client.post(f"{BASE_URL}/api/accounts", json=payload)
        assert r.status_code == 200, r.text
        assert r.json()["account_type"] == "credit"
        TestAccountTypes.created_ids.append(r.json()["id"])

    def test_create_banque_account(self, api_client):
        payload = {"name": "TEST_RBC", "account_type": "banque", "initial_balance": 500}
        r = api_client.post(f"{BASE_URL}/api/accounts", json=payload)
        assert r.status_code == 200, r.text
        assert r.json()["account_type"] == "banque"
        TestAccountTypes.created_ids.append(r.json()["id"])

    def test_reject_old_account_types(self, api_client):
        # 'momo' and 'especes' should be rejected (not in enum)
        for old_type in ["momo", "especes"]:
            payload = {"name": f"TEST_{old_type}", "account_type": old_type, "initial_balance": 0}
            r = api_client.post(f"{BASE_URL}/api/accounts", json=payload)
            assert r.status_code == 422, f"Old type '{old_type}' should be rejected, got {r.status_code}"

    def test_filter_accounts_by_type(self, api_client):
        for t in ["comptant", "credit", "banque"]:
            r = api_client.get(f"{BASE_URL}/api/accounts?account_type={t}")
            assert r.status_code == 200
            for acc in r.json():
                assert acc["account_type"] == t


class TestTransfers:
    def test_transfer_between_accounts(self, api_client):
        # Need at least two TEST accounts
        if len(TestAccountTypes.created_ids) < 2:
            pytest.skip("Need at least 2 accounts")
        from_id = TestAccountTypes.created_ids[0]
        to_id = TestAccountTypes.created_ids[1]
        payload = {
            "from_account_id": from_id,
            "to_account_id": to_id,
            "amount": 50,
            "date": "2026-01-15",
            "description": "TEST_transfer"
        }
        r = api_client.post(f"{BASE_URL}/api/transfers", json=payload)
        assert r.status_code == 200, r.text
        data = r.json()
        assert "transfer" in data
        assert data["transfer"]["amount"] == 50

    def test_transfer_same_account_rejected(self, api_client):
        if not TestAccountTypes.created_ids:
            pytest.skip("No accounts")
        acc = TestAccountTypes.created_ids[0]
        payload = {
            "from_account_id": acc, "to_account_id": acc,
            "amount": 10, "date": "2026-01-15"
        }
        r = api_client.post(f"{BASE_URL}/api/transfers", json=payload)
        assert r.status_code == 400


class TestUserProfile:
    def test_default_user_name(self, api_client):
        r = api_client.get(f"{BASE_URL}/api/settings")
        assert r.status_code == 200
        data = r.json()
        profile = data.get("profile", {})
        name = profile.get("name", "")
        # Should NOT be Omolade; expected default 'Utilisateur'
        assert name.lower() != "omolade", f"Old default name still present: {name}"

    def test_currency_is_cad(self, api_client):
        r = api_client.get(f"{BASE_URL}/api/settings")
        data = r.json()
        currency = data.get("currency", "")
        # Should be CAD, not XOF/FCFA
        assert currency == "CAD", f"Expected CAD, got {currency}"


class TestTransactionCAD:
    def test_create_transaction_and_verify(self, api_client):
        # Get a category id
        cats = api_client.get(f"{BASE_URL}/api/categories").json()
        assert cats
        cat_id = cats[0]["id"]
        payload = {
            "description": "TEST_Épicerie Loblaws",
            "amount": 123.45,
            "type": "expense",
            "category_id": cat_id,
            "date": "2026-01-15",
            "is_paid": True
        }
        r = api_client.post(f"{BASE_URL}/api/transactions", json=payload)
        assert r.status_code == 200, r.text
        tid = r.json()["id"]
        # Verify persistence
        r2 = api_client.get(f"{BASE_URL}/api/transactions/{tid}")
        assert r2.status_code == 200
        assert r2.json()["amount"] == 123.45
        # cleanup
        api_client.delete(f"{BASE_URL}/api/transactions/{tid}")


class TestReports:
    def test_daily_report(self, api_client):
        r = api_client.get(f"{BASE_URL}/api/report/daily")
        assert r.status_code == 200
        data = r.json()
        assert "current_balance" in data

    def test_custom_report(self, api_client):
        r = api_client.get(f"{BASE_URL}/api/report/custom?start_date=2026-01-01&end_date=2026-12-31")
        assert r.status_code == 200
        assert "total_income" in r.json()


class TestCleanup:
    def test_cleanup(self, api_client):
        for acc_id in TestAccountTypes.created_ids:
            api_client.delete(f"{BASE_URL}/api/accounts/{acc_id}")
        # cleanup transfers
        transfers = api_client.get(f"{BASE_URL}/api/transfers").json()
        for t in transfers:
            if t.get("description", "").startswith("TEST_"):
                api_client.delete(f"{BASE_URL}/api/transfers/{t['id']}")
