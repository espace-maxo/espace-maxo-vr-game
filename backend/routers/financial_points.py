"""
Financial Points Router (Point Financier / Reversement)
Extracted from server.py for better modularity.
"""
from fastapi import APIRouter, HTTPException, Body
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from datetime import datetime, timezone
import uuid
import io
import logging

router = APIRouter(tags=["financial-points"])
db = None
logger = logging.getLogger(__name__)


def set_db(database):
    global db
    db = database


class FinancialPointCreate(BaseModel):
    date: str
    end_date: str = ""
    period_type: str = "weekly"
    cash_amount: float = 0  # Espèces
    mobile_amount: float = 0  # Mobile Money
    cheque_amount: float = 0  # Chèque
    wallet_amount: float = 0  # Crédit
    notes: str = ""
    created_by: str = ""
    billettage: dict = {}
    momo_number: str = ""
    destination: str = "admin"  # "admin" ou "banque"
    # Catégorie métier du reversement. Permet 1 reversement distinct par catégorie
    # pour la même journée/semaine.
    # Valeurs : "bar" | "menu_combos" | "jeux" | "locations" | "all" (legacy)
    category: str = "all"


VALID_CATEGORIES = {"bar", "menu_combos", "jeux", "locations", "all"}


@router.get("/financial-points")
async def get_financial_points(date: str = None, status: str = None, period_type: str = None, category: str = None):
    """Get financial points, optionally filtered by date, status, period_type, or category"""
    try:
        query = {}
        if date:
            query["$or"] = [{"date": date}, {"date": {"$lte": date}, "end_date": {"$gte": date}}]
        if status:
            query["status"] = status
        if period_type:
            query["period_type"] = period_type
        if category:
            query["category"] = category

        points = await db.financial_points.find(query, {"_id": 0}).sort("date", -1).to_list(200)
        return {"financial_points": points}
    except Exception as e:
        logger.error(f"Error fetching financial points: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/financial-points/{point_id}")
async def get_financial_point(point_id: str):
    """Get a specific financial point"""
    try:
        point = await db.financial_points.find_one({"id": point_id}, {"_id": 0})
        if not point:
            raise HTTPException(status_code=404, detail="Point financier non trouvé")
        return point
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error fetching financial point: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/financial-points")
async def create_financial_point(data: FinancialPointCreate):
    """Create a new financial point (by manager). Une réversement distinct est autorisé par catégorie pour la même période."""
    try:
        if data.category not in VALID_CATEGORIES:
            raise HTTPException(status_code=400, detail=f"Catégorie invalide: {data.category}")

        # Contrainte d'unicité : (date, period_type, category) — donc 4 reversements
        # distincts par jour (bar / menu_combos / jeux / locations) sont possibles.
        if data.period_type == "weekly" and data.end_date:
            existing = await db.financial_points.find_one({
                "period_type": "weekly",
                "date": data.date,
                "end_date": data.end_date,
                "category": data.category,
            })
        else:
            existing = await db.financial_points.find_one({
                "date": data.date,
                "period_type": data.period_type,
                "category": data.category,
            })
        if existing:
            raise HTTPException(status_code=400, detail=f"Un reversement existe déjà pour cette période et cette catégorie ({data.category})")

        total = data.cash_amount + data.mobile_amount + data.cheque_amount + data.wallet_amount

        point = {
            "id": str(uuid.uuid4()),
            "date": data.date,
            "end_date": data.end_date,
            "period_type": data.period_type,
            "category": data.category,
            "cash_amount": data.cash_amount,
            "mobile_amount": data.mobile_amount,
            "cheque_amount": data.cheque_amount,
            "wallet_amount": data.wallet_amount,
            "total_amount": total,
            "notes": data.notes,
            "created_by": data.created_by,
            "created_at": datetime.now(timezone.utc).isoformat(),
            "status": "pending",
            "admin_validated": False,
            "admin_validated_by": None,
            "admin_validated_at": None,
            "signed": False,
            "signed_by": None,
            "signed_at": None,
            "billettage": data.billettage,
            "momo_number": data.momo_number,
            "destination": data.destination,
            "adjustments": [],
            "auto_fill_snapshot": None,
        }

        await db.financial_points.insert_one(point)
        point.pop("_id", None)

        logger.info(f"Financial point created for {data.date} ({data.period_type}/{data.category}) by {data.created_by}")
        return {"success": True, "financial_point": point}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error creating financial point: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.put("/financial-points/{point_id}")
async def update_financial_point(point_id: str, data: dict = Body(...)):
    """Update a financial point (only if not signed, or by admin).

    Si `_adjustments` est présent dans le body, c'est une liste d'ajustements
    avec motif clair : [{field, old_value, new_value, reason, adjusted_by}].
    Ils sont ajoutés à `adjustments` (historique) pour traçabilité.
    """
    try:
        point = await db.financial_points.find_one({"id": point_id})
        if not point:
            raise HTTPException(status_code=404, detail="Point financier non trouvé")

        is_admin = data.pop("is_admin", False)
        if point.get("signed") and not is_admin:
            raise HTTPException(status_code=403, detail="Ce point financier est signé et ne peut être modifié que par l'administrateur")

        # Extraction des ajustements explicites (avec motif) — ajoutés à l'historique
        new_adjustments = data.pop("_adjustments", None)
        if new_adjustments and isinstance(new_adjustments, list):
            existing_adj = point.get("adjustments", []) or []
            now_iso = datetime.now(timezone.utc).isoformat()
            for adj in new_adjustments:
                if not isinstance(adj, dict):
                    continue
                field = adj.get("field")
                reason = (adj.get("reason") or "").strip()
                if not field or not reason:
                    continue
                existing_adj.append({
                    "id": str(uuid.uuid4()),
                    "field": field,
                    "old_value": adj.get("old_value"),
                    "new_value": adj.get("new_value"),
                    "reason": reason,
                    "adjusted_by": adj.get("adjusted_by") or "",
                    "adjusted_at": now_iso,
                })
            data["adjustments"] = existing_adj

        if any(key in data for key in ["cash_amount", "mobile_amount", "cheque_amount", "wallet_amount"]):
            cash = data.get("cash_amount", point.get("cash_amount", 0))
            mobile = data.get("mobile_amount", point.get("mobile_amount", 0))
            cheque = data.get("cheque_amount", point.get("cheque_amount", 0))
            wallet = data.get("wallet_amount", point.get("wallet_amount", 0))
            data["total_amount"] = cash + mobile + cheque + wallet

        data["updated_at"] = datetime.now(timezone.utc).isoformat()

        await db.financial_points.update_one(
            {"id": point_id},
            {"$set": data}
        )

        updated = await db.financial_points.find_one({"id": point_id}, {"_id": 0})
        return {"success": True, "financial_point": updated}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error updating financial point: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/financial-points/{point_id}/adjust")
