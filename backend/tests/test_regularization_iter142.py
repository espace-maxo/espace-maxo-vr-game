"""
Iter 142 — Régularisation d'achats à dates rétroactives.

Tests couverts :
1. Création d'une régularisation valide → is_regularization/posting_date/reason/target_month
2. Validation : SANS posting_date → 400
3. Validation : SANS regularization_reason → 400
4. Validation : posting_date dans le futur → 400
5. Achat classique (sans is_regularization) → toujours fonctionne (default false, posting_date null)
6. Workflow : régularisation reste en status='pending' à la création
7. archive-past-months exclut les régularisations
8. PATCH /expenses/{id}/archive fonctionne sur une régularisation
9. GET /expenses par défaut retourne les régularisations non archivées
"""
import os
import uuid
import requests
import pytest
from pathlib import Path

def _load_frontend_env_backend_url() -> str:
    url = os.environ.get("REACT_APP_BACKEND_URL")
    if url:
        return url.rstrip("/")
    env_path = Path("/app/frontend/.env")
    if env_path.exists():
        for line in env_path.read_text().splitlines():
            if line.startswith("REACT_APP_BACKEND_URL="):
                return line.split("=", 1)[1].strip().rstrip("/")
    raise RuntimeError("REACT_APP_BACKEND_URL not found")

BASE_URL = _load_frontend_env_backend_url()
API = f"{BASE_URL}/api"

MANAGER_HEADERS = {"x-user-role": "manager", "x-user-name": "Mères AHOUANDJINOU"}
ADMIN_HEADERS = {"x-user-role": "admin", "x-user-name": "Admin"}


@pytest.fixture(scope="module")
def created_ids():
    """Track created expense IDs for cleanup."""
    ids = []
    yield ids
    # Best-effort cleanup: DELETE endpoint (admin only)
    for eid in ids:
        try:
            requests.delete(f"{API}/expenses/{eid}", headers=ADMIN_HEADERS, timeout=10)
        except Exception:
            pass


def _base_payload(**overrides):
    payload = {
        "category": "Divers",
        "description": f"TEST_iter142_{uuid.uuid4().hex[:8]}",
        "amount": 1500,
        "quantity": 1,
        "unit_price": 1500,
        "requested_by": "Mères AHOUANDJINOU",
    }
    payload.update(overrides)
    return payload


# ---------- Test 1 : régularisation valide ----------
def test_create_regularization_success(created_ids):
    payload = _base_payload(
        is_regularization=True,
        posting_date="2026-01-05",
        regularization_reason="Ticket retrouvé — test iter142",
    )
    r = requests.post(f"{API}/expenses", json=payload, headers=MANAGER_HEADERS, timeout=15)
    assert r.status_code == 200, f"expected 200, got {r.status_code} — body={r.text}"
    data = r.json()
    # Response can be either the expense doc directly, or wrapped.
    exp = data if "id" in data else data.get("expense") or data
    assert exp.get("is_regularization") is True
    assert exp.get("posting_date") == "2026-01-05"
    assert (exp.get("regularization_reason") or "").startswith("Ticket retrouvé")
    assert exp.get("regularization_target_month") == "2026-01"
    assert exp.get("status") == "pending"
    assert exp.get("created_at"), "created_at doit être renseigné (audit)"
    created_ids.append(exp["id"])


# ---------- Test 2 : is_regularization=True sans posting_date → 400 ----------
def test_regularization_missing_posting_date():
    payload = _base_payload(
        is_regularization=True,
        regularization_reason="Motif",
    )
    r = requests.post(f"{API}/expenses", json=payload, headers=MANAGER_HEADERS, timeout=15)
    assert r.status_code == 400, f"expected 400, got {r.status_code} — body={r.text}"
    detail = (r.json().get("detail") or "").lower()
    assert "posting_date" in detail or "date comptable" in detail, detail


