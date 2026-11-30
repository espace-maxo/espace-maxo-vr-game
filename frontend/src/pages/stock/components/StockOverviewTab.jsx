import React, { useCallback, useEffect, useMemo, useState } from "react";
import axios from "axios";
import { toast } from "sonner";
import { Warehouse, Search, Plus, Minus, Equal, AlertTriangle, Hand, Loader2, Package, X, RefreshCw } from "lucide-react";
import { MenuTile } from "../../../components/admin/MenuTile";

const API = `${process.env.REACT_APP_BACKEND_URL}/api/stock`;
const fmt = (n, d = 2) => new Intl.NumberFormat("fr-FR", { maximumFractionDigits: d }).format(Number(n) || 0);

const STATUS = {
  rupture: { label: "Rupture", hex: "#f43f5e" },
  faible: { label: "Stock bas", hex: "#f59e0b" },
  normal: { label: "OK", hex: "#22c55e" },
};
const FILTERS = [
  { key: "all", label: "Tous", hex: "#3b82f6" },
  { key: "instock", label: "En stock", hex: "#22c55e" },
  { key: "low", label: "Stock bas", hex: "#f59e0b" },
  { key: "rupture", label: "Ruptures", hex: "#f43f5e" },
  { key: "manual", label: "Manuel", hex: "#a855f7" },
];
const ACTIONS = [
  { type: "entree", label: "Entrée", hint: "Ajouter au stock", icon: Plus, hex: "#22c55e" },
  { type: "sortie", label: "Sortie", hint: "Retirer du stock", icon: Minus, hex: "#f43f5e" },
  { type: "ajustement", label: "Fixer à", hint: "Quantité réelle comptée", icon: Equal, hex: "#3b82f6" },
];

export function MoveSheet({ product, onClose, onDone, userName }) {
  const [type, setType] = useState("entree");
  const [qty, setQty] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const act = ACTIONS.find((a) => a.type === type);
  const q = parseFloat(qty);
  const preview = type === "entree" ? product.quantity + (q || 0) : type === "sortie" ? Math.max(0, product.quantity - (q || 0)) : (q || 0);
  const submit = async () => {
    if (!(q >= 0) || (type !== "ajustement" && !(q > 0))) return toast.error("Quantité invalide");
    setBusy(true);
    try {
      await axios.post(`${API}/movements`, { product_id: product.id, movement_type: type, quantity: q, reason: reason || act.label, user_name: userName || "Stock" });
      toast.success(`${product.name} : ${fmt(preview)} ${product.unit}`);
      onDone();
    } catch (e) { toast.error(e?.response?.data?.detail || "Erreur"); }
    finally { setBusy(false); }
  };
  return (
    <div className="fixed inset-0 z-[300] flex items-end sm:items-center justify-center bg-slate-950/70 backdrop-blur-sm" onClick={onClose} data-testid="stock-move-sheet">
      <div className="w-full sm:max-w-md bg-slate-900 border border-slate-700 rounded-t-3xl sm:rounded-3xl p-4 space-y-4" onClick={(e) => e.stopPropagation()} style={{ paddingBottom: "max(16px, env(safe-area-inset-bottom))" }}>
        <div className="flex items-center gap-3">
          <MenuTile icon={Package} hex="#3b82f6" size="lg" active />
          <div className="flex-1 min-w-0">
            <p className="text-white font-black text-lg leading-tight truncate">{product.name}</p>
            <p className="text-slate-400 text-[12.5px]">Actuellement <span className="text-white font-bold">{fmt(product.quantity)} {product.unit}</span></p>
          </div>
          <button type="button" onClick={onClose} className="w-10 h-10 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 flex items-center justify-center" aria-label="Fermer" data-testid="stock-move-close"><X className="w-5 h-5" /></button>
        </div>
        <div className="grid grid-cols-3 gap-2">
          {ACTIONS.map((a) => (
            <button key={a.type} type="button" onClick={() => setType(a.type)} className="flex flex-col items-center gap-1.5 py-3 rounded-2xl border transition" style={type === a.type ? { background: `${a.hex}1f`, borderColor: a.hex } : { borderColor: "rgb(51,65,85)" }} data-testid={`stock-move-type-${a.type}`}>
              <MenuTile icon={a.icon} hex={a.hex} size="md" active={type === a.type} />
              <span className="text-white text-[13px] font-bold">{a.label}</span>
              <span className="text-slate-500 text-[10px] leading-tight text-center px-1">{a.hint}</span>
            </button>
          ))}
        </div>
        <input type="number" inputMode="decimal" min="0" step="any" autoFocus value={qty} onChange={(e) => setQty(e.target.value)} placeholder={type === "ajustement" ? `Quantité réelle (${product.unit})` : `Quantité (${product.unit})`} className="w-full h-14 rounded-2xl bg-slate-950 border border-slate-700 text-white px-4 text-xl font-bold outline-none focus:border-blue-400" style={{ fontFamily: "'JetBrains Mono', monospace" }} data-testid="stock-move-qty" />
        <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Motif (optionnel)" className="w-full h-12 rounded-2xl bg-slate-950 border border-slate-700 text-white px-4 text-[15px] outline-none focus:border-blue-400" data-testid="stock-move-reason" />
        <div className="flex items-center justify-between rounded-2xl bg-slate-950/70 border border-slate-800 px-4 py-3">
          <span className="text-slate-400 text-[12px] uppercase tracking-wider font-bold">Après</span>
          <span className="text-white font-black text-xl" style={{ fontFamily: "'JetBrains Mono', monospace" }} data-testid="stock-move-preview">{fmt(preview)} {product.unit}</span>
        </div>
        <button type="button" disabled={busy} onClick={submit} className="w-full h-14 rounded-2xl text-slate-950 font-black text-[16px] active:scale-[0.98] transition disabled:opacity-60" style={{ background: act.hex }} data-testid="stock-move-submit">
          {busy ? <Loader2 className="w-5 h-5 animate-spin inline" /> : `Valider ${act.label.toLowerCase()}`}
        </button>
      </div>
    </div>
  );
}

