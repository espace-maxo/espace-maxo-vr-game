"""
Iter 141 — Refonte menu Stock : File d'attente Portionnement + Réceptions attendues.
Tests des nouveaux endpoints backend :
  - GET  /api/stock/portionnement/queue
  - POST /api/stock/portionnement/queue/{id}/confirm  (+ idempotence)
  - POST /api/stock/portionnement/queue/{id}/cancel   (+ 404)
  - GET  /api/stock/receptions/awaiting
  - PUT/GET /api/stock/portionnement/rules  (champ portionnement_mode)
  - E2E : achat en Caisse Pro → completed → entrée créée dans la file → confirm avec écart
"""
import os
import uuid
import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL", "").rstrip("/")
API = f"{BASE_URL}/api"


@pytest.fixture(scope="module")
def session():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    return s


# ---------------- helpers ----------------

def _get_or_create_category(session):
    r = session.get(f"{API}/stock/categories")
    r.raise_for_status()
    cats = r.json().get("categories", [])
    # cherche une catégorie "TEST_iter141" existante
    for c in cats:
        if c.get("name") == "TEST_iter141_viande":
            return c
    r = session.post(f"{API}/stock/categories", json={
        "name": "TEST_iter141_viande", "description": "Test iter141", "color": "#333", "icon": "Package",
    })
    r.raise_for_status()
    return r.json()["category"]


def _create_stock_product(session, name, category_id, unit="kg"):
    r = session.post(f"{API}/stock/products", json={
        "name": name,
        "category_id": category_id,
        "unit": unit,
        "quantity": 0,
        "stock_min": 1,
        "purchase_price": 100,
    })
    r.raise_for_status()
    return r.json()["product"]


# ---------------- Tests portionnement queue ----------------

class TestPortionnementQueueListing:
    def test_list_queue_empty_or_with_data(self, session):
        r = session.get(f"{API}/stock/portionnement/queue")
        assert r.status_code == 200, r.text
        data = r.json()
        assert "queue" in data
        assert isinstance(data["queue"], list)
        assert "awaiting_count" in data
        assert "confirmed_count" in data
        assert "awaiting_expected_portions" in data
        assert isinstance(data["awaiting_count"], int)
        assert isinstance(data["confirmed_count"], int)


class TestPortionnementRulesPortionnementMode:
    def test_get_rules_exposes_portionnement_mode(self, session):
        r = session.get(f"{API}/stock/portionnement/rules")
        assert r.status_code == 200, r.text
        data = r.json()
        assert "product_rules" in data
        if data["product_rules"]:
            for rule in data["product_rules"][:5]:
                assert "portionnement_mode" in rule
                assert rule["portionnement_mode"] in ("auto", "queue")

    def test_put_rules_persists_portionnement_mode(self, session):
        # crée un produit spécifique
        cat = _get_or_create_category(session)
        prod = _create_stock_product(session, f"TEST_iter141_beef_{uuid.uuid4().hex[:6]}", cat["id"], unit="kg")

        # récupère toutes les règles existantes
        r = session.get(f"{API}/stock/portionnement/rules")
        r.raise_for_status()
        existing = r.json().get("product_rules", [])

        # construit le payload en préservant les autres + en ajoutant notre override queue
        overrides = []
        for rule in existing:
            if rule.get("stock_product_id") == prod["id"]:
                continue
            if not rule.get("configured"):
                continue
            overrides.append({
                "stock_product_id": rule["stock_product_id"],
                "portions_per_unit": float(rule.get("portions_per_unit", 1.0)),
                "is_liquid": bool(rule.get("is_liquid", False)),
                "purchase_unit": rule.get("purchase_unit") or rule.get("current_unit") or "",
                "daily_consumption": float(rule.get("daily_consumption", 0) or 0),
                "portionnement_mode": rule.get("portionnement_mode", "auto"),
            })
        overrides.append({
            "stock_product_id": prod["id"],
            "portions_per_unit": 15.0,
            "is_liquid": False,
            "purchase_unit": "kg",
            "daily_consumption": 0,
            "portionnement_mode": "queue",
        })

        r = session.put(f"{API}/stock/portionnement/rules", json={
            "category_rules": [],
            "product_overrides": overrides,
        })
        assert r.status_code == 200, r.text
        assert r.json().get("success") is True

        # relit et vérifie que le mode queue est persisté
        r = session.get(f"{API}/stock/portionnement/rules")
        r.raise_for_status()
        rules = r.json().get("product_rules", [])
        target = next((x for x in rules if x["stock_product_id"] == prod["id"]), None)
        assert target is not None, "Produit non retrouvé dans les rules"
        assert target["portionnement_mode"] == "queue"
        assert float(target["portions_per_unit"]) == 15.0
        assert target["is_liquid"] is False


