"""
Test Suite for Shopping Folders feature + core API verification
Tests: Shopping folders CRUD, receipt upload (async), Todos, Categories, Dashboard stats
"""
import pytest
import requests
import os
import io
from PIL import Image

BASE_URL = os.environ.get('REACT_APP_BACKEND_URL', '').rstrip('/')


@pytest.fixture(scope="module")
def api_client():
    session = requests.Session()
    return session


def make_test_image_bytes():
    """Create a small in-memory JPEG image for upload tests"""
    img = Image.new('RGB', (200, 200), color=(255, 255, 255))
    buf = io.BytesIO()
    img.save(buf, format='JPEG')
    buf.seek(0)
    return buf.getvalue()


# ==================== SHOPPING FOLDERS CRUD ====================

class TestShoppingFolders:
    folder_id = None

    def test_create_folder(self, api_client):
        payload = {"name": "TEST_Courses Janvier", "color": "#6366F1", "icon": "shopping-cart"}
        r = api_client.post(f"{BASE_URL}/api/shopping/folders", json=payload,
                            headers={"Content-Type": "application/json"})
        assert r.status_code == 200, r.text
        data = r.json()
        assert data["name"] == payload["name"]
        assert "id" in data
        assert "_id" not in data
        TestShoppingFolders.folder_id = data["id"]

    def test_get_all_folders(self, api_client):
        r = api_client.get(f"{BASE_URL}/api/shopping/folders")
        assert r.status_code == 200
        folders = r.json()
        assert isinstance(folders, list)
        ids = [f["id"] for f in folders]
        assert TestShoppingFolders.folder_id in ids
        # Each folder should have stats (no _id)
        for f in folders:
            assert "_id" not in f

    def test_get_folder_by_id(self, api_client):
        if not TestShoppingFolders.folder_id:
            pytest.skip("Folder not created")
        r = api_client.get(f"{BASE_URL}/api/shopping/folders/{TestShoppingFolders.folder_id}")
        assert r.status_code == 200
        data = r.json()
        assert data["id"] == TestShoppingFolders.folder_id
        # Should include receipts array
        assert "receipts" in data
        assert isinstance(data["receipts"], list)

    def test_update_folder(self, api_client):
        if not TestShoppingFolders.folder_id:
            pytest.skip("Folder not created")
        payload = {"name": "TEST_Courses Janvier MAJ", "color": "#10B981"}
        r = api_client.put(f"{BASE_URL}/api/shopping/folders/{TestShoppingFolders.folder_id}",
                           json=payload, headers={"Content-Type": "application/json"})
        assert r.status_code == 200
        # Verify persistence
        r2 = api_client.get(f"{BASE_URL}/api/shopping/folders/{TestShoppingFolders.folder_id}")
        assert r2.status_code == 200
        assert r2.json()["name"] == "TEST_Courses Janvier MAJ"

    def test_get_nonexistent_folder(self, api_client):
        r = api_client.get(f"{BASE_URL}/api/shopping/folders/does-not-exist-123")
        assert r.status_code == 404


# ==================== RECEIPT UPLOAD (async) ====================

class TestReceiptUpload:
    receipt_id = None

    def test_upload_receipt_returns_immediately(self, api_client):
        folder_id = TestShoppingFolders.folder_id
        if not folder_id:
            pytest.skip("Folder not created")
        img_bytes = make_test_image_bytes()
        files = {"file": ("receipt.jpg", img_bytes, "image/jpeg")}
        r = api_client.post(
            f"{BASE_URL}/api/shopping/folders/{folder_id}/receipts",
            files=files, timeout=30
        )
        assert r.status_code == 200, r.text
        data = r.json()
        assert data["folder_id"] == folder_id
        assert data["is_processed"] is False
        assert "image_url" in data
        assert "id" in data
        assert "_id" not in data
        TestReceiptUpload.receipt_id = data["id"]

    def test_folder_contains_receipt(self, api_client):
        folder_id = TestShoppingFolders.folder_id
        if not folder_id or not TestReceiptUpload.receipt_id:
            pytest.skip("Preconditions not met")
        r = api_client.get(f"{BASE_URL}/api/shopping/folders/{folder_id}")
        assert r.status_code == 200
        receipts = r.json().get("receipts", [])
        ids = [rec["id"] for rec in receipts]
        assert TestReceiptUpload.receipt_id in ids

    def test_upload_rejects_invalid_file_type(self, api_client):
        folder_id = TestShoppingFolders.folder_id
        if not folder_id:
            pytest.skip("Folder not created")
        files = {"file": ("receipt.txt", b"not an image", "text/plain")}
        r = api_client.post(
            f"{BASE_URL}/api/shopping/folders/{folder_id}/receipts", files=files
        )
        assert r.status_code == 400

    def test_upload_to_nonexistent_folder(self, api_client):
        img_bytes = make_test_image_bytes()
        files = {"file": ("receipt.jpg", img_bytes, "image/jpeg")}
        r = api_client.post(
            f"{BASE_URL}/api/shopping/folders/does-not-exist-99/receipts", files=files
        )
        assert r.status_code == 404


