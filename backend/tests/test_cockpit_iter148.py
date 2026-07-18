"""
Iter 148 — Cockpit unifié cuisinier.
Tests backend des endpoints critiques utilisés par KitchenCockpit.
"""
import os
import requests
import pytest

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL", "https://caisse-mon-point.preview.emergentagent.com").rstrip("/")


# ---------- Cuisine orders ----------
class TestCuisineOrders:
    def test_list_active(self):
        r = requests.get(f"{BASE_URL}/api/cuisine/orders", params={"actor_role": "cuisinier", "status_filter": "active"}, timeout=15)
        assert r.status_code == 200, r.text
        data = r.json()
        assert "orders" in data and isinstance(data["orders"], list)
        assert "total" in data

    def test_403_bad_role(self):
        r = requests.get(f"{BASE_URL}/api/cuisine/orders", params={"actor_role": "guest"}, timeout=15)
        assert r.status_code == 403


# ---------- Kitchen orders ----------
class TestKitchenOrders:
    def test_list_pending(self):
        r = requests.get(f"{BASE_URL}/api/kitchen-orders", params={"status": "pending"}, timeout=15)
        assert r.status_code == 200
        assert "orders" in r.json() and "counts" in r.json()

    def test_list_in_progress(self):
        r = requests.get(f"{BASE_URL}/api/kitchen-orders", params={"status": "in_progress"}, timeout=15)
        assert r.status_code == 200
        assert "orders" in r.json()

    def test_list_completed(self):
        r = requests.get(f"{BASE_URL}/api/kitchen-orders", params={"status": "completed"}, timeout=15)
        assert r.status_code == 200
        assert "orders" in r.json()

    def test_by_table(self):
        r = requests.get(f"{BASE_URL}/api/kitchen-orders/by-table", timeout=15)
        assert r.status_code == 200
        data = r.json()
        assert "by_table" in data and isinstance(data["by_table"], dict)
        assert "count" in data


# ---------- Integration: active table + kitchen order sync ----------
class TestActiveTableIntegration:
    def test_table5_exists_or_active_orders(self):
        """Il devrait y avoir au moins un bon actif (context: Table 5 Salade César)."""
        r = requests.get(f"{BASE_URL}/api/cuisine/orders", params={"actor_role": "cuisinier", "status_filter": "active"}, timeout=15)
        assert r.status_code == 200
        orders = r.json().get("orders", [])
        # Not a hard fail if empty; but log
        print(f"Active orders count: {len(orders)}")
        if orders:
            first = orders[0]
            for k in ("id", "table_number", "items", "created_at", "all_ready"):
                assert k in first, f"Missing {k} in order"
            # Items structure
            for it in first["items"]:
                for k in ("index", "name", "quantity", "ready"):
                    assert k in it


if __name__ == "__main__":
    pytest.main([__file__, "-v"])
