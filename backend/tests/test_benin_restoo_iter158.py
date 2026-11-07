# Benin Restoo partner credit feature — invoices, auto-fill bucket, settlements (iter 158)
import os
from datetime import datetime, timezone, timedelta
import pytest
import requests

BASE_URL = os.environ.get('REACT_APP_BACKEND_URL').rstrip('/')
TODAY = datetime.now(timezone.utc).strftime("%Y-%m-%d")
TODAY_P1 = (datetime.now(timezone.utc) + timedelta(hours=1)).strftime("%Y-%m-%d")

created_invoices = []
created_settlements = []


@pytest.fixture(scope="module")
def s():
    sess = requests.Session()
    for d in {TODAY, TODAY_P1}:
        sess.post(f"{BASE_URL}/api/day-openings/{d}/open", json={"opened_by": "Admin", "opened_by_role": "admin"})
    yield sess
    for iid in created_invoices:
        sess.delete(f"{BASE_URL}/api/invoices/{iid}", params={"actor_role": "admin", "actor_name": "A"})
    for sid in created_settlements:
        sess.delete(f"{BASE_URL}/api/partners/benin-restoo/settlements/{sid}", params={"actor_role": "admin"})


def _inv(partner=None, total=3000, pm="wallet"):
    return {
        "customer_name": "Benin Restoo" if partner else "TEST_Wallet",
        "items": [{"id": "x", "name": "TEST_Biere", "price": total, "quantity": 1, "department": "bar"}],
        "subtotal": total, "total": total, "payment_method": pm,
        "totals_by_department": {"bar": total}, "created_by": "TEST",
        "validation_status": "validated", "partner_account": partner,
    }


def _autofill(s):
    r = s.get(f"{BASE_URL}/api/reversements/auto-fill", params={"date": TODAY})
    assert r.status_code == 200, r.text
    return r.json()


# Invoice creation with partner_account + auto-fill separation
class TestInvoiceBucket:
    def test_partner_invoice_goes_to_benin_bucket(self, s):
        before = _autofill(s)
        r = s.post(f"{BASE_URL}/api/invoices", json=_inv("benin_restoo", 3000),
                   params={"actor_role": "admin", "actor_name": "A"})
        assert r.status_code == 200, r.text
        inv = r.json()
        inv = inv.get("invoice", inv)
        created_invoices.append(inv["id"])
        g = s.get(f"{BASE_URL}/api/invoices/{inv['id']}").json()
        g = g.get("invoice", g)
        assert g["partner_account"] == "benin_restoo"
        assert g["payment_method"] == "wallet"
        after = _autofill(s)
        assert "benin_restoo" in after and "benin_restoo_settlements" in after
        assert after["benin_restoo"]["total"] - before["benin_restoo"]["total"] == 3000
        assert after["benin_restoo"]["by_category"]["bar"] - before["benin_restoo"]["by_category"]["bar"] == 3000
        assert after["benin_restoo"]["count"] == before["benin_restoo"]["count"] + 1
        # wallet bucket unchanged
        assert after["categories"]["bar"]["wallet"] == before["categories"]["bar"]["wallet"]

    def test_normal_wallet_invoice_still_in_wallet_bucket(self, s):
        before = _autofill(s)
        r = s.post(f"{BASE_URL}/api/invoices", json=_inv(None, 1500),
                   params={"actor_role": "admin", "actor_name": "A"})
        assert r.status_code == 200, r.text
        inv = r.json(); inv = inv.get("invoice", inv)
        created_invoices.append(inv["id"])
        after = _autofill(s)
        assert after["categories"]["bar"]["wallet"] - before["categories"]["bar"]["wallet"] == 1500
        assert after["benin_restoo"]["total"] == before["benin_restoo"]["total"]


# Settlements CRUD + permissions + summary
class TestSettlements:
    def test_server_forbidden(self, s):
        r = s.post(f"{BASE_URL}/api/partners/benin-restoo/settlements", json={"amount": 1000, "actor_role": "server"})
        assert r.status_code == 403

    def test_zero_amount(self, s):
        r = s.post(f"{BASE_URL}/api/partners/benin-restoo/settlements", json={"amount": 0, "actor_role": "admin"})
        assert r.status_code == 400

    def test_negative_amount(self, s):
        r = s.post(f"{BASE_URL}/api/partners/benin-restoo/settlements", json={"amount": -5, "actor_role": "manager"})
        assert r.status_code == 400

    def test_add_settlement_and_summary(self, s):
        before = s.get(f"{BASE_URL}/api/partners/benin-restoo/summary", params={"start": TODAY, "end": TODAY}).json()
        af_before = _autofill(s)
        r = s.post(f"{BASE_URL}/api/partners/benin-restoo/settlements",
                   json={"amount": 2000, "date": TODAY, "method": "mobile", "reference": "TEST_REF",
                         "actor_role": "manager", "actor_name": "TEST_gerante"})
        assert r.status_code == 200, r.text
        st = r.json()["settlement"]
        created_settlements.append(st["id"])
        assert st["amount"] == 2000 and st["method"] == "mobile" and st["date"] == TODAY
        after = s.get(f"{BASE_URL}/api/partners/benin-restoo/summary", params={"start": TODAY, "end": TODAY}).json()
        assert round(before["balance_due"] - after["balance_due"], 2) == 2000
        assert after["period"]["settled"] - before["period"]["settled"] == 2000
        assert any(x["id"] == st["id"] for x in after["period"]["settlements"])
        assert any(i["id"] in created_invoices for i in after["period"]["invoices"])
        af_after = _autofill(s)
        assert af_after["benin_restoo_settlements"]["total"] - af_before["benin_restoo_settlements"]["total"] == 2000

    def test_summary_period_filter_excludes(self, s):
        r = s.get(f"{BASE_URL}/api/partners/benin-restoo/summary", params={"start": "2000-01-01", "end": "2000-01-02"})
        assert r.status_code == 200
        d = r.json()
        assert d["period"]["invoiced"] == 0 and d["period"]["settlements"] == []

    def test_delete_manager_forbidden_admin_ok(self, s):
        sid = created_settlements[0]
        r = s.delete(f"{BASE_URL}/api/partners/benin-restoo/settlements/{sid}", params={"actor_role": "manager"})
        assert r.status_code == 403
        r = s.delete(f"{BASE_URL}/api/partners/benin-restoo/settlements/{sid}", params={"actor_role": "admin"})
        assert r.status_code == 200
        created_settlements.remove(sid)
        r = s.delete(f"{BASE_URL}/api/partners/benin-restoo/settlements/{sid}", params={"actor_role": "admin"})
        assert r.status_code == 404