async def adjust_financial_point(point_id: str, data: dict = Body(...)):
    """Ajuste une valeur d'un point financier avec motif clair (traçabilité obligatoire).

    Body : {field, new_value, reason, adjusted_by}
    - field : "cash_amount" | "mobile_amount" | "cheque_amount" | "wallet_amount"
    - new_value : float (le nouveau montant)
    - reason : motif clair de l'ajustement (obligatoire, min 3 caractères)
    - adjusted_by : nom de la personne qui ajuste
    """
    try:
        field = data.get("field")
        reason = (data.get("reason") or "").strip()
        adjusted_by = data.get("adjusted_by") or ""

        allowed_fields = {"cash_amount", "mobile_amount", "cheque_amount", "wallet_amount"}
        if field not in allowed_fields:
            raise HTTPException(400, f"Champ ajustable invalide : {field}")
        if len(reason) < 3:
            raise HTTPException(400, "Le motif de l'ajustement est obligatoire (min. 3 caractères)")

        try:
            new_value = float(data.get("new_value", 0))
        except (TypeError, ValueError):
            raise HTTPException(400, "Valeur d'ajustement invalide")

        point = await db.financial_points.find_one({"id": point_id})
        if not point:
            raise HTTPException(404, "Point financier non trouvé")

        if point.get("admin_validated"):
            raise HTTPException(403, "Ce point est déjà validé par l'administrateur — déverrouillez-le d'abord")

        old_value = float(point.get(field, 0) or 0)
        if abs(old_value - new_value) < 0.01:
            return {"success": True, "no_change": True}

        now_iso = datetime.now(timezone.utc).isoformat()
        adj_entry = {
            "id": str(uuid.uuid4()),
            "field": field,
            "old_value": old_value,
            "new_value": new_value,
            "reason": reason,
            "adjusted_by": adjusted_by,
            "adjusted_at": now_iso,
        }

        # Recalcule total
        cash = point.get("cash_amount", 0) or 0
        mobile = point.get("mobile_amount", 0) or 0
        cheque = point.get("cheque_amount", 0) or 0
        wallet = point.get("wallet_amount", 0) or 0
        new_amounts = {"cash_amount": cash, "mobile_amount": mobile, "cheque_amount": cheque, "wallet_amount": wallet}
        new_amounts[field] = new_value
        new_total = sum(new_amounts.values())

        await db.financial_points.update_one(
            {"id": point_id},
            {
                "$set": {
                    field: new_value,
                    "total_amount": new_total,
                    "updated_at": now_iso,
                },
                "$push": {"adjustments": adj_entry},
            },
        )

        updated = await db.financial_points.find_one({"id": point_id}, {"_id": 0})
        logger.info(f"Adjusted {field} on FP {point_id}: {old_value} → {new_value} (reason: {reason})")
        return {"success": True, "financial_point": updated, "adjustment": adj_entry}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error adjusting financial point: {e}")
        raise HTTPException(500, str(e))


@router.post("/financial-points/{point_id}/admin-validate")
async def admin_validate_financial_point(point_id: str, data: dict = Body(default={})):
    """Admin validates a signed financial point (final step - locks the document).

    Body :
    - admin_name (str) : nom du valideur
    - gap_justification (str, optionnel) : motif clair de l'écart billettage si présent
                                            Requis si counted != expected pour la journée.
    - allow_gap (bool, optionnel) : True = bypass le contrôle de réconciliation
                                     (mais alors gap_justification reste OBLIGATOIRE).
    - force (bool, optionnel) : 🆕 True = FORCE la validation en contournant TOUS les garde-fous
                                (billettage manquant / écart sans motif).
                                Requiert force_reason (min. 10 caractères).
    - force_reason (str, optionnel) : motif obligatoire quand force=True. Est archivé.
    """
    try:
        admin_name = data.get("admin_name") if isinstance(data, dict) else None
        gap_justification = (data.get("gap_justification") or "").strip() if isinstance(data, dict) else ""
        force = bool(data.get("force")) if isinstance(data, dict) else False
        force_reason = (data.get("force_reason") or "").strip() if isinstance(data, dict) else ""

        if not admin_name:
            raise HTTPException(status_code=400, detail="admin_name est requis")

        # 🆕 Fév 2026 — L'admin peut désormais forcer SANS saisir de motif détaillé.
        # Si aucun motif n'est fourni, on archive un motif générique (traçabilité préservée).
        if force and not force_reason:
            force_reason = "Forçage administrateur sans motif détaillé"

        point = await db.financial_points.find_one({"id": point_id})
        if not point:
            raise HTTPException(status_code=404, detail="Point financier non trouvé")

        if not point.get("signed") and not force:
            raise HTTPException(
                status_code=400,
                detail="Ce point doit d'abord être signé par la responsable op. & log (ou utilisez le forçage administrateur)."
            )

        if point.get("admin_validated"):
            raise HTTPException(status_code=400, detail="Ce point est déjà validé par l'administrateur")

        # 🆕 Si forçage AVEC point non signé : auto-signature en tant qu'admin (traçabilité)
        auto_sign_extra = {}
        if force and not point.get("signed"):
            auto_sign_extra = {
                "signed": True,
                "signed_by": admin_name,
                "signed_at": datetime.now(timezone.utc).isoformat(),
                "signature_consent": "Signature automatique lors du forçage administrateur",
                "auto_signed_via_force": True,
            }

        # === GARDE-FOU RÉCONCILIATION BILLETTAGE ===
        # Contourné entièrement si force=True.
        difference = 0
        counted = 0
        expected = 0
        if point.get("period_type") == "daily" and not force:
            date_str = point.get("date")
            bill = await db.billettage_global.find_one({"date": date_str}, {"_id": 0})
            counted = (bill or {}).get("total", 0) if bill else 0
            # Somme des cash_amount des 4 reversements daily de ce jour
            daily_points = await db.financial_points.find(
                {"date": date_str, "period_type": "daily"}, {"_id": 0}
            ).to_list(20)
            expected = sum((p.get("cash_amount", 0) or 0) for p in daily_points)
            difference = counted - expected

            # Le billettage doit exister si on a des espèces attendues
            if expected > 0 and not bill:
                raise HTTPException(
                    status_code=400,
                    detail=(
                        f"Billettage manquant pour le {date_str} : "
                        f"{int(expected)} F d'espèces attendues mais aucun comptage saisi. "
                        f"Veuillez compléter le billettage global avant validation, "
                        f"ou utilisez le forçage administrateur (force=True) avec motif."
                    ),
                )

            # Si écart, exiger un motif clair
            if abs(difference) > 0.5 and not gap_justification:
                raise HTTPException(
                    status_code=400,
                    detail=(
                        f"Écart billettage de {int(difference):+d} F détecté "
                        f"(compté: {int(counted)} F, attendu: {int(expected)} F). "
                        f"Veuillez fournir un motif clair (gap_justification, min. 3 caractères) "
                        f"pour autoriser la validation."
                    ),
                )
            if abs(difference) > 0.5 and len(gap_justification) < 3:
                raise HTTPException(
                    status_code=400,
                    detail="Le motif de l'écart est trop court (min. 3 caractères).",
                )

        now_iso = datetime.now(timezone.utc).isoformat()
        update_doc = {
            "admin_validated": True,
            "admin_validated_by": admin_name,
            "admin_validated_at": now_iso,
            "status": "admin_validated",
            **auto_sign_extra,
        }
        # 🆕 Trace du forçage
        if force:
            update_doc["forced_validation"] = True
            update_doc["forced_validation_reason"] = force_reason
            update_doc["forced_validation_at"] = now_iso
            update_doc["forced_validation_by"] = admin_name

        # Si motif d'écart fourni, on l'enregistre dans l'historique des ajustements
        push_docs = []
        if gap_justification and not force:
            push_docs.append({
                "id": str(uuid.uuid4()),
                "field": "gap_justification",
                "old_value": None,
                "new_value": None,
                "reason": gap_justification,
                "adjusted_by": admin_name,
                "adjusted_at": now_iso,
                "type": "billettage_gap",
            })
        if force:
            push_docs.append({
                "id": str(uuid.uuid4()),
                "field": "forced_validation",
                "old_value": None,
                "new_value": None,
                "reason": force_reason,
                "adjusted_by": admin_name,
                "adjusted_at": now_iso,
                "type": "forced_validation",
            })

        if push_docs:
            await db.financial_points.update_one(
                {"id": point_id},
                {"$set": update_doc, "$push": {"adjustments": {"$each": push_docs}}},
            )
        else:
            await db.financial_points.update_one({"id": point_id}, {"$set": update_doc})

        updated = await db.financial_points.find_one({"id": point_id}, {"_id": 0})
        log_suffix = ""
        if force: log_suffix = f" [FORCED: {force_reason}]"
        elif gap_justification: log_suffix = f" (gap: {gap_justification})"
        logger.info(f"Financial point {point_id} validated by admin {admin_name}{log_suffix}")
        return {"success": True, "financial_point": updated, "forced": force}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error validating financial point: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/financial-points/{point_id}/sign")
