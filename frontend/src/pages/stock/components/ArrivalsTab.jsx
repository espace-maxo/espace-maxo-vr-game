import React, { useCallback, useEffect, useState } from "react";
import axios from "axios";
import { toast } from "sonner";
import { format, parseISO } from "date-fns";
import { fr } from "date-fns/locale";
import { PackageCheck, Scale, Hand, Droplets, CheckCircle2, RefreshCw, Loader2 } from "lucide-react";
import { MenuTile } from "../../../components/admin/MenuTile";

const API = `${process.env.REACT_APP_BACKEND_URL}/api/stock`;
const fmt = (n) => new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 }).format(Number(n) || 0);

const FILTERS = [
  { key: "to_portion", label: "À portionner", hex: "#f59e0b" },
  { key: "all", label: "Tous", hex: "#3b82f6" },
  { key: "done", label: "Portionnés", hex: "#22c55e" },
  { key: "manual", label: "Manuel", hex: "#a855f7" },
];

function ArrivalCard({ a, onPortion, onManual, busy }) {
  const [portions, setPortions] = useState("");
  const status = a.portioned ? "done" : a.manual_destock ? "manual" : a.is_liquid ? "liquid" : "todo";
  const hex = { done: "#22c55e", manual: "#a855f7", liquid: "#06b6d4", todo: "#f59e0b" }[status];
  const Icon = { done: CheckCircle2, manual: Hand, liquid: Droplets, todo: Scale }[status];
  const label = { done: `Portionné · ${fmt(a.portions_obtained)} portions`, manual: "Déstockage manuel", liquid: "Liquide — pas de portion", todo: "À portionner" }[status];
  return (
    <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-3.5" data-testid={`arrival-${a.movement_id}`}>
      <div className="flex items-start gap-3">
        <MenuTile icon={Icon} hex={hex} size="lg" active={status === "todo"} />
        <div className="flex-1 min-w-0">
          <p className="text-white font-bold text-[15px] leading-tight truncate">{a.product_name}</p>
          <p className="text-slate-400 text-[12.5px] mt-0.5">
            <span className="text-white font-semibold">{fmt(a.quantity)} {a.unit}</span>
            {a.unit_price > 0 && <> · {fmt(a.unit_price)} F/u</>}
            {a.supplier && <> · {a.supplier}</>}
          </p>
          <p className="text-slate-500 text-[11px] mt-0.5">
            {a.created_at ? format(parseISO(a.created_at), "EEE d MMM · HH:mm", { locale: fr }) : ""} · Stock actuel : {fmt(a.product_quantity)} {a.product_unit}
          </p>
          <span className="inline-flex items-center gap-1 mt-2 px-2 py-0.5 rounded-full text-[10.5px] font-bold uppercase tracking-wide" style={{ color: hex, background: `${hex}1f`, border: `1px solid ${hex}55` }}>
            {label}
          </span>
        </div>
      </div>
      {status === "todo" && (
        <div className="mt-3 grid grid-cols-[1fr_auto] gap-2">
          <input
            type="number"
            inputMode="decimal"
            min="0"
            step="any"
            value={portions}
            onChange={(e) => setPortions(e.target.value)}
            placeholder={a.expected_portions ? `≈ ${fmt(a.expected_portions)} portions attendues` : a.portions_per_unit ? `≈ ${fmt(a.quantity * a.portions_per_unit)} portions attendues` : "Nombre de portions obtenues"}
            className="h-12 min-w-0 w-full rounded-xl bg-slate-950 border border-slate-700 text-white px-3 text-[15px] outline-none focus:border-amber-400"
            data-testid={`arrival-portions-input-${a.movement_id}`}
          />
          <button
            type="button"
            disabled={busy || !(parseFloat(portions) > 0)}
            onClick={() => onPortion(a, parseFloat(portions))}
            className="h-12 px-4 rounded-xl bg-amber-500 text-slate-950 font-black text-[14px] disabled:opacity-40 active:scale-95 transition"
            data-testid={`arrival-portion-btn-${a.movement_id}`}
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : "Portionner"}
          </button>
          <button
            type="button"
            onClick={() => onManual(a, true)}
            className="col-span-2 h-10 rounded-xl border border-slate-700 text-slate-300 text-[13px] font-semibold hover:border-purple-400/60 hover:text-purple-200 transition"
            data-testid={`arrival-manual-btn-${a.movement_id}`}
          >
            <Hand className="w-4 h-4 inline mr-1.5 -mt-0.5" /> Ne se portionne pas → suivi en déstockage manuel
          </button>
        </div>
      )}
      {status === "manual" && (
        <button type="button" onClick={() => onManual(a, false)} className="mt-3 h-10 w-full rounded-xl border border-slate-700 text-slate-400 text-[12.5px] font-semibold hover:text-white transition" data-testid={`arrival-unmanual-btn-${a.movement_id}`}>
          Retirer du déstockage manuel
        </button>
      )}
    </div>
  );
}

