"""Tests for the Guest Access workflow (iter124).

Covers:
  - Admin guest-codes CRUD (create, generate, list, patch, delete)
  - Guest login request flow (success, invalid code, role mismatch, both)
  - Status polling with last_seen_at update
  - Approval (consume code), reject (keep code active), revoke, logout
  - Security: non-admin actor_role returns 403
  - Pending-count
"""
import os
import uuid
import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL", "").rstrip("/")
if not BASE_URL:
    # fallback to frontend/.env
    try:
        with open("/app/frontend/.env") as f:
            for line in f:
                if line.startswith("REACT_APP_BACKEND_URL"):
                    BASE_URL = line.split("=", 1)[1].strip().strip('"').rstrip("/")
                    break
    except Exception:
        pass

API = f"{BASE_URL}/api"
TAG = f"TEST_ITER124_{uuid.uuid4().hex[:8]}"
created_code_ids: list[str] = []
created_request_ids: list[str] = []


@pytest.fixture(scope="module", autouse=True)
def cleanup():
    yield
    # Best-effort cleanup
    for cid in created_code_ids:
        try:
            requests.delete(f"{API}/admin/guest-codes/{cid}", params={"actor_role": "admin"}, timeout=10)
        except Exception:
            pass
    # Mark created requests as logged_out to keep DB tidy (no DELETE endpoint)
    for rid in created_request_ids:
        try:
            requests.post(f"{API}/guest/logout/{rid}", timeout=10)
        except Exception:
            pass


# ─────────────── Security ───────────────
class TestSecurity:
    def test_list_codes_without_role(self):
        r = requests.get(f"{API}/admin/guest-codes", timeout=10)
        assert r.status_code == 403

    def test_list_codes_server_role(self):
        r = requests.get(f"{API}/admin/guest-codes", params={"actor_role": "server"}, timeout=10)
        assert r.status_code == 403

    def test_pending_count_without_role(self):
        r = requests.get(f"{API}/admin/guest-requests/pending-count", timeout=10)
        assert r.status_code == 403

    def test_list_requests_without_role(self):
        r = requests.get(f"{API}/admin/guest-requests", timeout=10)
        assert r.status_code == 403

    def test_manager_role_allowed(self):
        # manager is allowed per implementation
        r = requests.get(f"{API}/admin/guest-codes", params={"actor_role": "manager"}, timeout=10)
        assert r.status_code == 200


# ─────────────── Codes CRUD ───────────────
class TestGuestCodesCRUD:
    def test_create_code_with_default_role(self):
        code_val = f"T{uuid.uuid4().hex[:5].upper()}"
        r = requests.post(
            f"{API}/admin/guest-codes",
            params={"actor_role": "admin"},
            json={"code": code_val, "label": f"{TAG}-mgr", "default_role": "manager", "active": True},
            timeout=10,
        )
        assert r.status_code == 200, r.text
        data = r.json()
        assert data["success"] is True
        assert data["code"]["code"] == code_val
        assert data["code"]["default_role"] == "manager"
        assert data["code"]["active"] is True
        assert "id" in data["code"]
        created_code_ids.append(data["code"]["id"])

    def test_create_code_duplicate(self):
        code_val = f"T{uuid.uuid4().hex[:5].upper()}"
        # First time
        r1 = requests.post(
            f"{API}/admin/guest-codes",
            params={"actor_role": "admin"},
            json={"code": code_val, "label": f"{TAG}-dup", "default_role": "both"},
            timeout=10,
        )
        assert r1.status_code == 200
        created_code_ids.append(r1.json()["code"]["id"])
        # Second time should 409
        r2 = requests.post(
            f"{API}/admin/guest-codes",
            params={"actor_role": "admin"},
            json={"code": code_val, "label": "dup", "default_role": "both"},
            timeout=10,
        )
        assert r2.status_code == 409

    def test_create_code_invalid_default_role(self):
        r = requests.post(
            f"{API}/admin/guest-codes",
            params={"actor_role": "admin"},
            json={"code": f"T{uuid.uuid4().hex[:5].upper()}", "default_role": "boss"},
            timeout=10,
        )
        assert r.status_code == 400

    def test_generate_random_code(self):
        r = requests.post(
            f"{API}/admin/guest-codes/generate",
            params={"actor_role": "admin"},
            json={"label": f"{TAG}-gen", "default_role": "both"},
            timeout=10,
        )
        assert r.status_code == 200, r.text
        data = r.json()
        code = data["code"]["code"]
        assert len(code) == 6 and code.isdigit()
        assert data["code"]["default_role"] == "both"
        assert data["code"]["active"] is True
        created_code_ids.append(data["code"]["id"])

    def test_list_codes_includes_created(self):
        r = requests.get(f"{API}/admin/guest-codes", params={"actor_role": "admin"}, timeout=10)
        assert r.status_code == 200
        codes = r.json()["codes"]
        ids = {c["id"] for c in codes}
        for cid in created_code_ids:
            assert cid in ids, f"Code {cid} missing from list"
        # No _id leaked
        for c in codes:
            assert "_id" not in c

    def test_patch_code_deactivate(self):
        # create then deactivate
        r = requests.post(
            f"{API}/admin/guest-codes",
            params={"actor_role": "admin"},
            json={"code": f"T{uuid.uuid4().hex[:5].upper()}", "label": f"{TAG}-patch", "default_role": "both"},
            timeout=10,
        )
        cid = r.json()["code"]["id"]
        created_code_ids.append(cid)
        r2 = requests.patch(
            f"{API}/admin/guest-codes/{cid}",
            params={"actor_role": "admin"},
            json={"active": False},
            timeout=10,
        )
        assert r2.status_code == 200
        # verify
        r3 = requests.get(f"{API}/admin/guest-codes", params={"actor_role": "admin"}, timeout=10)
        item = next(c for c in r3.json()["codes"] if c["id"] == cid)
        assert item["active"] is False

    def test_delete_code(self):
        r = requests.post(
            f"{API}/admin/guest-codes",
            params={"actor_role": "admin"},
            json={"code": f"T{uuid.uuid4().hex[:5].upper()}", "label": f"{TAG}-del"},
            timeout=10,
        )
        cid = r.json()["code"]["id"]
        r2 = requests.delete(f"{API}/admin/guest-codes/{cid}", params={"actor_role": "admin"}, timeout=10)
        assert r2.status_code == 200
        # delete again → 404
        r3 = requests.delete(f"{API}/admin/guest-codes/{cid}", params={"actor_role": "admin"}, timeout=10)
        assert r3.status_code == 404