# ---------- Test 3 : sans motif → 400 ----------
def test_regularization_missing_reason():
    payload = _base_payload(
        is_regularization=True,
        posting_date="2026-01-05",
    )
    r = requests.post(f"{API}/expenses", json=payload, headers=MANAGER_HEADERS, timeout=15)
    assert r.status_code == 400, f"expected 400, got {r.status_code} — body={r.text}"
    detail = (r.json().get("detail") or "").lower()
    assert "motif" in detail or "obligatoire" in detail, detail


# ---------- Test 4 : posting_date dans le futur → 400 ----------
def test_regularization_future_posting_date():
    payload = _base_payload(
        is_regularization=True,
        posting_date="2099-01-01",
        regularization_reason="X",
    )
    r = requests.post(f"{API}/expenses", json=payload, headers=MANAGER_HEADERS, timeout=15)
    assert r.status_code == 400, f"expected 400, got {r.status_code} — body={r.text}"
    detail = (r.json().get("detail") or "").lower()
    assert "postérieure" in detail or "aujourd" in detail or "future" in detail, detail


# ---------- Test 5 : achat classique (sans is_regularization) → toujours fonctionne ----------
def test_create_classic_expense_unchanged(created_ids):
    payload = _base_payload()  # no is_regularization
    r = requests.post(f"{API}/expenses", json=payload, headers=MANAGER_HEADERS, timeout=15)
    assert r.status_code == 200, f"expected 200, got {r.status_code} — body={r.text}"
    data = r.json()
    exp = data if "id" in data else data.get("expense") or data
    assert exp.get("is_regularization") is False
    assert exp.get("posting_date") in (None, "", 0), f"posting_date attendu None, reçu {exp.get('posting_date')!r}"
    assert exp.get("regularization_reason") in (None, "")
    assert exp.get("status") == "pending"
    created_ids.append(exp["id"])


# ---------- Test 6 : workflow — Admin peut passer status='approved' ----------
def test_regularization_workflow_admin_approves(created_ids):
    # Créer une régularisation (statut pending)
    payload = _base_payload(
        is_regularization=True,
        posting_date="2026-01-06",
        regularization_reason="Workflow test",
    )
    r = requests.post(f"{API}/expenses", json=payload, headers=MANAGER_HEADERS, timeout=15)
    assert r.status_code == 200
    exp = r.json()
    exp = exp if "id" in exp else (exp.get("expense") or exp)
    eid = exp["id"]
    created_ids.append(eid)
    assert exp["status"] == "pending"

    # Admin approuve
    r2 = requests.put(
        f"{API}/expenses/{eid}",
        json={"status": "approved", "approved_by": "Admin"},
        headers=ADMIN_HEADERS,
        timeout=15,
    )
    assert r2.status_code == 200, f"approbation admin: {r2.status_code} {r2.text}"

    # Vérifier persistence via GET
    r3 = requests.get(f"{API}/expenses", headers=ADMIN_HEADERS, timeout=15)
    assert r3.status_code == 200
    all_exp = r3.json().get("expenses") or []
    found = next((e for e in all_exp if e.get("id") == eid), None)
    assert found is not None, "expense doit être visible dans GET /expenses"
    assert found["status"] == "approved"
    assert found["is_regularization"] is True


