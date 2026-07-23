/**
 * AchatsDashboard — Tableau de bord pro des Achats
 *
 * Hiérarchie visuelle :
 *   • Ligne 1 (grand format) : Total du mois · À payer · À traiter · À réceptionner
 *   • Ligne 2 (format compact) : Moyenne/jour · Top catégorie · Top fournisseur · Catégories
 */
import React, { useEffect, useState } from "react";
import axios from "axios";
import {
  Wallet, ClipboardList, PackageCheck, AlertTriangle,
  TrendingUp, Award, Truck, Loader2, RefreshCw, Layers,
} from "lucide-react";

const API = (process.env.REACT_APP_BACKEND_URL || "") + "/api";
const fmt = (n) => Math.round(n || 0).toLocaleString("fr-FR");

const KPI_STYLES = {
  emerald: { border: "#10b981", accent: "rgba(16,185,129,0.14)", text: "text-emerald-300", iconBg: "bg-emerald-500/15" },
  amber:   { border: "#f59e0b", accent: "rgba(245,158,11,0.14)", text: "text-amber-300",   iconBg: "bg-amber-500/15" },
  rose:    { border: "#f43f5e", accent: "rgba(244,63,94,0.14)",  text: "text-rose-300",    iconBg: "bg-rose-500/15" },
  sky:     { border: "#0ea5e9", accent: "rgba(14,165,233,0.14)", text: "text-sky-300",     iconBg: "bg-sky-500/15" },
  violet:  { border: "#a78bfa", accent: "rgba(167,139,250,0.14)",text: "text-violet-300",  iconBg: "bg-violet-500/15" },
  slate:   { border: "#64748b", accent: "rgba(100,116,139,0.14)",text: "text-slate-300",   iconBg: "bg-slate-500/15" },
};

/** Grande carte KPI — pour les indicateurs prioritaires (responsive) */
function KpiCardLarge({ color = "slate", icon: Icon, label, value, hint, testid }) {
  const s = KPI_STYLES[color] || KPI_STYLES.slate;
  return (
    <div
      className="relative overflow-hidden rounded-2xl p-3 sm:p-4 border transition-transform hover:-translate-y-0.5 min-w-0"
      style={{
        background: `linear-gradient(135deg, ${s.accent}, rgba(15,23,42,0.85))`,
        borderColor: "rgba(71,85,105,0.5)",
        borderLeft: `4px solid ${s.border}`,
      }}
      data-testid={testid}
    >
      <div className="flex items-start justify-between gap-2 sm:gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-[10px] sm:text-[10.5px] font-extrabold uppercase tracking-[0.13em] sm:tracking-[0.15em] text-slate-400 leading-tight">
            {label}
          </p>
          <p className={`font-black font-mono mt-1.5 sm:mt-2 truncate text-[18px] sm:text-[26px] lg:text-[28px] leading-[1.05] tracking-[-0.02em] ${s.text}`}>
            {value}
          </p>
          {hint && (
            <p className="text-[10.5px] sm:text-[11.5px] text-slate-400 mt-1 sm:mt-1.5 truncate font-medium">
              {hint}
            </p>
          )}
        </div>
        <div className={`shrink-0 w-8 h-8 sm:w-10 sm:h-10 rounded-lg sm:rounded-xl ${s.iconBg} flex items-center justify-center`}>
          <Icon className={`w-4 h-4 sm:w-5 sm:h-5 ${s.text}`} strokeWidth={2.2} />
        </div>
      </div>
    </div>
  );
}

/** Tuile compacte — pour les indicateurs secondaires (2ᵉ ligne) */
function KpiTileCompact({ color = "slate", icon: Icon, label, value, hint, testid }) {
  const s = KPI_STYLES[color] || KPI_STYLES.slate;
  return (
    <div
      className="flex items-center gap-3 p-3 rounded-xl bg-slate-800/40 border border-slate-700/50 transition-colors hover:bg-slate-800/60"
      style={{ borderLeft: `3px solid ${s.border}` }}
      data-testid={testid}
    >
      <div className={`shrink-0 w-9 h-9 rounded-lg ${s.iconBg} flex items-center justify-center`}>
        <Icon className={`w-4 h-4 ${s.text}`} strokeWidth={2.2} />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400 leading-tight">{label}</p>
        <p className={`font-black text-[15px] leading-tight font-mono mt-0.5 truncate ${s.text}`}>{value}</p>
        {hint && <p className="text-[10.5px] text-slate-500 mt-0.5 truncate">{hint}</p>}
      </div>
    </div>
  );
}