# ---------------- Cancel & idempotence ----------------

class TestQueueCancelAndErrors:
    def test_cancel_unknown_id_returns_404(self, session):
        r = session.post(f"{API}/stock/portionnement/queue/does-not-exist-xyz/cancel", json={})
        assert r.status_code == 404, r.text

    def test_confirm_unknown_id_returns_404(self, session):
        r = session.post(f"{API}/stock/portionnement/queue/does-not-exist-xyz/confirm",
                         json={"actual_portions": 10})
        assert r.status_code == 404, r.text


# ---------------- Reception awaiting ----------------

class TestReceptionsAwaiting:
    def test_awaiting_receptions_shape(self, session):
        r = session.get(f"{API}/stock/receptions/awaiting")
        assert r.status_code == 200, r.text
        data = r.json()
        assert "expenses" in data
        assert "count" in data
        assert "total_amount" in data
        assert isinstance(data["expenses"], list)
        assert data["count"] == len(data["expenses"])
        # aucune ligne 'paiement' ne doit être présente
        for e in data["expenses"]:
            assert e.get("expense_type") != "paiement"
            assert e.get("to_stock") is True
            assert e.get("stock_reception_status") != "received"
            assert e.get("stock_received") is not True


# ---------------- E2E : achat Caisse → completed → queue → confirm ----------------