export default function ArrivalsTab({ currentUser }) {
  const [data, setData] = useState(null);
  const [filter, setFilter] = useState("to_portion");
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(async () => {
    try {
      const r = await axios.get(`${API}/arrivals`, { params: { days: 45 } });
      setData(r.data);
    } catch (_) { toast.error("Impossible de charger les arrivages"); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const onPortion = async (a, portions) => {
    setBusyId(a.movement_id);
    try {
      const r = await axios.post(`${API}/arrivals/${a.movement_id}/portion`, { portions_obtained: portions, user_name: currentUser?.full_name || currentUser?.username || "" });
      toast.success(`${a.product_name} : ${fmt(portions)} portions en stock (×${fmt(r.data.portions_per_unit)} par ${a.unit})`);
      await load();
    } catch (e) { toast.error(e?.response?.data?.detail || "Erreur de portionnement"); }
    finally { setBusyId(null); }
  };
  const onManual = async (a, manual) => {
    try {
      await axios.patch(`${API}/products/${a.product_id}/manual-destock`, { manual });
      toast.success(manual ? `${a.product_name} suivi en déstockage manuel` : `${a.product_name} retiré du suivi manuel`);
      await load();
    } catch (_) { toast.error("Erreur"); }
  };

  const list = (data?.arrivals || []).filter((a) => {
    if (filter === "to_portion") return !a.portioned && !a.manual_destock && !a.is_liquid;
    if (filter === "done") return a.portioned;
    if (filter === "manual") return a.manual_destock;
    return true;
  });

  return (
    <div className="space-y-4" data-testid="arrivals-tab">
      <div className="flex items-center gap-3">
        <MenuTile icon={PackageCheck} hex="#f59e0b" size="lg" active />
        <div className="flex-1 min-w-0">
          <h2 className="text-white font-black text-xl tracking-tight leading-tight">Arrivages</h2>
          <p className="text-slate-500 text-[12px]">Achats validés en caisse, entrés en stock · 45 derniers jours</p>
        </div>
        <button type="button" onClick={load} className="w-10 h-10 rounded-xl border border-slate-800 text-slate-400 hover:text-white flex items-center justify-center" aria-label="Actualiser" data-testid="arrivals-refresh">
          <RefreshCw className="w-4 h-4" />
        </button>
      </div>

      <div className="grid grid-cols-3 gap-2">
        {[
          { label: "À portionner", value: data?.to_portion_count ?? "—", hex: "#f59e0b" },
          { label: "Arrivages", value: data?.count ?? "—", hex: "#3b82f6" },
          { label: "Suivi manuel", value: data?.manual_count ?? "—", hex: "#a855f7" },
        ].map((k) => (
          <div key={k.label} className="rounded-2xl p-3 border" style={{ background: `${k.hex}12`, borderColor: `${k.hex}40` }} data-testid={`arrivals-kpi-${k.label}`}>
            <p className="text-[10px] uppercase tracking-[0.15em] font-bold" style={{ color: k.hex }}>{k.label}</p>
            <p className="text-white font-black text-2xl" style={{ fontFamily: "'JetBrains Mono', monospace" }}>{k.value}</p>
          </div>
        ))}
      </div>

      <div className="flex gap-2 overflow-x-auto pb-1" style={{ scrollbarWidth: "none" }}>
        {FILTERS.map((f) => (
          <button key={f.key} type="button" onClick={() => setFilter(f.key)} className="h-10 px-4 rounded-xl border text-[13px] font-bold whitespace-nowrap transition" style={filter === f.key ? { background: `${f.hex}22`, borderColor: f.hex, color: "#fff" } : { borderColor: "rgb(51,65,85)", color: "rgb(148,163,184)" }} data-testid={`arrivals-filter-${f.key}`}>
            {f.label}
          </button>
        ))}
      </div>

      {!data ? (
        <p className="text-slate-500 text-sm text-center py-10">Chargement…</p>
      ) : list.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-800 p-8 text-center" data-testid="arrivals-empty">
          <CheckCircle2 className="w-10 h-10 text-emerald-400 mx-auto mb-2" />
          <p className="text-white font-bold">Rien à traiter</p>
          <p className="text-slate-500 text-sm">Les prochains achats validés en caisse apparaîtront ici.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {list.map((a) => <ArrivalCard key={a.movement_id} a={a} onPortion={onPortion} onManual={onManual} busy={busyId === a.movement_id} />)}
        </div>
      )}
    </div>
  );
}
