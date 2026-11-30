import React, { useCallback, useEffect, useMemo, useState } from "react";
import axios from "axios";
import { toast } from "sonner";
import { format, parseISO, isToday, isYesterday } from "date-fns";
import { fr } from "date-fns/locale";
import { ArrowUpDown, Plus, Minus, Equal, AlertTriangle, Search, RefreshCw, X, Package, ChevronRight, Trash2 } from "lucide-react";
import { MenuTile } from "../../../components/admin/MenuTile";
import { MoveSheet } from "./StockOverviewTab";

const API = `${process.env.REACT_APP_BACKEND_URL}/api/stock`;
const fmt = (n, d = 2) => new Intl.NumberFormat("fr-FR", { maximumFractionDigits: d }).format(Number(n) || 0);

const TYPE = {
  entree: { label: "Entrée", icon: Plus, hex: "#22c55e", sign: "+" },
  retour_fournisseur: { label: "Retour fourn.", icon: Plus, hex: "#22c55e", sign: "+" },
  transfert_entree: { label: "Transfert +", icon: Plus, hex: "#22c55e", sign: "+" },
  sortie: { label: "Sortie", icon: Minus, hex: "#f43f5e", sign: "−" },
  transfert_sortie: { label: "Transfert −", icon: Minus, hex: "#f43f5e", sign: "−" },
  destockage_recette: { label: "Vente", icon: Minus, hex: "#f97316", sign: "−" },
  destockage_caisse: { label: "Vente", icon: Minus, hex: "#f97316", sign: "−" },
  perte: { label: "Perte", icon: AlertTriangle, hex: "#f59e0b", sign: "−" },
  casse: { label: "Casse", icon: AlertTriangle, hex: "#f59e0b", sign: "−" },
  ajustement: { label: "Ajustement", icon: Equal, hex: "#3b82f6", sign: "=" },
  inventaire: { label: "Inventaire", icon: Equal, hex: "#3b82f6", sign: "=" },
  conversion: { label: "Portionnement", icon: Equal, hex: "#a855f7", sign: "=" },
  portionnement_ajustement: { label: "Portions", icon: Equal, hex: "#a855f7", sign: "±" },
};
const FILTERS = [
  { key: "all", label: "Tous", hex: "#3b82f6" },
  { key: "in", label: "Entrées", hex: "#22c55e" },
  { key: "out", label: "Sorties", hex: "#f43f5e" },
  { key: "loss", label: "Pertes", hex: "#f59e0b" },
  { key: "adj", label: "Ajustements", hex: "#3b82f6" },
];
const PERIODS = [{ key: 1, label: "Aujourd'hui" }, { key: 7, label: "7 jours" }, { key: 30, label: "30 jours" }];
const bucket = (t) => (["entree", "retour_fournisseur", "transfert_entree"].includes(t) ? "in" : ["perte", "casse"].includes(t) ? "loss" : ["ajustement", "inventaire", "conversion", "portionnement_ajustement"].includes(t) ? "adj" : "out");
const dayLabel = (d) => (isToday(d) ? "Aujourd'hui" : isYesterday(d) ? "Hier" : format(d, "EEEE d MMMM", { locale: fr }));

function ProductPicker({ onPick, onClose }) {
  const [q, setQ] = useState("");
  const [items, setItems] = useState([]);
  useEffect(() => {
    const t = setTimeout(async () => {
      try { const r = await axios.get(`${API}/products`, { params: { search: q || undefined } }); setItems((r.data.products || []).slice(0, 40)); } catch (_) { setItems([]); }
    }, 200);
    return () => clearTimeout(t);
  }, [q]);
  return (
    <div className="fixed inset-0 z-[300] flex items-end sm:items-center justify-center bg-slate-950/70 backdrop-blur-sm" onClick={onClose} data-testid="mv-product-picker">
      <div className="w-full sm:max-w-md bg-slate-900 border border-slate-700 rounded-t-3xl sm:rounded-3xl p-4 space-y-3 max-h-[85vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2">
          <MenuTile icon={Package} hex="#3b82f6" size="md" active />
          <p className="text-white font-black text-lg flex-1">Quel produit ?</p>
          <button type="button" onClick={onClose} className="w-10 h-10 rounded-xl text-slate-400 hover:text-white flex items-center justify-center" aria-label="Fermer"><X className="w-5 h-5" /></button>
        </div>
        <div className="flex items-center gap-2 h-12 px-3 rounded-2xl bg-slate-950 border border-slate-700">
          <Search className="w-4 h-4 text-slate-500" />
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher…" className="flex-1 bg-transparent outline-none text-white text-[15px]" data-testid="mv-product-search" />
        </div>
        <div className="overflow-y-auto space-y-1 flex-1">
          {items.map((p) => (
            <button key={p.id} type="button" onClick={() => onPick(p)} className="w-full flex items-center justify-between px-3 h-12 rounded-xl hover:bg-slate-800 text-left" data-testid={`mv-pick-${p.id}`}>
              <span className="text-white text-[14px] font-semibold truncate">{p.name}</span>
              <span className="text-slate-400 text-[12px] flex-shrink-0 ml-2">{fmt(p.quantity)} {p.unit}</span>
            </button>
          ))}
          {items.length === 0 && <p className="text-slate-500 text-sm text-center py-6">Aucun produit</p>}
        </div>
      </div>
    </div>
  );
}