export default function StockOverviewTab({ currentUser, onGoProducts }) {
  const [products, setProducts] = useState(null);
  const [categories, setCategories] = useState([]);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [cat, setCat] = useState("");
  const [target, setTarget] = useState(null);

  const load = useCallback(async () => {
    try {
      const [p, c] = await Promise.all([axios.get(`${API}/products`), axios.get(`${API}/categories`)]);
      setProducts(p.data.products || []);
      setCategories(Array.isArray(c.data) ? c.data : (c.data.categories || []));
    } catch (_) { toast.error("Impossible de charger le stock"); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const list = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (products || [])
      .filter((p) => p.is_active !== false)
      .filter((p) => !q || (p.name || "").toLowerCase().includes(q) || (p.code || "").toLowerCase().includes(q))
      .filter((p) => !cat || p.category_id === cat)
      .filter((p) => filter === "all" || (filter === "instock" && Number(p.quantity) > 0) || (filter === "low" && p.statut === "faible") || (filter === "rupture" && p.statut === "rupture") || (filter === "manual" && p.manual_destock))
      .sort((a, b) => ({ rupture: 0, faible: 1 }[a.statut] ?? 2) - ({ rupture: 0, faible: 1 }[b.statut] ?? 2) || (a.name || "").localeCompare(b.name || ""));
  }, [products, search, cat, filter]);

  const kpi = useMemo(() => {
    const act = (products || []).filter((p) => p.is_active !== false);
    return {
      count: act.length,
      value: act.reduce((s, p) => s + (Number(p.quantity) || 0) * (Number(p.purchase_price) || 0), 0),
      low: act.filter((p) => p.statut === "faible").length,
      rupture: act.filter((p) => p.statut === "rupture").length,
    };
  }, [products]);

  return (
    <div className="space-y-4" data-testid="stock-overview-tab">
      <div className="flex items-center gap-3">
        <MenuTile icon={Warehouse} hex="#3b82f6" size="lg" active />
        <div className="flex-1 min-w-0">
          <h2 className="text-white font-black text-xl tracking-tight leading-tight">État du stock</h2>
          <p className="text-slate-500 text-[12px]">Touchez un produit pour faire une entrée, une sortie ou fixer la quantité réelle</p>
        </div>
        <button type="button" onClick={load} className="w-10 h-10 rounded-xl border border-slate-800 text-slate-400 hover:text-white flex items-center justify-center" aria-label="Actualiser" data-testid="stock-overview-refresh"><RefreshCw className="w-4 h-4" /></button>
        {onGoProducts && (
          <button type="button" onClick={onGoProducts} className="h-10 px-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-[13px] font-bold flex items-center gap-1.5" data-testid="stock-overview-new-product"><Plus className="w-4 h-4" /><span className="hidden sm:inline">Nouveau produit</span></button>
        )}
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
        {[
          { label: "Produits", value: kpi.count, hex: "#3b82f6" },
          { label: "Valeur du stock", value: `${fmt(kpi.value, 0)} F`, hex: "#10b981" },
          { label: "Stock bas", value: kpi.low, hex: "#f59e0b" },
          { label: "Ruptures", value: kpi.rupture, hex: "#f43f5e" },
        ].map((k) => (
          <div key={k.label} className="rounded-2xl p-3 border" style={{ background: `${k.hex}12`, borderColor: `${k.hex}40` }} data-testid={`stock-kpi-${k.label}`}>
            <p className="text-[10px] uppercase tracking-[0.15em] font-bold" style={{ color: k.hex }}>{k.label}</p>
            <p className="text-white font-black text-xl sm:text-2xl truncate" style={{ fontFamily: "'JetBrains Mono', monospace" }}>{products ? k.value : "—"}</p>
          </div>
        ))}
      </div>

      <div className="flex items-center gap-2 h-12 px-3 rounded-2xl bg-slate-900 border border-slate-800">
        <Search className="w-4 h-4 text-slate-500" />
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Rechercher un produit…" className="flex-1 bg-transparent outline-none text-white text-[15px]" data-testid="stock-overview-search" />
        {search && <button type="button" onClick={() => setSearch("")} className="text-slate-500 hover:text-white" aria-label="Effacer"><X className="w-4 h-4" /></button>}
      </div>
      <div className="flex gap-2 overflow-x-auto pb-1" style={{ scrollbarWidth: "none" }}>
        {FILTERS.map((f) => (
          <button key={f.key} type="button" onClick={() => setFilter(f.key)} className="h-10 px-4 rounded-xl border text-[13px] font-bold whitespace-nowrap transition" style={filter === f.key ? { background: `${f.hex}22`, borderColor: f.hex, color: "#fff" } : { borderColor: "rgb(51,65,85)", color: "rgb(148,163,184)" }} data-testid={`stock-overview-filter-${f.key}`}>{f.label}</button>
        ))}
        {categories.length > 0 && (
          <select value={cat} onChange={(e) => setCat(e.target.value)} className="h-10 px-3 rounded-xl bg-slate-900 border border-slate-700 text-slate-200 text-[13px] font-semibold outline-none" data-testid="stock-overview-category">
            <option value="">Toutes catégories</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        )}
      </div>

      {!products ? (
        <p className="text-slate-500 text-sm text-center py-10">Chargement…</p>
      ) : list.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-800 p-8 text-center" data-testid="stock-overview-empty">
          <Package className="w-10 h-10 text-slate-600 mx-auto mb-2" />
          <p className="text-white font-bold">Aucun produit</p>
          <p className="text-slate-500 text-sm">Les achats validés en caisse créent automatiquement les produits.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
          {list.map((p) => {
            const st = STATUS[p.statut] || STATUS.normal;
            return (
              <button key={p.id} type="button" onClick={() => setTarget(p)} className="text-left rounded-2xl bg-slate-900/80 border border-slate-800 hover:border-slate-600 p-3.5 flex items-center gap-3 active:scale-[0.99] transition" data-testid={`stock-product-${p.id}`}>
                <MenuTile icon={p.manual_destock ? Hand : p.statut === "rupture" || p.statut === "faible" ? AlertTriangle : Package} hex={p.manual_destock ? "#a855f7" : st.hex} size="lg" active={p.statut !== "normal"} />
                <div className="flex-1 min-w-0">
                  <p className="text-white font-bold text-[15px] leading-tight truncate">{p.name}</p>
                  <p className="text-slate-500 text-[11.5px] truncate">{p.category_name || categories.find((c) => c.id === p.category_id)?.name || "Sans catégorie"}{p.purchase_price ? ` · ${fmt(p.purchase_price, 0)} F/${p.unit}` : ""}</p>
                  <span className="inline-block mt-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide" style={{ color: st.hex, background: `${st.hex}1f`, border: `1px solid ${st.hex}55` }}>{st.label}{p.stock_min ? ` · min ${fmt(p.stock_min)}` : ""}</span>
                </div>
                <div className="text-right flex-shrink-0">
                  <p className="text-white font-black text-2xl leading-none" style={{ fontFamily: "'JetBrains Mono', monospace" }}>{fmt(p.quantity)}</p>
                  <p className="text-slate-400 text-[12px] font-bold">{p.unit}</p>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {target && <MoveSheet product={target} onClose={() => setTarget(null)} onDone={() => { setTarget(null); load(); }} userName={currentUser?.full_name || currentUser?.username} />}
    </div>
  );
}