async def sign_financial_point(point_id: str, signer_name: str = Body(...), consent_text: str = Body(default="Je certifie l'exactitude des montants")):
    """Manager signs a financial point with consent (before admin validation).
    On signing, all unpaid DG (Mme la D.G.) orders dated within the point's period
    are auto-archived to the admin-only "Factures impayées D.G." sub-tab."""
    try:
        point = await db.financial_points.find_one({"id": point_id})
        if not point:
            raise HTTPException(status_code=404, detail="Point financier non trouvé")

        if point.get("signed"):
            raise HTTPException(status_code=400, detail="Ce point est déjà signé")

        await db.financial_points.update_one(
            {"id": point_id},
            {"$set": {
                "signed": True,
                "signed_by": signer_name,
                "signed_at": datetime.now(timezone.utc).isoformat(),
                "consent_text": consent_text,
                "status": "signed"
            }}
        )

        # Auto-archive unpaid DG orders dated within the point's period
        try:
            point_date = point.get("date")
            end_date = point.get("end_date") or point_date
            if point_date:
                arch_result = await db.monsieur_orders.update_many(
                    {
                        "status": "non_regle",
                        "archived_after_point": {"$ne": True},
                        "$expr": {
                            "$and": [
                                {"$gte": [{"$substr": ["$created_at", 0, 10]}, point_date]},
                                {"$lte": [{"$substr": ["$created_at", 0, 10]}, end_date]},
                            ]
                        },
                    },
                    {"$set": {
                        "archived_after_point": True,
                        "archived_point_id": point_id,
                        "archived_at": datetime.now(timezone.utc).isoformat(),
                    }}
                )
                logger.info(f"Sign hook: archived {arch_result.modified_count} unpaid DG orders for point {point_id} ({point_date} → {end_date})")
        except Exception as _e:
            # On laisse passer la signature même si l'archivage échoue (audit dans logs)
            logger.error(f"Auto-archive on sign failed for point {point_id}: {_e}")

        updated = await db.financial_points.find_one({"id": point_id}, {"_id": 0})
        logger.info(f"Financial point {point_id} signed by {signer_name}")
        return {"success": True, "financial_point": updated}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error signing financial point: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.delete("/financial-points/{point_id}")
async def delete_financial_point(point_id: str, is_admin: bool = False):
    """Delete a financial point (only by admin if signed)"""
    try:
        point = await db.financial_points.find_one({"id": point_id})
        if not point:
            raise HTTPException(status_code=404, detail="Point financier non trouvé")

        if point.get("signed") and not is_admin:
            raise HTTPException(status_code=403, detail="Seul l'administrateur peut supprimer un point financier signé")

        await db.financial_points.delete_one({"id": point_id})
        logger.info(f"Financial point {point_id} deleted")
        return {"success": True}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error deleting financial point: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/financial-points/{point_id}/unlock")
async def unlock_financial_point(point_id: str, admin_name: str = Body(..., embed=True)):
    """Admin unlocks a signed financial point for modification"""
    try:
        point = await db.financial_points.find_one({"id": point_id})
        if not point:
            raise HTTPException(status_code=404, detail="Point financier non trouvé")

        if not point.get("signed"):
            raise HTTPException(status_code=400, detail="Ce point n'est pas signé")

        await db.financial_points.update_one(
            {"id": point_id},
            {"$set": {
                "signed": False,
                "signed_by": None,
                "signed_at": None,
                "consent_text": None,
                "status": "admin_validated",
                "unlocked_by": admin_name,
                "unlocked_at": datetime.now(timezone.utc).isoformat()
            }}
        )

        updated = await db.financial_points.find_one({"id": point_id}, {"_id": 0})
        logger.info(f"Financial point {point_id} unlocked by admin {admin_name}")
        return {"success": True, "financial_point": updated}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error unlocking financial point: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/financial-points/{point_id}/pdf")
