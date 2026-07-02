/**
 * ValidDemandsTab — Vue "Demandes valides" pour le Responsable Op. & Log.
 *
 * Agrège 3 sources :
 *  1. Besoins actifs (needs.status ≠ annule)
 *  2. Achats validés (expenses.status ∈ approved|completed)
 *  3. Bons à crédit autorisés (employee_orders.status = authorized)
 *
 * Actions : consultation (lecture seule) + marquer "Traité" / "Non traité".
 */
import React, { useEffect, useState } from "react";
import axios from "axios";
import { toast } from "sonner";
import {
  ClipboardList, ShoppingCart, Wallet, ChevronDown, ChevronRight,
  Check, RotateCcw, Loader2, RefreshCw, Package, MapPin, Zap, Calendar, User, Filter,
} from "lucide-react";

const API = `${process.env.REACT_APP_BACKEND_URL}/api`;
const fmt = (v) => (Math.round(v || 0)).toLocaleString('fr-FR');

const LOCATION_LABELS = {
  salle: "Salle", salle_jeux: "Salle de jeux", jardin: "Jardin",
  cuisine: "Cuisine", toilettes: "Toilettes", autres: "Autres",
};

export default function ValidDemandsTab({ currentUser }) {
  const [data, setData] = useState({ needs: [], purchases: [], credit_orders: [], counts: {} });
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [hideProcessed, setHideProcessed] = useState(false);
  const [open, setOpen] = useState({ needs: true, purchases: true, credit_orders: true });

  const load = async () => {
    setLoading(true);
    try {
      // Le Manager ne voit QUE ses propres demandes ; l'Admin voit tout.
      const isManager = currentUser?.role === "manager";
      const myName = currentUser?.name || currentUser?.username || "";
      const params = new URLSearchParams({ include_processed: String(!hideProcessed) });
      if (isManager && myName) params.set("requested_by", myName);
      const r = await axios.get(`${API}/ops-requests/valid?${params.toString()}`);
      setData(r.data);
    } catch (e) {
      toast.error("Erreur : " + (e?.response?.data?.detail || e.message));
    } finally { setLoading(false); }
  };

  useEffect(() => { load(); }, [hideProcessed]);

  const toggleProcess = async (kind, item) => {
    const wasProcessed = item.processed;
    const url = `${API}/ops-requests/${kind}/${item.id}/${wasProcessed ? "unprocess" : "process"}`;
    setBusyId(`${kind}:${item.id}`);
    try {
      await axios.post(url, wasProcessed ? {} : { processed_by: currentUser?.username || currentUser?.name || "manager" });
      toast.success(wasProcessed ? "Marqué non traité" : "Marqué comme traité");
      await load();
    } catch (e) {
      toast.error("Erreur : " + (e?.response?.data?.detail || e.message));
    } finally { setBusyId(null); }
  };

  const counts = data.counts || {};

  const sections = [
    {
      key: "needs", label: "Besoins", icon: ClipboardList, accent: "#6366f1",
      items: data.needs || [], render: NeedCard,
    },
    {
      key: "purchases", label: "Achats validés", icon: ShoppingCart, accent: "#a855f7",
      items: data.purchases || [], render: PurchaseCard,
    },
    {
      key: "credit_orders", label: "Bons à crédit autorisés", icon: Wallet, accent: "#f59e0b",
      items: data.credit_orders || [], render: CreditCard,
    },
  ];

  return (
    <div className="space-y-4" data-testid="valid-demands-tab">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4 p-4 rounded-xl bg-slate-800/40 border border-slate-700/60">
        <div className="flex items-center gap-3 flex-1 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
            <ClipboardList className="w-5 h-5 text-emerald-400" strokeWidth={2.4} />
          </div>
          <div className="min-w-0">
            <p className="text-white font-black text-[15px] tracking-tight">Demandes valides</p>
            <p className="text-slate-500 text-[11.5px]">
              {currentUser?.role === "manager"
                ? `Mes demandes uniquement — ${counts.pending || 0} en attente sur ${counts.total || 0}`
                : `À suivre par le Responsable Op. — ${counts.pending || 0} en attente sur ${counts.total || 0}`}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={() => setHideProcessed(!hideProcessed)}
            className={`flex items-center gap-1.5 h-9 px-3 rounded-lg text-[12px] font-bold border transition-colors ${
              hideProcessed
                ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                : "bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700"
            }`}
            data-testid="valid-demands-toggle-processed"
          >
            <Filter className="w-3.5 h-3.5" strokeWidth={2.4} />
            {hideProcessed ? "Non traités uniquement" : "Tout afficher"}
          </button>
          <button
            onClick={load}
            disabled={loading}
            className="flex items-center gap-1.5 h-9 px-3 rounded-lg bg-slate-800 border border-slate-700 text-slate-300 hover:bg-slate-700 text-[12px] font-bold disabled:opacity-50"
            data-testid="valid-demands-refresh"
          >
            {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" strokeWidth={2.4} />}
            Rafraîchir
          </button>
        </div>
      </div>

      {/* Sections */}
      {sections.map((s) => {
        const Icon = s.icon;
        const isOpen = open[s.key];
        const items = s.items;
        const pending = items.filter((x) => !x.processed).length;
        return (
          <div key={s.key} className="rounded-xl bg-slate-900/40 border border-slate-700/50 overflow-hidden">
            <button
              onClick={() => setOpen({ ...open, [s.key]: !isOpen })}
              className="w-full flex items-center gap-3 p-3 hover:bg-slate-800/40 transition-colors"
              data-testid={`valid-demands-section-${s.key}`}
            >
              {isOpen ? <ChevronDown className="w-4 h-4 text-slate-400" /> : <ChevronRight className="w-4 h-4 text-slate-400" />}
              <div className="w-8 h-8 rounded-lg flex items-center justify-center" style={{ backgroundColor: `${s.accent}22`, border: `1px solid ${s.accent}55` }}>
                <Icon className="w-4 h-4" style={{ color: s.accent }} strokeWidth={2.4} />
              </div>
              <p className="text-white font-bold text-[13.5px] flex-1 text-left">{s.label}</p>
              <span className="text-slate-400 text-[11.5px] font-mono">
                {pending} en attente / {items.length} total
              </span>
            </button>
            {isOpen && (
              <div className="p-3 pt-0 space-y-2">
                {items.length === 0 ? (
                  <p className="text-slate-600 italic text-[12px] text-center py-6">Aucune donnée dans cette catégorie.</p>
                ) : (
                  items.map((it) => (
                    <s.render
                      key={it.id}
                      item={it}
                      onToggle={() => toggleProcess(s.key === "credit_orders" ? "credit_order" : s.key.slice(0, -1), it)}
                      busy={busyId === `${s.key === "credit_orders" ? "credit_order" : s.key.slice(0, -1)}:${it.id}`}
                    />
                  ))
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

// ═════════════════════════════════════════════════════════════════════
//  Cards
// ═════════════════════════════════════════════════════════════════════

function ProcessButton({ processed, onToggle, busy }) {
  return (
    <button
      onClick={onToggle}
      disabled={busy}
      className={`flex items-center gap-1.5 h-8 px-2.5 rounded-lg text-[11.5px] font-bold border transition-colors disabled:opacity-50 ${
        processed
          ? "bg-slate-800 border-slate-700 text-slate-400 hover:text-slate-200"
          : "bg-emerald-500 border-emerald-400 text-slate-900 hover:bg-emerald-400"
      }`}
      data-testid={`toggle-processed-${processed ? "undo" : "mark"}`}
    >
      {busy ? <Loader2 className="w-3 h-3 animate-spin" /> : (processed ? <RotateCcw className="w-3 h-3" strokeWidth={2.6} /> : <Check className="w-3 h-3" strokeWidth={2.6} />)}
      {processed ? "Non traité" : "Traité"}
    </button>
  );
}

function ProcessedBadge({ processed_by, processed_at }) {
  if (!processed_at) return null;
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 text-[10px] font-bold uppercase tracking-wide">
      <Check className="w-2.5 h-2.5" strokeWidth={3} />
      Traité{processed_by ? ` · ${processed_by}` : ""} · {(processed_at || "").slice(0, 10)}
    </span>
  );
}

function BaseCard({ children, processed }) {
  return (
    <div className={`p-3 rounded-lg border ${
      processed
        ? "bg-slate-950/40 border-slate-800/60 opacity-70"
        : "bg-slate-800/40 border-slate-700/50"
    }`}>
      {children}
    </div>
  );
}

function NeedCard({ item, onToggle, busy }) {
  const items = item.items || [];
  return (
    <BaseCard processed={item.processed}>
      <div className="flex items-start gap-3">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1 flex-wrap">
            {item.urgency === "urgente" && (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-500/15 border border-rose-500/30 text-rose-300 text-[9.5px] font-black uppercase">
                <Zap className="w-2.5 h-2.5" strokeWidth={3} /> Urgent
              </span>
            )}
            <span className="inline-flex items-center gap-1 text-slate-400 text-[10.5px]">
              <MapPin className="w-3 h-3" /> {LOCATION_LABELS[item.location] || item.location || "—"}
            </span>
            <ProcessedBadge processed_by={item.processed_by} processed_at={item.processed_at} />
          </div>
          <p className="text-white text-[13px] font-semibold leading-tight">{item.description || "(Sans description)"}</p>
          {items.length > 0 && (
            <ul className="mt-1.5 space-y-0.5">
              {items.slice(0, 5).map((it, i) => (
                <li key={i} className="text-slate-400 text-[11.5px] flex items-center gap-1.5">
                  <Package className="w-2.5 h-2.5" />
                  <span className="truncate">{it.description || "(article)"}</span>
                  <span className="text-slate-500 font-mono">×{it.quantity || 1}</span>
                </li>
              ))}
              {items.length > 5 && <li className="text-slate-500 text-[10.5px]">+ {items.length - 5} autre(s)…</li>}
            </ul>
          )}
          <div className="flex items-center gap-3 mt-2 text-[10.5px] text-slate-500">
            <span className="flex items-center gap-1"><User className="w-2.5 h-2.5" /> {item.requested_by || "—"}</span>
            <span className="flex items-center gap-1"><Calendar className="w-2.5 h-2.5" /> {(item.created_at || "").slice(0, 10)}</span>
            {item.amount > 0 && <span className="text-amber-300 font-mono">{fmt(item.amount)} F</span>}
          </div>
        </div>
        <ProcessButton processed={item.processed} onToggle={onToggle} busy={busy} />
      </div>
    </BaseCard>
  );
}

function PurchaseCard({ item, onToggle, busy }) {
  const supplier = item.supplier || item.supplier_name || "—";
  const status = item.status;
  return (
    <BaseCard processed={item.processed}>
      <div className="flex items-start gap-3">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1 flex-wrap">
            <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9.5px] font-black uppercase ${
              status === "completed"
                ? "bg-emerald-500/15 border border-emerald-500/30 text-emerald-300"
                : "bg-purple-500/15 border border-purple-500/30 text-purple-300"
            }`}>
              {status === "completed" ? "Validé" : "Approuvé"}
            </span>
            <span className="text-slate-400 text-[10.5px]">{item.category || item.type || "Achat"}</span>
            <ProcessedBadge processed_by={item.processed_by} processed_at={item.processed_at} />
          </div>
          <p className="text-white text-[13px] font-semibold leading-tight truncate">
            {item.description || item.title || `Achat ${(item.id || "").slice(0, 8)}`}
          </p>
          <div className="flex items-center gap-3 mt-2 text-[10.5px] text-slate-500 flex-wrap">
            <span className="flex items-center gap-1"><ShoppingCart className="w-2.5 h-2.5" /> {supplier}</span>
            <span className="flex items-center gap-1"><Calendar className="w-2.5 h-2.5" /> {(item.created_at || "").slice(0, 10)}</span>
          </div>
        </div>
        <ProcessButton processed={item.processed} onToggle={onToggle} busy={busy} />
      </div>
    </BaseCard>
  );
}

function CreditCard({ item, onToggle, busy }) {
  return (
    <BaseCard processed={item.processed}>
      <div className="flex items-start gap-3">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1 flex-wrap">
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[9.5px] font-black uppercase">
              Autorisé
            </span>
            <ProcessedBadge processed_by={item.processed_by} processed_at={item.processed_at} />
          </div>
          <p className="text-white text-[13px] font-semibold leading-tight">
            {item.employee_name || "Employé"} — {item.description || item.notes || "Bon à crédit"}
          </p>
          <div className="flex items-center gap-3 mt-2 text-[10.5px] text-slate-500 flex-wrap">
            <span className="flex items-center gap-1"><Calendar className="w-2.5 h-2.5" /> {(item.created_at || "").slice(0, 10)}</span>
            <span className="text-slate-400">Mois {item.month_period || "—"}</span>
            <span className="text-amber-300 font-mono ml-auto">{fmt(item.total)} F</span>
          </div>
        </div>
        <ProcessButton processed={item.processed} onToggle={onToggle} busy={busy} />
      </div>
    </BaseCard>
  );
}
