"""
Reports Router - Endpoints d'agrégation et d'analytics (read-only).
Contient: invoice stats (daily/monthly), analytics dashboard, revenue by payment.
Tous respectent le champ assigned_week pour la cohérence cross-semaine.
"""
from fastapi import APIRouter, HTTPException, Query
from datetime import datetime, timezone, timedelta
import calendar
import logging

router = APIRouter(tags=["reports"])
db = None
logger = logging.getLogger(__name__)


def set_db(database):
    global db
    db = database


# ==================== HELPERS ====================

def normalize_payment_method(raw: str) -> str:
    """Normalize payment method variants to canonical form."""
    method = (raw or "cash").lower().strip()
    if method in ("mobile_money", "momo", "mobilemoney"):
        return "mobile"
    if method in ("especes", "espèces", "espece", "espèce"):
        return "cash"
    if method in ("cheque", "chèque", "check"):
        return "cheque"
    if method in ("bon", "bon-client", "bon_client", "credit"):
        return "wallet"
    return method


def extract_department_totals(invoice: dict) -> dict:
    """Return dict of department totals from an invoice's totals_by_department."""
    dt = invoice.get("totals_by_department", {}) or {}
    return {
        "salle_jardin": dt.get("salle_jardin", 0) + dt.get("jardin", 0),
        "accompagnements": dt.get("accompagnements", 0),
        "jeux": dt.get("jeux", 0),
        "bar": dt.get("bar", 0),
        "location": dt.get("location", 0),
        "autres": dt.get("autres", 0),
    }


# 🆕 Fév 2026 — Distingue les bons personnel (NON-ENCAISSÉ, autorisés par admin,
# à retenir sur salaire) des vraies factures encaissées. Ces bons NE DOIVENT PAS
# entrer dans le chiffre d'affaires du jour / du mois.
def _is_personnel_bon(inv: dict) -> bool:
    if not inv:
        return False
    if inv.get("is_personnel_bon") or inv.get("non_encaisse"):
        return True
    pm = (inv.get("payment_method") or "").lower().replace(" ", "_").replace("-", "_")
    return pm in ("bons_employe", "bon_employe", "personnel_bon", "bonemploye")


# Regroupement métier pour "Faire le point" et "Statistiques & Rapport"
# - bar         : boissons
# - menu_combos : Plats (salle_jardin / jardin) + Accompagnements (frites, sauces…)
# - jeux        : sessions de jeux
# - autres      : items divers (location item à la caisse, autres)
# Les locations de salle/jardin proviennent d'une collection séparée et ne sont
# PAS comptées ici (cf. server.py get_weekly_report -> locations).
def extract_revenue_groups(invoice: dict) -> dict:
    """Return dict with 4 business revenue groups from an invoice."""
    d = extract_department_totals(invoice)
    return {
        "bar": d["bar"],
        "menu_combos": d["salle_jardin"] + d["accompagnements"],
        "jeux": d["jeux"],
        "autres": d["location"] + d["autres"],
    }


# ==================== ENDPOINTS ====================

@router.post("/admin/backfill-totals-by-department")
async def backfill_totals_by_department(date: str = Query(None), dry_run: bool = Query(False)):
    """Recalcule `totals_by_department` à partir des items pour les factures qui n'ont
    pas ce champ ou qui ont un total à 0 alors que des items ont un département défini.

    Indispensable pour corriger les écarts du CA Jeux/Bar/etc. dans Statistiques & Rapports
    quand les factures historiques ont été créées avant l'ajout du champ (ex: factures
    issues d'un Jeux Bon standalone ou d'un Proforma).

    - date: filtre optionnel "YYYY-MM-DD"
    - dry_run: True = renvoie ce qui SERAIT modifié sans appliquer
    """
    q = {}
    if date:
        q["created_at"] = {"$regex": f"^{date}"}
    invoices = await db.invoices.find(q, {"_id": 0}).to_list(10000)
    fixed = []
    skipped = 0
    for inv in invoices:
        items = inv.get("items") or []
        if not items:
            skipped += 1
            continue
        # Calcul fresh
        new_totals = {}
        for it in items:
            dep = (it.get("department") or "autres").strip() or "autres"
            line = float(it.get("price", 0) or 0) * float(it.get("quantity", 1) or 1)
            new_totals[dep] = round(new_totals.get(dep, 0) + line, 2)
        # Compare avec l'existant
        existing = inv.get("totals_by_department") or {}
        # On considère qu'il faut fixer si :
        #   - le champ est absent / vide
        #   - OU si un department présent dans items n'est pas reflété dans totals (ex: jeux=0)
        needs_fix = (not existing) or any(
            existing.get(k, 0) != v for k, v in new_totals.items()
        )
        if not needs_fix:
            skipped += 1
            continue
        fixed.append({
            "invoice_id": inv.get("id"),
            "invoice_number": inv.get("invoice_number"),
            "created_at": inv.get("created_at"),
            "before": existing,
            "after": new_totals,
        })
        if not dry_run:
            await db.invoices.update_one(
                {"id": inv.get("id")},
                {"$set": {"totals_by_department": new_totals}}
            )
    return {
        "dry_run": dry_run,
        "fixed_count": len(fixed),
        "skipped_count": skipped,
        "total_scanned": len(invoices),
        "fixed_invoices": fixed[:50],  # cap output
    }