# ==================== DELETE FOLDER ====================

class TestDeleteFolder:
    def test_delete_folder(self, api_client):
        folder_id = TestShoppingFolders.folder_id
        if not folder_id:
            pytest.skip("Folder not created")
        r = api_client.delete(f"{BASE_URL}/api/shopping/folders/{folder_id}")
        assert r.status_code == 200
        # Verify removed
        r2 = api_client.get(f"{BASE_URL}/api/shopping/folders/{folder_id}")
        assert r2.status_code == 404


# ==================== CORE API HEALTH ====================

class TestCoreAPIs:
    def test_dashboard_stats(self, api_client):
        r = api_client.get(f"{BASE_URL}/api/dashboard/stats")
        assert r.status_code == 200
        data = r.json()
        # Should contain typical fields
        assert isinstance(data, dict)
        # Common expected keys - at least some should exist
        has_stats = any(k in data for k in ["total_income", "total_expense", "balance",
                                             "total_balance", "income", "expense"])
        assert has_stats, f"Expected stats keys, got: {list(data.keys())}"

    def test_get_categories(self, api_client):
        # Ensure seeded
        api_client.post(f"{BASE_URL}/api/seed-categories")
        r = api_client.get(f"{BASE_URL}/api/categories")
        assert r.status_code == 200
        cats = r.json()
        assert isinstance(cats, list)
        assert len(cats) > 0

    def test_get_todos(self, api_client):
        r = api_client.get(f"{BASE_URL}/api/todos")
        assert r.status_code == 200
        assert isinstance(r.json(), list)

    def test_create_todo(self, api_client):
        payload = {"title": "TEST_Buy groceries", "priority": "medium"}
        r = api_client.post(f"{BASE_URL}/api/todos", json=payload,
                            headers={"Content-Type": "application/json"})
        assert r.status_code == 200, r.text
        data = r.json()
        assert data["title"] == "TEST_Buy groceries"
        assert "id" in data
        assert "_id" not in data
        # cleanup
        api_client.delete(f"{BASE_URL}/api/todos/{data['id']}")

    def test_transactions_endpoint(self, api_client):
        r = api_client.get(f"{BASE_URL}/api/transactions")
        assert r.status_code == 200
        assert isinstance(r.json(), list)

    def test_accounts_endpoint(self, api_client):
        r = api_client.get(f"{BASE_URL}/api/accounts")
        assert r.status_code == 200

    def test_recurring_endpoint(self, api_client):
        r = api_client.get(f"{BASE_URL}/api/recurring")
        assert r.status_code == 200

    def test_alerts_endpoint(self, api_client):
        r = api_client.get(f"{BASE_URL}/api/alerts?days_ahead=15")
        assert r.status_code == 200

    def test_projects_endpoint(self, api_client):
        r = api_client.get(f"{BASE_URL}/api/projects")
        assert r.status_code == 200

    def test_settings_endpoint(self, api_client):
        r = api_client.get(f"{BASE_URL}/api/settings")
        assert r.status_code == 200


# ==================== CLEANUP ====================

class TestCleanup:
    def test_cleanup_test_folders(self, api_client):
        r = api_client.get(f"{BASE_URL}/api/shopping/folders")
        if r.status_code == 200:
            for f in r.json():
                if f.get("name", "").startswith("TEST_"):
                    api_client.delete(f"{BASE_URL}/api/shopping/folders/{f['id']}")
