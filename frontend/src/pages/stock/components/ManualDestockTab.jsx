import React, { useCallback, useEffect, useMemo, useState } from "react";
import axios from "axios";
import { toast } from "sonner";
import { format, parseISO } from "date-fns";
import { fr } from "date-fns/locale";
import { Hand, MinusCircle, Plus, RefreshCw, Search, TrendingDown, Loader2, X } from "lucide-react";
import { MenuTile } from "../../../components/admin/MenuTile";

const API = `${process.env.REACT_APP_BACKEND_URL}/api/stock`;
const fmt = (n, d = 2) => new Intl.NumberFormat("fr-FR", { maximumFractionDigits: d }).format(Number(n) || 0);
const dateFr = (iso) => (iso ? format(parseISO(iso), "d MMM", { locale: fr }) : "—");

function ProductCard({ p, onConsume, onRemove, busy }) {
  const [qty, setQty] = useState("");
  const low = p.statut === "faible" || p.statut === "rupture";
  const hex = low ? "#f43f5e" : "#a855f7";
  return (
    <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-3.5" data-testid={`manual-product-${p.id}`}>
      <div className="flex items-start gap-3">
        <MenuTile icon={Hand} hex={hex} size="lg" active={low} />
        <div className="flex-1 min-w-0">
          <p className="text-white font-bold text-[15px] leading-tight truncate">{p.name}</p>
          <p className="text-[12px] text-slate-500 truncate">{p.category_name || "Sans catégorie"}</p>
          <p className="mt-1 text-white font-black text-2xl leading-none" style={{ fontFamily: "'JetBrains Mono', monospace" }}>
            {fmt(p.quantity)} <span className="text-slate-400 text-sm font-bold">{p.unit}</span>
          </p>
        </div>
        <button type="button" onClick={() => onRemove(p)} className="w-9 h-9 rounded-xl text-slate-500 hover:text-white hover:bg-slate-800 flex items-center justify-center" title="Retirer du suivi manuel" data-testid={`manual-remove-${p.id}`}>
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="mt-3 grid grid-cols-3 gap-2 text-center">
        <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-2">
          <p className="text-[9.5px] uppercase tracking-wider text-slate-500 font-bold">Stock moyen / jour</p>
          <p className="text-amber-300 font-black text-[15px]" style={{ fontFamily: "'JetBrains Mono', monospace" }} data-testid={`manual-avg-${p.id}`}>{p.avg_daily ? fmt(p.avg_daily) : "—"}</p>
          <p className="text-[9.5px] text-slate-500">{p.unit}/jour</p>
        </div>
        <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-2">
          <p className="text-[9.5px] uppercase tracking-wider text-slate-500 font-bold">Couverture</p>
          <p className={`font-black text-[15px] ${p.coverage_days !== null && p.coverage_days < 3 ? "text-rose-300" : "text-emerald-300"}`} style={{ fontFamily: "'JetBrains Mono', monospace" }}>{p.coverage_days !== null && p.coverage_days !== undefined ? `${fmt(p.coverage_days, 1)} j` : "—"}</p>
          <p className="text-[9.5px] text-slate-500">restants</p>
        </div>
        <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-2">
          <p className="text-[9.5px] uppercase tracking-wider text-slate-500 font-bold">Dernier appro</p>
          <p className="text-white font-black text-[15px]">{dateFr(p.last_entry_at)}</p>
          <p className="text-[9.5px] text-slate-500">{p.last_entry_qty ? `+${fmt(p.last_entry_qty)} ${p.unit}` : "—"}</p>
        </div>
      </div>
      {p.previous_cycle && (
        <p className="mt-2 text-[11px] text-slate-500">
          Dernier cycle : {fmt(p.previous_cycle.start_qty)} → {fmt(p.previous_cycle.end_qty)} {p.unit} en {p.previous_cycle.days} j ({dateFr(p.previous_cycle.from)} → {dateFr(p.previous_cycle.to)})
        </p>
      )}

      <div className="mt-3 grid grid-cols-[1fr_auto] gap-2">
        <input
          type="number"
          inputMode="decimal"
          min="0"
          step="any"
          value={qty}
          onChange={(e) => setQty(e.target.value)}
          placeholder={`Quantité consommée (${p.unit})`}
          className="h-12 min-w-0 w-full rounded-xl bg-slate-950 border border-slate-700 text-white px-3 text-[15px] outline-none focus:border-purple-400"
          data-testid={`manual-consume-input-${p.id}`}
        />
        <button
          type="button"
          disabled={busy || !(parseFloat(qty) > 0)}
          onClick={async () => { await onConsume(p, parseFloat(qty)); setQty(""); }}
          className="h-12 px-4 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-black text-[14px] disabled:opacity-40 active:scale-95 transition flex items-center gap-1.5"
          data-testid={`manual-consume-btn-${p.id}`}
        >
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <><MinusCircle className="w-4 h-4" /> Déstocker</>}
        </button>
      </div>
    </div>
  );
}