@router.get("/invoices/stats")
async def get_invoice_stats(date: str = Query(None), include_pending: bool = Query(False)):
    """Get invoice statistics by date, respecting assigned_week transfers.

    Par défaut (include_pending=False) : ne compte QUE les factures validées,
    pour rester cohérent avec le Point de la Caisse.
    Si include_pending=True : inclut les pending (vue brouillon).
    """
    try:
        # Filtre commun : pending exclues par défaut (cohérence avec Point de la Caisse)
        status_filter = {} if include_pending else {
            "validation_status": "validated"
        }
        if date:
            invoices_by_date = await db.invoices.find({
                **status_filter,
                "created_at": {"$regex": f"^{date}"},
                "$or": [
                    {"assigned_week": {"$exists": False}},
                    {"assigned_week": None},
                    {"assigned_week": ""}
                ]
            }, {"_id": 0}).to_list(1000)

            d = datetime.fromisoformat(date)
            week_monday = (d - timedelta(days=d.weekday())).strftime("%Y-%m-%d")
            invoices_assigned = await db.invoices.find({
                **status_filter,
                "assigned_week": week_monday,
                "created_at": {"$regex": f"^{date}"}
            }, {"_id": 0}).to_list(1000)

            seen = set()
            invoices = []
            for inv in invoices_by_date + invoices_assigned:
                if inv.get("id") not in seen:
                    seen.add(inv.get("id"))
                    invoices.append(inv)
        else:
            invoices = await db.invoices.find(status_filter, {"_id": 0}).to_list(1000)

        # 🆕 Fév 2026 — Exclusion des bons personnel du CA (à afficher séparément)
        personnel_bons = [inv for inv in invoices if _is_personnel_bon(inv)]
        invoices = [inv for inv in invoices if not _is_personnel_bon(inv)]

        total_revenue = sum(inv.get("total", 0) for inv in invoices)
        total_discounts = sum(inv.get("discount_amount", 0) for inv in invoices)

        by_department = {"salle_jardin": 0, "accompagnements": 0, "jeux": 0, "bar": 0, "location": 0, "autres": 0}
        by_revenue_group = {"bar": 0, "menu_combos": 0, "jeux": 0, "autres": 0}
        for inv in invoices:
            d = extract_department_totals(inv)
            for k in by_department:
                by_department[k] += d[k]
            g = extract_revenue_groups(inv)
            for k in by_revenue_group:
                by_revenue_group[k] += g[k]

        invoice_count = len(invoices)
        average_ticket = total_revenue / invoice_count if invoice_count > 0 else 0

        # 🆕 Bloc info "BONS DU PERSONNEL" — n'entre pas dans total_revenue.
        bons_personnel_total = sum(inv.get("total", 0) for inv in personnel_bons)
        bons_personnel = {
            "count": len(personnel_bons),
            "total": bons_personnel_total,
        }

        return {
            "total_revenue": total_revenue,
            "total_discounts": total_discounts,
            "by_department": by_department,
            "by_revenue_group": by_revenue_group,
            "invoice_count": invoice_count,
            "average_ticket": average_ticket,
            "bons_personnel": bons_personnel,
        }
    except Exception as e:
        logger.error(f"Error fetching invoice stats: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/invoices/stats/monthly")
