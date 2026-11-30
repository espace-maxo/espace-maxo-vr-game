import React from "react";
import axios from "axios";
import { toast } from "sonner";
import { format } from "date-fns";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  ShoppingCart, Plus, Trash2, Wallet, X, Camera, Loader2, Sparkles, CreditCard, CookingPot, Martini, Armchair,
  Gamepad2, Trees, ClipboardList, Package, PackagePlus, Layers, MapPin, ListChecks, Boxes, History, Truck, Edit3, CheckCircle2,
} from "lucide-react";
import { MenuTile } from "../../../../components/admin/MenuTile";
import InlinePriceHint from "../InlinePriceHint";
import ConditioningSuggester from "../ConditioningSuggester";

const API = `${process.env.REACT_APP_BACKEND_URL}/api`;

// 🆕 Fév 2026 — Scan de facture par IA (Gemini 3.1 Pro).
// Redimensionne l'image ≤ 1600 px et encode en base64 avant envoi au backend.
async function fileToScaledBase64(file, maxDim = 1600, quality = 0.85) {
  return await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL("image/jpeg", quality);
        resolve(dataUrl.split(",")[1]); // base64 pur (sans "data:image/...")
      };
      img.onerror = reject;
      img.src = ev.target.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

const InvoiceScanner = ({ onScanned, disabled }) => {
  const [loading, setLoading] = React.useState(false);
  const fileRef = React.useRef(null);

  const handleFile = async (file) => {
    if (!file) return;
    if (!/^image\//.test(file.type)) {
      toast.error("Merci de choisir une image (JPEG, PNG, WebP).");
      return;
    }
    setLoading(true);
    const toastId = toast.loading("Analyse de la facture par l'IA…");
    try {
      const image_base64 = await fileToScaledBase64(file);
      const res = await axios.post(
        `${API}/receipt-scan/extract`,
        {
          image_base64,
          mime_type: "image/jpeg",
          auto_create_expense: false,
          receipt_type: "auto",
        },
        { timeout: 60000 }
      );
      const extracted = res?.data?.extracted;
      if (!extracted || !Array.isArray(extracted.items) || extracted.items.length === 0) {
        toast.error("Aucun article détecté sur la facture.", { id: toastId });
        return;
      }
      onScanned(extracted);
      toast.success(
        `Facture lue — ${extracted.items.length} article${extracted.items.length > 1 ? "s" : ""} extrait${extracted.items.length > 1 ? "s" : ""}${extracted.confidence ? ` (fiabilité : ${extracted.confidence})` : ""}`,
        { id: toastId }
      );
    } catch (e) {
      const msg = e?.response?.data?.detail || e?.message || "Erreur lors du scan";
      toast.error(String(msg), { id: toastId });
    } finally {
      setLoading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  return (
    <div className="bg-gradient-to-br from-cyan-900/30 to-blue-900/20 border border-cyan-500/40 rounded-lg p-3">
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-lg bg-cyan-500/20 border border-cyan-500/40 flex items-center justify-center flex-shrink-0">
          <Sparkles className="w-5 h-5 text-cyan-300" strokeWidth={2.4} />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold text-cyan-200 flex items-center gap-1.5">
            Scanner une facture (IA)
            <span className="text-[9.5px] bg-cyan-500/30 text-cyan-100 px-1.5 py-0.5 rounded-full uppercase tracking-wide font-bold">Gemini</span>
          </p>
          <p className="text-[11px] text-cyan-100/70 mt-0.5">
            Prenez ou choisissez une photo — l&apos;IA remplit automatiquement le fournisseur et les articles. Vous relisez et validez.
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => handleFile(e.target.files?.[0])}
              data-testid="scan-invoice-camera-input"
            />
            <input
              type="file"
              accept="image/*"
              className="hidden"
              id="scan-invoice-gallery"
              onChange={(e) => handleFile(e.target.files?.[0])}
              data-testid="scan-invoice-gallery-input"
            />
            <Button
              type="button"
              size="sm"
              onClick={() => fileRef.current?.click()}
              disabled={disabled || loading}
              className="bg-cyan-600 hover:bg-cyan-700 text-white h-8 text-xs font-bold"
              data-testid="scan-invoice-camera-btn"
            >
              {loading ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : <Camera className="w-4 h-4 mr-1" strokeWidth={2.4} />}
              {loading ? "Analyse en cours…" : "Prendre / choisir une photo"}
            </Button>
            <label
              htmlFor="scan-invoice-gallery"
              className={`inline-flex items-center gap-1 h-8 px-3 rounded-md border text-xs font-semibold cursor-pointer ${loading || disabled ? "opacity-50 pointer-events-none" : ""} border-cyan-500/40 text-cyan-200 hover:bg-cyan-500/10`}
              data-testid="scan-invoice-gallery-btn"
            >
              Galerie
            </label>
          </div>
        </div>
      </div>
    </div>
  );
};

// Defined at module scope (NOT inside ExpenseModal) so React keeps the same
// component identity across renders — otherwise inputs remount and lose focus.
const Section = ({ icon, hex, title, hint, children, testid }) => (
  <section className="xm-sec" data-testid={testid}>
    <div className="flex items-center gap-3 mb-3">
      <MenuTile icon={icon} hex={hex} size="md" />
      <div className="min-w-0 leading-tight">
        <p className="text-white font-bold text-[15px] tracking-tight">{title}</p>
        {hint && <p className="text-slate-500 text-[11.5px]">{hint}</p>}
      </div>
    </div>
    {children}
  </section>
);

const ExpenseModal = ({
  open,
  onOpenChange,
  // Data
  editingExpense,
  expenseForm,
  setExpenseForm,
  commonItems,
  setCommonItems,
  commonNewItem,
  setCommonNewItem,
  availableAccounts,
  expenseSubmitLoading,
  // Constants
  EXPENSE_TYPES,
  DESTINATIONS,
  PREDEFINED_PAYMENTS,
  PAYMENT_GROUPS,
  // Helpers
  formatPrice,
  getCommonTotal,
  addCommonItem,
  removeCommonItem,
  createExpense,
  updateExpense,
  onClose,
  isAdmin = false,
}) => {
  const handleOpenChange = (isOpen) => {
    if (!isOpen && commonItems.length > 0 && !editingExpense) {
      if (!window.confirm("Articles non enregistrés. Fermer quand même ?")) return;
    }
    if (!isOpen) {
      onOpenChange(false);
      onClose();
      setCommonItems([]);
      setCommonNewItem({ category: "cuisine", description: "", quantity: 0, unit_price: 0 });
      setExpenseForm({
        category: "cuisine",
        description: "",
        quantity: 1,
        unit_price: 0,
        amount: 0,
        supplier: "",
        planned_date: format(new Date(), "yyyy-MM-dd"),
        receipt_image: null,
      });
    }
  };


  const typeIcon = { achat: ShoppingCart, paiement: CreditCard };
  const destIcon = { cuisine: CookingPot, bar: Martini, salle: Armchair, jeux_vr: Gamepad2, jardin: Trees, administratif: ClipboardList };
  const catMeta = {
    cuisine: { label: "Cuisine", icon: CookingPot, hex: "#f59e0b" },
    bar: { label: "Bar", icon: Martini, hex: "#ec4899" },
    autres: { label: "Autres", icon: Package, hex: "#64748b" },
    paiement: { label: "Paiement", icon: CreditCard, hex: "#f43f5e" },
  };
  const isPaiement = expenseForm.expense_type === "paiement";
  const total = getCommonTotal();


  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        className="xm bg-slate-950 border-slate-800 text-white p-0 gap-0 overflow-hidden w-full max-w-full h-[100dvh] max-h-[100dvh] rounded-none sm:h-auto sm:max-h-[92vh] sm:max-w-2xl sm:rounded-2xl flex flex-col"
        data-testid="expense-modal"
      >
        <style>{`
          .xm, .xm * { font-family: 'Space Grotesk', 'Outfit', system-ui, sans-serif; }
          .xm-sec { background: rgba(15,23,42,0.75); border: 1px solid rgba(51,65,85,0.6); border-radius: 18px; padding: 14px; }
          .xm-input { width:100%; height:52px; border-radius:14px; background: rgb(15,23,42); border:1px solid rgb(51,65,85); color:#fff; padding:0 14px; font-size:16px; outline:none; transition: border-color 140ms ease, box-shadow 140ms ease; }
          .xm-input:focus { border-color:#a855f7; box-shadow: 0 0 0 3px rgba(168,85,247,0.18); }
          .xm-input::placeholder { color: rgb(100,116,139); }
          .xm-label { display:block; color: rgb(148,163,184); font-size:11px; font-weight:700; text-transform:uppercase; letter-spacing:0.12em; margin-bottom:6px; }
          .xm-choice { display:flex; flex-direction:column; align-items:flex-start; gap:8px; padding:12px; border-radius:16px; background: rgb(15,23,42); border:1px solid rgb(51,65,85); text-align:left; color: rgb(203,213,225); transition: border-color 140ms ease, background-color 140ms ease, transform 100ms ease; }
          .xm-choice:active { transform: scale(0.97); }
          .xm-choice[data-active="true"] { border-color: var(--hx); background: color-mix(in srgb, var(--hx) 12%, rgb(15,23,42)); color:#fff; }
          .xm-chip { display:flex; align-items:center; gap:8px; height:48px; padding:0 12px; border-radius:14px; background: rgb(15,23,42); border:1px solid rgb(51,65,85); color: rgb(203,213,225); font-weight:700; font-size:14px; transition: border-color 140ms ease, background-color 140ms ease, transform 100ms ease; }
          .xm-chip:active { transform: scale(0.97); }
          .xm-chip[data-active="true"] { border-color: var(--hx); background: color-mix(in srgb, var(--hx) 14%, rgb(15,23,42)); color:#fff; }
          .xm-scroll { scrollbar-width: thin; scrollbar-color: rgba(71,85,105,0.5) transparent; }
          @media (min-width: 640px) { .xm-input { height:44px; font-size:14px; } .xm-chip { height:40px; font-size:13px; } }
        `}</style>

        <DialogHeader className="px-4 sm:px-6 pt-4 pb-3 border-b border-slate-800/80 flex-shrink-0 text-left space-y-0">
          <div className="flex items-center gap-3">
            <MenuTile icon={editingExpense ? Edit3 : ShoppingCart} hex="#a855f7" size="lg" active />
            <div className="min-w-0 flex-1">
              <DialogTitle className="text-white text-xl sm:text-2xl font-black tracking-tight leading-tight">
                {editingExpense ? "Modifier la demande" : isAdmin ? "Achat direct" : "Nouveaux achats"}
              </DialogTitle>
              <DialogDescription className="text-slate-400 text-[12px] sm:text-xs leading-snug mt-0.5">
                {isAdmin && !editingExpense
                  ? "Validé, réglé et passé en stock immédiatement."
                  : "Plusieurs articles possibles — fournisseur, date et reçu communs."}
              </DialogDescription>
            </div>
            {commonItems.length > 0 && !editingExpense && (
              <div className="text-right flex-shrink-0 hidden sm:block">
                <p className="text-[10px] uppercase tracking-[0.15em] text-slate-500 font-bold">{commonItems.length} article{commonItems.length > 1 ? "s" : ""}</p>
                <p className="text-purple-300 font-black text-lg leading-tight" style={{ fontFamily: "'JetBrains Mono', monospace" }}>{formatPrice(total)} F</p>
              </div>
            )}
          </div>
        </DialogHeader>

        <div className="xm-scroll flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-4">
          {editingExpense ? (
            /* --- EDIT MODE (admin) --- */
            <>
              <div className="bg-slate-800/50 rounded-lg p-3 border border-slate-700">
                <Label className="text-slate-300 text-xs uppercase tracking-wide mb-2 block">Type d'opération (Admin)</Label>
                <div className="grid grid-cols-2 gap-2">
                  {EXPENSE_TYPES.map((t) => (
                    <button
                      key={t.value}
                      type="button"
                      onClick={() => setExpenseForm((p) => ({ ...p, expense_type: t.value }))}
                      data-testid={`edit-expense-type-${t.value}-btn`}
                      className={`px-3 py-2 rounded-lg border text-left transition-colors ${
                        (expenseForm.expense_type || "achat") === t.value
                          ? t.value === "paiement"
                            ? "bg-rose-500/20 border-rose-500/60 text-rose-100"
                            : "bg-emerald-500/20 border-emerald-500/60 text-emerald-100"
                          : "bg-slate-900/40 border-slate-700 text-slate-300 hover:border-slate-500"
                      }`}
                    >
                      <span className="text-base mr-1">{t.icon}</span>
                      <span className="font-bold">{t.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label className="text-slate-300">Catégorie *</Label>
                  <Select value={expenseForm.category} onValueChange={(v) => setExpenseForm({ ...expenseForm, category: v })}>
                    <SelectTrigger className="bg-slate-700/50 border-slate-600 text-white">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="bg-slate-800 border-slate-700">
                      <SelectItem value="cuisine">🍳 Cuisine</SelectItem>
                      <SelectItem value="bar">🍹 Bar</SelectItem>
                      <SelectItem value="paiement">💳 Paiement</SelectItem>
                      <SelectItem value="autres">📦 Autres</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label className="text-slate-300">Destination</Label>
                  <Select
                    value={expenseForm.destination || "cuisine"}
                    onValueChange={(v) => setExpenseForm({ ...expenseForm, destination: v })}
                  >
                    <SelectTrigger className="bg-slate-700/50 border-slate-600 text-white" data-testid="edit-expense-destination-select">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="bg-slate-800 border-slate-700">
                      {DESTINATIONS.map((d) => (
                        <SelectItem key={d.value} value={d.value}>
                          {d.icon} {d.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div>
                <Label className="text-slate-300">Description / Libellé *</Label>
                <Textarea
                  value={expenseForm.description}
                  onChange={(e) => setExpenseForm({ ...expenseForm, description: e.target.value })}
                  placeholder="Ex: Viande de boeuf, légumes frais..."
                  className="bg-slate-700/50 border-slate-600 text-white"
                  rows={2}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label className="text-slate-300">Quantité *</Label>
                  <Input
                    type="number"
                    min="0"
                    step="any"
                    value={expenseForm.quantity}
                    onChange={(e) => setExpenseForm({ ...expenseForm, quantity: parseFloat(e.target.value.replace(",", ".")) || 1 })}
                    placeholder="1"
                    className="bg-slate-700/50 border-slate-600 text-white"
                  />
                </div>
                <div>
                  <Label className="text-slate-300">Prix unitaire (FCFA) *</Label>
                  <Input
                    type="number"
                    value={expenseForm.unit_price}
                    onChange={(e) => setExpenseForm({ ...expenseForm, unit_price: parseFloat(e.target.value) || 0 })}
                    placeholder="0"
                    className="bg-slate-700/50 border-slate-600 text-white"
                  />
                </div>
              </div>

              <div className="bg-indigo-900/30 rounded-lg p-3 border border-indigo-500/30">
                <div className="flex justify-between items-center">
                  <span className="text-slate-300">Total calculé:</span>
                  <span className="text-xl font-bold text-indigo-400">
                    {formatPrice(expenseForm.quantity * expenseForm.unit_price)} F
                  </span>
                </div>
              </div>
            </>
          ) : (
            <>
              {!isPaiement && (
                <InvoiceScanner
                  disabled={expenseSubmitLoading}
                  onScanned={(extracted) => {
                    setExpenseForm((p) => ({
                      ...p,
                      supplier: p.supplier || extracted.supplier || "",
                      description: p.description || `Scan facture — ${extracted.supplier || "Fournisseur"}`,
                    }));
                    const defaultCategory = (expenseForm.destination === "bar" || expenseForm.category === "bar") ? "bar" : "cuisine";
                    const now = Date.now();
                    const newItems = (extracted.items || []).map((it, idx) => ({
                      id: `scan-${now}-${idx}`,
                      category: defaultCategory,
                      description: it.description || "",
                      quantity: Number(it.quantity) || 1,
                      unit_price: Number(it.unit_price) || 0,
                      amount: Number(it.amount) || (Number(it.quantity) || 1) * (Number(it.unit_price) || 0),
                      expense_type: "achat",
                      passer_en_stock: null,
                    }));
                    setCommonItems((prev) => [...(prev || []), ...newItems]);
                  }}
                />
              )}

              <Section icon={Layers} hex="#10b981" title="Type d'opération" hint="Achat de marchandises ou paiement d'une charge" testid="expense-type-section">
                <div className="grid grid-cols-2 gap-2.5">
                  {EXPENSE_TYPES.map((t) => {
                    const TIcon = typeIcon[t.value] || ShoppingCart;
                    const hx = t.value === "paiement" ? "#f43f5e" : "#10b981";
                    const active = expenseForm.expense_type === t.value;
                    return (
                      <button
                        key={t.value}
                        type="button"
                        onClick={() => {
                          setExpenseForm((p) => ({ ...p, expense_type: t.value }));
                          setCommonNewItem((p) => ({ ...p, expense_type: t.value, description: "" }));
                        }}
                        data-testid={`expense-type-${t.value}-btn`}
                        data-active={active}
                        className="xm-choice"
                        style={{ "--hx": hx }}
                      >
                        <MenuTile icon={TIcon} hex={hx} size="lg" active={active} />
                        <span className="font-black text-[16px] tracking-tight">{t.label}</span>
                        <span className="text-[11.5px] opacity-75 leading-snug">{t.desc}</span>
                      </button>
                    );
                  })}
                </div>
              </Section>

              <Section icon={MapPin} hex="#0ea5e9" title="Destination" hint="Où va cet achat ?" testid="expense-destination-section">
                <div className="grid grid-cols-3 gap-2" data-testid="expense-destination-select">
                  {DESTINATIONS.map((d) => {
                    const DIcon = destIcon[d.value] || Package;
                    const active = (expenseForm.destination || "cuisine") === d.value;
                    return (
                      <button
                        key={d.value}
                        type="button"
                        onClick={() => {
                          setExpenseForm((p) => ({ ...p, destination: d.value }));
                          setCommonNewItem((p) => ({ ...p, destination: d.value }));
                        }}
                        className="xm-choice !items-center !gap-1.5 !py-3"
                        data-active={active}
                        style={{ "--hx": "#0ea5e9" }}
                        data-testid={`expense-destination-${d.value}`}
                      >
                        <MenuTile icon={DIcon} hex="#0ea5e9" size="md" active={active} />
                        <span className="text-[12.5px] font-bold leading-tight text-center">{d.label}</span>
                      </button>
                    );
                  })}
                </div>
              </Section>

              <Section icon={isPaiement ? CreditCard : PackagePlus} hex={isPaiement ? "#f43f5e" : "#a855f7"} title={isPaiement ? "Ajouter un paiement" : "Ajouter un article"} hint={isPaiement ? "Charge ou service" : "Libellé, quantité et prix unitaire"} testid="expense-add-item-section">
                {isPaiement ? (
                  <div className="space-y-2.5">
                    <Select
                      value={commonNewItem.description || ""}
                      onValueChange={(v) => {
                        const preset = PREDEFINED_PAYMENTS.find((p) => p.label === v);
                        setCommonNewItem({
                          ...commonNewItem,
                          description: v,
                          category: "paiement",
                          expense_type: "paiement",
                          destination: preset?.destination || expenseForm.destination || "administratif",
                        });
                      }}
                    >
                      <SelectTrigger className="xm-input !flex" data-testid="payment-preset-select">
                        <SelectValue placeholder="Choisir un type de paiement…" />
                      </SelectTrigger>
                      <SelectContent className="bg-slate-900 border-slate-700 max-h-[300px]">
                        {PAYMENT_GROUPS.map((group) => (
                          <div key={group}>
                            <div className="px-2 py-1 text-[10px] uppercase tracking-wider text-slate-500 bg-slate-950/60">{group}</div>
                            {PREDEFINED_PAYMENTS.filter((p) => p.group === group).map((p) => (
                              <SelectItem key={p.label} value={p.label} className="text-white text-sm">{p.label}</SelectItem>
                            ))}
                          </div>
                        ))}
                      </SelectContent>
                    </Select>
                    <input
                      type="number"
                      inputMode="decimal"
                      value={commonNewItem.unit_price || ""}
                      onChange={(e) => setCommonNewItem({ ...commonNewItem, quantity: 1, unit_price: parseFloat(e.target.value) || 0 })}
                      placeholder="Montant FCFA"
                      className="xm-input"
                      data-testid="payment-amount-input"
                    />
                    <Button onClick={addCommonItem} className="w-full h-12 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-[15px]" data-testid="common-add-item-btn">
                      <Plus className="w-5 h-5 mr-2" strokeWidth={2.6} /> Ajouter le paiement
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div>
                      <span className="xm-label">Catégorie</span>
                      <div className="grid grid-cols-3 gap-2">
                        {["cuisine", "bar", "autres"].map((c) => {
                          const m = catMeta[c];
                          const active = commonNewItem.category === c;
                          return (
                            <button key={c} type="button" onClick={() => setCommonNewItem({ ...commonNewItem, category: c })} className="xm-chip justify-center" data-active={active} style={{ "--hx": m.hex }} data-testid={`item-category-${c}`}>
                              <MenuTile icon={m.icon} hex={m.hex} size="xs" active={active} />
                              {m.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    <div>
                      <span className="xm-label">Article / libellé</span>
                      <input
                        value={commonNewItem.description}
                        onChange={(e) => setCommonNewItem({ ...commonNewItem, description: e.target.value })}
                        placeholder="Ex : Tomates fraîches"
                        className="xm-input"
                        data-testid="common-new-item-desc"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <span className="xm-label">Quantité</span>
                        <input
                          type="number"
                          inputMode="decimal"
                          min="0"
                          step="any"
                          value={commonNewItem.quantity === 0 || commonNewItem.quantity === null || commonNewItem.quantity === undefined ? "" : commonNewItem.quantity}
                          onChange={(e) => {
                            const v = e.target.value;
                            setCommonNewItem({ ...commonNewItem, quantity: v === "" ? 0 : parseFloat(v.replace(",", ".")) || 0 });
                          }}
                          placeholder="0"
                          className="xm-input"
                          data-testid="common-new-item-qty"
                        />
                      </div>
                      <div>
                        <span className="xm-label">Prix unitaire (F)</span>
                        <input
                          type="number"
                          inputMode="decimal"
                          value={commonNewItem.unit_price || ""}
                          onChange={(e) => setCommonNewItem({ ...commonNewItem, unit_price: parseFloat(e.target.value) || 0 })}
                          placeholder="0"
                          className="xm-input"
                          data-testid="common-new-item-price"
                        />
                      </div>
                    </div>
                    <InlinePriceHint description={commonNewItem.description} unitPrice={commonNewItem.unit_price} supplier={expenseForm.supplier} />
                    <ConditioningSuggester
                      description={commonNewItem.description}
                      category={commonNewItem.category}
                      quantity={commonNewItem.quantity}
                      onApply={(desc, qty) => setCommonNewItem({ ...commonNewItem, description: desc, quantity: qty })}
                      testIdPrefix="common"
                    />
                    <Button onClick={addCommonItem} className="w-full h-12 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-bold text-[15px] justify-between px-4" data-testid="common-add-item-btn">
                      <span className="flex items-center"><Plus className="w-5 h-5 mr-2" strokeWidth={2.6} /> Ajouter l'article</span>
                      <span className="text-purple-100/90" style={{ fontFamily: "'JetBrains Mono', monospace" }}>{formatPrice((commonNewItem.quantity || 0) * (commonNewItem.unit_price || 0))} F</span>
                    </Button>
                  </div>
                )}
              </Section>

              {commonItems.length > 0 && (
                <Section icon={ListChecks} hex="#22c55e" title={`Articles ajoutés (${commonItems.length})`} hint={`Total : ${formatPrice(total)} F`} testid="expense-items-section">
                  <div className="space-y-2 max-h-[260px] overflow-y-auto xm-scroll pr-0.5">
                    {commonItems.map((it, idx) => {
                      const m = catMeta[it.category] || { label: it.category, icon: Package, hex: "#64748b" };
                      return (
                        <div key={it.id} className="flex items-center gap-3 bg-slate-900 border border-slate-800 rounded-2xl p-2.5" data-testid={`expense-item-row-${idx}`}>
                          <MenuTile icon={m.icon} hex={m.hex} size="md" />
                          <div className="flex-1 min-w-0">
                            <p className="text-white font-bold text-[14px] truncate">{it.description}</p>
                            <p className="text-slate-500 text-[11.5px]">{m.label} · {it.quantity} × {formatPrice(it.unit_price)} F</p>
                          </div>
                          <p className="text-emerald-300 font-black text-[14px] flex-shrink-0" style={{ fontFamily: "'JetBrains Mono', monospace" }}>{formatPrice(it.amount)} F</p>
                          <button type="button" onClick={() => removeCommonItem(it.id)} className="w-10 h-10 rounded-xl flex items-center justify-center text-rose-400 hover:bg-rose-500/10 flex-shrink-0" aria-label="Retirer" data-testid={`expense-item-remove-${idx}`}>
                            <Trash2 className="w-5 h-5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </Section>
              )}

              {!isPaiement && (
                <div className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30" data-testid="to-stock-info">
                  <MenuTile icon={Boxes} hex="#10b981" size="sm" />
                  <p className="text-[12px] text-emerald-100/85 leading-snug">
                    <span className="font-bold text-emerald-200">Entrée en stock automatique</span> — les articles entrent dans le Stock dès la validation.
                  </p>
                </div>
              )}

              {!isPaiement && (
                <div className="xm-sec !p-3.5" data-testid="regularization-wrap">
                  <div className="flex items-center gap-3">
                    <MenuTile icon={History} hex="#8b5cf6" size="md" />
                    <div className="flex-1 min-w-0">
                      <p className="text-white font-bold text-[14px] leading-tight">Date rétroactive</p>
                      <p className="text-slate-500 text-[11.5px] leading-snug">
                        {isAdmin ? "Bon oublié ou ticket retrouvé : choisir la date comptable." : "Bon oublié : la demande passe quand même par la validation admin."}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setExpenseForm((p) => ({
                        ...p,
                        is_regularization: !p.is_regularization,
                        posting_date: !p.is_regularization ? (p.posting_date || new Date(Date.now() - 86400000).toISOString().slice(0, 10)) : p.posting_date,
                        regularization_reason: !p.is_regularization ? (p.regularization_reason || "") : p.regularization_reason,
                      }))}
                      className={`w-12 h-7 rounded-full transition-colors flex-shrink-0 relative ${expenseForm.is_regularization ? "bg-violet-500" : "bg-slate-700"}`}
                      data-testid="regularization-toggle"
                      aria-pressed={!!expenseForm.is_regularization}
                    >
                      <span className={`absolute top-0.5 left-0.5 w-6 h-6 bg-white rounded-full shadow transition-transform ${expenseForm.is_regularization ? "translate-x-5" : ""}`} />
                    </button>
                  </div>
                  {expenseForm.is_regularization && (
                    <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-slate-800">
                      <div>
                        <span className="xm-label">Date comptable <span className="text-rose-400">*</span></span>
                        <input type="date" value={expenseForm.posting_date || ""} max={new Date().toISOString().slice(0, 10)} onChange={(e) => setExpenseForm((p) => ({ ...p, posting_date: e.target.value }))} className="xm-input" data-testid="regularization-posting-date" required />
                      </div>
                      <div>
                        <span className="xm-label">Motif <span className="text-rose-400">*</span></span>
                        <input type="text" value={expenseForm.regularization_reason || ""} onChange={(e) => setExpenseForm((p) => ({ ...p, regularization_reason: e.target.value }))} placeholder="Ex : Ticket retrouvé" className="xm-input" data-testid="regularization-reason" maxLength={200} required />
                      </div>
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          <Section icon={Truck} hex="#f59e0b" title="Fournisseur & date" hint="Informations communes à tous les articles" testid="expense-supplier-section">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <span className="xm-label">Fournisseur</span>
                <input value={expenseForm.supplier} onChange={(e) => setExpenseForm({ ...expenseForm, supplier: e.target.value })} placeholder="Nom du fournisseur" className="xm-input" data-testid="expense-supplier-input" />
              </div>
              <div>
                <span className="xm-label">{isAdmin && !editingExpense ? "Date d'achat" : "Date prévue d'achat"}</span>
                <input type="date" value={expenseForm.planned_date} onChange={(e) => setExpenseForm({ ...expenseForm, planned_date: e.target.value })} className="xm-input" data-testid="expense-date-input" />
              </div>
            </div>
            {!editingExpense && (
              <div className="mt-3">
                <span className="xm-label">Libellé global (optionnel)</span>
                <input value={expenseForm.description} onChange={(e) => setExpenseForm({ ...expenseForm, description: e.target.value })} placeholder="Ex : Courses du jeudi" className="xm-input" data-testid="common-description-input" />
              </div>
            )}
          </Section>

          <Section icon={Wallet} hex="#06b6d4" title="Payé depuis" hint="Source de financement" testid="expense-funding-section">
            <select
              value={expenseForm.funded_by_account_id || ""}
              onChange={(e) => {
                const id = e.target.value;
                const acc = availableAccounts.find((a) => a.id === id);
                setExpenseForm({ ...expenseForm, funded_by_account_id: id, funded_by_account_name: acc?.name || "" });
              }}
              className="xm-input appearance-none"
              data-testid="expense-funded-by-select"
            >
              <option value="">Recettes de la caisse (par défaut)</option>
              {availableAccounts.map((acc) => (
                <option key={acc.id} value={acc.id}>{acc.name} — Dispo : {formatPrice(acc.balance_available || 0)} F</option>
              ))}
            </select>
            {expenseForm.funded_by_account_id && (
              <label className="mt-3 flex items-center gap-3 text-[13px] text-slate-300 cursor-pointer">
                <input type="checkbox" checked={!!expenseForm.funded_affects_ca} onChange={(e) => setExpenseForm({ ...expenseForm, funded_affects_ca: e.target.checked })} className="w-5 h-5 accent-cyan-400 rounded" data-testid="expense-funded-affects-ca" />
                Cette dépense est quand même déduite du CA journalier
              </label>
            )}
          </Section>

          <Section icon={Camera} hex="#ec4899" title="Photo du reçu" hint="Optionnel" testid="expense-receipt-section">
            <input
              id="expense-receipt-file"
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  const reader = new FileReader();
                  reader.onloadend = () => setExpenseForm({ ...expenseForm, receipt_image: reader.result });
                  reader.readAsDataURL(file);
                }
              }}
              data-testid="expense-receipt-input"
            />
            {expenseForm.receipt_image ? (
              <div className="relative">
                <img src={expenseForm.receipt_image} alt="Reçu" className="w-full max-h-40 object-cover rounded-2xl border border-slate-700" />
                <button type="button" onClick={() => setExpenseForm({ ...expenseForm, receipt_image: null })} className="absolute top-2 right-2 w-9 h-9 rounded-full bg-slate-950/80 border border-slate-700 text-rose-300 flex items-center justify-center" aria-label="Retirer la photo">
                  <X className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <label htmlFor="expense-receipt-file" className="flex items-center justify-center gap-3 h-16 rounded-2xl border-2 border-dashed border-slate-700 text-slate-400 hover:border-pink-400/60 hover:text-pink-200 cursor-pointer transition" data-testid="expense-receipt-btn">
                <Camera className="w-6 h-6" strokeWidth={2.2} />
                <span className="font-bold text-[14px]">Ajouter une photo du reçu</span>
              </label>
            )}
          </Section>
        </div>

        <div className="flex-shrink-0 border-t border-slate-800/80 bg-slate-950/95 px-4 sm:px-6 py-3 flex items-center gap-3" style={{ paddingBottom: "max(12px, env(safe-area-inset-bottom))" }}>
          {!editingExpense && (
            <div className="min-w-0 leading-tight">
              <p className="text-[10px] uppercase tracking-[0.15em] text-slate-500 font-bold">Total</p>
              <p className="text-white font-black text-lg" style={{ fontFamily: "'JetBrains Mono', monospace" }} data-testid="expense-footer-total">{formatPrice(total)} F</p>
            </div>
          )}
          <Button
            onClick={() => {
              if (editingExpense) {
                updateExpense(editingExpense.id, { ...expenseForm, status: "pending" });
                onOpenChange(false);
              } else {
                createExpense();
              }
            }}
            disabled={expenseSubmitLoading}
            className="flex-1 h-14 sm:h-12 rounded-2xl bg-purple-600 hover:bg-purple-500 text-white font-black text-[16px] disabled:opacity-60 disabled:cursor-wait"
            data-testid="save-common-expense-btn"
          >
            {expenseSubmitLoading ? (
              <><Loader2 className="w-5 h-5 mr-2 animate-spin" /> Envoi…</>
            ) : editingExpense ? (
              "Soumettre à nouveau"
            ) : isAdmin ? (
              <><CheckCircle2 className="w-5 h-5 mr-2" strokeWidth={2.4} /> Valider l'achat{commonItems.length > 0 ? ` (${commonItems.length})` : ""}</>
            ) : (
              `Soumettre ${commonItems.length > 0 ? `${commonItems.length} article(s)` : "la demande"}`
            )}
          </Button>
          <Button variant="ghost" onClick={() => handleOpenChange(false)} className="h-14 sm:h-12 w-14 sm:w-auto sm:px-4 rounded-2xl text-slate-400 hover:text-white hover:bg-slate-800" aria-label="Annuler" data-testid="expense-cancel-btn">
            <X className="w-5 h-5 sm:hidden" /><span className="hidden sm:inline">Annuler</span>
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default ExpenseModal;
