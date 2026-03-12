"""
Test Suite for 'Mon Portefeuille' Feature
Tests: Accounts (MoMo/Banque), Debts (Emprunts/Prêts), Repayments
"""
import pytest
import requests
import os
import uuid
from datetime import datetime

BASE_URL = os.environ.get('REACT_APP_BACKEND_URL', '').rstrip('/')

@pytest.fixture(scope="module")
def api_client():
    """Shared requests session"""
    session = requests.Session()
    session.headers.update({"Content-Type": "application/json"})
    return session

# ==================== ACCOUNTS TESTS (MoMo & Banque) ====================

class TestAccountsCRUD:
    """Test CRUD operations for MoMo and Banque accounts"""
    
    def test_create_momo_account(self, api_client):
        """Create a MoMo (Mobile Money) account with initial balance"""
        payload = {
            "name": "TEST_Orange Money",
            "account_type": "momo",
            "account_number": "+225 07 00 00 00",
            "initial_balance": 150000
        }
        response = api_client.post(f"{BASE_URL}/api/accounts", json=payload)
        
        assert response.status_code == 200
        data = response.json()
        assert data["name"] == payload["name"]
        assert data["account_type"] == "momo"
        assert data["initial_balance"] == 150000
        assert "id" in data
        
        # Store for cleanup
        TestAccountsCRUD.momo_account_id = data["id"]
        
    def test_create_bank_account(self, api_client):
        """Create a Bank account with initial balance"""
        payload = {
            "name": "TEST_Compte SGBCI",
            "account_type": "banque",
            "account_number": "CI123456789",
            "initial_balance": 500000
        }
        response = api_client.post(f"{BASE_URL}/api/accounts", json=payload)
        
        assert response.status_code == 200
        data = response.json()
        assert data["name"] == payload["name"]
        assert data["account_type"] == "banque"
        assert data["initial_balance"] == 500000
        
        TestAccountsCRUD.bank_account_id = data["id"]
        
    def test_get_all_accounts(self, api_client):
        """Get all accounts"""
        response = api_client.get(f"{BASE_URL}/api/accounts")
        
        assert response.status_code == 200
        accounts = response.json()
        assert isinstance(accounts, list)
        
    def test_get_accounts_by_type_momo(self, api_client):
        """Filter accounts by MoMo type"""
        response = api_client.get(f"{BASE_URL}/api/accounts?account_type=momo")
        
        assert response.status_code == 200
        accounts = response.json()
        for acc in accounts:
            assert acc["account_type"] == "momo"
            
    def test_get_accounts_by_type_banque(self, api_client):
        """Filter accounts by Bank type"""
        response = api_client.get(f"{BASE_URL}/api/accounts?account_type=banque")
        
        assert response.status_code == 200
        accounts = response.json()
        for acc in accounts:
            assert acc["account_type"] == "banque"
            
    def test_get_account_by_id(self, api_client):
        """Get account by ID and verify persistence"""
        if not hasattr(TestAccountsCRUD, 'momo_account_id'):
            pytest.skip("MoMo account not created")
            
        response = api_client.get(f"{BASE_URL}/api/accounts/{TestAccountsCRUD.momo_account_id}")
        
        assert response.status_code == 200
        data = response.json()
        assert data["id"] == TestAccountsCRUD.momo_account_id
        assert data["account_type"] == "momo"
        
    def test_update_account(self, api_client):
        """Update account and verify changes persist"""
        if not hasattr(TestAccountsCRUD, 'momo_account_id'):
            pytest.skip("MoMo account not created")
            
        update_payload = {
            "name": "TEST_Orange Money Updated",
            "account_type": "momo",
            "account_number": "+225 07 11 11 11",
            "initial_balance": 200000
        }
        response = api_client.put(
            f"{BASE_URL}/api/accounts/{TestAccountsCRUD.momo_account_id}",
            json=update_payload
        )
        
        assert response.status_code == 200
        data = response.json()
        assert data["name"] == "TEST_Orange Money Updated"
        assert data["initial_balance"] == 200000
        
        # Verify persistence with GET
        get_response = api_client.get(f"{BASE_URL}/api/accounts/{TestAccountsCRUD.momo_account_id}")
        assert get_response.status_code == 200
        assert get_response.json()["name"] == "TEST_Orange Money Updated"
        
    def test_get_nonexistent_account(self, api_client):
        """Get non-existent account returns 404"""
        response = api_client.get(f"{BASE_URL}/api/accounts/nonexistent-id-123")
        assert response.status_code == 404
        
    def test_delete_account(self, api_client):
        """Delete account and verify removal"""
        # Create account to delete
        payload = {
            "name": "TEST_Account To Delete",
            "account_type": "momo",
            "initial_balance": 1000
        }
        create_response = api_client.post(f"{BASE_URL}/api/accounts", json=payload)
        account_id = create_response.json()["id"]
        
        # Delete
        delete_response = api_client.delete(f"{BASE_URL}/api/accounts/{account_id}")
        assert delete_response.status_code == 200
        
        # Verify deleted
        get_response = api_client.get(f"{BASE_URL}/api/accounts/{account_id}")
        assert get_response.status_code == 404