async def get_monthly_stats(year: int = Query(None), month: int = Query(None)):
    """Get monthly statistics, respecting assigned_week transfers"""
    try:
        now = datetime.now(timezone.utc)
        year = year or now.year
        month = month or now.month

        date_prefix = f"{year}-{month:02d}"

        invoices_native = await db.invoices.find({
            "validation_status": "validated",
            "created_at": {"$regex": f"^{date_prefix}"},
            "$or": [
                {"assigned_week": {"$exists": False}},
                {"assigned_week": None},
                {"assigned_week": ""}
            ]
        }, {"_id": 0}).to_list(10000)

        first_day = datetime(year, month, 1)
        last_day_num = calendar.monthrange(year, month)[1]
        last_day = datetime(year, month, last_day_num)

        mondays = []
        d = first_day
        while d <= last_day:
            if d.weekday() == 0:
                mondays.append(d.strftime("%Y-%m-%d"))
            d += timedelta(days=1)

        invoices_assigned = []
        if mondays:
            invoices_assigned = await db.invoices.find({
                "validation_status": "validated",
                "assigned_week": {"$in": mondays}
            }, {"_id": 0}).to_list(10000)

        seen = set()
        invoices = []
        for inv in invoices_native + invoices_assigned:
            if inv.get("id") not in seen:
                seen.add(inv.get("id"))
                invoices.append(inv)

        invoices_transferred_out = await db.invoices.find({
            "created_at": {"$regex": f"^{date_prefix}"},
            "assigned_week": {"$exists": True, "$nin": [None, ""], "$not": {"$in": mondays + [""]}}
        }, {"_id": 0, "id": 1}).to_list(10000)
        transferred_ids = {inv["id"] for inv in invoices_transferred_out}
        invoices = [inv for inv in invoices if inv.get("id") not in transferred_ids]

        # 🆕 Fév 2026 — Exclusion des bons personnel (NON-ENCAISSÉ) du CA mensuel
        personnel_bons = [inv for inv in invoices if _is_personnel_bon(inv)]
        invoices = [inv for inv in invoices if not _is_personnel_bon(inv)]

        daily_stats = {}
        for inv in invoices:
            # Pour les bons régularisés, utiliser regularization_ca_date si présent
            # (l'admin a choisi sur quelle date imputer le CA)
            day = inv.get("regularization_ca_date") or inv.get("created_at", "")[:10]
            if day not in daily_stats:
                daily_stats[day] = {
                    "revenue": 0, "count": 0,
                    "by_revenue_group": {"bar": 0, "menu_combos": 0, "jeux": 0, "autres": 0},
                }
            daily_stats[day]["revenue"] += inv.get("total", 0)
            daily_stats[day]["count"] += 1
            g = extract_revenue_groups(inv)
            for k in daily_stats[day]["by_revenue_group"]:
                daily_stats[day]["by_revenue_group"][k] += g[k]

        # Si on consulte le mois en cours, on garantit la présence d'une ligne
        # "aujourd'hui" même sans facture validée (utile pour visualiser une journée
        # en cours en temps réel).
        today_str = now.strftime("%Y-%m-%d")
        if year == now.year and month == now.month and today_str not in daily_stats:
            daily_stats[today_str] = {
                "revenue": 0, "count": 0,
                "by_revenue_group": {"bar": 0, "menu_combos": 0, "jeux": 0, "autres": 0},
            }

        total_revenue = sum(inv.get("total", 0) for inv in invoices)

        by_department = {"salle_jardin": 0, "accompagnements": 0, "jeux": 0, "bar": 0, "location": 0, "autres": 0}
        by_revenue_group = {"bar": 0, "menu_combos": 0, "jeux": 0, "autres": 0}
        for inv in invoices:
            d = extract_department_totals(inv)
            for k in by_department:
                by_department[k] += d[k]
            g = extract_revenue_groups(inv)
            for k in by_revenue_group:
                by_revenue_group[k] += g[k]

        # Locations — attribution par date de réservation uniquement (UN seul mois par résa).
        # Évite les double-comptages quand settled_at tombe dans un mois différent.
        month_start = f"{date_prefix}-01"
        month_end = f"{date_prefix}-{last_day_num:02d}"
        loc_reservations = await db.location_reservations.find({
            "status": {"$nin": ["cancelled", "annule", "annulee"]},
            "reservation_date": {"$gte": month_start, "$lte": month_end},
        }, {"_id": 0}).to_list(2000)
        _seen = set()
        locations_total = 0          # somme rental_amount (total des locations)
        locations_advances = 0       # somme deposit_paid (avances reçues)
        locations_balance_due = 0    # solde à payer (rental − deposit)
        locations_count = 0
        for loc in loc_reservations:
            lid = loc.get("id")
            if lid in _seen:
                continue
            _seen.add(lid)
            rental = float(loc.get("rental_amount", 0) or 0)
            paid = float(loc.get("deposit_paid", 0) or 0)
            balance = float(loc.get("balance_remaining", rental - paid) or 0)
            locations_total += rental
            locations_advances += paid
            locations_balance_due += balance
            locations_count += 1

        return {
            "year": year,
            "month": month,
            "total_revenue": total_revenue,
            "invoice_count": len(invoices),
            "by_department": by_department,
            "by_revenue_group": by_revenue_group,
            # Locations — 3 valeurs distinctes pour clarté financière
            "locations_total": locations_total,           # total des locations (rental_amount)
            "locations_advances": locations_advances,     # avances reçues (deposit_paid)
            "locations_balance_due": locations_balance_due,  # solde à payer
            "locations_count": locations_count,
            # Backward compat (anciens consommateurs) : "locations_income" = avances reçues
            "locations_income": locations_advances,
            # total_income = recettes RÉELLEMENT encaissées (CA + avances)
            "total_income": total_revenue + locations_advances,
            "daily_stats": daily_stats,
            # 🆕 BONS DU PERSONNEL — hors CA, à retenir sur salaire
            "bons_personnel": {
                "count": len(personnel_bons),
                "total": sum(inv.get("total", 0) for inv in personnel_bons),
            },
        }
    except Exception as e:
        logger.error(f"Error fetching monthly stats: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/analytics/dashboard")
