# Lottery (Tirage au sort) — campaigns, auto ticket issuance on invoices, draw, public endpoints
import os
import re
import datetime as dt
import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL").rstrip("/")
API = f"{BASE_URL}/api"
NUM_RX = re.compile(r"^(STD|PRM)-[23456789A-HJ-NP-Z]{4}-[23456789A-HJ-NP-Z]{4}$")
TODAY = dt.datetime.utcnow().strftime("%Y-%m-%d")

STATE = {"invoices": [], "campaign": None}


def _inv(total, validated=True, partner=None, name="TEST_Client"):
    body = {
        "customer_name": name, "customer_phone": "+22900000000",
        "items": [{"name": "TEST_lottery_item", "price": total, "quantity": 1, "department": "TEST"}],
        "subtotal": total, "total": total, "payment_method": "cash", "created_by": "QA",
    }
    if validated:
        body["validation_status"] = "validated"
    if partner:
        body["partner_account"] = partner
    r = requests.post(f"{API}/invoices?actor_name=QA&actor_role=admin", json=body)
    assert r.status_code == 200, r.text
    d = r.json()
    STATE["invoices"].append(d["invoice"]["id"])
    return d


@pytest.fixture(scope="module", autouse=True)
def campaign():
    # make sure no active campaign
    cur = requests.get(f"{API}/lottery/campaigns/current").json()
    c = cur.get("campaign")
    if c and c["status"] == "active":
        pytest.skip(f"Another active campaign exists: {c['name']}")
    r = requests.post(f"{API}/lottery/campaigns", json={
        "name": "TEST_Campagne pytest", "start_date": TODAY, "end_date": "2026-12-31",
        "standard_min": 2000, "premium_min": 5000,
        "prizes": {"standard": [{"rank": 1, "label": "Lot A"}],
                   "premium": [{"rank": 1, "label": "Lot P1"}, {"rank": 2, "label": "Lot P2"}]},
    })
    assert r.status_code == 200, r.text
    STATE["campaign"] = r.json()["campaign"]
    yield STATE["campaign"]
    for iid in STATE["invoices"]:
        requests.delete(f"{API}/invoices/{iid}?actor_name=QA&actor_role=admin")
    requests.post(f"{API}/lottery/campaigns/{STATE['campaign']['id']}/archive")


def test_campaign_created_and_current(campaign):
    assert campaign["status"] == "active" and campaign["slug"].startswith("test-campagne-pytest-")
    cur = requests.get(f"{API}/lottery/campaigns/current").json()
    assert cur["is_running"] is True and cur["campaign"]["id"] == campaign["id"]


def test_second_active_campaign_400():
    r = requests.post(f"{API}/lottery/campaigns", json={"name": "TEST_dup", "start_date": TODAY, "end_date": TODAY})
    assert r.status_code == 400


def test_campaign_validation_400():
    r = requests.post(f"{API}/lottery/campaigns", json={"name": "TEST_bad", "start_date": TODAY, "end_date": "2020-01-01"})
    assert r.status_code == 400
    r = requests.post(f"{API}/lottery/campaigns", json={"name": "TEST_bad", "start_date": TODAY, "end_date": TODAY,
                                                         "standard_min": 5000, "premium_min": 2000})
    assert r.status_code == 400


def test_issuance_thresholds():
    d = _inv(1500)
    assert d["lottery_ticket"] is None
    d = _inv(2500)
    t = d["lottery_ticket"]
    assert t and t["pool"] == "standard" and NUM_RX.match(t["number"]) and t["number"].startswith("STD-")
    assert d["invoice"]["lottery_ticket"]["number"] == t["number"]
    STATE["std"] = t
    d = _inv(6000, name="TEST_Premium")
    t = d["lottery_ticket"]
    assert t and t["pool"] == "premium" and NUM_RX.match(t["number"]) and t["number"].startswith("PRM-")
    STATE["prm"] = t
    # Exactly threshold
    d = _inv(5000)
    assert d["lottery_ticket"]["pool"] == "premium"
    d = _inv(2000)
    assert d["lottery_ticket"]["pool"] == "standard"
    # Invoice doc persisted field
    inv = requests.get(f"{API}/invoices/{STATE['invoices'][1]}").json()
    inv = inv.get("invoice", inv)
    assert inv.get("lottery_ticket", {}).get("number") == STATE["std"]["number"]


def test_pending_then_validate():
    d = _inv(3000, validated=False)
    assert d["lottery_ticket"] is None
    iid = d["invoice"]["id"]
    r = requests.put(f"{API}/invoices/{iid}?actor_name=QA&actor_role=admin", json={"validation_status": "validated"})
    assert r.status_code == 200 and r.json()["success"]
    lt = r.json()["lottery_ticket"]
    assert lt and lt["pool"] == "standard" and NUM_RX.match(lt["number"])
    # idempotent
    r2 = requests.post(f"{API}/lottery/tickets/from-invoice/{iid}", json={})
    assert r2.status_code == 200 and r2.json()["ticket"]["number"] == lt["number"]
    # re-PUT validated again -> no new ticket
    r3 = requests.put(f"{API}/invoices/{iid}?actor_name=QA&actor_role=admin", json={"validation_status": "validated"})
    assert r3.status_code == 200


def test_partner_invoice_no_ticket():
    d = _inv(8000, partner="benin_restoo")
    assert d["lottery_ticket"] is None
    r = requests.post(f"{API}/lottery/tickets/from-invoice/{d['invoice']['id']}", json={})
    assert r.status_code == 400


def test_from_invoice_errors():
    d = _inv(1000)
    r = requests.post(f"{API}/lottery/tickets/from-invoice/{d['invoice']['id']}", json={})
    assert r.status_code == 400
    r = requests.post(f"{API}/lottery/tickets/from-invoice/nonexistent-xyz", json={})
    assert r.status_code == 404