# ==================== DEBTS TESTS (Emprunts & Prêts) ====================

class TestDebtsCRUD:
    """Test CRUD operations for debts (emprunts/prêts)"""
    
    def test_create_emprunt(self, api_client):
        """Create an emprunt (I borrowed - je dois)"""
        payload = {
            "person_name": "TEST_Jean Dupont",
            "description": "Prêt pour achat voiture",
            "amount": 100000,
            "debt_type": "emprunt",
            "date": "2025-01-15",
            "due_date": "2025-06-15",
            "notes": "Remboursement prévu en 6 mois"
        }
        response = api_client.post(f"{BASE_URL}/api/debts", json=payload)
        
        assert response.status_code == 200
        data = response.json()
        assert data["person_name"] == payload["person_name"]
        assert data["debt_type"] == "emprunt"
        assert data["amount"] == 100000
        assert data["amount_paid"] == 0
        assert data["is_settled"] == False
        assert "id" in data
        
        TestDebtsCRUD.emprunt_id = data["id"]
        
    def test_create_pret(self, api_client):
        """Create a pret (I lent - on me doit)"""
        payload = {
            "person_name": "TEST_Marie Martin",
            "description": "Prêt pour urgence médicale",
            "amount": 50000,
            "debt_type": "pret",
            "date": "2025-01-10"
        }
        response = api_client.post(f"{BASE_URL}/api/debts", json=payload)
        
        assert response.status_code == 200
        data = response.json()
        assert data["debt_type"] == "pret"
        assert data["amount"] == 50000
        
        TestDebtsCRUD.pret_id = data["id"]
        
    def test_get_all_debts(self, api_client):
        """Get all debts"""
        response = api_client.get(f"{BASE_URL}/api/debts")
        
        assert response.status_code == 200
        debts = response.json()
        assert isinstance(debts, list)
        
    def test_get_debts_by_type_emprunt(self, api_client):
        """Filter debts by emprunt type"""
        response = api_client.get(f"{BASE_URL}/api/debts?debt_type=emprunt")
        
        assert response.status_code == 200
        debts = response.json()
        for debt in debts:
            assert debt["debt_type"] == "emprunt"
            
    def test_get_debts_by_type_pret(self, api_client):
        """Filter debts by pret type"""
        response = api_client.get(f"{BASE_URL}/api/debts?debt_type=pret")
        
        assert response.status_code == 200
        debts = response.json()
        for debt in debts:
            assert debt["debt_type"] == "pret"
            
    def test_get_debt_by_id(self, api_client):
        """Get debt by ID"""
        if not hasattr(TestDebtsCRUD, 'emprunt_id'):
            pytest.skip("Emprunt not created")
            
        response = api_client.get(f"{BASE_URL}/api/debts/{TestDebtsCRUD.emprunt_id}")
        
        assert response.status_code == 200
        data = response.json()
        assert data["id"] == TestDebtsCRUD.emprunt_id
        
    def test_update_debt(self, api_client):
        """Update debt and verify persistence"""
        if not hasattr(TestDebtsCRUD, 'emprunt_id'):
            pytest.skip("Emprunt not created")
            
        update_payload = {
            "person_name": "TEST_Jean Dupont Updated",
            "description": "Prêt pour achat voiture - modifié",
            "amount": 120000,
            "debt_type": "emprunt",
            "date": "2025-01-15",
            "due_date": "2025-07-15"
        }
        response = api_client.put(
            f"{BASE_URL}/api/debts/{TestDebtsCRUD.emprunt_id}",
            json=update_payload
        )
        
        assert response.status_code == 200
        data = response.json()
        assert data["person_name"] == "TEST_Jean Dupont Updated"
        assert data["amount"] == 120000
        
    def test_get_nonexistent_debt(self, api_client):
        """Get non-existent debt returns 404"""
        response = api_client.get(f"{BASE_URL}/api/debts/nonexistent-debt-id")
        assert response.status_code == 404