async def get_analytics_dashboard(year: int = Query(None), month: int = Query(None)):
    """Aggregated analytics dashboard data for a given month (admin).
    Returns current month stats + previous month stats + growth percentages.
    Respects assigned_week: weeks assigned to another month are excluded from the native month.
    """
    try:
        now = datetime.now(timezone.utc)
        year = year or now.year
        month = month or now.month

        async def compute_month(y, m):
            date_prefix = f"{y}-{m:02d}"
            native = await db.invoices.find({
                "validation_status": "validated",
                "created_at": {"$regex": f"^{date_prefix}"},
                "$or": [
                    {"assigned_week": {"$exists": False}},
                    {"assigned_week": None},
                    {"assigned_week": ""}
                ]
            }, {"_id": 0}).to_list(10000)

            last_day = calendar.monthrange(y, m)[1]
            first = datetime(y, m, 1)
            mondays = []
            d = first
            while d <= datetime(y, m, last_day):
                if d.weekday() == 0:
                    mondays.append(d.strftime("%Y-%m-%d"))
                d += timedelta(days=1)
            assigned_in = []
            if mondays:
                assigned_in = await db.invoices.find({
                    "validation_status": "validated",
                    "assigned_week": {"$in": mondays}
                }, {"_id": 0}).to_list(10000)

            seen = set()
            invoices = []
            for inv in native + assigned_in:
                if inv.get("id") not in seen:
                    seen.add(inv.get("id"))
                    invoices.append(inv)

            transferred_out_ids = {
                inv["id"] for inv in await db.invoices.find({
                    "created_at": {"$regex": f"^{date_prefix}"},
                    "assigned_week": {"$exists": True, "$nin": [None, ""], "$not": {"$in": mondays + [""]}}
                }, {"_id": 0, "id": 1}).to_list(10000)
            }
            invoices = [inv for inv in invoices if inv.get("id") not in transferred_out_ids]

            validated = [inv for inv in invoices if inv.get("validation_status") == "validated"]

            # 🆕 Fév 2026 — Séparer les bons personnel (NON-ENCAISSÉ) du CA
            personnel_bons = [inv for inv in validated if _is_personnel_bon(inv)]
            validated = [inv for inv in validated if not _is_personnel_bon(inv)]

            total_revenue = sum(inv.get("total", 0) for inv in validated)
            invoice_count = len(validated)
            avg_ticket = (total_revenue / invoice_count) if invoice_count else 0

            by_server = {}
            for inv in validated:
                srv = inv.get("created_by") or "Inconnu"
                if srv not in by_server:
                    by_server[srv] = {"total": 0, "count": 0}
                by_server[srv]["total"] += inv.get("total", 0)
                by_server[srv]["count"] += 1

            by_payment = {"cash": 0, "mobile": 0, "cheque": 0, "wallet": 0, "other": 0}
            for inv in validated:
                pm = normalize_payment_method(inv.get("payment_method") or inv.get("payment_mode"))
                if pm in by_payment:
                    by_payment[pm] += inv.get("total", 0)
                else:
                    by_payment["other"] += inv.get("total", 0)

            by_department = {"salle_jardin": 0, "accompagnements": 0, "jeux": 0, "bar": 0, "location": 0, "autres": 0}
            by_revenue_group = {"bar": 0, "menu_combos": 0, "jeux": 0, "autres": 0}
            for inv in validated:
                dept = extract_department_totals(inv)
                for k in by_department:
                    by_department[k] += dept[k]
                g = extract_revenue_groups(inv)
                for k in by_revenue_group:
                    by_revenue_group[k] += g[k]

            daily = {}
            for inv in validated:
                day = (inv.get("assigned_week") or "")[:10] if inv.get("assigned_week") else inv.get("created_at", "")[:10]
                cday = inv.get("created_at", "")[:10]
                if cday.startswith(date_prefix):
                    day = cday
                if not day:
                    continue
                if day not in daily:
                    daily[day] = {"revenue": 0, "count": 0}
                daily[day]["revenue"] += inv.get("total", 0)
                daily[day]["count"] += 1

            product_stats = {}
            for inv in validated:
                for item in inv.get("items", []) or []:
                    name = item.get("name") or item.get("product_name") or "-"
                    qty = item.get("quantity", 1) or 1
                    subtotal = (item.get("price", 0) or 0) * qty
                    if name not in product_stats:
                        product_stats[name] = {"quantity": 0, "revenue": 0}
                    product_stats[name]["quantity"] += qty
                    product_stats[name]["revenue"] += subtotal

            top_products = sorted(
                [{"name": k, **v} for k, v in product_stats.items()],
                key=lambda x: x["revenue"], reverse=True
            )[:10]

            return {
                "year": y,
                "month": m,
                "total_revenue": total_revenue,
                "invoice_count": invoice_count,
                "avg_ticket": round(avg_ticket, 2),
                "by_server": by_server,
                "by_payment_method": by_payment,
                "by_department": by_department,
                "by_revenue_group": by_revenue_group,
                "daily_stats": daily,
                "top_products": top_products,
                # 🆕 BONS DU PERSONNEL — hors CA, à retenir sur salaire
                "bons_personnel": {
                    "count": len(personnel_bons),
                    "total": sum(inv.get("total", 0) for inv in personnel_bons),
                },
            }

        if month == 1:
            prev_y, prev_m = year - 1, 12
        else:
            prev_y, prev_m = year, month - 1

        current = await compute_month(year, month)
        previous = await compute_month(prev_y, prev_m)

        def growth_pct(cur, prev):
            if not prev:
                return None if cur == 0 else 100.0
            return round(((cur - prev) / prev) * 100, 2)

        growth = {
            "revenue_pct": growth_pct(current["total_revenue"], previous["total_revenue"]),
            "invoice_count_pct": growth_pct(current["invoice_count"], previous["invoice_count"]),
            "avg_ticket_pct": growth_pct(current["avg_ticket"], previous["avg_ticket"]),
        }

        return {"current": current, "previous": previous, "growth": growth}
    except Exception as e:
        logger.error(f"Error building analytics dashboard: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/reports/revenue-by-payment")