def test_list_tickets_filters(campaign):
    cid = campaign["id"]
    d = requests.get(f"{API}/lottery/campaigns/{cid}/tickets").json()
    assert d["counts"]["standard"] == 3 and d["counts"]["premium"] == 2 and d["counts"]["total"] == 5
    assert len(d["tickets"]) == 5
    p = requests.get(f"{API}/lottery/campaigns/{cid}/tickets?pool=premium").json()
    assert len(p["tickets"]) == 2 and all(t["pool"] == "premium" for t in p["tickets"])
    q = requests.get(f"{API}/lottery/campaigns/{cid}/tickets", params={"q": STATE["prm"]["number"]}).json()
    assert len(q["tickets"]) == 1
    q = requests.get(f"{API}/lottery/campaigns/{cid}/tickets", params={"q": "TEST_Premium"}).json()
    assert len(q["tickets"]) == 1 and q["tickets"][0]["customer_name"] == "TEST_Premium"


def test_update_ticket():
    tid = STATE["std"]["id"]
    r = requests.put(f"{API}/lottery/tickets/{tid}", json={"customer_name": "TEST_Renamed", "customer_phone": "+22911111111"})
    assert r.status_code == 200 and r.json()["ticket"]["customer_name"] == "TEST_Renamed"
    assert requests.put(f"{API}/lottery/tickets/nope", json={"customer_name": "x"}).status_code == 404


def test_public_before_draw(campaign):
    slug = campaign["slug"]
    r = requests.get(f"{API}/lottery/public/{slug}")
    assert r.status_code == 200
    d = r.json()
    assert d["counts"]["total"] == 5 and "customer_name" not in r.text and "TEST_Premium" not in r.text
    assert "+229" not in r.text
    num = STATE["std"]["number"]
    c = requests.get(f"{API}/lottery/public/{slug}/check", params={"number": num.lower()}).json()
    assert c["found"] and c["number"] == num and c["is_winner"] is None
    c = requests.get(f"{API}/lottery/public/{slug}/check", params={"number": num.replace("-", "")}).json()
    assert c["found"]
    c = requests.get(f"{API}/lottery/public/{slug}/check", params={"number": "STD-AAAA-AAAA"}).json()
    assert c["found"] is False
    lv = requests.get(f"{API}/lottery/public/{slug}/live").json()
    assert len(lv["sample_numbers"]) == 5 and "customer_name" not in str(lv)
    assert requests.get(f"{API}/lottery/public-current").json()["slug"] == slug
    assert requests.get(f"{API}/lottery/public/does-not-exist").status_code == 404


def test_draw_flow(campaign):
    cid = campaign["id"]
    r = requests.post(f"{API}/lottery/campaigns/{cid}/draw", json={})
    assert r.status_code == 400
    assert requests.post(f"{API}/lottery/campaigns/{cid}/close").status_code == 200
    # closed campaign: no new tickets
    d = _inv(3000)
    assert d["lottery_ticket"] is None
    r = requests.post(f"{API}/lottery/campaigns/{cid}/draw", json={"drawn_by": "QA"})
    assert r.status_code == 200, r.text
    winners = r.json()["winners"]
    std = [w for w in winners if w["pool"] == "standard"]
    prm = [w for w in winners if w["pool"] == "premium"]
    assert len(std) == 1 and len(prm) == 2
    assert all(w["ticket_number"].startswith("STD-") for w in std)
    assert all(w["ticket_number"].startswith("PRM-") for w in prm)
    assert {w["rank"] for w in prm} == {1, 2}
    tickets = requests.get(f"{API}/lottery/campaigns/{cid}/tickets").json()["tickets"]
    wids = {w["ticket_id"] for w in winners}
    for t in tickets:
        assert t["is_winner"] == (t["id"] in wids)
    STATE["winners"] = winners
    assert requests.post(f"{API}/lottery/campaigns/{cid}/draw", json={}).status_code == 400


def test_claim_toggle(campaign):
    cid = campaign["id"]
    w = STATE["winners"][0]
    r = requests.post(f"{API}/lottery/campaigns/{cid}/winners/{w['ticket_id']}/claim", json={"claimed": True, "by": "QA"})
    assert r.status_code == 200
    c = requests.get(f"{API}/lottery/campaigns/current").json()["campaign"]
    assert next(x for x in c["winners"] if x["ticket_id"] == w["ticket_id"])["claimed"] is True
    requests.post(f"{API}/lottery/campaigns/{cid}/winners/{w['ticket_id']}/claim", json={"claimed": False})
    c = requests.get(f"{API}/lottery/campaigns/current").json()["campaign"]
    assert next(x for x in c["winners"] if x["ticket_id"] == w["ticket_id"])["claimed"] is False
    assert requests.post(f"{API}/lottery/campaigns/{cid}/winners/nope/claim", json={}).status_code == 404


def test_public_after_draw(campaign):
    slug = campaign["slug"]
    d = requests.get(f"{API}/lottery/public/{slug}").json()
    assert d["status"] == "drawn" and len(d["winners"]) == 3
    assert "ticket_id" not in str(d["winners"])
    win = STATE["winners"][0]["ticket_number"]
    c = requests.get(f"{API}/lottery/public/{slug}/check", params={"number": win.lower()}).json()
    assert c["is_winner"] is True and c["prize_label"]
    wn = {w["ticket_number"] for w in STATE["winners"]}
    loser = next((n for n in [STATE["std"]["number"], STATE["prm"]["number"]] if n not in wn), None)
    if loser:
        c = requests.get(f"{API}/lottery/public/{slug}/check", params={"number": loser}).json()
        assert c["is_winner"] is False