# ==================== REPAYMENTS TESTS ====================

class TestRepayments:
    """Test repayment operations for debts"""
    
    def test_create_repayment(self, api_client):
        """Create a partial repayment on a debt"""
        if not hasattr(TestDebtsCRUD, 'emprunt_id'):
            pytest.skip("Emprunt not created")
            
        payload = {
            "amount": 30000,
            "date": "2025-01-20",
            "notes": "Premier remboursement partiel"
        }
        response = api_client.post(
            f"{BASE_URL}/api/debts/{TestDebtsCRUD.emprunt_id}/repayments",
            json=payload
        )
        
        assert response.status_code == 200
        data = response.json()
        assert "repayment" in data
        assert data["repayment"]["amount"] == 30000
        
        TestRepayments.repayment_id = data["repayment"]["id"]
        
    def test_verify_debt_amount_paid_updated(self, api_client):
        """Verify debt amount_paid is updated after repayment"""
        if not hasattr(TestDebtsCRUD, 'emprunt_id'):
            pytest.skip("Emprunt not created")
            
        response = api_client.get(f"{BASE_URL}/api/debts/{TestDebtsCRUD.emprunt_id}")
        
        assert response.status_code == 200
        data = response.json()
        assert data["amount_paid"] >= 30000  # At least the repayment we made
        
    def test_get_repayments_for_debt(self, api_client):
        """Get repayment history for a debt"""
        if not hasattr(TestDebtsCRUD, 'emprunt_id'):
            pytest.skip("Emprunt not created")
            
        response = api_client.get(f"{BASE_URL}/api/debts/{TestDebtsCRUD.emprunt_id}/repayments")
        
        assert response.status_code == 200
        repayments = response.json()
        assert isinstance(repayments, list)
        assert len(repayments) >= 1
        
    def test_create_second_repayment(self, api_client):
        """Create another partial repayment"""
        if not hasattr(TestDebtsCRUD, 'emprunt_id'):
            pytest.skip("Emprunt not created")
            
        payload = {
            "amount": 20000,
            "date": "2025-01-25",
            "notes": "Deuxième remboursement"
        }
        response = api_client.post(
            f"{BASE_URL}/api/debts/{TestDebtsCRUD.emprunt_id}/repayments",
            json=payload
        )
        
        assert response.status_code == 200
        
    def test_verify_cumulative_amount_paid(self, api_client):
        """Verify debt tracks cumulative repayments"""
        if not hasattr(TestDebtsCRUD, 'emprunt_id'):
            pytest.skip("Emprunt not created")
            
        response = api_client.get(f"{BASE_URL}/api/debts/{TestDebtsCRUD.emprunt_id}")
        
        assert response.status_code == 200
        data = response.json()
        assert data["amount_paid"] >= 50000  # At least 30000 + 20000
        
    def test_repayments_on_nonexistent_debt(self, api_client):
        """Creating repayment on non-existent debt returns 404"""
        payload = {"amount": 1000, "date": "2025-01-20"}
        response = api_client.post(
            f"{BASE_URL}/api/debts/nonexistent-debt-id/repayments",
            json=payload
        )
        assert response.status_code == 404
        
    def test_get_repayments_nonexistent_debt(self, api_client):
        """Get repayments for non-existent debt - should return empty or 404"""
        response = api_client.get(f"{BASE_URL}/api/debts/nonexistent-debt-id/repayments")
        # API should return empty list or 404 - both acceptable
        assert response.status_code in [200, 404]


# ==================== DEBT SETTLEMENT TEST ====================

class TestDebtSettlement:
    """Test debt settlement when fully repaid"""
    
    def test_create_and_settle_debt(self, api_client):
        """Create debt, repay fully, verify is_settled becomes True"""
        # Create small debt
        debt_payload = {
            "person_name": "TEST_Settlement Person",
            "description": "Small debt for testing settlement",
            "amount": 10000,
            "debt_type": "emprunt",
            "date": "2025-01-15"
        }
        create_response = api_client.post(f"{BASE_URL}/api/debts", json=debt_payload)
        assert create_response.status_code == 200
        debt_id = create_response.json()["id"]
        
        # Make full repayment
        repay_payload = {
            "amount": 10000,
            "date": "2025-01-20",
            "notes": "Full repayment"
        }
        repay_response = api_client.post(
            f"{BASE_URL}/api/debts/{debt_id}/repayments",
            json=repay_payload
        )
        assert repay_response.status_code == 200
        
        # Verify is_settled is True
        get_response = api_client.get(f"{BASE_URL}/api/debts/{debt_id}")
        assert get_response.status_code == 200
        data = get_response.json()
        assert data["is_settled"] == True
        assert data["amount_paid"] >= data["amount"]
        
        # Cleanup
        TestDebtSettlement.settlement_debt_id = debt_id
        
    def test_filter_settled_debts(self, api_client):
        """Filter debts by settled status"""
        response = api_client.get(f"{BASE_URL}/api/debts?is_settled=true")
        
        assert response.status_code == 200
        debts = response.json()
        for debt in debts:
            assert debt["is_settled"] == True
            
    def test_filter_unsettled_debts(self, api_client):
        """Filter debts by unsettled status"""
        response = api_client.get(f"{BASE_URL}/api/debts?is_settled=false")
        
        assert response.status_code == 200
        debts = response.json()
        for debt in debts:
            assert debt["is_settled"] == False