async def get_revenue_by_payment_method(week_start: str = None, date: str = None):
    """Get validated invoice revenue grouped by payment method for comparison with reversement.
    Respects assigned_week: includes invoices transferred into the period and excludes those transferred out.
    """
    try:
        is_weekly = False
        if week_start:
            is_weekly = True
            start = datetime.fromisoformat(week_start)
            start = start.replace(hour=0, minute=0, second=0, microsecond=0)
            end = start + timedelta(days=6, hours=23, minutes=59, seconds=59)
            start_str = start.strftime("%Y-%m-%d")
            end_str = end.strftime("%Y-%m-%d") + "T23:59:59Z"
            week_monday_str = start_str
        elif date:
            start_str = date
            end_str = date + "T23:59:59Z"
            d = datetime.fromisoformat(date)
            week_monday_str = (d - timedelta(days=d.weekday())).strftime("%Y-%m-%d")
        else:
            is_weekly = True
            today = datetime.now(timezone.utc)
            start = today - timedelta(days=today.weekday())
            start = start.replace(hour=0, minute=0, second=0, microsecond=0)
            end = start + timedelta(days=6, hours=23, minutes=59, seconds=59)
            start_str = start.strftime("%Y-%m-%d")
            end_str = end.strftime("%Y-%m-%d") + "T23:59:59Z"
            week_monday_str = start_str

        native_invoices = await db.invoices.find({
            "validation_status": "validated",
            "created_at": {"$gte": start_str, "$lte": end_str},
            "$or": [
                {"assigned_week": {"$exists": False}},
                {"assigned_week": None},
                {"assigned_week": ""},
                {"assigned_week": week_monday_str}
            ]
        }, {"_id": 0, "id": 1, "total": 1, "payment_method": 1, "payment_mode": 1, "created_at": 1, "assigned_week": 1}).to_list(5000)

        if is_weekly:
            assigned_invoices = await db.invoices.find({
                "validation_status": "validated",
                "assigned_week": week_monday_str,
                "$or": [
                    {"created_at": {"$lt": start_str}},
                    {"created_at": {"$gt": end_str}}
                ]
            }, {"_id": 0, "id": 1, "total": 1, "payment_method": 1, "payment_mode": 1, "created_at": 1, "assigned_week": 1}).to_list(5000)
        else:
            assigned_invoices = []

        seen = set()
        invoices = []
        for inv in native_invoices + assigned_invoices:
            if inv.get("id") not in seen:
                seen.add(inv.get("id"))
                invoices.append(inv)

        by_method = {"cash": 0, "mobile": 0, "card": 0, "cheque": 0, "wallet": 0, "credit": 0, "other": 0}
        total = 0
        for inv in invoices:
            method = normalize_payment_method(inv.get("payment_method") or inv.get("payment_mode"))
            amt = inv.get("total", 0)
            total += amt
            if method in by_method:
                by_method[method] += amt
            else:
                by_method["other"] += amt

        by_method["wallet"] = by_method.get("wallet", 0) + by_method.pop("credit", 0)

        # Compte les serveurs distincts ayant effectué au moins une vente sur la période.
        # Permet à la Resp. Op. de faire un reversement direct si aucun serveur n'a vendu.
        # On exclut les "managers/admin" en croisant avec la collection users.
        try:
            distinct_creators = list({(inv.get("created_by") or "").strip() for inv in invoices if (inv.get("created_by") or "").strip()})
            servers_with_sales = 0
            if distinct_creators:
                users = await db.users.find(
                    {"$or": [
                        {"full_name": {"$in": distinct_creators}},
                        {"username": {"$in": distinct_creators}},
                    ]},
                    {"_id": 0, "full_name": 1, "username": 1, "role": 1},
                ).to_list(200)
                creators_role_map = {}
                for u in users:
                    creators_role_map[u.get("full_name") or ""] = u.get("role")
                    creators_role_map[u.get("username") or ""] = u.get("role")
                # Server = role 'server' OR unknown (legacy invoices without proper user record)
                for c in distinct_creators:
                    role = creators_role_map.get(c)
                    if role in ("server", "cuisinier", "coach_jeux", None, ""):
                        # Counts as server-like activity (excludes admin & manager)
                        if role not in ("admin", "manager"):
                            servers_with_sales += 1
        except Exception as _:
            servers_with_sales = 0

        return {
            "period_start": start_str,
            "total": total,
            "count": len(invoices),
            "servers_with_sales": servers_with_sales,
            "by_method": {
                "cash": by_method.get("cash", 0),
                "mobile": by_method.get("mobile", 0),
                "cheque": by_method.get("cheque", 0),
                "wallet": by_method.get("wallet", 0),
            }
        }
    except Exception as e:
        logger.error(f"Error getting revenue by payment: {e}")
        raise HTTPException(status_code=500, detail=str(e))