async def generate_financial_point_pdf(point_id: str):
    """Generate PDF for a signed financial point"""
    try:
        point = await db.financial_points.find_one({"id": point_id}, {"_id": 0})
        if not point:
            raise HTTPException(status_code=404, detail="Point financier non trouvé")

        def fmt_price(val):
            return f"{val:,.0f}".replace(",", " ")

        period_label = ""
        if point.get("period_type") == "weekly":
            try:
                start = datetime.fromisoformat(point["date"]).strftime("%d/%m/%Y")
                end = datetime.fromisoformat(point.get("end_date", point["date"])).strftime("%d/%m/%Y")
                period_label = f"Semaine du {start} au {end}"
            except Exception:
                period_label = f"Semaine du {point['date']}"
        else:
            try:
                d = datetime.fromisoformat(point["date"]).strftime("%d/%m/%Y")
                period_label = f"Journée du {d}"
            except Exception:
                period_label = f"Journée du {point['date']}"

        signed_at_str = ""
        if point.get("signed_at"):
            try:
                sa = datetime.fromisoformat(point["signed_at"].replace("Z", "+00:00"))
                signed_at_str = sa.strftime("%d/%m/%Y à %H:%M")
            except Exception:
                signed_at_str = point["signed_at"]

        validated_at_str = ""
        if point.get("admin_validated_at"):
            try:
                va = datetime.fromisoformat(point["admin_validated_at"].replace("Z", "+00:00"))
                validated_at_str = va.strftime("%d/%m/%Y à %H:%M")
            except Exception:
                validated_at_str = point["admin_validated_at"]

        amounts = [
            ("Espèces", point.get("cash_amount", 0)),
            ("Mobile Money", point.get("mobile_amount", 0)),
            ("Chèque", point.get("cheque_amount", 0)),
            ("Crédit", point.get("wallet_amount", 0)),
        ]

        # Billettage HTML
        billettage_html = ""
        bill_data = point.get("billettage", {})
        if bill_data and any(int(v or 0) > 0 for v in bill_data.values()):
            bill_rows = ""
            for denom in [10000, 5000, 2000, 1000, 500, 200, 100, 50, 25, 10, 5]:
                qty = int(bill_data.get(str(denom), 0))
                if qty > 0:
                    bill_rows += f'<tr><td style="padding:4px 8px;border-bottom:1px solid #e2e8f0;">{fmt_price(denom)} F</td><td style="padding:4px 8px;border-bottom:1px solid #e2e8f0;text-align:center;">{qty}</td><td style="padding:4px 8px;border-bottom:1px solid #e2e8f0;text-align:right;">{fmt_price(qty * denom)} F</td></tr>'
            if bill_rows:
                billettage_html = f'''<div style="margin:15px 0;"><h3 style="font-size:11pt;color:#059669;margin-bottom:8px;">Billettage des Espèces</h3><table style="width:60%;border-collapse:collapse;font-size:10pt;"><thead><tr style="background:#059669;color:white;"><th style="padding:6px 8px;text-align:left;">Coupure</th><th style="padding:6px 8px;text-align:center;">Quantité</th><th style="padding:6px 8px;text-align:right;">Sous-total</th></tr></thead><tbody>{bill_rows}</tbody></table></div>'''

        rows_html = ""
        for label, amt in amounts:
            if amt > 0:
                rows_html += f'<tr><td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;">{label}</td><td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;text-align:right;font-weight:bold;">{fmt_price(amt)} F</td></tr>'

        status_label = "Signé" if point.get("signed") else ("Validé" if point.get("admin_validated") else "En attente")
        status_color = "#059669" if point.get("signed") else ("#2563eb" if point.get("admin_validated") else "#d97706")

        html = f"""<!DOCTYPE html>
<html><head><meta charset="UTF-8">
<style>
  @page {{ size: A4; margin: 20mm; }}
  body {{ font-family: 'Segoe UI', Arial, sans-serif; color: #1e293b; margin: 0; padding: 20px; }}
  .header {{ text-align: center; border-bottom: 3px solid #0891b2; padding-bottom: 15px; margin-bottom: 25px; }}
  .header h1 {{ color: #0891b2; margin: 0; font-size: 22pt; }}
  .header h2 {{ color: #64748b; margin: 5px 0 0; font-size: 12pt; font-weight: normal; }}
  .meta {{ display: flex; justify-content: space-between; margin-bottom: 20px; font-size: 10pt; color: #64748b; }}
  .meta-item {{ text-align: center; }}
  .meta-item strong {{ display: block; color: #1e293b; font-size: 11pt; }}
  .period {{ background: #f0f9ff; border: 1px solid #bae6fd; border-radius: 8px; padding: 12px; text-align: center; font-size: 13pt; font-weight: bold; color: #0369a1; margin-bottom: 20px; }}
  .status {{ display: inline-block; background: {status_color}; color: white; padding: 4px 16px; border-radius: 20px; font-size: 10pt; font-weight: bold; }}
  table {{ width: 100%; border-collapse: collapse; margin: 20px 0; }}
  thead th {{ background: #0891b2; color: white; padding: 10px 12px; text-align: left; font-size: 11pt; }}
  thead th:last-child {{ text-align: right; }}
  .total-row {{ background: #f0fdf4; }}
  .total-row td {{ padding: 12px; font-size: 14pt; font-weight: bold; color: #059669; border-top: 2px solid #059669; }}
  .notes {{ background: #fffbeb; border: 1px solid #fde68a; border-radius: 8px; padding: 12px; margin: 15px 0; font-size: 10pt; }}
  .signatures {{ display: flex; justify-content: space-between; margin-top: 30px; padding-top: 20px; border-top: 1px solid #e2e8f0; }}
  .sig-box {{ text-align: center; width: 45%; }}
  .sig-line {{ border-bottom: 1px solid #94a3b8; height: 40px; margin-bottom: 5px; }}
  .sig-label {{ font-size: 9pt; color: #64748b; }}
  .sig-name {{ font-size: 10pt; font-weight: bold; color: #1e293b; }}
  .consent {{ background: #f0fdf4; border: 1px solid #86efac; border-radius: 8px; padding: 10px; margin: 15px 0; font-size: 9pt; color: #166534; }}
  .footer {{ text-align: center; margin-top: 30px; font-size: 8pt; color: #94a3b8; }}
</style>
</head><body>
<div class="header">
  <h1>ESPACE MAXO</h1>
  <h2>Reversement des Recettes</h2>
</div>

<div style="text-align:center;margin-bottom:15px;">
  <span class="status">{status_label}</span>
</div>

<div class="period">{period_label}</div>

<div style="display:flex;justify-content:center;gap:20px;margin-bottom:15px;">
  <div style="background:{'#eff6ff' if point.get('destination') == 'banque' else '#ecfdf5'};border:1px solid {'#93c5fd' if point.get('destination') == 'banque' else '#6ee7b7'};border-radius:8px;padding:8px 20px;font-size:11pt;font-weight:bold;color:{'#1d4ed8' if point.get('destination') == 'banque' else '#059669'};">
    {"Verse a la banque" if point.get('destination') == 'banque' else "Remis a l'administrateur"}
  </div>
  {"<div style='background:#fff7ed;border:1px solid #fdba74;border-radius:8px;padding:8px 20px;font-size:11pt;color:#c2410c;'>Momo : " + point.get('momo_number', '') + "</div>" if point.get('momo_number') else ""}
</div>

<table>
  <thead><tr><th>Point du reversement</th><th>Montant</th></tr></thead>
  <tbody>
    {rows_html}
    <tr class="total-row">
      <td>TOTAL REVERSEMENT</td>
      <td style="text-align:right;">{fmt_price(point.get('total_amount', 0))} F</td>
    </tr>
  </tbody>
</table>

{billettage_html}

{"<div class='notes'><strong>Notes :</strong> " + point.get('notes', '') + "</div>" if point.get('notes') else ""}

{"<div class='consent'>Consentement : " + (point.get('consent_text') or 'Je certifie l exactitude des montants reverses') + "</div>" if point.get('signed') else ""}

<div class="signatures">
  <div class="sig-box">
    <div class="sig-name">{point.get('signed_by') or point.get('created_by', '-')}</div>
    <div class="sig-line"></div>
    <div class="sig-label">Gerante{f" - Signe le {signed_at_str}" if signed_at_str else ""}</div>
  </div>
  <div class="sig-box">
    <div class="sig-name">{point.get('admin_validated_by', '-')}</div>
    <div class="sig-line"></div>
    <div class="sig-label">Administrateur{f" - Valide le {validated_at_str}" if validated_at_str else ""}</div>
  </div>
</div>

<div class="footer">
  Document genere automatiquement - Espace Maxo - Caisse Pro<br/>
  {datetime.now(timezone.utc).strftime('%d/%m/%Y %H:%M UTC')}
</div>
</body></html>"""

        pdf_buffer = io.BytesIO()
        try:
            from weasyprint import HTML
            HTML(string=html).write_pdf(pdf_buffer)
        except ImportError:
            pdf_buffer.write(html.encode('utf-8'))
            pdf_buffer.seek(0)
            return StreamingResponse(
                pdf_buffer,
                media_type="text/html",
                headers={"Content-Disposition": f'inline; filename="point_financier_{point["date"]}.html"'}
            )

        pdf_buffer.seek(0)
        filename = f"point_financier_{point['date']}.pdf"
        return StreamingResponse(
            pdf_buffer,
            media_type="application/pdf",
            headers={"Content-Disposition": f'inline; filename="{filename}"'}
        )
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error generating financial point PDF: {e}")
        raise HTTPException(status_code=500, detail=str(e))


