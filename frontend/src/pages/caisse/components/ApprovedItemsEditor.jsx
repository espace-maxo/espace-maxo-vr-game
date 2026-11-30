import React, { useState } from "react";
import axios from "axios";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Pencil, Plus, Trash2, Save, X, Loader2, RotateCcw } from "lucide-react";
import { format, parseISO } from "date-fns";
import { fr } from "date-fns/locale";

const API = `${process.env.REACT_APP_BACKEND_URL}/api`;
const fmt = (p) => new Intl.NumberFormat("fr-FR").format(Math.round(Number(p) || 0));

const toLines = (expense) => {
  if (expense?.is_group && Array.isArray(expense.items) && expense.items.length) {
    return expense.items.map((it) => ({ ...it, _struck: !!it.struck }));
  }
  return [{
    category: expense?.category || "",
    description: expense?.description || "",
    quantity: expense?.quantity || 1,
    unit_price: expense?.unit_price ?? expense?.amount ?? 0,
    amount: expense?.amount || 0,
    unit: expense?.unit || "",
    stock_product_id: expense?.stock_product_id || null,
    _struck: false,
  }];
};

const ApprovedItemsEditor = ({ expense, currentUser, onSaved, canEdit = true }) => {
  const [editing, setEditing] = useState(false);
  const [lines, setLines] = useState([]);
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);

  const isAdmin = currentUser?.role === "admin";
  const editable = canEdit && isAdmin && ["approved", "completed"].includes(expense?.status);
  const viewLines = toLines(expense);
  const liveTotal = lines.reduce((s, l) => s + (l._struck ? 0 : (Number(l.quantity) || 0) * (Number(l.unit_price) || 0)), 0);

  const start = () => { setLines(toLines(expense)); setReason(""); setEditing(true); };
  const cancel = () => { setEditing(false); setLines([]); };
  const patch = (i, p) => setLines((prev) => prev.map((l, idx) => (idx === i ? { ...l, ...p } : l)));
  const remove = (i) => setLines((prev) => prev.filter((_, idx) => idx !== i));
  const add = () => setLines((prev) => [...prev, { category: expense?.category || "", description: "", quantity: 1, unit_price: 0, _struck: false, _new: true }]);

  const save = async () => {
    const clean = lines.filter((l) => (l.description || "").trim());
    if (!clean.length) { toast.error("Au moins une ligne avec un produit est requise"); return; }
    setSaving(true);
    try {
      const payload = {
        items: clean.map((l) => ({
          category: l.category || expense?.category || null,
          description: l.description.trim(),
          quantity: Number(l.quantity) || 1,
          unit_price: Number(l.unit_price) || 0,
          unit: l.unit || null,
          stock_product_id: l.stock_product_id || null,
          struck: !!l._struck,
          strike_reason: l.strike_reason || null,
          strike_note: l.strike_note || null,
        })),
        edited_by: currentUser?.full_name || currentUser?.username || "Administrateur",
        reason: reason.trim() || null,
      };
      const res = await axios.put(`${API}/expenses/${expense.id}/items`, payload);
      const n = res?.data?.stock_synced;
      toast.success(`Lignes enregistrées${typeof n === "number" ? ` · stock resynchronisé (${n} produit${n > 1 ? "s" : ""})` : ""}`);
      setEditing(false);
      onSaved?.(res?.data?.expense);
    } catch (err) {
      toast.error(err?.response?.data?.detail || "Erreur lors de l'enregistrement des lignes");
    } finally {
      setSaving(false);
    }
  };

  const editedAt = expense?.items_edited_at ? (() => { try { return format(parseISO(expense.items_edited_at), "dd/MM/yyyy HH:mm", { locale: fr }); } catch { return ""; } })() : "";

  return (
    <div className="rounded-xl border border-slate-700/60 bg-slate-900/50 overflow-hidden" data-testid={`items-editor-${expense?.id}`}>
      <div className="flex items-center justify-between gap-2 px-3 py-2 bg-slate-800/60 border-b border-slate-700/60">
        <div className="min-w-0">
          <p className="text-[11px] uppercase tracking-wider font-bold text-slate-300">
            {viewLines.length} produit{viewLines.length > 1 ? "s" : ""}
          </p>
          {editedAt && !editing && (
            <p className="text-[10px] text-amber-300/90 truncate" data-testid={`items-edited-at-${expense?.id}`}>
              Lignes corrigées le {editedAt} par {expense.items_edited_by || "Admin"}
            </p>
          )}
        </div>
        {editable && !editing && (
          <Button size="sm" variant="outline" onClick={start} className="h-8 border-amber-500/50 text-amber-300 hover:bg-amber-500/10" data-testid={`edit-items-btn-${expense?.id}`}>
            <Pencil className="w-3.5 h-3.5 mr-1" /> Modifier les lignes
          </Button>
        )}
      </div>

      {!editing && (
        <div>
          <div className="hidden sm:grid grid-cols-[1fr_70px_110px_120px] gap-2 px-3 py-1.5 text-[10px] uppercase tracking-wider text-slate-500 border-b border-slate-800">
            <span>Produit</span><span className="text-right">Qté</span><span className="text-right">Prix unit.</span><span className="text-right">Total</span>
          </div>
          {viewLines.map((it, i) => (
            <div
              key={i}
              className={`grid grid-cols-1 sm:grid-cols-[1fr_70px_110px_120px] gap-x-2 gap-y-0.5 px-3 py-2 border-b border-slate-800/80 last:border-0 ${it._struck ? "opacity-45" : ""} ${i % 2 ? "bg-slate-800/20" : ""}`}
              data-testid={`item-row-${expense?.id}-${i}`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-slate-500 text-xs w-5 shrink-0">{i + 1}.</span>
                <span className={`text-white text-sm font-medium truncate ${it._struck ? "line-through" : ""}`}>{it.description}</span>
                {it.unit && <span className="text-[10px] text-slate-500 shrink-0">({it.unit})</span>}
              </div>
              <div className="flex sm:contents items-center justify-between pl-7 sm:pl-0 text-xs sm:text-sm">
                <span className="text-slate-300 sm:text-right tabular-nums"><span className="sm:hidden text-slate-500">Qté </span>{it.quantity}</span>
                <span className="text-slate-300 sm:text-right tabular-nums"><span className="sm:hidden text-slate-500">× </span>{fmt(it.unit_price)} F</span>
                <span className="text-emerald-300 font-bold sm:text-right tabular-nums">{fmt(it.amount ?? (it.quantity * it.unit_price))} F</span>
              </div>
            </div>
          ))}
          <div className="flex items-center justify-between px-3 py-2 bg-slate-800/40 border-t border-slate-700/60">
            <span className="text-xs text-slate-400 uppercase tracking-wider">Total achat</span>
            <span className="text-emerald-300 font-black text-base tabular-nums" data-testid={`items-total-${expense?.id}`}>{fmt(expense?.amount)} F</span>
          </div>
        </div>
      )}

      {editing && (
        <div className="p-3 space-y-2" data-testid={`items-edit-form-${expense?.id}`}>
          <div className="hidden sm:grid grid-cols-[1fr_80px_120px_110px_36px] gap-2 text-[10px] uppercase tracking-wider text-slate-500 px-1">
            <span>Produit</span><span>Qté</span><span>Prix unit.</span><span className="text-right">Total</span><span />
          </div>
          {lines.map((l, i) => {
            const total = (Number(l.quantity) || 0) * (Number(l.unit_price) || 0);
            return (
              <div key={i} className={`grid grid-cols-[1fr_36px] sm:grid-cols-[1fr_80px_120px_110px_36px] gap-2 items-center rounded-lg p-2 border ${l._struck ? "border-red-500/30 bg-red-950/20 opacity-70" : "border-slate-700/60 bg-slate-800/40"}`} data-testid={`edit-row-${i}`}>
                <Input
                  value={l.description || ""}
                  onChange={(e) => patch(i, { description: e.target.value })}
                  placeholder="Produit"
                  className="h-9 bg-slate-900 border-slate-600 text-white text-sm col-span-1"
                  data-testid={`edit-desc-${i}`}
                />
                <Button type="button" size="icon" variant="ghost" onClick={() => remove(i)} className="h-9 w-9 text-red-400 hover:bg-red-500/10 sm:order-last" title="Retirer la ligne" data-testid={`edit-remove-${i}`}>
                  <Trash2 className="w-4 h-4" />
                </Button>
                <div className="col-span-2 sm:col-span-1 sm:contents grid grid-cols-[1fr_1fr_auto] gap-2 items-center">
                  <Input
                    type="number" inputMode="decimal" min="0" step="any"
                    value={l.quantity}
                    onChange={(e) => patch(i, { quantity: e.target.value })}
                    placeholder="Qté"
                    className="h-9 bg-slate-900 border-slate-600 text-white text-sm text-right"
                    data-testid={`edit-qty-${i}`}
                  />
                  <Input
                    type="number" inputMode="numeric" min="0" step="any"
                    value={l.unit_price}
                    onChange={(e) => patch(i, { unit_price: e.target.value })}
                    placeholder="PU"
                    className="h-9 bg-slate-900 border-slate-600 text-white text-sm text-right"
                    data-testid={`edit-pu-${i}`}
                  />
                  <span className="text-emerald-300 font-bold text-sm text-right tabular-nums whitespace-nowrap" data-testid={`edit-total-${i}`}>{fmt(total)} F</span>
                </div>
              </div>
            );
          })}
          <Button type="button" size="sm" variant="outline" onClick={add} className="w-full h-9 border-dashed border-slate-600 text-slate-300 hover:bg-slate-800" data-testid="edit-add-line">
            <Plus className="w-4 h-4 mr-1" /> Ajouter une ligne
          </Button>
          <Input
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Motif de la correction (facultatif)"
            className="h-9 bg-slate-900 border-slate-600 text-white text-sm"
            data-testid="edit-reason"
          />
          <div className="flex items-center justify-between gap-2 pt-1 flex-wrap">
            <div className="text-sm">
              <span className="text-slate-400 mr-2">Nouveau total</span>
              <span className="text-emerald-300 font-black text-base tabular-nums" data-testid="edit-live-total">{fmt(liveTotal)} F</span>
              {Math.round(liveTotal) !== Math.round(expense?.amount || 0) && (
                <span className="text-slate-500 text-xs ml-2">(avant : {fmt(expense?.amount)} F)</span>
              )}
            </div>
            <div className="flex gap-2">
              <Button type="button" size="sm" variant="outline" onClick={cancel} disabled={saving} className="h-9 border-slate-600 text-slate-300" data-testid="edit-cancel">
                <X className="w-4 h-4 mr-1" /> Annuler
              </Button>
              <Button type="button" size="sm" onClick={save} disabled={saving} className="h-9 bg-emerald-600 hover:bg-emerald-700" data-testid="edit-save">
                {saving ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : <Save className="w-4 h-4 mr-1" />} Enregistrer
              </Button>
            </div>
          </div>
          <p className="text-[10.5px] text-slate-500 flex items-center gap-1"><RotateCcw className="w-3 h-3" /> Le stock sera recalculé automatiquement à partir des nouvelles lignes.</p>
        </div>
      )}
    </div>
  );
};

export default ApprovedItemsEditor;