export default function MovementsSimpleTab({ currentUser }) {
  const [movs, setMovs] = useState(null);
  const [days, setDays] = useState(7);
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [picking, setPicking] = useState(false);
  const [target, setTarget] = useState(null);
  const isAdmin = currentUser?.role === "admin";

  const load = useCallback(async () => {
    try {
      const from = new Date(); from.setDate(from.getDate() - (days - 1)); from.setHours(0, 0, 0, 0);
      const r = await axios.get(`${API}/movements`, { params: { date_from: from.toISOString(), limit: 500 } });
      setMovs(r.data.movements || []);
    } catch (_) { toast.error("Impossible de charger les mouvements"); }
  }, [days]);
  useEffect(() => { load(); }, [load]);

  const list = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (movs || []).filter((m) => (filter === "all" || bucket(m.movement_type) === filter) && (!q || (m.product_name || "").toLowerCase().includes(q) || (m.reason || "").toLowerCase().includes(q)));
  }, [movs, filter, search]);

  const kpi = useMemo(() => {
    const k = { in: 0, out: 0, loss: 0, adj: 0 };
    (movs || []).forEach((m) => { k[bucket(m.movement_type)] += 1; });
    return k;
  }, [movs]);

  const groups = useMemo(() => {
    const map = new Map();
    list.forEach((m) => {
      const d = m.created_at ? parseISO(m.created_at) : new Date();
      const key = format(d, "yyyy-MM-dd");
      if (!map.has(key)) map.set(key, { date: d, items: [] });
      map.get(key).items.push(m);
    });
    return Array.from(map.values());
  }, [list]);

  const remove = async (m) => {
    if (!window.confirm(`Supprimer ce mouvement (${m.product_name}) ? Le stock ne sera pas recalculé.`)) return;
    try { await axios.delete(`${API}/movements/${m.id}`); toast.success("Mouvement supprimé"); load(); } catch (_) { toast.error("Erreur"); }
  };

  return (
    <div className="space-y-4" data-testid="movements-simple-tab">
      <div className="flex items-center gap-3">
        <MenuTile icon={ArrowUpDown} hex="#3b82f6" size="lg" active />
        <div className="flex-1 min-w-0">
          <h2 className="text-white font-black text-xl tracking-tight leading-tight">Mouvements</h2>
          <p className="text-slate-500 text-[12px]">Tout ce qui entre et sort du stock, jour par jour</p>
        </div>
        <button type="button" onClick={load} className="w-10 h-10 rounded-xl border border-slate-800 text-slate-400 hover:text-white flex items-center justify-center" aria-label="Actualiser" data-testid="mv-refresh"><RefreshCw className="w-4 h-4" /></button>
        <button type="button" onClick={() => setPicking(true)} className="h-10 px-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-[13px] font-bold flex items-center gap-1.5" data-testid="mv-new-btn"><Plus className="w-4 h-4" /><span className="hidden sm:inline">Nouveau mouvement</span></button>
      </div>

      <div className="grid grid-cols-4 gap-2">
        {[{ k: "in", label: "Entrées", hex: "#22c55e" }, { k: "out", label: "Sorties", hex: "#f43f5e" }, { k: "loss", label: "Pertes", hex: "#f59e0b" }, { k: "adj", label: "Ajustements", hex: "#3b82f6" }].map((c) => (
          <button key={c.k} type="button" onClick={() => setFilter(filter === c.k ? "all" : c.k)} className="rounded-2xl p-3 border text-left transition" style={{ background: `${c.hex}${filter === c.k ? "2a" : "12"}`, borderColor: filter === c.k ? c.hex : `${c.hex}40` }} data-testid={`mv-kpi-${c.k}`}>
            <p className="text-[9.5px] sm:text-[10px] uppercase tracking-[0.12em] font-bold truncate" style={{ color: c.hex }}>{c.label}</p>
            <p className="text-white font-black text-xl sm:text-2xl" style={{ fontFamily: "'JetBrains Mono', monospace" }}>{movs ? kpi[c.k] : "—"}</p>
          </button>
        ))}
      </div>

      <div className="flex flex-wrap gap-2 items-center">
        <div className="flex gap-1 p-1 rounded-xl bg-slate-900 border border-slate-800" data-testid="mv-period">
          {PERIODS.map((p) => (
            <button key={p.key} type="button" onClick={() => setDays(p.key)} className={`h-8 px-3 rounded-lg text-[12.5px] font-bold transition ${days === p.key ? "bg-slate-700 text-white" : "text-slate-400 hover:text-white"}`} data-testid={`mv-period-${p.key}`}>{p.label}</button>
          ))}
        </div>
        <div className="flex-1 min-w-[180px] flex items-center gap-2 h-10 px-3 rounded-xl bg-slate-900 border border-slate-800">
          <Search className="w-4 h-4 text-slate-500" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Produit ou motif…" className="flex-1 bg-transparent outline-none text-white text-[14px]" data-testid="mv-search" />
          {search && <button type="button" onClick={() => setSearch("")} className="text-slate-500 hover:text-white" aria-label="Effacer"><X className="w-4 h-4" /></button>}
        </div>
      </div>
      <div className="flex gap-2 overflow-x-auto pb-1" style={{ scrollbarWidth: "none" }}>
        {FILTERS.map((f) => (
          <button key={f.key} type="button" onClick={() => setFilter(f.key)} className="h-9 px-3.5 rounded-xl border text-[12.5px] font-bold whitespace-nowrap transition" style={filter === f.key ? { background: `${f.hex}22`, borderColor: f.hex, color: "#fff" } : { borderColor: "rgb(51,65,85)", color: "rgb(148,163,184)" }} data-testid={`mv-filter-${f.key}`}>{f.label}</button>
        ))}
      </div>

      {!movs ? (
        <p className="text-slate-500 text-sm text-center py-10">Chargement…</p>
      ) : groups.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-800 p-8 text-center" data-testid="mv-empty">
          <ArrowUpDown className="w-10 h-10 text-slate-600 mx-auto mb-2" />
          <p className="text-white font-bold">Aucun mouvement</p>
          <p className="text-slate-500 text-sm">Changez la période ou le filtre.</p>
        </div>
      ) : groups.map((g) => (
        <div key={g.date.toISOString()} className="space-y-1.5" data-testid="mv-day-group">
          <p className="text-[11px] uppercase tracking-[0.15em] font-bold text-slate-500 px-1 pt-1 capitalize">{dayLabel(g.date)} <span className="text-slate-600">· {g.items.length}</span></p>
          {g.items.map((m) => {
            const t = TYPE[m.movement_type] || { label: m.movement_type, icon: ArrowUpDown, hex: "#64748b", sign: "" };
            const q = Number(m.quantity) || 0;
            return (
              <div key={m.id} className="rounded-2xl bg-slate-900/80 border border-slate-800 p-3 flex items-center gap-3" data-testid={`mv-row-${m.id}`}>
                <MenuTile icon={t.icon} hex={t.hex} size="md" active={bucket(m.movement_type) !== "adj"} />
                <div className="flex-1 min-w-0">
                  <p className="text-white font-bold text-[14.5px] leading-tight truncate">{m.product_name}</p>
                  <p className="text-slate-500 text-[11.5px] truncate">
                    <span style={{ color: t.hex }} className="font-bold">{t.label}</span> · {m.created_at ? format(parseISO(m.created_at), "HH:mm") : ""}{m.user_name ? ` · ${m.user_name}` : ""}
                  </p>
                  {m.reason && <p className="text-slate-400 text-[11.5px] truncate">{m.reason}</p>}
                </div>
                <div className="text-right flex-shrink-0">
                  <p className="font-black text-lg leading-none" style={{ color: t.hex, fontFamily: "'JetBrains Mono', monospace" }}>{t.sign}{fmt(Math.abs(q))}<span className="text-slate-500 text-[11px] font-bold ml-1">{m.unit}</span></p>
                  {m.previous_quantity !== undefined && m.new_quantity !== undefined && (
                    <p className="text-slate-500 text-[11px] flex items-center justify-end gap-1" style={{ fontFamily: "'JetBrains Mono', monospace" }}>{fmt(m.previous_quantity)}<ChevronRight className="w-3 h-3" /><span className="text-slate-300 font-bold">{fmt(m.new_quantity)}</span></p>
                  )}
                </div>
                {isAdmin && (
                  <button type="button" onClick={() => remove(m)} className="w-9 h-9 rounded-xl text-slate-600 hover:text-rose-400 hover:bg-rose-500/10 flex items-center justify-center flex-shrink-0" aria-label="Supprimer" data-testid={`mv-delete-${m.id}`}><Trash2 className="w-4 h-4" /></button>
                )}
              </div>
            );
          })}
        </div>
      ))}

      {picking && <ProductPicker onClose={() => setPicking(false)} onPick={(p) => { setPicking(false); setTarget(p); }} />}
      {target && <MoveSheet product={target} onClose={() => setTarget(null)} onDone={() => { setTarget(null); load(); }} userName={currentUser?.full_name || currentUser?.username} />}
    </div>
  );
}