# ============================================================================
# CONSOLIDATED PDF — All categories for a single day or week
# ============================================================================

CATEGORY_LABELS = {
    "bar": "Bar",
    "menu_combos": "Menu & Combos",
    "jeux": "Jeux",
    "locations": "Locations & Réservations",
    "all": "Reversement Global",
}

CATEGORY_COLORS = {
    "bar": "#ea580c",
    "menu_combos": "#16a34a",
    "jeux": "#2563eb",
    "locations": "#9333ea",
    "all": "#64748b",
}


@router.get("/reversements/combined-pdf")
async def generate_combined_pdf(date: str, period_type: str = "daily", end_date: str = ""):
    """Generate ONE consolidated PDF listing all category-reversements for a given day/week."""
    try:
        # Build query for all category points of this period
        query = {"period_type": period_type, "date": date}
        if period_type == "weekly" and end_date:
            query["end_date"] = end_date
        points = await db.financial_points.find(query, {"_id": 0}).to_list(20)
        if not points:
            raise HTTPException(status_code=404, detail="Aucun reversement pour cette période")

        # Sort by category in our canonical order
        order = ["bar", "menu_combos", "jeux", "locations", "all"]
        points.sort(key=lambda p: order.index(p.get("category", "all")) if p.get("category", "all") in order else 99)

        def fmt(v):
            return f"{(v or 0):,.0f}".replace(",", " ")

        # Period label
        try:
            if period_type == "weekly" and end_date:
                start = datetime.fromisoformat(date).strftime("%d/%m/%Y")
                end = datetime.fromisoformat(end_date).strftime("%d/%m/%Y")
                period_label = f"Semaine du {start} au {end}"
            else:
                d = datetime.fromisoformat(date).strftime("%d/%m/%Y")
                period_label = f"Journée du {d}"
        except Exception:
            period_label = date

        grand_total = sum(p.get("total_amount", 0) for p in points)
        grand_cash = sum(p.get("cash_amount", 0) for p in points)
        grand_mobile = sum(p.get("mobile_amount", 0) for p in points)
        grand_cheque = sum(p.get("cheque_amount", 0) for p in points)
        grand_wallet = sum(p.get("wallet_amount", 0) for p in points)

        # Build sections per category
        sections_html = ""
        for p in points:
            cat = p.get("category", "all")
            label = CATEGORY_LABELS.get(cat, cat)
            color = CATEGORY_COLORS.get(cat, "#64748b")
            status_label = "Validé" if p.get("admin_validated") else ("Signé" if p.get("signed") else "En attente")

            rows = ""
            for lbl, key in [("Espèces", "cash_amount"), ("Mobile Money", "mobile_amount"),
                             ("Chèque", "cheque_amount"), ("Crédit", "wallet_amount")]:
                v = p.get(key, 0) or 0
                if v > 0:
                    rows += f'<tr><td style="padding:6px 10px;border-bottom:1px solid #e2e8f0;">{lbl}</td><td style="padding:6px 10px;border-bottom:1px solid #e2e8f0;text-align:right;font-weight:bold;">{fmt(v)} F</td></tr>'

            sections_html += f"""
<div style="margin-bottom:18px;border:1px solid {color}30;border-radius:8px;overflow:hidden;">
  <div style="background:{color};color:white;padding:8px 14px;display:flex;justify-content:space-between;align-items:center;">
    <strong style="font-size:13pt;">{label}</strong>
    <span style="background:rgba(255,255,255,0.25);padding:3px 10px;border-radius:12px;font-size:9pt;">{status_label}</span>
  </div>
  <div style="padding:10px 14px;background:#fff;">
    <table style="width:100%;border-collapse:collapse;font-size:10pt;">
      <tbody>{rows or '<tr><td colspan="2" style="text-align:center;color:#94a3b8;padding:10px;">Aucun montant saisi</td></tr>'}</tbody>
      <tfoot>
        <tr style="background:#f8fafc;"><td style="padding:8px 10px;border-top:2px solid {color};font-weight:bold;">Sous-total</td><td style="padding:8px 10px;border-top:2px solid {color};text-align:right;font-weight:bold;color:{color};">{fmt(p.get('total_amount', 0))} F</td></tr>
      </tfoot>
    </table>
    {f'<div style="margin-top:6px;padding:6px 8px;background:#fef3c7;border-radius:4px;font-size:9pt;color:#92400e;"><em>Note : {p.get("notes")}</em></div>' if p.get('notes') else ''}
    <div style="margin-top:6px;font-size:8pt;color:#64748b;display:flex;justify-content:space-between;">
      <span>Créé par <strong>{p.get('created_by') or '-'}</strong></span>
      {f'<span>Signé par <strong>{p.get("signed_by")}</strong></span>' if p.get('signed_by') else ''}
      {f'<span>Validé par <strong>{p.get("admin_validated_by")}</strong></span>' if p.get('admin_validated_by') else ''}
    </div>
  </div>
</div>
"""

        html = f"""<!DOCTYPE html>
<html><head><meta charset="UTF-8">
<style>
  @page {{ size: A4; margin: 15mm; }}
  body {{ font-family: 'Segoe UI', Arial, sans-serif; color: #1e293b; margin: 0; padding: 10px; }}
  .header {{ text-align: center; border-bottom: 3px solid #0891b2; padding-bottom: 12px; margin-bottom: 18px; }}
  .header h1 {{ color: #0891b2; margin: 0; font-size: 20pt; }}
  .header h2 {{ color: #64748b; margin: 4px 0 0; font-size: 11pt; font-weight: normal; }}
  .period {{ background: #f0f9ff; border: 1px solid #bae6fd; border-radius: 8px; padding: 10px; text-align: center; font-size: 12pt; font-weight: bold; color: #0369a1; margin-bottom: 15px; }}
  .summary {{ background: linear-gradient(135deg,#ecfdf5,#d1fae5); border:2px solid #059669; border-radius: 10px; padding: 14px; margin-bottom: 20px; }}
  .summary h3 {{ margin: 0 0 8px; color: #065f46; font-size: 12pt; }}
  .summary table {{ width:100%; border-collapse:collapse; font-size:10pt; }}
  .summary td {{ padding: 4px 8px; }}
  .summary .label {{ color:#065f46; }}
  .summary .value {{ text-align:right; font-weight:bold; color:#047857; }}
  .grand-total {{ font-size:14pt !important; padding-top:8px !important; border-top:2px solid #059669; }}
  .footer {{ text-align: center; margin-top: 25px; font-size: 8pt; color: #94a3b8; border-top: 1px solid #e2e8f0; padding-top:8px; }}
</style></head><body>
<div class="header">
  <h1>ESPACE MAXO</h1>
  <h2>Reversements consolidés — {period_label}</h2>
</div>

<div class="period">{period_label} · {len(points)} catégorie(s)</div>

<div class="summary">
  <h3>RÉCAPITULATIF GÉNÉRAL</h3>
  <table>
    <tr><td class="label">Total Espèces</td><td class="value">{fmt(grand_cash)} F</td></tr>
    <tr><td class="label">Total Mobile Money</td><td class="value">{fmt(grand_mobile)} F</td></tr>
    <tr><td class="label">Total Chèque</td><td class="value">{fmt(grand_cheque)} F</td></tr>
    <tr><td class="label">Total Crédit</td><td class="value">{fmt(grand_wallet)} F</td></tr>
    <tr><td class="label grand-total">TOTAL GÉNÉRAL</td><td class="value grand-total">{fmt(grand_total)} F</td></tr>
  </table>
</div>

<h3 style="color:#0891b2;border-bottom:1px solid #cbd5e1;padding-bottom:4px;">Détail par catégorie</h3>
{sections_html}

<div class="footer">
  Document généré automatiquement · Espace Maxo - Caisse Pro<br/>
  {datetime.now(timezone.utc).strftime('%d/%m/%Y %H:%M UTC')}
</div>
</body></html>"""

        pdf_buffer = io.BytesIO()
        try:
            from weasyprint import HTML
            HTML(string=html).write_pdf(pdf_buffer)
        except ImportError:
            pdf_buffer.write(html.encode('utf-8'))
            pdf_buffer.seek(0)
            return StreamingResponse(
                pdf_buffer, media_type="text/html",
                headers={"Content-Disposition": f'inline; filename="reversements_{date}.html"'}
            )

        pdf_buffer.seek(0)
        return StreamingResponse(
            pdf_buffer, media_type="application/pdf",
            headers={"Content-Disposition": f'inline; filename="reversements_{date}.pdf"'}
        )
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error generating combined PDF: {e}")
        raise HTTPException(status_code=500, detail=str(e))