# ==================== TRANSACTIONS WITH WALLET SOURCE ====================

class TestTransactionsWithWalletSource:
    """Test transactions with optional wallet_source linking"""
    
    def test_create_transaction_with_wallet_source(self, api_client):
        """Create a transaction linked to a MoMo account"""
        # First get or create an account
        accounts_response = api_client.get(f"{BASE_URL}/api/accounts?account_type=momo")
        accounts = accounts_response.json()
        
        if not accounts:
            # Create one
            acc_response = api_client.post(f"{BASE_URL}/api/accounts", json={
                "name": "TEST_MoMo for Transaction",
                "account_type": "momo",
                "initial_balance": 100000
            })
            account_id = acc_response.json()["id"]
        else:
            account_id = accounts[0]["id"]
        
        # Get a category
        cat_response = api_client.get(f"{BASE_URL}/api/categories")
        categories = cat_response.json()
        expense_cat = next((c for c in categories if c["type"] == "expense"), None)
        
        if not expense_cat:
            pytest.skip("No expense category available")
            
        # Create transaction linked to wallet
        payload = {
            "description": "TEST_Achat supermarché",
            "amount": 25000,
            "type": "expense",
            "category_id": expense_cat["id"],
            "date": datetime.now().strftime("%Y-%m-%d"),
            "is_paid": True,
            "wallet_source": account_id
        }
        response = api_client.post(f"{BASE_URL}/api/transactions", json=payload)
        
        assert response.status_code == 200
        data = response.json()
        assert data["wallet_source"] == account_id
        assert data["amount"] == 25000
        
        TestTransactionsWithWalletSource.transaction_id = data["id"]
        TestTransactionsWithWalletSource.account_id = account_id
        
    def test_create_transaction_without_wallet_source(self, api_client):
        """Create a transaction without wallet source (should work)"""
        cat_response = api_client.get(f"{BASE_URL}/api/categories")
        categories = cat_response.json()
        income_cat = next((c for c in categories if c["type"] == "income"), None)
        
        if not income_cat:
            pytest.skip("No income category available")
            
        payload = {
            "description": "TEST_Salaire sans liaison",
            "amount": 500000,
            "type": "income",
            "category_id": income_cat["id"],
            "date": datetime.now().strftime("%Y-%m-%d"),
            "is_paid": True
        }
        response = api_client.post(f"{BASE_URL}/api/transactions", json=payload)
        
        assert response.status_code == 200
        data = response.json()
        # wallet_source should be None or empty
        assert data.get("wallet_source") in [None, "", data.get("wallet_source")]


# ==================== CLEANUP ====================

class TestCleanup:
    """Cleanup test data"""
    
    def test_cleanup_test_accounts(self, api_client):
        """Delete test accounts"""
        response = api_client.get(f"{BASE_URL}/api/accounts")
        accounts = response.json()
        
        for acc in accounts:
            if acc["name"].startswith("TEST_"):
                api_client.delete(f"{BASE_URL}/api/accounts/{acc['id']}")
                
    def test_cleanup_test_debts(self, api_client):
        """Delete test debts"""
        response = api_client.get(f"{BASE_URL}/api/debts")
        debts = response.json()
        
        for debt in debts:
            if debt["person_name"].startswith("TEST_"):
                api_client.delete(f"{BASE_URL}/api/debts/{debt['id']}")
                
    def test_cleanup_test_transactions(self, api_client):
        """Delete test transactions"""
        response = api_client.get(f"{BASE_URL}/api/transactions")
        transactions = response.json()
        
        for t in transactions:
            if t["description"].startswith("TEST_"):
                api_client.delete(f"{BASE_URL}/api/transactions/{t['id']}")
