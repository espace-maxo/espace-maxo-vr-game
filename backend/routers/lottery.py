"""Tirage au sort : campagnes, tickets STANDARD / PREMIUM, tirage et suivi public."""
from fastapi import APIRouter, HTTPException, Body, Query
from pydantic import BaseModel
from typing import Optional, List, Dict
from datetime import datetime, timezone
import logging
import secrets
import uuid
import re

db = None


def set_db(database):
    global db
    db = database


async def ensure_indexes():
    await db.lottery_tickets.create_index("number", unique=True)
    await db.lottery_tickets.create_index("invoice_id")
    await db.lottery_tickets.create_index([("campaign_id", 1), ("pool", 1)])
    await db.lottery_campaigns.create_index("slug", unique=True)


router = APIRouter(prefix="/lottery", tags=["lottery"])
logger = logging.getLogger(__name__)

ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"
POOLS = ("standard", "premium")
POOL_PREFIX = {"standard": "STD", "premium": "PRM"}
_rng = secrets.SystemRandom()


def _now_iso():
    return datetime.now(timezone.utc).isoformat()


def _today():
    return datetime.now(timezone.utc).strftime("%Y-%m-%d")


def _slugify(name: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", (name or "").lower()).strip("-")
    return (s or "tirage")[:40] + "-" + "".join(_rng.choice(ALPHABET.lower()) for _ in range(4))


def _checksum(body: str) -> str:
    total = sum((i + 1) * ALPHABET.index(c) for i, c in enumerate(body) if c in ALPHABET)
    return ALPHABET[total % len(ALPHABET)]


async def _new_ticket_number(pool: str) -> str:
    for _ in range(20):
        body = "".join(_rng.choice(ALPHABET) for _ in range(7))
        number = f"{POOL_PREFIX[pool]}-{body[:4]}-{body[4:]}{_checksum(body)}"
        if not await db.lottery_tickets.find_one({"number": number}, {"_id": 1}):
            return number
    raise RuntimeError("Impossible de générer un numéro de ticket unique")


def _normalize_number(raw: str) -> str:
    s = re.sub(r"[^A-Z0-9]", "", (raw or "").upper())
    if len(s) < 11:
        return s
    return f"{s[:3]}-{s[3:7]}-{s[7:]}"


# ==================== MODELS ====================

class Prize(BaseModel):
    rank: int
    label: str


DEFAULT_POOL_LABELS = {"standard": "STANDARD", "premium": "PREMIUM"}


class CampaignCreate(BaseModel):
    name: str
    pool_labels: Optional[Dict[str, str]] = None
    start_date: str
    end_date: str
    standard_min: float = 2000
    premium_min: float = 5000
    prizes: Dict[str, List[Prize]] = {"standard": [], "premium": []}
    description: Optional[str] = ""
    created_by: Optional[str] = "Administrateur"


class CampaignUpdate(BaseModel):
    name: Optional[str] = None
    pool_labels: Optional[Dict[str, str]] = None
    start_date: Optional[str] = None
    end_date: Optional[str] = None
    standard_min: Optional[float] = None
    premium_min: Optional[float] = None
    prizes: Optional[Dict[str, List[Prize]]] = None
    description: Optional[str] = None


class TicketUpdate(BaseModel):
    customer_name: Optional[str] = None
    customer_phone: Optional[str] = None


# ==================== HELPERS ====================

def _clean_pool_labels(raw: Optional[Dict[str, str]], base: Optional[Dict[str, str]] = None) -> Dict[str, str]:
    out = dict(base or DEFAULT_POOL_LABELS)
    for pool in POOLS:
        val = (raw or {}).get(pool)
        if isinstance(val, str) and val.strip():
            out[pool] = val.strip()[:30]
    return out


def pool_label(campaign: dict, pool: str) -> str:
    return (campaign.get("pool_labels") or {}).get(pool) or DEFAULT_POOL_LABELS[pool]


async def get_active_campaign() -> Optional[dict]:
    today = _today()
    return await db.lottery_campaigns.find_one(
        {"status": "active", "start_date": {"$lte": today}, "end_date": {"$gte": today}}, {"_id": 0}
    )


async def _counts(campaign_id: str) -> dict:
    out = {"standard": 0, "premium": 0, "total": 0, "amount": 0.0}
    async for row in db.lottery_tickets.aggregate([
        {"$match": {"campaign_id": campaign_id, "revoked": {"$ne": True}}},
        {"$group": {"_id": "$pool", "n": {"$sum": 1}, "amount": {"$sum": "$amount"}}},
    ]):
        out[row["_id"]] = row["n"]
        out["total"] += row["n"]
        out["amount"] += float(row.get("amount") or 0)
    return out


async def _with_counts(campaign: dict) -> dict:
    campaign = dict(campaign)
    campaign["counts"] = await _counts(campaign["id"])
    return campaign


async def issue_ticket_for_invoice(invoice: dict, issued_by: Optional[str] = None) -> Optional[dict]:
    """Émet automatiquement un ticket pour une facture payée et validée (idempotent)."""
    if not invoice or db is None:
        return None
    if invoice.get("partner_account") or invoice.get("payment_status", "paid") != "paid":
        return None
    if invoice.get("payment_method") == "wallet":
        return None
    if invoice.get("validation_status") != "validated":
        return None
    campaign = await get_active_campaign()
    if not campaign:
        return None
    total = float(invoice.get("total") or 0)
    if total < float(campaign.get("standard_min") or 2000):
        return None
    existing = await db.lottery_tickets.find_one({"invoice_id": invoice.get("id"), "revoked": {"$ne": True}}, {"_id": 0})
    if existing:
        return existing
    pool = "premium" if total >= float(campaign.get("premium_min") or 5000) else "standard"
    ticket = {
        "id": str(uuid.uuid4()),
        "number": await _new_ticket_number(pool),
        "pool": pool,
        "campaign_id": campaign["id"],
        "invoice_id": invoice.get("id"),
        "invoice_number": invoice.get("invoice_number", ""),
        "bon_number": invoice.get("bon_number", ""),
        "amount": total,
        "customer_name": invoice.get("customer_name") or "Client",
        "customer_phone": invoice.get("customer_phone") or "",
        "table_number": invoice.get("table_number"),
        "issued_at": _now_iso(),
        "issued_by": issued_by or invoice.get("validated_by") or invoice.get("created_by") or "Caisse",
        "is_winner": False,
        "prize_rank": None,
        "prize_label": None,
    }
    await db.lottery_tickets.insert_one(ticket)
    ticket.pop("_id", None)
    await db.invoices.update_one(
        {"id": invoice.get("id")},
        {"$set": {"lottery_ticket": {"id": ticket["id"], "number": ticket["number"], "pool": pool, "pool_label": pool_label(campaign, pool), "campaign_id": campaign["id"], "campaign_name": campaign.get("name")}}},
    )
    logger.info(f"Lottery ticket {ticket['number']} ({pool}) issued for invoice {invoice.get('invoice_number')}")
    return ticket


async def revoke_ticket_for_invoice(invoice_id: str, reason: str = "Facture annulée") -> bool:
    """Retire le ticket d'une facture annulée/supprimée. Si le tirage a déjà eu lieu,
    le ticket est conservé mais marqué révoqué (traçabilité)."""
    ticket = await db.lottery_tickets.find_one({"invoice_id": invoice_id, "revoked": {"$ne": True}}, {"_id": 0})
    if not ticket:
        return False
    await db.lottery_tickets.update_one({"id": ticket["id"]}, {"$set": {"revoked": True, "revoked_at": _now_iso(), "revoked_reason": reason}})
    await db.invoices.update_one({"id": invoice_id}, {"$unset": {"lottery_ticket": ""}})
    logger.info(f"Lottery ticket {ticket['number']} revoked ({reason})")
    return True


def _public_view(campaign: dict, counts: dict) -> dict:
    return {
        "id": campaign["id"],
        "slug": campaign["slug"],
        "name": campaign["name"],
        "description": campaign.get("description") or "",
        "start_date": campaign["start_date"],
        "end_date": campaign["end_date"],
        "status": campaign["status"],
        "standard_min": campaign.get("standard_min"),
        "premium_min": campaign.get("premium_min"),
        "prizes": campaign.get("prizes") or {},
        "pool_labels": {p: pool_label(campaign, p) for p in POOLS},
        "counts": {k: counts.get(k, 0) for k in ("standard", "premium", "total")},
        "drawn_at": campaign.get("drawn_at"),
        "winners": [
            {"ticket_number": w["ticket_number"], "pool": w["pool"], "rank": w["rank"], "prize": w.get("prize")}
            for w in (campaign.get("winners") or [])
        ],
    }


# ==================== ADMIN : CAMPAGNES ====================

@router.get("/campaigns")
async def list_campaigns():
    items = await db.lottery_campaigns.find({"status": {"$ne": "archived"}}, {"_id": 0}).sort("created_at", -1).to_list(100)
    return {"campaigns": [await _with_counts(c) for c in items]}


@router.get("/campaigns/current")
async def current_campaign():
    campaign = await get_active_campaign()
    if not campaign:
        latest = await db.lottery_campaigns.find_one({"status": {"$in": ["active", "closed", "drawn"]}}, {"_id": 0}, sort=[("created_at", -1)])
        return {"campaign": await _with_counts(latest) if latest else None, "is_running": False}
    return {"campaign": await _with_counts(campaign), "is_running": True}


@router.post("/campaigns")
async def create_campaign(data: CampaignCreate):
    if data.end_date < data.start_date:
        raise HTTPException(status_code=400, detail="La date de fin doit être après la date de début")
    if data.premium_min <= data.standard_min:
        raise HTTPException(status_code=400, detail="Le seuil PREMIUM doit être supérieur au seuil STANDARD")
    if await db.lottery_campaigns.find_one({"status": {"$in": ["active", "closed"]}}, {"_id": 1}):
        raise HTTPException(status_code=400, detail="Une campagne est déjà en cours (active ou en attente de tirage). Effectuez son tirage ou archivez-la avant d'en créer une nouvelle.")
    campaign = {
        "id": str(uuid.uuid4()),
        "slug": _slugify(data.name),
        "name": data.name.strip(),
        "description": (data.description or "").strip(),
        "start_date": data.start_date,
        "end_date": data.end_date,
        "standard_min": float(data.standard_min),
        "premium_min": float(data.premium_min),
        "prizes": {p: [x.model_dump() for x in (data.prizes.get(p) or [])] for p in POOLS},
        "pool_labels": _clean_pool_labels(data.pool_labels),
        "status": "active",
        "winners": [],
        "drawn_at": None,
        "drawn_by": None,
        "created_at": _now_iso(),
        "created_by": data.created_by or "Administrateur",
    }
    await db.lottery_campaigns.insert_one(campaign)
    campaign.pop("_id", None)
    return {"success": True, "campaign": await _with_counts(campaign)}


@router.put("/campaigns/{campaign_id}")
async def update_campaign(campaign_id: str, data: CampaignUpdate):
    campaign = await db.lottery_campaigns.find_one({"id": campaign_id}, {"_id": 0})
    if not campaign:
        raise HTTPException(status_code=404, detail="Campagne introuvable")
    update = {k: v for k, v in data.model_dump().items() if v is not None}
    drawn = campaign["status"] == "drawn"
    if drawn:
        # Après tirage : renommage uniquement (campagne, urnes, lots) — pas de changement de règles
        update = {k: v for k, v in update.items() if k in ("name", "description", "pool_labels", "prizes")}
    if "name" in update:
        update["name"] = update["name"].strip() or campaign["name"]
    if "pool_labels" in update:
        update["pool_labels"] = _clean_pool_labels(update["pool_labels"], campaign.get("pool_labels"))
    extra_draw = []
    if "prizes" in update:
        new_prizes = {p: [dict(x) for x in (update["prizes"].get(p) or [])] for p in POOLS}
        if drawn:
            # Après tirage : renommage libre, retrait d'un lot (son gagnant est retiré) ou ajout d'un lot
            # (un gagnant complémentaire est tiré immédiatement parmi les tickets non gagnants).
            winners = list(campaign.get("winners") or [])
            for p in POOLS:
                news = [n for n in (new_prizes.get(p) or []) if (n.get("label") or "").strip()]
                for i, n in enumerate(news):
                    n["rank"] = i + 1
                    n["label"] = n["label"].strip()
                new_prizes[p] = news
                pool_winners = sorted([w for w in winners if w["pool"] == p], key=lambda w: w["rank"])
                # Lots retirés → gagnants retirés
                for w in pool_winners[len(news):]:
                    winners.remove(w)
                    await db.lottery_tickets.update_one({"id": w["ticket_id"]}, {"$set": {"is_winner": False, "prize_rank": None, "prize_label": None}})
                # Lots conservés → libellé propagé
                for w in pool_winners[:len(news)]:
                    prize = news[w["rank"] - 1] if w["rank"] - 1 < len(news) else None
                    if prize:
                        w["prize"] = prize["label"]
                        await db.lottery_tickets.update_one({"id": w["ticket_id"]}, {"$set": {"prize_label": prize["label"]}})
                # Lots ajoutés → tirage complémentaire
                taken = {w["ticket_id"] for w in winners}
                missing = [pr for pr in news if not any(w["pool"] == p and w["rank"] == pr["rank"] for w in winners)]
                if missing:
                    candidates = [t for t in await db.lottery_tickets.find({"campaign_id": campaign_id, "pool": p, "revoked": {"$ne": True}}, {"_id": 0, "id": 1, "number": 1}).to_list(100000) if t["id"] not in taken]
                    picked = _rng.sample(candidates, min(len(missing), len(candidates)))
                    for prize, t in zip(missing, picked):
                        w = {"ticket_id": t["id"], "ticket_number": t["number"], "pool": p, "rank": prize["rank"], "prize": prize["label"], "claimed": False, "claimed_at": None, "drawn_at": _now_iso(), "complementary": True}
                        winners.append(w)
                        extra_draw.append(w)
                        await db.lottery_tickets.update_one({"id": t["id"]}, {"$set": {"is_winner": True, "prize_rank": prize["rank"], "prize_label": prize["label"]}})
            update["winners"] = winners
        update["prizes"] = new_prizes
    start = update.get("start_date", campaign["start_date"])
    end = update.get("end_date", campaign["end_date"])
    if end < start:
        raise HTTPException(status_code=400, detail="La date de fin doit être après la date de début")
    if float(update.get("premium_min", campaign["premium_min"])) <= float(update.get("standard_min", campaign["standard_min"])):
        raise HTTPException(status_code=400, detail="Le seuil PREMIUM doit être supérieur au seuil STANDARD")
    update["updated_at"] = _now_iso()
    await db.lottery_campaigns.update_one({"id": campaign_id}, {"$set": update})
    fresh = await db.lottery_campaigns.find_one({"id": campaign_id}, {"_id": 0})
    if "name" in update or "pool_labels" in update:
        # Les reçus/factures futurs utilisent le nouveau libellé ; on met aussi à jour les factures déjà liées
        for p in POOLS:
            await db.invoices.update_many(
                {"lottery_ticket.campaign_id": campaign_id, "lottery_ticket.pool": p},
                {"$set": {"lottery_ticket.pool_label": pool_label(fresh, p), "lottery_ticket.campaign_name": fresh["name"]}},
            )
    return {"success": True, "campaign": await _with_counts(fresh), "extra_winners": extra_draw}


@router.post("/campaigns/{campaign_id}/close")
async def close_campaign(campaign_id: str):
    r = await db.lottery_campaigns.update_one({"id": campaign_id, "status": "active"}, {"$set": {"status": "closed", "closed_at": _now_iso()}})
    if not r.matched_count:
        raise HTTPException(status_code=400, detail="Seule une campagne active peut être clôturée")
    return {"success": True}


@router.post("/campaigns/{campaign_id}/reopen")
async def reopen_campaign(campaign_id: str):
    if await db.lottery_campaigns.find_one({"status": "active", "id": {"$ne": campaign_id}}, {"_id": 1}):
        raise HTTPException(status_code=400, detail="Une autre campagne est déjà active")
    r = await db.lottery_campaigns.update_one({"id": campaign_id, "status": "closed"}, {"$set": {"status": "active"}, "$unset": {"closed_at": ""}})
    if not r.matched_count:
        raise HTTPException(status_code=400, detail="Seule une campagne clôturée (non tirée) peut être rouverte")
    return {"success": True}


@router.post("/campaigns/{campaign_id}/archive")
async def archive_campaign(campaign_id: str):
    r = await db.lottery_campaigns.update_one({"id": campaign_id}, {"$set": {"status": "archived", "archived_at": _now_iso()}})
    if not r.matched_count:
        raise HTTPException(status_code=404, detail="Campagne introuvable")
    return {"success": True}


@router.post("/campaigns/{campaign_id}/draw")
async def draw_campaign(campaign_id: str, body: dict = Body(default={})):
    campaign = await db.lottery_campaigns.find_one({"id": campaign_id}, {"_id": 0})
    if not campaign:
        raise HTTPException(status_code=404, detail="Campagne introuvable")
    if campaign["status"] == "drawn":
        raise HTTPException(status_code=400, detail="Le tirage a déjà été effectué")
    if campaign["status"] == "active" and campaign["end_date"] >= _today() and not body.get("force"):
        raise HTTPException(status_code=400, detail="La campagne est encore en cours. Clôturez-la d'abord ou forcez le tirage.")
    winners = []
    for pool in POOLS:
        prizes = sorted(campaign.get("prizes", {}).get(pool) or [], key=lambda p: p["rank"])
        if not prizes:
            continue
        tickets = await db.lottery_tickets.find({"campaign_id": campaign_id, "pool": pool, "revoked": {"$ne": True}}, {"_id": 0, "id": 1, "number": 1}).to_list(100000)
        if not tickets:
            continue
        picked = _rng.sample(tickets, min(len(prizes), len(tickets)))
        for prize, t in zip(prizes, picked):
            winners.append({
                "ticket_id": t["id"], "ticket_number": t["number"], "pool": pool,
                "rank": prize["rank"], "prize": prize["label"], "claimed": False, "claimed_at": None,
            })
            await db.lottery_tickets.update_one(
                {"id": t["id"]},
                {"$set": {"is_winner": True, "prize_rank": prize["rank"], "prize_label": prize["label"]}},
            )
    now = _now_iso()
    await db.lottery_campaigns.update_one(
        {"id": campaign_id},
        {"$set": {"status": "drawn", "winners": winners, "drawn_at": now, "drawn_by": body.get("drawn_by") or "Administrateur"}},
    )
    return {"success": True, "winners": winners, "drawn_at": now}


@router.post("/campaigns/{campaign_id}/winners/{ticket_id}/claim")
async def toggle_claim(campaign_id: str, ticket_id: str, body: dict = Body(default={})):
    claimed = bool(body.get("claimed", True))
    r = await db.lottery_campaigns.update_one(
        {"id": campaign_id, "winners.ticket_id": ticket_id},
        {"$set": {"winners.$.claimed": claimed, "winners.$.claimed_at": _now_iso() if claimed else None, "winners.$.claimed_by": body.get("by")}},
    )
    if not r.matched_count:
        raise HTTPException(status_code=404, detail="Gagnant introuvable")
    return {"success": True}


# ==================== ADMIN : TICKETS ====================

@router.get("/campaigns/{campaign_id}/tickets")
async def list_tickets(campaign_id: str, pool: Optional[str] = None, q: Optional[str] = None, include_revoked: bool = False, limit: int = Query(500, le=5000)):
    query: dict = {"campaign_id": campaign_id}
    if not include_revoked:
        query["revoked"] = {"$ne": True}
    if pool in POOLS:
        query["pool"] = pool
    if q:
        rx = {"$regex": re.escape(q.strip()), "$options": "i"}
        query["$or"] = [{"number": rx}, {"customer_name": rx}, {"customer_phone": rx}, {"invoice_number": rx}, {"bon_number": rx}]
    tickets = await db.lottery_tickets.find(query, {"_id": 0}).sort("issued_at", -1).to_list(limit)
    return {"tickets": tickets, "counts": await _counts(campaign_id)}


@router.put("/tickets/{ticket_id}")
async def update_ticket(ticket_id: str, data: TicketUpdate):
    update = {k: v.strip() for k, v in data.model_dump().items() if v is not None}
    if not update:
        return {"success": True}
    r = await db.lottery_tickets.update_one({"id": ticket_id}, {"$set": update})
    if not r.matched_count:
        raise HTTPException(status_code=404, detail="Ticket introuvable")
    return {"success": True, "ticket": await db.lottery_tickets.find_one({"id": ticket_id}, {"_id": 0})}


@router.post("/tickets/from-invoice/{invoice_id}")
async def issue_from_invoice(invoice_id: str, body: dict = Body(default={})):
    invoice = await db.invoices.find_one({"id": invoice_id}, {"_id": 0})
    if not invoice:
        raise HTTPException(status_code=404, detail="Facture introuvable")
    ticket = await issue_ticket_for_invoice(invoice, issued_by=body.get("issued_by"))
    if not ticket:
        campaign = await get_active_campaign()
        if not campaign:
            raise HTTPException(status_code=400, detail="Aucune campagne de tirage active")
        if invoice.get("validation_status") != "validated":
            raise HTTPException(status_code=400, detail="La facture doit être validée (payée) pour donner droit à un ticket")
        if invoice.get("partner_account"):
            raise HTTPException(status_code=400, detail="Les factures en paiement différé ne donnent pas droit à un ticket")
        raise HTTPException(status_code=400, detail=f"Montant insuffisant : minimum {int(campaign['standard_min'])} F")
    return {"success": True, "ticket": ticket}


# ==================== PUBLIC ====================

@router.get("/public-current")
async def public_current():
    campaign = await get_active_campaign()
    if not campaign:
        campaign = await db.lottery_campaigns.find_one({"status": {"$in": ["active", "closed", "drawn"]}}, {"_id": 0, "slug": 1}, sort=[("created_at", -1)])
    return {"slug": campaign["slug"] if campaign else None}


async def _campaign_by_slug(slug: str) -> dict:
    campaign = await db.lottery_campaigns.find_one({"slug": slug, "status": {"$ne": "archived"}}, {"_id": 0})
    if not campaign:
        raise HTTPException(status_code=404, detail="Tirage introuvable")
    return campaign


@router.get("/public/{slug}")
async def public_campaign(slug: str):
    campaign = await _campaign_by_slug(slug)
    return _public_view(campaign, await _counts(campaign["id"]))


@router.get("/public/{slug}/check")
async def public_check(slug: str, number: str):
    campaign = await _campaign_by_slug(slug)
    num = _normalize_number(number)
    ticket = await db.lottery_tickets.find_one({"campaign_id": campaign["id"], "number": num, "revoked": {"$ne": True}}, {"_id": 0})
    if not ticket:
        return {"found": False, "number": num}
    return {
        "found": True,
        "number": ticket["number"],
        "pool": ticket["pool"],
        "pool_label": pool_label(campaign, ticket["pool"]),
        "issued_at": ticket["issued_at"][:10],
        "status": campaign["status"],
        "is_winner": bool(ticket.get("is_winner")) if campaign["status"] == "drawn" else None,
        "prize_rank": ticket.get("prize_rank"),
        "prize_label": ticket.get("prize_label"),
    }


@router.get("/public/{slug}/live")
async def public_live(slug: str):
    campaign = await _campaign_by_slug(slug)
    counts = await _counts(campaign["id"])
    sample = await db.lottery_tickets.aggregate([
        {"$match": {"campaign_id": campaign["id"], "revoked": {"$ne": True}}},
        {"$sample": {"size": 120}},
        {"$project": {"_id": 0, "number": 1, "pool": 1}},
    ]).to_list(120)
    view = _public_view(campaign, counts)
    view["sample_numbers"] = sample
    return view