# ============================================================================
# POINT VALIDATIONS — Responsable Op. & Log must validate "Faire le point" before Reversement
# ============================================================================

class PointValidationCreate(BaseModel):
    date: str
    end_date: str = ""
    period_type: str = "daily"  # daily | weekly | monthly
    validated_by: str = ""


@router.get("/point-validations")
async def get_point_validation(date: str, period_type: str = "daily", end_date: str = ""):
    """Return validation record for the given period if it exists. Used by the UI to
    block "Reversement" until the manager has validated the "Faire le point" view."""
    try:
        query = {"date": date, "period_type": period_type}
        if period_type == "weekly" and end_date:
            query["end_date"] = end_date
        validation = await db.point_validations.find_one(query, {"_id": 0})
        return {"validated": bool(validation), "validation": validation}
    except Exception as e:
        logger.error(f"Error fetching point validation: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/point-validations")
async def create_point_validation(data: PointValidationCreate):
    """Mark the "Faire le point" as validated for the given period.
    PRECONDITION: all invoices in the period must have validation_status == 'validated'
    (no pending sales). Otherwise this returns 400 with the pending count.
    """
    try:
        # Build date filter for the period
        end_str = data.end_date if (data.period_type == "weekly" and data.end_date) else data.date
        start_filter = data.date
        end_filter = end_str + "T23:59:59"

        # Check : zero pending invoices in the period
        pending = await db.invoices.count_documents({
            "validation_status": {"$in": ["pending", None]},
            "created_at": {"$gte": start_filter, "$lte": end_filter + "Z"},
        })
        if pending > 0:
            raise HTTPException(
                status_code=400,
                detail=f"Impossible de valider : {pending} facture(s) en attente. Validez d'abord le détail des ventes."
            )

        # Upsert validation record
        query = {"date": data.date, "period_type": data.period_type}
        if data.period_type == "weekly" and data.end_date:
            query["end_date"] = data.end_date

        existing = await db.point_validations.find_one(query)
        if existing:
            return {"success": True, "validation": {**existing, "_id": None, "already": True}}

        doc = {
            "id": str(uuid.uuid4()),
            "date": data.date,
            "end_date": data.end_date,
            "period_type": data.period_type,
            "validated_by": data.validated_by,
            "validated_at": datetime.now(timezone.utc).isoformat(),
        }
        await db.point_validations.insert_one(doc)
        doc.pop("_id", None)
        logger.info(f"Point validated for {data.date} ({data.period_type}) by {data.validated_by}")
        return {"success": True, "validation": doc}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error creating point validation: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.delete("/point-validations")