class TestPortionnementE2E:
    """Workflow complet :
       1. Configure un produit en mode 'queue' (portions_per_unit=15, non liquide)
       2. Crée un expense group avec cet item, to_stock=True
       3. Passe l'expense en 'approved' puis 'completed' → doit trigger enqueue
       4. Confirme la file avec actual_portions différent → mouvement d'ajustement créé
    """
    def test_e2e_workflow(self, session):
        cat = _get_or_create_category(session)
        prod = _create_stock_product(
            session, f"TEST_iter141_meat_{uuid.uuid4().hex[:6]}", cat["id"], unit="kg"
        )

        # 1. Config queue via PUT rules (préserve existant)
        r = session.get(f"{API}/stock/portionnement/rules")
        r.raise_for_status()
        existing = r.json().get("product_rules", [])
        overrides = []
        for rule in existing:
            if rule.get("stock_product_id") == prod["id"]:
                continue
            if not rule.get("configured"):
                continue
            overrides.append({
                "stock_product_id": rule["stock_product_id"],
                "portions_per_unit": float(rule.get("portions_per_unit", 1.0)),
                "is_liquid": bool(rule.get("is_liquid", False)),
                "purchase_unit": rule.get("purchase_unit") or rule.get("current_unit") or "",
                "daily_consumption": float(rule.get("daily_consumption", 0) or 0),
                "portionnement_mode": rule.get("portionnement_mode", "auto"),
            })
        overrides.append({
            "stock_product_id": prod["id"],
            "portions_per_unit": 15.0,
            "is_liquid": False,
            "purchase_unit": "kg",
            "daily_consumption": 0,
            "portionnement_mode": "queue",
        })
        r = session.put(f"{API}/stock/portionnement/rules", json={
            "category_rules": [], "product_overrides": overrides,
        })
        assert r.status_code == 200, r.text

        # 2. Crée un expense avec item pointant sur notre stock_product_id
        expense_payload = {
            "category": "TEST_iter141",
            "description": f"TEST_iter141 achat viande {uuid.uuid4().hex[:6]}",
            "quantity": 1,
            "unit_price": 5000,
            "amount": 5000,
            "requested_by": "TEST_iter141",
            "supplier": "TEST Boucher",
            "is_group": True,
            "to_stock": True,
            "expense_type": "achat",
            "items": [{
                "category": "TEST_iter141",
                "description": prod["name"],
                "quantity": 10,          # 10 kg
                "unit_price": 500,
                "amount": 5000,
                "stock_product_id": prod["id"],
                "unit": "kg",
                "passer_en_stock": True,
                "expense_type": "achat",
            }],
        }
        r = session.post(f"{API}/expenses", json=expense_payload)
        assert r.status_code == 200, r.text
        expense = r.json()["expense"]
        eid = expense["id"]

        # 3a. Approve
        r = session.put(f"{API}/expenses/{eid}", json={"status": "approved", "approved_by": "TEST"})
        assert r.status_code == 200, r.text

        # 3b. Complete → doit synchroniser stock + enqueue portionnement
        r = session.put(f"{API}/expenses/{eid}", json={"status": "completed"})
        assert r.status_code == 200, r.text

        # 3c. Vérifie qu'une entrée existe dans la file
        r = session.get(f"{API}/stock/portionnement/queue")
        assert r.status_code == 200, r.text
        queue = r.json().get("queue", [])
        my_entry = next(
            (q for q in queue if q.get("expense_id") == eid and q.get("product_id") == prod["id"]),
            None,
        )
        assert my_entry is not None, (
            f"Aucune entrée trouvée dans stock_portionnement_queue pour expense {eid}. "
            f"Queue: {queue[:5]}"
        )
        assert my_entry["status"] == "awaiting"
        assert float(my_entry["purchase_qty"]) == 10.0
        assert float(my_entry["portions_per_unit"]) == 15.0
        # expected_portions = 10 * 15 = 150
        assert abs(float(my_entry["expected_portions"]) - 150.0) < 0.01

        queue_id = my_entry["id"]

        # 4. Confirm avec actual différent (148 au lieu de 150 → variance -2)
        r = session.post(f"{API}/stock/portionnement/queue/{queue_id}/confirm", json={
            "actual_portions": 148,
            "notes": "TEST écart gras",
            "confirmed_by": "TEST_magasinier",
            "log_adjustment": True,
        })
        assert r.status_code == 200, r.text
        payload = r.json()
        assert payload["queue_entry"]["status"] == "confirmed"
        assert float(payload["queue_entry"]["actual_portions"]) == 148.0
        assert abs(float(payload["queue_entry"]["variance"]) - (-2.0)) < 0.01
        # variance_pct = -2/150*100
        assert payload["queue_entry"]["variance_pct"] is not None
        # Mouvement d'ajustement créé
        assert payload["adjustment_movement"] is not None
        adj = payload["adjustment_movement"]
        assert adj["movement_type"] == "portionnement_ajustement"
        assert adj["source"] == "portionnement_queue"
        assert adj["expense_id"] == eid
        assert adj["queue_id"] == queue_id

        # 5. Idempotence : second confirm → 400
        r = session.post(f"{API}/stock/portionnement/queue/{queue_id}/confirm", json={
            "actual_portions": 148, "confirmed_by": "TEST", "log_adjustment": False,
        })
        assert r.status_code == 400, r.text
        assert "confirmed" in (r.json().get("detail") or "").lower() or "déjà" in (r.json().get("detail") or "").lower()

        # 6. Vérifie que le mouvement d'ajustement apparaît dans GET /stock/movements
        r = session.get(f"{API}/stock/movements", params={"product_id": prod["id"], "limit": 50})
        assert r.status_code == 200, r.text
        movs = r.json().get("movements", [])
        adj_movs = [m for m in movs if m.get("movement_type") == "portionnement_ajustement"]
        assert len(adj_movs) >= 1
        assert any(m.get("source") == "portionnement_queue" for m in adj_movs)
        assert any(m.get("expense_id") == eid for m in adj_movs)

        # 7. Vérifie que le mouvement d'entrée existant conserve expense_id
        entree_movs = [m for m in movs if m.get("movement_type") == "entree"]
        assert len(entree_movs) >= 1
        assert any(m.get("expense_id") == eid for m in entree_movs)

        # Cleanup : delete expense + product
        try:
            session.delete(f"{API}/expenses/{eid}")
        except Exception:
            pass


