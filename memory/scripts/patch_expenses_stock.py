import textwrap
p = "/app/backend/routers/expenses.py"
s = open(p, encoding="utf-8").read()
lines = s.split("\n")

start = next(i for i, l in enumerate(lines) if l.strip() == "# Idempotency guard: skip if this expense was already synced (e.g. on hot-reload replay)") - 1
assert lines[start].strip() == "try:", lines[start]
end = next(i for i, l in enumerate(lines) if 'logger.error(f"Error syncing expense to stock: {stock_err}")' in l)
block = lines[start:end + 1]
body = textwrap.dedent("\n".join(block))
body = body.replace(
    "        def _item_to_stock(it):\n            v = it.get(\"passer_en_stock\")\n            return bool(global_to_stock) if v is None else bool(v)",
    "        def _item_to_stock(it):\n            if force_all:\n                return True\n            v = it.get(\"passer_en_stock\")\n            return bool(global_to_stock) if v is None else bool(v)",
)
assert "if force_all:" in body
body = body.replace('    logger.error(f"Error syncing expense to stock: {stock_err}")', '    logger.error(f"Error syncing expense to stock: {stock_err}")\nreturn stock_synced_total')
body = body.replace('            logger.info(f"Expense {expense_id} synced to stock: {stock_synced} products matched")', '            logger.info(f"Expense {expense_id} synced to stock: {stock_synced} products matched")\n            stock_synced_total = stock_synced')
assert "stock_synced_total = stock_synced" in body and "return stock_synced_total" in body

func = '''

async def sync_expense_to_stock(expense_id: str, force_all: bool = True) -> int:
    """Entrée en stock immédiate d'un achat (idempotent). force_all=True : tous les
    items de marchandises entrent en stock, sans tenir compte du toggle « passer en stock »."""
    stock_synced_total = 0
''' + textwrap.indent(body, "    ") + "\n"

call = lines[start - 1]
lines[start:end + 1] = ["            await sync_expense_to_stock(expense_id)"]
s = "\n".join(lines)

# insert function before "@router.put" of update_expense (first occurrence of 'async def update_expense')
anchor = s.index("@router.put(\"/expenses/{expense_id}\")")
s = s[:anchor] + func.lstrip("\n") + "\n\n" + s[anchor:]

# approval → immediate stock
old = '''        is_paiement = (update_data.get("expense_type") or expense.get("expense_type")) == "paiement"
        if update.status == "completed" and not was_completed_before and not is_paiement:'''
new = '''        is_paiement = (update_data.get("expense_type") or expense.get("expense_type")) == "paiement"
        # Entrée en stock immédiate dès la validation admin (toutes marchandises).
        if update.status == "approved" and expense.get("status") != "approved" and not is_paiement:
            try:
                await sync_expense_to_stock(expense_id)
            except Exception as _se:
                logger.error(f"Immediate stock sync on approval failed for {expense_id}: {_se}")
        if update.status == "completed" and not was_completed_before and not is_paiement:'''
assert old in s
s = s.replace(old, new, 1)

# admin direct creation → immediate stock
old = '''        await db.expenses.insert_one(expense_doc)
        expense_doc.pop("_id", None)

        # Audit trail (visible by admin only)'''
new = '''        await db.expenses.insert_one(expense_doc)
        expense_doc.pop("_id", None)

        if is_admin_direct and expense_doc.get("expense_type") != "paiement":
            try:
                await sync_expense_to_stock(expense_doc["id"])
            except Exception as _se:
                logger.error(f"Immediate stock sync on admin-direct creation failed: {_se}")

        # Audit trail (visible by admin only)'''
assert old in s
s = s.replace(old, new, 1)
open(p, "w", encoding="utf-8").write(s)
print("patched")