async def delete_point_validation(date: str, period_type: str = "daily", end_date: str = ""):
    """Admin only — invalidate a previous validation (e.g., to re-edit the point)."""
    try:
        query = {"date": date, "period_type": period_type}
        if period_type == "weekly" and end_date:
            query["end_date"] = end_date
        result = await db.point_validations.delete_one(query)
        return {"success": True, "deleted": result.deleted_count}
    except Exception as e:
        logger.error(f"Error deleting point validation: {e}")
        raise HTTPException(status_code=500, detail=str(e))


# ============================================================================
# REVERSEMENT AUTO-FILL — calcul automatique par catégorie & moyen de paiement
# ============================================================================

def _norm_payment_method(method: str) -> str:
    """Normalize payment_method values to the 4 financial-point buckets."""
    if not method:
        return "cash"
    m = method.lower().replace(" ", "_").replace("-", "_")
    if m in ("cash", "especes", "espece", "espèces", "espèce", "liquide"):
        return "cash"
    if m in ("mobile", "mobile_money", "mtn", "orange", "momo", "om", "moov"):
        return "mobile"
    if m in ("cheque", "chèque", "check", "card", "carte", "carte_bancaire", "cb", "visa", "mastercard"):
        # Carte bancaire = paiement électronique, classé avec chèque (non-espèces, non-mobile)
        return "cheque"
    if m in ("wallet", "credit", "crédit", "compte_courant", "virement"):
        return "wallet"
    if m in ("bons_employe", "bonemploye", "bon_employe", "bons_resp_op", "personnel_bon"):
        # 🆕 Bons personnel (crédit non-encaissé) — bucket séparé pour l'info du point journalier.
        return "bons_employe"
    return "cash"  # default safe fallback


async def _benin_settlements_for_period(start: str, end: str):
    rows = await db.partner_settlements.find(
        {"partner": "benin_restoo", "date": {"$gte": start[:10], "$lte": end[:10]}}, {"_id": 0}
    ).to_list(500)
    return {"total": sum(float(r.get("amount") or 0) for r in rows), "count": len(rows), "items": rows}