# ==================== HISTORIQUE MENSUEL (Admin) ====================

_MONTHLY_CACHE: dict = {}
_MONTHLY_CACHE_TTL = 300  # 5 min pour les mois passés (le mois courant n'est jamais mis en cache)


@router.get("/reports/monthly-history")
async def get_monthly_history(start_year: int = 2026, start_month: int = 1, end_year: int = None, end_month: int = None):
    """Historique consolidé mois par mois pour l'Admin.

    Pour chaque mois depuis (start_year, start_month) jusqu'à mois en cours :
      - total_revenue (factures validées)
      - by_revenue_group (bar / menu_combos / jeux / autres)
      - by_department (salle_jardin, accompagnements, jeux, bar, location, autres)
      - by_payment (cash, mobile, cheque, wallet)
      - locations_income + locations_count
      - expenses_total + expenses_count + by_expense_payment_mode
      - invoice_count
      - total_income = total_revenue + locations_income
    """
    try:
        now = datetime.now(timezone.utc)
        cur_year, cur_month = now.year, now.month
        last_year, last_month = cur_year, cur_month
        if end_year and end_month and (end_year, end_month) < (cur_year, cur_month):
            last_year, last_month = end_year, end_month

        # Liste des (year, month) entre start et fin (par défaut : maintenant)
        months = []
        y, m = start_year, start_month
        while (y, m) <= (last_year, last_month):
            months.append((y, m))
            m += 1
            if m > 12:
                y, m = y + 1, 1

        out = []
        for y, m in months:
            is_current = (y, m) == (cur_year, cur_month)
            cached = _MONTHLY_CACHE.get((y, m))
            if cached and not is_current and (now.timestamp() - cached[0]) < _MONTHLY_CACHE_TTL:
                out.append(cached[1])
                continue
            date_prefix = f"{y}-{m:02d}"
            last_day_num = calendar.monthrange(y, m)[1]
            month_start = f"{date_prefix}-01"
            month_end = f"{date_prefix}-{last_day_num:02d}"

            # Native invoices for this month (no transfer)
            native = await db.invoices.find({
                "validation_status": "validated",
                "created_at": {"$regex": f"^{date_prefix}"},
                "$or": [
                    {"assigned_week": {"$exists": False}},
                    {"assigned_week": None},
                    {"assigned_week": ""}
                ]
            }, {"_id": 0}).to_list(20000)

            # Invoices assigned IN this month (transferred from elsewhere)
            mondays = []
            d = datetime(y, m, 1)
            while d <= datetime(y, m, last_day_num):
                if d.weekday() == 0:
                    mondays.append(d.strftime("%Y-%m-%d"))
                d += timedelta(days=1)
            assigned_in = []
            if mondays:
                assigned_in = await db.invoices.find({
                    "validation_status": "validated",
                    "assigned_week": {"$in": mondays}
                }, {"_id": 0}).to_list(20000)

            # Dedup
            seen = set()
            invoices = []
            for inv in native + assigned_in:
                iid = inv.get("id")
                if iid in seen:
                    continue
                seen.add(iid)
                invoices.append(inv)

            # Invoices transferred OUT to other months
            transferred_out = await db.invoices.find({
                "created_at": {"$regex": f"^{date_prefix}"},
                "assigned_week": {"$exists": True, "$nin": [None, ""], "$not": {"$in": mondays + [""]}}
            }, {"_id": 0, "id": 1}).to_list(20000)
            tids = {x["id"] for x in transferred_out}
            invoices = [inv for inv in invoices if inv.get("id") not in tids]

            # 🆕 Fév 2026 — Séparer les bons personnel (NON-ENCAISSÉ) du CA
            personnel_bons = [inv for inv in invoices if _is_personnel_bon(inv)]
            invoices = [inv for inv in invoices if not _is_personnel_bon(inv)]

            # 🆕 Déc 2026 — BENIN RESTOO (paiement différé) = recette NON ENCAISSÉE, hors CA caisse
            benin_invoices = [inv for inv in invoices if (inv.get("partner_account") or "") == "benin_restoo"]
            invoices = [inv for inv in invoices if (inv.get("partner_account") or "") != "benin_restoo"]
            benin_settlements = await db.partner_settlements.find(
                {"partner": "benin_restoo", "date": {"$gte": month_start, "$lte": month_end}}, {"_id": 0, "amount": 1}
            ).to_list(2000)
            benin_restoo = {
                "count": len(benin_invoices),
                "total": sum(float(inv.get("total") or 0) for inv in benin_invoices),
                "settled": sum(float(s_.get("amount") or 0) for s_ in benin_settlements),
                "invoices": [
                    {
                        "id": inv.get("id"),
                        "invoice_number": inv.get("invoice_number") or "",
                        "bon_number": inv.get("bon_number") or "",
                        "total": float(inv.get("total") or 0),
                        "created_at": (inv.get("created_at") or "")[:16],
                    }
                    for inv in sorted(benin_invoices, key=lambda x: x.get("created_at") or "", reverse=True)[:100]
                ],
            }

            total_revenue = sum(inv.get("total", 0) for inv in invoices)
            by_department = {"salle_jardin": 0, "accompagnements": 0, "jeux": 0, "bar": 0, "location": 0, "autres": 0}
            by_revenue_group = {"bar": 0, "menu_combos": 0, "jeux": 0, "autres": 0}
            by_payment = {"cash": 0, "mobile": 0, "cheque": 0, "wallet": 0}
            for inv in invoices:
                dpt = extract_department_totals(inv)
                for k in by_department:
                    by_department[k] += dpt[k]
                grp = extract_revenue_groups(inv)
                for k in by_revenue_group:
                    by_revenue_group[k] += grp[k]
                pm = normalize_payment_method(inv.get("payment_method") or inv.get("payment_mode"))
                if pm in by_payment:
                    by_payment[pm] += inv.get("total", 0)

            # Locations — attribution par date de réservation (UNIQUE mois)
            # On n'utilise plus settled_at pour le rattachement mensuel : une location
            # serait sinon comptée 2 fois (mois de la réservation + mois du solde).
            loc_reservations = await db.location_reservations.find({
                "status": {"$nin": ["cancelled", "annule", "annulee"]},
                "reservation_date": {"$gte": month_start, "$lte": month_end},
            }, {"_id": 0}).to_list(2000)
            seen_loc = set()
            locations_total = 0          # somme rental_amount
            locations_advances = 0       # somme deposit_paid
            locations_balance_due = 0    # solde à payer
            locations_count = 0
            loc_details = []
            for loc in loc_reservations:
                lid = loc.get("id")
                if lid in seen_loc:
                    continue
                seen_loc.add(lid)
                rental = float(loc.get("rental_amount", 0) or 0)
                paid = float(loc.get("deposit_paid", 0) or 0)
                balance = float(loc.get("balance_remaining", rental - paid) or 0)
                locations_total += rental
                locations_advances += paid
                locations_balance_due += balance
                locations_count += 1
                loc_details.append({
                    "id": lid,
                    "reservation_date": loc.get("reservation_date"),
                    "client_name": loc.get("customer_name") or loc.get("client_name") or loc.get("client"),
                    "rental_amount": rental,
                    "deposit_paid": paid,
                    "balance_remaining": balance,
                    "status": loc.get("status"),
                })

            # Expenses (achats + dépenses validés / payés).
            # 🆕 Inclut les archivés (historique d'achat = historique comptable).
            # 🆕 Période effective = posting_date (régularisations) si défini, sinon created_at.
            expenses = await db.expenses.find({
                "status": {"$in": ["paid", "approved", "purchased", "fulfilled", "completed"]},
                "$or": [
                    {"posting_date": {"$gte": month_start, "$lte": month_end}},
                    {"posting_date": {"$in": [None]}, "created_at": {"$regex": f"^{date_prefix}"}},
                ],
            }, {"_id": 0}).to_list(5000)
            expenses_total = 0
            expenses_count = 0
            by_expense_payment_mode = {"fonds_propres": 0, "caisse_restau": 0, "mobile": 0, "cash": 0, "cheque": 0, "wallet": 0, "other": 0}
            by_expense_category = {}
            for e in expenses:
                amt = e.get("amount", 0) or 0
                expenses_total += amt
                expenses_count += 1
                pm = (e.get("payment_mode") or e.get("paid_with") or "other").lower()
                if pm in ("fonds_propres", "fonds propres", "personnel"):
                    by_expense_payment_mode["fonds_propres"] += amt
                elif pm in ("caisse_restau", "caisse", "caisse_resto"):
                    by_expense_payment_mode["caisse_restau"] += amt
                else:
                    by_expense_payment_mode["other"] += amt
                cat = e.get("category") or "Autre"
                by_expense_category[cat] = by_expense_category.get(cat, 0) + amt

            # === NOUVEAU : intégration des ajustements-baisse sur reversements ===
            # Quand un manager réduit `mobile_amount`, `cash_amount`, `cheque_amount`
            # ou `wallet_amount` d'un reversement (financial_point), la différence est
            # considérée comme une dépense effective de ce mode de paiement.
            # Exemple : mobile_amount 10 000 → 3 000 avec motif "Payé fournisseur X"
            # signifie que 7 000 F Mobile Money ont été dépensés.
            fps = await db.financial_points.find({
                "date": {"$gte": month_start, "$lte": month_end},
            }, {"_id": 0}).to_list(500)
            _field_to_pm = {
                "cash_amount":   "cash",
                "mobile_amount": "mobile",
                "cheque_amount": "cheque",
                "wallet_amount": "wallet",
            }
            for fp in fps:
                for adj in (fp.get("adjustments") or []):
                    field = adj.get("field")
                    pm_key = _field_to_pm.get(field)
                    if not pm_key:
                        continue
                    old_v = float(adj.get("old_value", 0) or 0)
                    new_v = float(adj.get("new_value", 0) or 0)
                    delta = old_v - new_v
                    if delta <= 0.5:
                        continue  # augmentation ou pas de changement significatif
                    expenses_total += delta
                    expenses_count += 1
                    by_expense_payment_mode[pm_key] += delta
                    reason = (adj.get("reason") or "Dépense reversement").strip() or "Dépense reversement"
                    cat_label = f"Reversement · {reason[:40]}"
                    by_expense_category[cat_label] = by_expense_category.get(cat_label, 0) + delta

            out.append({
                "year": y,
                "month": m,
                "month_label": datetime(y, m, 1).strftime("%Y-%m"),
                "invoice_count": len(invoices),
                "total_revenue": total_revenue,
                "by_department": by_department,
                "by_revenue_group": by_revenue_group,
                "by_payment": by_payment,
                # Locations — 3 valeurs distinctes
                "locations_total": locations_total,
                "locations_advances": locations_advances,
                "locations_balance_due": locations_balance_due,
                "locations_count": locations_count,
                "locations_details": loc_details[:50],
                # Backward compat
                "locations_income": locations_advances,
                # Total = CA caisse + AVANCES (réellement encaissées)
                "total_income": total_revenue + locations_advances,
                "expenses_total": expenses_total,
                "expenses_count": expenses_count,
                "by_expense_payment_mode": by_expense_payment_mode,
                "by_expense_category": by_expense_category,
                # 🆕 BONS DU PERSONNEL — hors CA, à retenir sur salaire
                "bons_personnel": {
                    "count": len(personnel_bons),
                    "total": sum(inv.get("total", 0) for inv in personnel_bons),
                },
                # 🆕 BENIN RESTOO — recette non encaissée (paiement différé), hors CA
                "benin_restoo": benin_restoo,
            })
            if not is_current:
                _MONTHLY_CACHE[(y, m)] = (now.timestamp(), out[-1])

        # Plus récent en premier
        out.reverse()
        return {"total": len(out), "months": out}
    except Exception as e:
        logger.error(f"Error getting monthly history: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/reports/diagnostic-expenses/{year}/{month}")
