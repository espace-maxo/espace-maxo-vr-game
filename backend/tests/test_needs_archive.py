"""Backend tests for the archive/mark-processed workflow on /api/needs.

Covers iteration 132 :
- POST /api/needs/{id}/mark-processed with archive=false → status='traite'
- POST /api/needs/{id}/mark-processed with archive=true → status='traite' + archived
- POST /api/needs/{id}/archive → archived=true
- POST /api/needs/{id}/unarchive → archived=false
- GET /api/needs default hides archived
- GET /api/needs?include_archived=true returns them
"""
import os
import uuid
import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL", "https://caisse-mon-point.preview.emergentagent.com").rstrip("/")
API = f"{BASE_URL}/api"


def _new_need(prefix="A"):
    payload = {
        "location": "cuisine",
        "description": f"TEST_arch_{prefix}_{uuid.uuid4().hex[:6]}",
        "items": [
            {"location": "cuisine", "description": "Riz TEST", "quantity": 2, "unit_price": 500, "amount": 1000},
        ],
        "quantity": 1,
        "amount": 1000,
        "urgency": "normale",
        "requested_by": "PYTEST",
    }
    r = requests.post(f"{API}/needs", json=payload, timeout=15)
    assert r.status_code == 200, r.text
    need = r.json()["need"]
    return need


@pytest.fixture(scope="module")
def created_ids():
    ids = []
    yield ids
    # Cleanup
    for nid in ids:
        try:
            requests.delete(f"{API}/needs/{nid}", timeout=10)
        except Exception:
            pass


def test_mark_processed_without_archive(created_ids):
    need = _new_need("B")
    created_ids.append(need["id"])
    r = requests.post(f"{API}/needs/{need['id']}/mark-processed", json={"actor": "PYTEST", "archive": False}, timeout=15)
    assert r.status_code == 200, r.text
    data = r.json()
    assert data.get("success") is True
    assert data.get("archived") is False

    # Verify via GET default (should still be visible as traite, not archived)
    r2 = requests.get(f"{API}/needs", params={"status": "traite"}, timeout=15)
    assert r2.status_code == 200
    lst = r2.json()["needs"]
    match = [n for n in lst if n["id"] == need["id"]]
    assert len(match) == 1, "Need should be visible in traite list"
    assert match[0]["status"] == "traite"
    assert match[0].get("archived") is not True


def test_mark_processed_with_archive(created_ids):
    need = _new_need("C")
    created_ids.append(need["id"])
    r = requests.post(f"{API}/needs/{need['id']}/mark-processed", json={"actor": "PYTEST", "archive": True}, timeout=15)
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["success"] is True
    assert data["archived"] is True

    # Default GET should HIDE it
    r2 = requests.get(f"{API}/needs", timeout=15)
    assert r2.status_code == 200
    ids = [n["id"] for n in r2.json()["needs"]]
    assert need["id"] not in ids, "Archived need must not appear in default listing"

    # With include_archived=true it should reappear
    r3 = requests.get(f"{API}/needs", params={"include_archived": True}, timeout=15)
    assert r3.status_code == 200
    match = [n for n in r3.json()["needs"] if n["id"] == need["id"]]
    assert len(match) == 1
    assert match[0]["status"] == "traite"
    assert match[0].get("archived") is True


def test_archive_and_unarchive(created_ids):
    need = _new_need("D")
    created_ids.append(need["id"])

    # Archive
    r = requests.post(f"{API}/needs/{need['id']}/archive", json={"actor": "PYTEST"}, timeout=15)
    assert r.status_code == 200, r.text
    assert r.json().get("success") is True

    # Should be hidden from default GET
    r2 = requests.get(f"{API}/needs", timeout=15)
    ids = [n["id"] for n in r2.json()["needs"]]
    assert need["id"] not in ids

    # Included when asked
    r3 = requests.get(f"{API}/needs", params={"include_archived": True}, timeout=15)
    match = [n for n in r3.json()["needs"] if n["id"] == need["id"]]
    assert len(match) == 1
    assert match[0].get("archived") is True
    # Status should remain 'en_attente' since we only archived (didn't mark processed)
    assert match[0]["status"] == "en_attente"

    # Unarchive
    r4 = requests.post(f"{API}/needs/{need['id']}/unarchive", json={}, timeout=15)
    assert r4.status_code == 200, r4.text
    assert r4.json().get("success") is True

    # Should reappear in default GET
    r5 = requests.get(f"{API}/needs", timeout=15)
    ids = [n["id"] for n in r5.json()["needs"]]
    assert need["id"] in ids

    match = [n for n in r5.json()["needs"] if n["id"] == need["id"]]
    assert match[0].get("archived") is False


def test_archive_404_on_unknown_id():
    fake = f"nope-{uuid.uuid4().hex}"
    r = requests.post(f"{API}/needs/{fake}/archive", json={}, timeout=15)
    assert r.status_code == 404

    r2 = requests.post(f"{API}/needs/{fake}/unarchive", json={}, timeout=15)
    assert r2.status_code == 404

    r3 = requests.post(f"{API}/needs/{fake}/mark-processed", json={}, timeout=15)
    assert r3.status_code == 404


def test_include_archived_false_default_hides_archived(created_ids):
    """Explicit contract: default GET filters archived, include_archived=true returns superset."""
    need = _new_need("E")
    created_ids.append(need["id"])
    # Archive it
    requests.post(f"{API}/needs/{need['id']}/archive", json={}, timeout=15)

    r_default = requests.get(f"{API}/needs", timeout=15).json()["needs"]
    r_incl = requests.get(f"{API}/needs", params={"include_archived": True}, timeout=15).json()["needs"]

    default_ids = {n["id"] for n in r_default}
    incl_ids = {n["id"] for n in r_incl}
    assert need["id"] not in default_ids
    assert need["id"] in incl_ids
    # superset
    assert default_ids.issubset(incl_ids)
