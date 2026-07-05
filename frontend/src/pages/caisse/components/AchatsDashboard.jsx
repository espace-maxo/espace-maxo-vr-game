/**
 * AchatsDashboard — 7 KPI en tête du menu Achats
 *
 * Charge /api/expenses/dashboard et affiche les KPI clefs du mois :
 *   Total du mois · À payer · À réceptionner · À traiter · Moyenne journalière
 *   Top catégorie · Top fournisseur
 */
import React, { useEffect, useState } from "react";
import axios from "axios";
import {
  Wallet, ClipboardList, PackageCheck, AlertTriangle,
  TrendingUp, Award, Truck, Loader2, RefreshCw,
} from "lucide-react";

const API = (process.env.REACT_APP_BACKEND_URL || "") + "/api";
const fmt = (n) => Math.round(n || 0).toLocaleString("fr-FR");

const KPI_STYLES = {
  emerald: { border: "#10b981", text: "text-emerald-300" },
  amber:   { border: "#f59e0b", text: "text-amber-300" },
  rose:    { border: "#f43f5e", text: "text-rose-300" },
  sky:     { border: "#0ea5e9", text: "text-sky-300" },
  violet:  { border: "#a78bfa", text: "text-violet-300" },
  slate:   { border: "#64748b", text: "text-slate-300" },
};

function KpiTile({ color = "slate", icon: Icon, label, value, hint, testid }) {
  const s = KPI_STYLES[color] || KPI_STYLES.slate;
  return (
    <div
      className="flex items-center gap-2.5 p-3 rounded-xl bg-slate-800/50 border border-slate-700/50"
      style={{ borderLeft: `3px solid ${s.border}` }}
      data-testid={testid}
    >
      <Icon className={`w-5 h-5 flex-shrink-0 ${s.text}`} strokeWidth={2.2} />
      <div className="min-w-0 flex-1">
        <p className="text-[9.5px] font-bold uppercase tracking-[0.13em] text-slate-400 leading-tight">{label}</p>
        <p className={`font-black text-[15px] leading-tight font-mono ${s.text}`}>{value}</p>
        {hint && <p className="text-[9.5px] text-slate-500 mt-0.5 truncate">{hint}</p>}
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
      <div className="p-3 rounded-xl bg-slate-900/40 border border-dashed border-slate-700 text-slate-500 text-center text-[12px]">
        <Loader2 className="w-4 h-4 animate-spin inline mr-2" /> Chargement du tableau de bord…
      </div>
    );
  }

  return (
    <div className="space-y-2" data-testid="achats-dashboard">
      <div className="flex items-center justify-between px-1">
        <p className="text-[10.5px] uppercase tracking-[0.13em] font-bold text-purple-300">
          Tableau de bord — {data.period}
        </p>
        <button
          type="button"
          onClick={load}
          disabled={loading}
          className="w-7 h-7 rounded-lg flex items-center justify-center bg-slate-800/60 border border-slate-700 text-slate-400 hover:text-white hover:bg-slate-700/70"
          title="Actualiser"
          data-testid="achats-dashboard-refresh"
        >
          {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" strokeWidth={2.4} />}
        </button>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
        <KpiTile
          color="emerald"
          icon={Wallet}
          label="Total du mois"
          value={`${fmt(data.total_month)} F`}
          hint={`${data.count_month} achat(s)`}
          testid="kpi-total-month"
        />
        <KpiTile
          color="amber"
          icon={ClipboardList}
          label="À traiter"
          value={data.to_process.count}
          hint={`${fmt(data.to_process.total)} F en attente`}
          testid="kpi-to-process"
        />
        <KpiTile
          color="rose"
          icon={AlertTriangle}
          label="À payer"
          value={`${fmt(data.to_pay.total)} F`}
          hint={`${data.to_pay.count} facture(s)`}
          testid="kpi-to-pay"
        />
        <KpiTile
          color="sky"
          icon={PackageCheck}
          label="À réceptionner"
          value={data.to_receive.count}
          hint={`${fmt(data.to_receive.total)} F attendus`}
          testid="kpi-to-receive"
        />
        <KpiTile
          color="violet"
          icon={TrendingUp}
          label="Moyenne / jour"
          value={`${fmt(data.avg_daily)} F`}
          hint="Depuis début du mois"
        />
        <KpiTile
          color="emerald"
          icon={Award}
          label="Top catégorie"
          value={data.top_category.name}
          hint={`${fmt(data.top_category.total)} F`}
        />
        <KpiTile
          color="sky"
          icon={Truck}
          label="Top fournisseur"
          value={(data.top_supplier.name || "—").slice(0, 22)}
          hint={`${fmt(data.top_supplier.total)} F`}
        />
        {data.categories_breakdown && data.categories_breakdown.length > 0 && (
          <KpiTile
            color="slate"
            icon={ClipboardList}
            label="Catégories"
            value={data.categories_breakdown.length}
            hint={data.categories_breakdown.slice(0, 3).map(c => c.category).join(" · ")}
          />
        )}
      </div>
    </div>
  );
}