async def diagnostic_expenses(year: int, month: int):
    """Diagnostic : liste toutes les dépenses qui *pourraient* concerner le mois demandé,
    et indique pour chacune si elle est comptée dans l'Historique mensuel + le motif.

    Utile lorsque l'utilisateur signale qu'une dépense n'apparaît pas :
    on voit d'un coup d'œil les champs status / assigned_date / archived / created_at.
    """
    try:
        last_day_num = calendar.monthrange(year, month)[1]
        date_prefix = f"{year}-{month:02d}"
        month_start = f"{date_prefix}-01"
        month_end = f"{date_prefix}-{last_day_num:02d}"

        # Prend TOUT ce qui a une piste vers ce mois
        docs = await db.expenses.find({
            "$or": [
                {"posting_date":  {"$regex": f"^{date_prefix}"}},
                {"assigned_date": {"$regex": f"^{date_prefix}"}},
                {"created_at":    {"$regex": f"^{date_prefix}"}},
                {"paid_at":       {"$regex": f"^{date_prefix}"}},
                {"completed_at":  {"$regex": f"^{date_prefix}"}},
            ]
        }, {"_id": 0}).to_list(500)

        valid_statuses = {"paid", "approved", "purchased", "fulfilled", "completed"}
        results = []
        for d in docs:
            status = d.get("status") or ""
            archived = bool(d.get("archived"))
            posting_date = d.get("posting_date") or ""
            assigned_date = d.get("assigned_date") or ""
            created_at = d.get("created_at") or ""
            # 🆕 effective_date = posting_date > created_at (aligné sur monthly-history)
            effective_date = posting_date or created_at[:10]
            in_month = bool(effective_date) and month_start <= effective_date <= month_end
            # 🆕 On n'exclut plus les archivés (historique comptable)
            counted = status in valid_statuses and in_month
            reasons = []
            if not counted:
                if status not in valid_statuses:
                    reasons.append(f"status='{status}' non validé (attendu : {sorted(valid_statuses)})")
                if not in_month:
                    reasons.append(f"effective_date='{effective_date}' hors {month_start}..{month_end}")
            results.append({
                "id": d.get("id"),
                "description": d.get("description") or d.get("name"),
                "amount": d.get("amount"),
                "category": d.get("category"),
                "status": status,
                "archived": archived,
                "posting_date": posting_date,
                "assigned_date": assigned_date,
                "assigned_precision": d.get("assignment_precision"),
                "assigned_by": d.get("assigned_by"),
                "created_at": created_at,
                "paid_at": d.get("paid_at"),
                "effective_date": effective_date,
                "counted_in_monthly_report": counted,
                "exclusion_reasons": reasons,
            })

        return {
            "year": year,
            "month": month,
            "month_start": month_start,
            "month_end": month_end,
            "count_total": len(results),
            "count_counted": sum(1 for r in results if r["counted_in_monthly_report"]),
            "count_excluded": sum(1 for r in results if not r["counted_in_monthly_report"]),
            "expenses": results,
        }
    except Exception as e:
        logger.error(f"Error diagnostic_expenses: {e}")
        raise HTTPException(status_code=500, detail=str(e))

