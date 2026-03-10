#!/usr/bin/env python3
import requests
import sys
import json
from datetime import datetime, timedelta
from typing import Dict, List, Optional

class FinanceAPITester:
    def __init__(self, base_url="https://budget-planner-277.preview.emergentagent.com/api"):
        self.base_url = base_url
        self.tests_run = 0
        self.tests_passed = 0
        self.created_resources = {
            'categories': [],
            'transactions': [],
            'recurring': []
        }
        self.session = requests.Session()

    def log_test(self, name: str, passed: bool, details: str = ""):
        """Log test result"""
        self.tests_run += 1
        if passed:
            self.tests_passed += 1
            print(f"✅ {name}")
        else:
            print(f"❌ {name} - {details}")
        
        if details and passed:
            print(f"   📋 {details}")

    def test_endpoint(self, method: str, endpoint: str, expected_status: int = 200, 
                     data: Optional[Dict] = None, name: str = "") -> tuple[bool, Dict]:
        """Test a single endpoint"""
        url = f"{self.base_url}/{endpoint}"
        headers = {'Content-Type': 'application/json'}
        
        try:
            if method == 'GET':
                response = self.session.get(url, headers=headers)
            elif method == 'POST':
                response = self.session.post(url, json=data, headers=headers)
            elif method == 'PATCH':
                response = self.session.patch(url, json=data, headers=headers)
            elif method == 'PUT':
                response = self.session.put(url, json=data, headers=headers)
            elif method == 'DELETE':
                response = self.session.delete(url, headers=headers)
            else:
                self.log_test(name or f"{method} {endpoint}", False, f"Unsupported method: {method}")
                return False, {}

            success = response.status_code == expected_status
            response_data = response.json() if response.content else {}
            
            if success:
                self.log_test(name or f"{method} {endpoint}", True, f"Status: {response.status_code}")
            else:
                self.log_test(name or f"{method} {endpoint}", False, 
                            f"Expected {expected_status}, got {response.status_code}")
            
            return success, response_data

        except requests.exceptions.RequestException as e:
            self.log_test(name or f"{method} {endpoint}", False, f"Request error: {str(e)}")
            return False, {}
        except json.JSONDecodeError:
            self.log_test(name or f"{method} {endpoint}", False, "Invalid JSON response")
            return False, {}

    def test_api_root(self):
        """Test API root endpoint"""
        print("\n🔍 Testing API Root...")
        return self.test_endpoint('GET', '', 200, name="API Root - Health Check")

    def test_seed_categories(self):
        """Test seeding default categories"""
        print("\n🌱 Testing Category Seeding...")
        return self.test_endpoint('POST', 'seed-categories', 200, 
                                name="Seed Default Categories")

    def test_categories_crud(self):
        """Test categories CRUD operations"""
        print("\n📂 Testing Categories CRUD...")
        
        # Test GET categories
        success, categories = self.test_endpoint('GET', 'categories', 200, 
                                               name="Get All Categories")
        if not success:
            return False
        
        print(f"   📊 Found {len(categories)} existing categories")
        
        # Test POST category (income)
        income_category_data = {
            "name": f"Test Revenue {datetime.now().strftime('%H%M%S')}",
            "type": "income",
            "color": "#4A8C6F",
            "icon": "wallet"
        }
        
        success, created_income = self.test_endpoint('POST', 'categories', 200, 
                                                  income_category_data,
                                                  name="Create Income Category")
        if success and 'id' in created_income:
            self.created_resources['categories'].append(created_income['id'])
        
        # Test POST category (expense)
        expense_category_data = {
            "name": f"Test Dépense {datetime.now().strftime('%H%M%S')}",
            "type": "expense", 
            "color": "#BC4B51",
            "icon": "shopping-cart"
        }
        
        success, created_expense = self.test_endpoint('POST', 'categories', 200,
                                                   expense_category_data,
                                                   name="Create Expense Category")
        if success and 'id' in created_expense:
            self.created_resources['categories'].append(created_expense['id'])
        
        # Test GET single category
        if self.created_resources['categories']:
            cat_id = self.created_resources['categories'][0]
            self.test_endpoint('GET', f'categories/{cat_id}', 200,
                             name="Get Single Category")
        
        return True

    def test_transactions_crud(self):
        """Test transactions CRUD operations"""
        print("\n💰 Testing Transactions CRUD...")
        
        # Get categories first for valid category_id
        success, categories = self.test_endpoint('GET', 'categories', 200)
        if not success or not categories:
            print("❌ No categories available for transaction testing")
            return False
        
        income_cats = [c for c in categories if c['type'] == 'income']
        expense_cats = [c for c in categories if c['type'] == 'expense']
        
        if not income_cats or not expense_cats:
            print("❌ Missing income or expense categories")
            return False
        
        # Test GET transactions
        success, transactions = self.test_endpoint('GET', 'transactions', 200,
                                                 name="Get All Transactions")
        if success:
            print(f"   📊 Found {len(transactions)} existing transactions")
        
        # Test POST transaction (income)
        income_transaction_data = {
            "description": f"Test Salaire {datetime.now().strftime('%H%M%S')}",
            "amount": 2500.00,
            "type": "income",
            "category_id": income_cats[0]['id'],
            "date": datetime.now().strftime('%Y-%m-%d'),
            "is_paid": True,
            "notes": "Test automatique"
        }
        
        success, created_income_tx = self.test_endpoint('POST', 'transactions', 200,
                                                      income_transaction_data,
                                                      name="Create Income Transaction")
        if success and 'id' in created_income_tx:
            self.created_resources['transactions'].append(created_income_tx['id'])
        
        # Test POST transaction (expense)
        expense_transaction_data = {
            "description": f"Test Courses {datetime.now().strftime('%H%M%S')}",
            "amount": 87.50,
            "type": "expense",
            "category_id": expense_cats[0]['id'],
            "date": datetime.now().strftime('%Y-%m-%d'),
            "is_paid": False,
            "notes": "Test dépense"
        }
        
        success, created_expense_tx = self.test_endpoint('POST', 'transactions', 200,
                                                       expense_transaction_data,
                                                       name="Create Expense Transaction")
        if success and 'id' in created_expense_tx:
            self.created_resources['transactions'].append(created_expense_tx['id'])
        
        # Test GET single transaction
        if self.created_resources['transactions']:
            tx_id = self.created_resources['transactions'][0]
            self.test_endpoint('GET', f'transactions/{tx_id}', 200,
                             name="Get Single Transaction")
        
        return True

    def test_transaction_toggle_paid(self):
        """Test transaction paid status toggle"""
        print("\n🔄 Testing Transaction Paid Toggle...")
        
        if not self.created_resources['transactions']:
            print("❌ No transactions available for toggle testing")
            return False
        
        tx_id = self.created_resources['transactions'][-1]  # Use expense transaction (unpaid)
        
        # Test PATCH toggle paid
        success, updated_tx = self.test_endpoint('PATCH', f'transactions/{tx_id}/toggle-paid', 200,
                                               name="Toggle Transaction Paid Status")
        
        if success:
            print(f"   📋 Transaction paid status: {updated_tx.get('is_paid', 'Unknown')}")
        
        # Toggle back
        success2, updated_tx2 = self.test_endpoint('PATCH', f'transactions/{tx_id}/toggle-paid', 200,
                                                 name="Toggle Transaction Paid Status (Back)")
        
        if success2:
            print(f"   📋 Transaction paid status: {updated_tx2.get('is_paid', 'Unknown')}")
        
        return success and success2

    def test_recurring_transactions(self):
        """Test recurring transactions CRUD"""
        print("\n🔁 Testing Recurring Transactions...")
        
        # Get categories for recurring transactions
        success, categories = self.test_endpoint('GET', 'categories', 200)
        if not success or not categories:
            print("❌ No categories available for recurring transaction testing")
            return False
        
        expense_cats = [c for c in categories if c['type'] == 'expense']
        if not expense_cats:
            print("❌ No expense categories available")
            return False
        
        # Test GET recurring
        success, recurring = self.test_endpoint('GET', 'recurring', 200,
                                              name="Get All Recurring Transactions")
        if success:
            print(f"   📊 Found {len(recurring)} existing recurring transactions")
        
        # Test POST recurring transaction
        recurring_data = {
            "description": f"Test Loyer {datetime.now().strftime('%H%M%S')}",
            "amount": 800.00,
            "type": "expense",
            "category_id": expense_cats[0]['id'],
            "frequency": "monthly",
            "start_date": datetime.now().strftime('%Y-%m-%d'),
            "is_active": True
        }
        
        success, created_recurring = self.test_endpoint('POST', 'recurring', 200,
                                                      recurring_data,
                                                      name="Create Recurring Transaction")
        if success and 'id' in created_recurring:
            self.created_resources['recurring'].append(created_recurring['id'])
            
            # Test generate transaction from recurring
            rec_id = created_recurring['id']
            self.test_endpoint('POST', f'recurring/{rec_id}/generate', 200,
                             name="Generate Transaction from Recurring")
        
        return True

    def test_dashboard_stats(self):
        """Test dashboard statistics endpoint"""
        print("\n📊 Testing Dashboard Statistics...")
        
        success, stats = self.test_endpoint('GET', 'dashboard/stats', 200,
                                          name="Get Dashboard Stats")
        
        if success:
            required_fields = ['total_income', 'total_expenses', 'balance', 
                             'income_by_category', 'expenses_by_category', 
                             'recent_transactions', 'daily_summary']
            
            missing_fields = [field for field in required_fields if field not in stats]
            
            if missing_fields:
                self.log_test("Dashboard Stats Structure", False, 
                            f"Missing fields: {missing_fields}")
            else:
                self.log_test("Dashboard Stats Structure", True, 
                            f"All required fields present")
                print(f"   💰 Total Income: {stats['total_income']}€")
                print(f"   💸 Total Expenses: {stats['total_expenses']}€") 
                print(f"   💵 Balance: {stats['balance']}€")
                print(f"   📈 Recent Transactions: {len(stats['recent_transactions'])}")
        
        return success

    def test_alerts(self):
        """Test alerts endpoint"""
        print("\n🔔 Testing Alerts...")
        
        success, alerts = self.test_endpoint('GET', 'alerts', 200,
                                           name="Get Alerts")
        
        if success:
            print(f"   📋 Found {len(alerts)} alerts")
            
            # Test with custom days ahead parameter
            success2, alerts_7d = self.test_endpoint('GET', 'alerts?days_ahead=7', 200,
                                                   name="Get Alerts (7 days ahead)")
            if success2:
                print(f"   📋 7-day alerts: {len(alerts_7d)}")
        
        return success

    def test_french_localization(self):
        """Test French locale features"""
        print("\n🇫🇷 Testing French Localization...")
        
        # Test category names in French
        success, categories = self.test_endpoint('GET', 'categories', 200)
        
        if success:
            french_categories = [c for c in categories if any(
                word in c['name'].lower() 
                for word in ['salaire', 'loyer', 'électricité', 'courses', 'santé']
            )]
            
            if french_categories:
                self.log_test("French Category Names", True, 
                            f"Found {len(french_categories)} French categories")
            else:
                self.log_test("French Category Names", False, 
                            "No French category names detected")
        
        # Test date format in transactions
        if self.created_resources['transactions']:
            tx_id = self.created_resources['transactions'][0]
            success, tx = self.test_endpoint('GET', f'transactions/{tx_id}', 200)
            
            if success and 'date' in tx:
                # Check if date is in ISO format YYYY-MM-DD
                try:
                    datetime.strptime(tx['date'], '%Y-%m-%d')
                    self.log_test("French Date Format", True, f"Date format: {tx['date']}")
                except ValueError:
                    self.log_test("French Date Format", False, f"Invalid date format: {tx['date']}")
        
        return True

    def cleanup_resources(self):
        """Clean up test resources"""
        print("\n🧹 Cleaning up test resources...")
        
        # Delete created transactions
        for tx_id in self.created_resources['transactions']:
            try:
                self.test_endpoint('DELETE', f'transactions/{tx_id}', 200)
            except:
                pass
        
        # Delete created recurring transactions
        for rec_id in self.created_resources['recurring']:
            try:
                self.test_endpoint('DELETE', f'recurring/{rec_id}', 200)
            except:
                pass
        
        # Delete created categories
        for cat_id in self.created_resources['categories']:
            try:
                self.test_endpoint('DELETE', f'categories/{cat_id}', 200)
            except:
                pass

    def run_all_tests(self):
        """Run all backend tests"""
        print("🚀 Starting French Finance App Backend Testing")
        print(f"📍 Testing endpoint: {self.base_url}")
        print("="*60)
        
        try:
            # Core API tests
            self.test_api_root()
            self.test_seed_categories()
            self.test_categories_crud()
            self.test_transactions_crud()
            self.test_transaction_toggle_paid()
            self.test_recurring_transactions()
            self.test_dashboard_stats()
            self.test_alerts()
            self.test_french_localization()
            
        except Exception as e:
            print(f"❌ Test suite error: {str(e)}")
        finally:
            self.cleanup_resources()
            
        # Results summary
        print("\n" + "="*60)
        print("📊 TEST RESULTS SUMMARY")
        print("="*60)
        print(f"✅ Tests Passed: {self.tests_passed}")
        print(f"❌ Tests Failed: {self.tests_run - self.tests_passed}")
        print(f"📈 Success Rate: {(self.tests_passed/self.tests_run*100):.1f}%")
        
        return self.tests_passed == self.tests_run

def main():
    """Main test runner"""
    tester = FinanceAPITester()
    success = tester.run_all_tests()
    return 0 if success else 1

if __name__ == "__main__":
    sys.exit(main())