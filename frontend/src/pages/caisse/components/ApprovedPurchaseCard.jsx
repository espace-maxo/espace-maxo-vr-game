import React, { useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { CheckCircle, Printer, Receipt, Truck, Trash2, ChevronDown, ChevronUp, Store, User, CalendarCheck } from "lucide-react";
import { format, parseISO } from "date-fns";
import { fr } from "date-fns/locale";
import ApprovedItemsEditor from "./ApprovedItemsEditor";

const fmt = (p) => new Intl.NumberFormat("fr-FR").format(Math.round(Number(p) || 0));
const fdate = (raw, f = "dd/MM/yyyy") => { try { return raw ? format(parseISO(raw), f, { locale: fr }) : ""; } catch { return ""; } };

const DEST = { cuisine: "🍳 Cuisine", bar: "🍹 Bar", salle: "🪑 Salle", jeux_vr: "🎮 Jeux VR", jardin: "🌳 Jardin", administratif: "📋 Administratif" };

const ApprovedPurchaseCard = ({
  expense: e, currentUser, updateExpense, deleteExpense, convertExpenseToPO,
  printExpensePDF, printSingleExpenseTicket, fetchExpenses,
  selectionMode = false, selectedIds, toggleSelection, defaultOpen = true,
}) => {
  const [open, setOpen] = useState(defaultOpen);
  const isAdmin = currentUser?.role === "admin";
  const canAct = isAdmin || currentUser?.role === "manager";
  const nItems = e.is_group ? (e.items || []).filter((it) => !it.struck).length : 1;
  const isSelected = selectionMode && selectedIds?.has?.(e.id);

  return (
    <div
      className={`relative rounded-2xl border bg-slate-900/70 overflow-hidden transition-colors ${isSelected ? "border-purple-500/70 ring-1 ring-purple-500/40" : "border-emerald-500/30"}`}
      onClick={selectionMode ? () => toggleSelection?.(e.id) : undefined}
      style={selectionMode ? { cursor: "pointer" } : undefined}
      data-testid={`approved-card-${e.id}`}
    >
      <div className="absolute inset-y-0 left-0 w-1.5 bg-emerald-500/80" />
      <div className="pl-4 pr-3 pt-3 pb-2 cursor-pointer" onClick={selectionMode ? undefined : () => setOpen((v) => !v)} data-testid={`approved-head-${e.id}`}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              {selectionMode && (
                <input type="checkbox" checked={!!isSelected} onChange={() => toggleSelection?.(e.id)} onClick={(ev) => ev.stopPropagation()} className="w-4 h-4 accent-purple-500" data-testid={`select-expense-${e.id}`} />
              )}
              <h4 className="text-white font-bold text-base leading-tight truncate" data-testid={`approved-title-${e.id}`}>{e.description || "Achat"}</h4>
              <Badge className="text-[10px] bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">✓ Validé</Badge>
              {e.is_group && <Badge className="text-[10px] bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">📦 {nItems} produit{nItems > 1 ? "s" : ""}</Badge>}
              {e.destination && <Badge className="text-[10px] bg-slate-700/60 text-slate-300 border border-slate-600">{DEST[e.destination] || e.destination}</Badge>}
              {e.source === "appro_manager" && <Badge className="text-[10px] bg-cyan-500/20 text-cyan-200 border border-cyan-500/40">📋 Appro</Badge>}
              {e.stock_reception_status === "received" && <Badge className="text-[10px] bg-teal-500/20 text-teal-200 border border-teal-500/40">📦 En stock</Badge>}
            </div>
            <div className="mt-1 flex items-center gap-x-3 gap-y-0.5 flex-wrap text-[11px] text-slate-400">
              {e.supplier && <span className="inline-flex items-center gap-1"><Store className="w-3 h-3" /> {e.supplier}</span>}
              {e.requested_by && <span className="inline-flex items-center gap-1"><User className="w-3 h-3" /> {e.requested_by}</span>}
              {(e.approved_at || e.created_at) && <span className="inline-flex items-center gap-1"><CalendarCheck className="w-3 h-3" /> validé le {fdate(e.approved_at || e.created_at)}{e.approved_by ? ` · ${e.approved_by}` : ""}</span>}
            </div>
          </div>
          <div className="text-right shrink-0">
            <p className="text-emerald-300 font-black text-xl sm:text-2xl tabular-nums leading-none" data-testid={`approved-amount-${e.id}`}>{fmt(e.amount)} F</p>
            <button type="button" onClick={(ev) => { ev.stopPropagation(); setOpen((v) => !v); }} className="mt-1 text-[11px] text-slate-400 hover:text-white inline-flex items-center gap-1" data-testid={`approved-toggle-${e.id}`}>
              {open ? <><ChevronUp className="w-3 h-3" /> Replier</> : <><ChevronDown className="w-3 h-3" /> Voir les produits</>}
            </button>
          </div>
        </div>
      </div>

      {open && (
        <div className="px-3 pb-3 pl-4" onClick={(ev) => ev.stopPropagation()}>
          <ApprovedItemsEditor expense={e} currentUser={currentUser} onSaved={() => fetchExpenses?.()} />
        </div>
      )}

      {!selectionMode && (
        <div className="flex items-center gap-2 flex-wrap px-3 pl-4 pb-3" onClick={(ev) => ev.stopPropagation()}>
          {canAct && e.status === "approved" && (
            <Button
              size="sm"
              onClick={() => {
                if (window.confirm(`Confirmez-vous avoir bien payé/réceptionné cet achat ?\n\n${e.description}\nMontant : ${fmt(e.amount)} F`)) {
                  updateExpense?.(e.id, { status: "completed" });
                }
              }}
              className="h-9 bg-emerald-600 hover:bg-emerald-700 font-semibold"
              data-testid={`mark-completed-${e.id}`}
            >
              <CheckCircle className="w-4 h-4 mr-1" /> Acheté
            </Button>
          )}
          {printSingleExpenseTicket && (
            <Button size="sm" variant="outline" onClick={() => printSingleExpenseTicket(e)} className="h-9 border-amber-500/40 text-amber-300 hover:bg-amber-500/10" data-testid={`ticket-${e.id}`}>
              <Receipt className="w-4 h-4 mr-1" /> Ticket
            </Button>
          )}
          {printExpensePDF && (
            <Button size="sm" variant="outline" onClick={() => printExpensePDF(e)} className="h-9 border-slate-600 text-slate-300 hover:bg-slate-700" data-testid={`pdf-${e.id}`}>
              <Printer className="w-4 h-4 mr-1" /> PDF
            </Button>
          )}
          {isAdmin && e.status === "approved" && (
            <Button size="sm" variant="outline" onClick={() => convertExpenseToPO?.(e)} disabled={!!e.converted_to_po_id} className="h-9 border-sky-500/40 text-sky-300 hover:bg-sky-500/10 disabled:opacity-50" data-testid={`convert-po-${e.id}`}>
              <Truck className="w-4 h-4 mr-1" /> {e.converted_to_po_id ? `BC ${e.converted_to_po_number || ""}` : "Bon de commande"}
            </Button>
          )}
          {isAdmin && (
            <Button size="sm" variant="ghost" onClick={() => { if (window.confirm("Supprimer définitivement cet achat ?")) deleteExpense?.(e.id); }} className="h-9 text-red-400 hover:bg-red-500/10 ml-auto" data-testid={`delete-${e.id}`}>
              <Trash2 className="w-4 h-4" />
            </Button>
          )}
        </div>
      )}
    </div>
  );
};

export default ApprovedPurchaseCard;