class TestCancelE2E:
    def test_cancel_awaiting_entry(self, session):
        """Crée une entrée queue via workflow, puis cancel."""
        cat = _get_or_create_category(session)
        prod = _create_stock_product(
            session, f"TEST_iter141_cancel_{uuid.uuid4().hex[:6]}", cat["id"], unit="kg"
        )

        r = session.get(f"{API}/stock/portionnement/rules")
        r.raise_for_status()
        existing = r.json().get("product_rules", [])
        overrides = []
        for rule in existing:
            if rule.get("stock_product_id") == prod["id"]:
                continue
            if not rule.get("configured"):
                continue
            overrides.append({
                "stock_product_id": rule["stock_product_id"],
                "portions_per_unit": float(rule.get("portions_per_unit", 1.0)),
                "is_liquid": bool(rule.get("is_liquid", False)),
                "purchase_unit": rule.get("purchase_unit") or rule.get("current_unit") or "",
                "daily_consumption": float(rule.get("daily_consumption", 0) or 0),
                "portionnement_mode": rule.get("portionnement_mode", "auto"),
            })
        overrides.append({
            "stock_product_id": prod["id"],
            "portions_per_unit": 10.0, "is_liquid": False,
            "purchase_unit": "kg", "daily_consumption": 0,
            "portionnement_mode": "queue",
        })
        session.put(f"{API}/stock/portionnement/rules", json={
            "category_rules": [], "product_overrides": overrides,
        })

        expense_payload = {
            "category": "TEST_iter141",
            "description": f"TEST_iter141 cancel {uuid.uuid4().hex[:6]}",
            "amount": 2000,
            "requested_by": "TEST",
            "is_group": True, "to_stock": True, "expense_type": "achat",
            "items": [{
                "category": "TEST", "description": prod["name"],
                "quantity": 5, "unit_price": 400, "amount": 2000,
                "stock_product_id": prod["id"], "unit": "kg",
                "passer_en_stock": True, "expense_type": "achat",
            }],
        }
        r = session.post(f"{API}/expenses", json=expense_payload)
        r.raise_for_status()
        eid = r.json()["expense"]["id"]
        session.put(f"{API}/expenses/{eid}", json={"status": "approved", "approved_by": "TEST"})
        session.put(f"{API}/expenses/{eid}", json={"status": "completed"})

        # Récupère l'entrée créée
        r = session.get(f"{API}/stock/portionnement/queue")
        entries = [q for q in r.json().get("queue", []) if q.get("expense_id") == eid]
        assert entries, "aucune entrée créée"
        qid = entries[0]["id"]

        # Cancel
        r = session.post(f"{API}/stock/portionnement/queue/{qid}/cancel",
                         json={"actor_name": "TEST", "notes": "erreur"})
        assert r.status_code == 200, r.text

        # Vérifie que l'entrée est bien cancelled
        r = session.get(f"{API}/stock/portionnement/queue")
        entries = [q for q in r.json().get("queue", []) if q.get("id") == qid]
        assert entries[0]["status"] == "cancelled"

        # Second cancel → 400 (plus 'awaiting')
        r = session.post(f"{API}/stock/portionnement/queue/{qid}/cancel", json={})
        assert r.status_code == 400, r.text

        try:
            session.delete(f"{API}/expenses/{eid}")
        except Exception:
            pass