@router.get("/reversements/auto-fill")
async def reversement_auto_fill(date: str, period_type: str = "daily", end_date: str = ""):
    """Compute the expected reversement per category × payment method for the period.

    Returns a payload usable by the frontend to pre-fill the reversement form
    while still allowing the Responsable Op. & Log to edit each value.
    """
    try:
        # Period bounds
        start = date
        end = end_date if (period_type == "weekly" and end_date) else date
        end_filter = end + "T23:59:59"

        # Collect all non-cancelled invoices in the period.
        # NB : on inclut désormais aussi les factures `pending` car l'émission du bon
        # client génère désormais directement des factures validées. Les anciennes
        # factures `pending` antérieures au déploiement doivent quand même être
        # comptées dans la ventilation auto pour rester cohérentes.
        invoices = await db.invoices.find({
            "validation_status": {"$ne": "cancelled"},
            "created_at": {"$gte": start, "$lte": end_filter + "Z"},
        }, {"_id": 0}).to_list(5000)

        def _empty_bucket():
            return {"cash": 0, "mobile": 0, "cheque": 0, "wallet": 0, "total": 0}

        result = {
            "bar": _empty_bucket(),
            "menu_combos": _empty_bucket(),
            "jeux": _empty_bucket(),
            "locations": _empty_bucket(),
        }
        # 🆕 Suivi séparé des bons personnel (NON-ENCAISSÉ) — n'entre pas dans les 4 buckets
        # d'encaissement mais est affiché à titre indicatif dans le point journalier.
        bons_employe = {"total": 0, "by_category": {"bar": 0, "menu_combos": 0, "jeux": 0, "locations": 0}, "count": 0, "items": []}
        # 🆕 Benin Restoo : factures partenaire à CRÉDIT — chiffre d'affaires, mais NON-ENCAISSÉ ce jour
        benin_restoo = {"total": 0, "by_category": {"bar": 0, "menu_combos": 0, "jeux": 0, "locations": 0}, "count": 0, "items": []}

        for inv in invoices:
            # 🆕 Bons personnel : NON-ENCAISSÉ → ne pas cumuler dans cash/mobile/cheque/wallet
            if inv.get("is_personnel_bon") or inv.get("non_encaisse") or (inv.get("payment_method") or "").lower() in ("bons_employe", "bon_employe", "personnel_bon"):
                tbd = inv.get("totals_by_department") or {}
                cat_totals = {
                    "bar": tbd.get("bar", 0),
                    "menu_combos": tbd.get("salle_jardin", 0) + tbd.get("jardin", 0) + tbd.get("accompagnements", 0),
                    "jeux": tbd.get("jeux", 0),
                    "locations": tbd.get("location", 0) + tbd.get("autres", 0),
                }
                inv_total = float(inv.get("total") or 0)
                bons_employe["total"] += inv_total
                for cat, amt in cat_totals.items():
                    if amt > 0:
                        bons_employe["by_category"][cat] += amt
                bons_employe["count"] += 1
                bons_employe["items"].append({
                    "id": inv.get("id"),
                    "invoice_number": inv.get("invoice_number") or inv.get("id", "")[:8],
                    "bon_number": inv.get("bon_number") or "",
                    "customer_name": inv.get("customer_name") or "",
                    "total": inv_total,
                    "created_at": (inv.get("created_at") or "")[:19],
                })
                continue

            if (inv.get("partner_account") or "") == "benin_restoo":
                tbd = inv.get("totals_by_department") or {}
                inv_total = float(inv.get("total") or 0)
                benin_restoo["total"] += inv_total
                for cat, amt in {
                    "bar": tbd.get("bar", 0),
                    "menu_combos": tbd.get("salle_jardin", 0) + tbd.get("jardin", 0) + tbd.get("accompagnements", 0),
                    "jeux": tbd.get("jeux", 0),
                    "locations": tbd.get("location", 0) + tbd.get("autres", 0),
                }.items():
                    if amt > 0:
                        benin_restoo["by_category"][cat] += amt
                benin_restoo["count"] += 1
                benin_restoo["items"].append({
                    "id": inv.get("id"),
                    "invoice_number": inv.get("invoice_number") or inv.get("id", "")[:8],
                    "total": inv_total,
                    "created_at": (inv.get("created_at") or "")[:19],
                    "validation_status": inv.get("validation_status"),
                })
                continue

            pm = _norm_payment_method(inv.get("payment_method"))
            tbd = inv.get("totals_by_department") or {}
            if not tbd:
                # fallback : reconstruct from items
                tbd = {}
                for it in (inv.get("items") or []):
                    dep = (it.get("department") or "autres")
                    amt = (it.get("price", 0) or 0) * (it.get("quantity", 1) or 0)
                    tbd[dep] = tbd.get(dep, 0) + amt

            # Cartographie : totals_by_department → 4 buckets métier
            # - autres : on l'inclut dans "locations" pour ne PAS perdre l'argent
            #   (utilisateur a choisi 4 catégories, autres reste minoritaire et logique
            #   à mettre avec les ventes diverses/location)
            cat_totals = {
                "bar": tbd.get("bar", 0),
                "menu_combos": tbd.get("salle_jardin", 0) + tbd.get("jardin", 0) + tbd.get("accompagnements", 0),
                "jeux": tbd.get("jeux", 0),
                "locations": tbd.get("location", 0) + tbd.get("autres", 0),
            }
            for cat, amt in cat_totals.items():
                if amt > 0:
                    result[cat][pm] += amt
                    result[cat]["total"] += amt

        # Locations & Réservations : on prend les réservations payées (settled_at) OU
        # les réservations de la période non annulées (rental_amount perçu).
        loc_query = {
            "status": {"$nin": ["cancelled", "annule", "annulee"]},
            "$or": [
                {"reservation_date": {"$gte": start, "$lte": end}},
                {"settled_at": {"$gte": start, "$lte": end_filter + "Z"}},
            ],
        }
        locations = await db.location_reservations.find(loc_query, {"_id": 0}).to_list(2000)
        seen = set()
        for loc in locations:
            lid = loc.get("id")
            if lid in seen:
                continue
            seen.add(lid)
            # Reversement = ce qui a été RÉELLEMENT encaissé (avances), pas le total contractuel.
            amt = float(loc.get("deposit_paid", 0) or 0)
            if amt <= 0:
                continue
            pm = _norm_payment_method(loc.get("payment_method"))
            result["locations"][pm] += amt
            result["locations"]["total"] += amt

        # 🆕 Détection : bons créés dans la période mais NON encore transformés en factures validées
        # (bons "pending" au moment du reversement) → à signaler comme écart potentiel
        pending_bons = []
        for inv in invoices:
            status = inv.get("validation_status") or ""
            if status == "pending":
                total = float(inv.get("total_amount") or inv.get("total") or 0)
                pending_bons.append({
                    "id": inv.get("id"),
                    "invoice_number": inv.get("invoice_number") or inv.get("id", "")[:8],
                    "created_at": inv.get("created_at", "")[:19],
                    "created_by": inv.get("created_by") or "—",
                    "customer_name": inv.get("customer_name") or "—",
                    "total": total,
                })
        pending_bons_total = sum(b["total"] for b in pending_bons)

        return {
            "date": date,
            "end_date": end_date,
            "period_type": period_type,
            "categories": result,
            "bons_employe": bons_employe,             # 🆕 bloc info NON-ENCAISSÉ
            "benin_restoo": benin_restoo,             # 🆕 factures partenaire à crédit (CA non encaissé)
            "benin_restoo_settlements": await _benin_settlements_for_period(start, end),
            "pending_bons": pending_bons,             # 🆕 liste détaillée
            "pending_bons_count": len(pending_bons),  # 🆕 compteur
            "pending_bons_total": pending_bons_total, # 🆕 montant total non transformé
        }
    except Exception as e:
        logger.error(f"Error computing reversement auto-fill: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/reversements/momo-daily")
async def get_momo_daily_recap(
    start_date: str,
    end_date: str = "",
):
    """Récapitulatif des Momo envoyés jour par jour sur une période.

    Renvoie pour chaque date du range : la liste des reversements avec montant
    Momo (mobile_amount), numéro Momo, destination, signataire, et le total
    cumulé Momo de la journée.

    Si end_date est omis, on prend uniquement start_date.
    """
    if not end_date:
        end_date = start_date

    cursor = db.financial_points.find(
        {"date": {"$gte": start_date, "$lte": end_date}},
        {"_id": 0},
    ).sort("date", 1)
    points = await cursor.to_list(1000)

    # Groupement par date
    by_date: dict[str, dict] = {}
    grand_total = 0.0
    for p in points:
        mobile = float(p.get("mobile_amount", 0) or 0)
        if mobile <= 0 and not (p.get("momo_number") or "").strip():
            # Ignore les points sans Momo (ni montant ni numéro renseigné)
            continue
        d = p.get("date", "—")
        if d not in by_date:
            by_date[d] = {"date": d, "items": [], "total_mobile": 0.0, "count": 0}
        by_date[d]["items"].append({
            "id": p.get("id"),
            "category": p.get("category", "all"),
            "mobile_amount": mobile,
            "momo_number": p.get("momo_number", "") or "",
            "destination": p.get("destination", "") or "",
            "signed_by": p.get("signed_by", "") or p.get("created_by", "") or "",
            "signed_at": p.get("signed_at") or p.get("created_at") or "",
            "validated_by": p.get("validated_by", "") or "",
            "validated_at": p.get("validated_at") or "",
            "status": p.get("status", "") or "",
            "notes": p.get("notes", "") or "",
        })
        by_date[d]["total_mobile"] += mobile
        by_date[d]["count"] += 1
        grand_total += mobile

    days = sorted(by_date.values(), key=lambda x: x["date"], reverse=True)
    return {
        "start_date": start_date,
        "end_date": end_date,
        "grand_total_mobile": grand_total,
        "days_count": len(days),
        "days": days,
    }