# ─────────────── Guest login flow ───────────────
class TestGuestLoginFlow:
    def _make_code(self, default_role=None, active=True):
        code_val = f"T{uuid.uuid4().hex[:5].upper()}"
        r = requests.post(
            f"{API}/admin/guest-codes",
            params={"actor_role": "admin"},
            json={"code": code_val, "label": f"{TAG}-flow", "default_role": default_role, "active": active},
            timeout=10,
        )
        assert r.status_code == 200, r.text
        created_code_ids.append(r.json()["code"]["id"])
        return r.json()["code"]

    def test_login_request_unknown_code(self):
        r = requests.post(
            f"{API}/guest/login-request",
            json={"code": "ZZZZZ9", "chosen_role": "manager", "device_label": "Pixel"},
            timeout=10,
        )
        assert r.status_code == 403

    def test_login_request_invalid_role(self):
        code = self._make_code(default_role="both")
        r = requests.post(
            f"{API}/guest/login-request",
            json={"code": code["code"], "chosen_role": "admin", "device_label": "Pixel"},
            timeout=10,
        )
        assert r.status_code == 400

    def test_login_request_role_mismatch(self):
        code = self._make_code(default_role="manager")
        r = requests.post(
            f"{API}/guest/login-request",
            json={"code": code["code"], "chosen_role": "coach_jeux", "device_label": "Pixel"},
            timeout=10,
        )
        assert r.status_code == 403

    def test_login_request_both_accepts_any_role(self):
        code = self._make_code(default_role="both")
        r = requests.post(
            f"{API}/guest/login-request",
            json={"code": code["code"], "chosen_role": "coach_jeux", "device_label": "iPhone"},
            timeout=10,
        )
        assert r.status_code == 200, r.text
        req = r.json()["request"]
        assert req["status"] == "pending"
        assert req["chosen_role"] == "coach_jeux"
        assert req["device_label"] == "iPhone"
        assert req["code_used"] == code["code"]
        created_request_ids.append(req["id"])

    def test_login_request_inactive_code(self):
        code = self._make_code(default_role="both", active=False)
        r = requests.post(
            f"{API}/guest/login-request",
            json={"code": code["code"], "chosen_role": "manager"},
            timeout=10,
        )
        assert r.status_code == 403

    def test_status_polling_updates_last_seen(self):
        code = self._make_code(default_role="both")
        r = requests.post(
            f"{API}/guest/login-request",
            json={"code": code["code"], "chosen_role": "manager"},
            timeout=10,
        )
        rid = r.json()["request_id"]
        created_request_ids.append(rid)
        r1 = requests.get(f"{API}/guest/request-status/{rid}", timeout=10)
        assert r1.status_code == 200
        first_seen = r1.json()["last_seen_at"]
        import time
        time.sleep(1.1)
        r2 = requests.get(f"{API}/guest/request-status/{rid}", timeout=10)
        assert r2.status_code == 200
        assert r2.json()["last_seen_at"] != first_seen

    def test_status_unknown(self):
        r = requests.get(f"{API}/guest/request-status/{uuid.uuid4()}", timeout=10)
        assert r.status_code == 404


