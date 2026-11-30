p = "/app/frontend/src/pages/caisse/components/modals/ExpenseModal.jsx"
s = open(p, encoding="utf-8").read()
lines = s.split("\n")
assert lines[221].strip().startswith("{editingExpense ? (") and lines[327].strip() == "</>" and lines[328].strip() == ") : ("
head = "\n".join(lines[:198])
edit_block = "\n".join(lines[221:328])
new_tail = open("/app/memory/scripts/expense_modal_tail.jsx.txt", encoding="utf-8").read()
out = head + "\n" + new_tail.replace("__EDIT_BLOCK__", edit_block)
out = out.replace(
    'import { ShoppingCart, Plus, Trash2, Wallet, X, Camera, Loader2, Sparkles } from "lucide-react";',
    'import {\n  ShoppingCart, Plus, Trash2, Wallet, X, Camera, Loader2, Sparkles, CreditCard, CookingPot, Martini, Armchair,\n  Gamepad2, Trees, ClipboardList, Package, PackagePlus, Layers, MapPin, ListChecks, Boxes, History, Truck, Edit3, CheckCircle2,\n} from "lucide-react";\nimport { MenuTile } from "../../../../components/admin/MenuTile";',
)
open(p, "w", encoding="utf-8").write(out)
print("ok", out.count("\n"))