export default function ManualDestockTab({ currentUser }) {
  const [data, setData] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [adding, setAdding] = useState(false);
  const [search, setSearch] = useState("");
  const [candidates, setCandidates] = useState([]);

  const load = useCallback(async () => {
    try { setData((await axios.get(`${API}/manual-destock`)).data); }
    catch (_) { toast.error("Impossible de charger le déstockage manuel"); }
  }, []);
  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!adding) return;
    const t = setTimeout(async () => {
      try {
        const r = await axios.get(`${API}/products`, { params: { search: search || undefined, limit: 30 } });
        const arr = Array.isArray(r.data) ? r.data : (r.data.products || r.data.items || []);
        setCandidates(arr.filter((p) => !p.manual_destock).slice(0, 30));
      } catch (_) { setCandidates([]); }
    }, 250);
    return () => clearTimeout(t);
  }, [adding, search]);

  const setManual = async (p, manual) => {
    try {
      await axios.patch(`${API}/products/${p.id}/manual-destock`, { manual });
      toast.success(manual ? `${p.name} ajouté au déstockage manuel` : `${p.name} retiré du suivi manuel`);
      setAdding(false); setSearch("");
      await load();
    } catch (_) { toast.error("Erreur"); }
  };
  const onConsume = async (p, q) => {
    setBusyId(p.id);
    try {
      await axios.post(`${API}/manual-destock/${p.id}/consume`, { quantity: q, user_name: currentUser?.full_name || currentUser?.username || "" });
      toast.success(`${p.name} : −${fmt(q)} ${p.unit}`);
      await load();
    } catch (e) { toast.error(e?.response?.data?.detail || "Erreur"); }
    finally { setBusyId(null); }
  };

  const items = useMemo(() => data?.items || [], [data]);

  return (
    <div className="space-y-4" data-testid="manual-destock-tab">
      <div className="flex items-center gap-3">
        <MenuTile icon={Hand} hex="#a855f7" size="lg" active />
        <div className="flex-1 min-w-0">
          <h2 className="text-white font-black text-xl tracking-tight leading-tight">Déstockage manuel</h2>
          <p className="text-slate-500 text-[12px]">Produits non déstockés automatiquement · stock moyen = (stock après appro − stock actuel) ÷ jours</p>
        </div>
        <button type="button" onClick={load} className="w-10 h-10 rounded-xl border border-slate-800 text-slate-400 hover:text-white flex items-center justify-center" aria-label="Actualiser" data-testid="manual-refresh">
          <RefreshCw className="w-4 h-4" />
        </button>
      </div>

      <div className="grid grid-cols-3 gap-2">
        {[
          { label: "Produits suivis", value: data?.count ?? "—", hex: "#a855f7" },
          { label: "Valeur", value: data ? `${fmt(data.total_value, 0)} F` : "—", hex: "#10b981" },
          { label: "Stock bas", value: data?.low_count ?? "—", hex: "#f43f5e" },
        ].map((k) => (
          <div key={k.label} className="rounded-2xl p-3 border" style={{ background: `${k.hex}12`, borderColor: `${k.hex}40` }}>
            <p className="text-[10px] uppercase tracking-[0.15em] font-bold" style={{ color: k.hex }}>{k.label}</p>
            <p className="text-white font-black text-xl sm:text-2xl truncate" style={{ fontFamily: "'JetBrains Mono', monospace" }}>{k.value}</p>
          </div>
        ))}
      </div>

      <button type="button" onClick={() => setAdding((v) => !v)} className="w-full h-12 rounded-2xl border border-dashed border-purple-500/50 text-purple-200 font-bold text-[14px] flex items-center justify-center gap-2 hover:bg-purple-500/10 transition" data-testid="manual-add-toggle">
        <Plus className="w-5 h-5" /> Ajouter un produit au suivi manuel
      </button>
      {adding && (
        <div className="rounded-2xl bg-slate-900 border border-slate-800 p-3 space-y-2" data-testid="manual-add-panel">
          <div className="flex items-center gap-2 h-12 px-3 rounded-xl bg-slate-950 border border-slate-700">
            <Search className="w-4 h-4 text-slate-500" />
            <input autoFocus value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Rechercher un produit du stock…" className="flex-1 bg-transparent outline-none text-white text-[15px]" data-testid="manual-add-search" />
          </div>
          <div className="max-h-64 overflow-y-auto space-y-1">
            {candidates.map((p) => (
              <button key={p.id} type="button" onClick={() => setManual(p, true)} className="w-full flex items-center justify-between px-3 h-11 rounded-xl hover:bg-slate-800 text-left" data-testid={`manual-add-${p.id}`}>
                <span className="text-white text-[14px] font-semibold truncate">{p.name}</span>
                <span className="text-slate-400 text-[12px] flex-shrink-0">{fmt(p.quantity)} {p.unit}</span>
              </button>
            ))}
            {candidates.length === 0 && <p className="text-slate-500 text-sm text-center py-4">Aucun produit</p>}
          </div>
        </div>
      )}

      {!data ? (
        <p className="text-slate-500 text-sm text-center py-10">Chargement…</p>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-800 p-8 text-center" data-testid="manual-empty">
          <TrendingDown className="w-10 h-10 text-purple-400 mx-auto mb-2" />
          <p className="text-white font-bold">Aucun produit en suivi manuel</p>
          <p className="text-slate-500 text-sm">Depuis « Arrivages », marquez un produit « ne se portionne pas », ou ajoutez-le ici.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {items.map((p) => <ProductCard key={p.id} p={p} onConsume={onConsume} onRemove={(x) => setManual(x, false)} busy={busyId === p.id} />)}
        </div>
      )}
    </div>
  );
}