# ─────────────── Approve / Reject / Revoke / Logout ───────────────
class TestApprovalWorkflow:
    def _new_pending(self, default_role="both", chosen_role="manager"):
        code_val = f"T{uuid.uuid4().hex[:5].upper()}"
        rc = requests.post(
            f"{API}/admin/guest-codes",
            params={"actor_role": "admin"},
            json={"code": code_val, "label": f"{TAG}-appr", "default_role": default_role},
            timeout=10,
        )
        assert rc.status_code == 200
        code = rc.json()["code"]
        created_code_ids.append(code["id"])
        rr = requests.post(
            f"{API}/guest/login-request",
            json={"code": code["code"], "chosen_role": chosen_role},
            timeout=10,
        )
        assert rr.status_code == 200
        rid = rr.json()["request_id"]
        created_request_ids.append(rid)
        return code, rid

    def test_approve_consumes_code(self):
        code, rid = self._new_pending(default_role="both", chosen_role="coach_jeux")
        r = requests.post(
            f"{API}/admin/guest-requests/{rid}/approve",
            params={"actor_role": "admin"},
            json={"role": "coach_jeux"},
            timeout=10,
        )
        assert r.status_code == 200, r.text
        body = r.json()["request"]
        assert body["status"] == "approved"
        assert body["approved_role"] == "coach_jeux"
        assert body["approved_at"]
        assert body["expires_at"]

        # Verify code now inactive (USAGE UNIQUE)
        lc = requests.get(f"{API}/admin/guest-codes", params={"actor_role": "admin"}, timeout=10)
        the_code = next(c for c in lc.json()["codes"] if c["id"] == code["id"])
        assert the_code["active"] is False
        assert the_code.get("consumed_at") is not None
        assert the_code.get("consumed_by") == rid

        # Second login with same code → 403 (deactivated)
        r2 = requests.post(
            f"{API}/guest/login-request",
            json={"code": code["code"], "chosen_role": "manager"},
            timeout=10,
        )
        assert r2.status_code == 403

    def test_approve_invalid_role(self):
        _, rid = self._new_pending()
        r = requests.post(
            f"{API}/admin/guest-requests/{rid}/approve",
            params={"actor_role": "admin"},
            json={"role": "boss"},
            timeout=10,
        )
        assert r.status_code == 400

    def test_approve_already_approved(self):
        _, rid = self._new_pending()
        r1 = requests.post(
            f"{API}/admin/guest-requests/{rid}/approve",
            params={"actor_role": "admin"},
            json={"role": "manager"},
            timeout=10,
        )
        assert r1.status_code == 200
        r2 = requests.post(
            f"{API}/admin/guest-requests/{rid}/approve",
            params={"actor_role": "admin"},
            json={"role": "manager"},
            timeout=10,
        )
        assert r2.status_code == 400

    def test_reject_keeps_code_active(self):
        code, rid = self._new_pending(default_role="both", chosen_role="manager")
        r = requests.post(
            f"{API}/admin/guest-requests/{rid}/reject",
            params={"actor_role": "admin"},
            timeout=10,
        )
        assert r.status_code == 200
        # Status check
        rs = requests.get(f"{API}/guest/request-status/{rid}", timeout=10).json()
        assert rs["status"] == "rejected"
        # Code still active
        lc = requests.get(f"{API}/admin/guest-codes", params={"actor_role": "admin"}, timeout=10).json()
        the_code = next(c for c in lc["codes"] if c["id"] == code["id"])
        assert the_code["active"] is True

    def test_revoke_after_approval(self):
        _, rid = self._new_pending()
        requests.post(
            f"{API}/admin/guest-requests/{rid}/approve",
            params={"actor_role": "admin"},
            json={"role": "manager"},
            timeout=10,
        )
        r = requests.post(
            f"{API}/admin/guest-requests/{rid}/revoke",
            params={"actor_role": "admin"},
            timeout=10,
        )
        assert r.status_code == 200
        rs = requests.get(f"{API}/guest/request-status/{rid}", timeout=10).json()
        assert rs["status"] == "revoked"

    def test_logout_self(self):
        _, rid = self._new_pending()
        requests.post(
            f"{API}/admin/guest-requests/{rid}/approve",
            params={"actor_role": "admin"},
            json={"role": "manager"},
            timeout=10,
        )
        r = requests.post(f"{API}/guest/logout/{rid}", timeout=10)
        assert r.status_code == 200
        rs = requests.get(f"{API}/guest/request-status/{rid}", timeout=10).json()
        assert rs["status"] == "logged_out"

    def test_approve_security_non_admin(self):
        _, rid = self._new_pending()
        r = requests.post(
            f"{API}/admin/guest-requests/{rid}/approve",
            params={"actor_role": "server"},
            json={"role": "manager"},
            timeout=10,
        )
        assert r.status_code == 403

    def test_pending_count_and_list(self):
        # Create a fresh pending and confirm it shows up
        _, rid = self._new_pending()
        rc = requests.get(
            f"{API}/admin/guest-requests/pending-count",
            params={"actor_role": "admin"},
            timeout=10,
        )
        assert rc.status_code == 200
        assert rc.json()["pending"] >= 1
        rl = requests.get(
            f"{API}/admin/guest-requests",
            params={"actor_role": "admin", "status": "pending"},
            timeout=10,
        )
        assert rl.status_code == 200
        ids = {x["id"] for x in rl.json()["requests"]}
        assert rid in ids