# ---------- Test 7 : archive-past-months exclut les régularisations ----------
def test_archive_past_months_excludes_regularizations(created_ids):
    # Crée une régularisation datée d'un mois ancien
    payload = _base_payload(
        is_regularization=True,
        posting_date="2025-06-15",
        regularization_reason="Ancienne régul",
    )
    r = requests.post(f"{API}/expenses", json=payload, headers=MANAGER_HEADERS, timeout=15)
    assert r.status_code == 200
    exp = r.json()
    exp = exp if "id" in exp else (exp.get("expense") or exp)
    eid = exp["id"]
    created_ids.append(eid)

    # Force archivage total via cutoff futur (tout devrait être archivé sauf les régul)
    r2 = requests.post(
        f"{API}/expenses/archive-past-months",
        json={"cutoff_month": "2099-12", "actor_name": "TestBot", "actor_role": "admin"},
        headers=ADMIN_HEADERS,
        timeout=30,
    )
    assert r2.status_code == 200, f"{r2.status_code} {r2.text}"
    body = r2.json()
    assert body.get("success") is True

    # GET only_archived=false : la régul doit encore être visible (non archivée)
    r3 = requests.get(f"{API}/expenses", headers=ADMIN_HEADERS, timeout=15)
    assert r3.status_code == 200
    visible = r3.json().get("expenses") or []
    ids_visible = {e.get("id") for e in visible}
    assert eid in ids_visible, "la régularisation ne doit pas être auto-archivée"

    # Confirme aussi via only_archived=true qu'elle N'y est PAS
    r4 = requests.get(f"{API}/expenses?only_archived=true", headers=ADMIN_HEADERS, timeout=15)
    assert r4.status_code == 200
    archived = r4.json().get("expenses") or []
    ids_archived = {e.get("id") for e in archived}
    assert eid not in ids_archived, "la régularisation ne doit PAS figurer dans les archivés"


# ---------- Test 8 : PATCH /expenses/{id}/archive fonctionne sur régularisation ----------
def test_manual_archive_regularization(created_ids):
    # Crée régularisation
    payload = _base_payload(
        is_regularization=True,
        posting_date="2025-10-10",
        regularization_reason="Archive manuelle test",
    )
    r = requests.post(f"{API}/expenses", json=payload, headers=MANAGER_HEADERS, timeout=15)
    assert r.status_code == 200
    exp = r.json()
    exp = exp if "id" in exp else (exp.get("expense") or exp)
    eid = exp["id"]
    created_ids.append(eid)

    # Admin archive manuellement
    r2 = requests.patch(
        f"{API}/expenses/{eid}/archive",
        json={"archived": True, "reason": "manual", "actor_name": "Admin", "actor_role": "admin"},
        headers=ADMIN_HEADERS,
        timeout=15,
    )
    assert r2.status_code == 200, f"{r2.status_code} {r2.text}"

    # Vérifier : plus visible dans GET par défaut
    r3 = requests.get(f"{API}/expenses", headers=ADMIN_HEADERS, timeout=15)
    assert r3.status_code == 200
    ids_default = {e.get("id") for e in (r3.json().get("expenses") or [])}
    assert eid not in ids_default, "après archivage manuel, l'expense ne doit plus être dans la vue par défaut"

    # Visible via only_archived=true
    r4 = requests.get(f"{API}/expenses?only_archived=true", headers=ADMIN_HEADERS, timeout=15)
    assert r4.status_code == 200
    ids_archived = {e.get("id") for e in (r4.json().get("expenses") or [])}
    assert eid in ids_archived, "la régul manuellement archivée doit être dans les archivés"


# ---------- Test 9 : GET /expenses par défaut retourne les régul non archivées ----------
def test_get_expenses_default_shows_regularizations(created_ids):
    # Créer une régul dédiée pour ce test (déjà pas mal via test 1 mais soyons explicite)
    payload = _base_payload(
        is_regularization=True,
        posting_date="2026-01-07",
        regularization_reason="Visible par défaut",
    )
    r = requests.post(f"{API}/expenses", json=payload, headers=MANAGER_HEADERS, timeout=15)
    assert r.status_code == 200
    exp = r.json()
    exp = exp if "id" in exp else (exp.get("expense") or exp)
    eid = exp["id"]
    created_ids.append(eid)

    r2 = requests.get(f"{API}/expenses", headers=ADMIN_HEADERS, timeout=15)
    assert r2.status_code == 200
    ids_default = {e.get("id") for e in (r2.json().get("expenses") or [])}
    assert eid in ids_default, "régul non archivée doit être visible dans GET /expenses par défaut"