export default function AchatsDashboard() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const r = await axios.get(`${API}/expenses/dashboard`);
      setData(r.data);
    } catch (_) { /* silent */ }
    finally { setLoading(false); }
  };

  useEffect(() => {
    load();
    const t = setInterval(load, 60000); // refresh 1min
    return () => clearInterval(t);
  }, []);

  if (!data) {
    return (
      <div className="p-4 rounded-xl bg-slate-900/40 border border-dashed border-slate-700 text-slate-500 text-center text-[13px]">
        <Loader2 className="w-4 h-4 animate-spin inline mr-2" /> Chargement du tableau de bord…
      </div>
    );
  }

  return (
    <div className="space-y-3" data-testid="achats-dashboard">
      <div className="flex items-center justify-between px-1">
        <p className="text-[11px] uppercase tracking-[0.14em] font-extrabold text-purple-300 flex items-center gap-2">
          <span className="inline-block w-1.5 h-1.5 rounded-full bg-purple-400 animate-pulse" />
          Tableau de bord — {data.period}
        </p>
        <button
          type="button"
          onClick={load}
          disabled={loading}
          className="w-8 h-8 rounded-lg flex items-center justify-center bg-slate-800/60 border border-slate-700 text-slate-400 hover:text-white hover:bg-slate-700/70 transition-colors"
          title="Actualiser"
          data-testid="achats-dashboard-refresh"
        >
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" strokeWidth={2.4} />}
        </button>
      </div>

      {/* LIGNE 1 — KPI prioritaires (grand format) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCardLarge
          color="emerald"
          icon={Wallet}
          label="Total du mois"
          value={`${fmt(data.total_month)} F`}
          hint={`${data.count_month} achat${data.count_month > 1 ? 's' : ''}`}
          testid="kpi-total-month"
        />
        <KpiCardLarge
          color="amber"
          icon={ClipboardList}
          label="À traiter"
          value={`${fmt(data.to_process.total)} F`}
          hint={`${data.to_process.count} demande${data.to_process.count > 1 ? 's' : ''} en attente`}
          testid="kpi-to-process"
        />
        <KpiCardLarge
          color="rose"
          icon={AlertTriangle}
          label="À payer"
          value={`${fmt(data.to_pay.total)} F`}
          hint={`${data.to_pay.count} facture${data.to_pay.count > 1 ? 's' : ''}`}
          testid="kpi-to-pay"
        />
        <KpiCardLarge
          color="sky"
          icon={PackageCheck}
          label="À réceptionner"
          value={`${fmt(data.to_receive.total)} F`}
          hint={`${data.to_receive.count} attendu${data.to_receive.count > 1 ? 's' : ''}`}
          testid="kpi-to-receive"
        />
      </div>

      {/* LIGNE 2 — KPI secondaires (compact) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        <KpiTileCompact
          color="violet"
          icon={TrendingUp}
          label="Moyenne / jour"
          value={`${fmt(data.avg_daily)} F`}
          hint="Depuis le début du mois"
        />
        <KpiTileCompact
          color="emerald"
          icon={Award}
          label="Top catégorie"
          value={data.top_category.name}
          hint={`${fmt(data.top_category.total)} F`}
        />
        <KpiTileCompact
          color="sky"
          icon={Truck}
          label="Top fournisseur"
          value={(data.top_supplier.name || "—").slice(0, 22)}
          hint={`${fmt(data.top_supplier.total)} F`}
        />
        {data.categories_breakdown && data.categories_breakdown.length > 0 ? (
          <KpiTileCompact
            color="slate"
            icon={Layers}
            label="Catégories"
            value={data.categories_breakdown.length}
            hint={data.categories_breakdown.slice(0, 3).map(c => c.category).join(" · ")}
          />
        ) : (
          <KpiTileCompact color="slate" icon={Layers} label="Catégories" value="—" hint="Aucun achat classé" />
        )}
      </div>
    </div>
  );
}
