import React, { useCallback, useEffect, useState } from "react";
import axios from "axios";
import { toast } from "sonner";
import QRCode from "qrcode";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Ticket, Settings2, Link2, MonitorPlay, Copy, Plus, History, Archive, Users } from "lucide-react";
import CampaignForm from "./lottery/CampaignForm";
import ParticipantsList from "./lottery/ParticipantsList";
import WinnersPanel from "./lottery/WinnersPanel";
import { API, POOL_META, STATUS_META, fmt, fdate, poolLabel } from "./lottery/lotteryUtils";

const KpiTile = ({ label, value, sub, color, testid }) => (
  <div className="rounded-2xl border border-slate-700/60 bg-slate-900/60 p-3 relative overflow-hidden" data-testid={testid}>
    <div className="absolute inset-x-0 top-0 h-1" style={{ background: color }} />
    <p className="text-[10px] uppercase tracking-wider font-bold" style={{ color }}>{label}</p>
    <p className="text-2xl font-black text-white tabular-nums leading-tight mt-1">{value}</p>
    {sub && <p className="text-[11px] text-slate-400">{sub}</p>}
  </div>
);

const PublicLinks = ({ campaign }) => {
  const [qr, setQr] = useState("");
  const path = `/tirage/${campaign.slug}`;
  const base = `${window.location.origin}${path}`;
  useEffect(() => { QRCode.toDataURL(base, { width: 160, margin: 1 }).then(setQr).catch(() => {}); }, [base]);
  const copy = (txt) => navigator.clipboard?.writeText(txt).then(() => toast.success("Lien copié"));
  return (
    <div className="rounded-2xl border border-slate-700/60 bg-slate-900/60 p-3 flex items-center gap-3" data-testid="public-links">
      {qr && <img src={qr} alt="QR" className="w-20 h-20 rounded-lg bg-white p-1 shrink-0" />}
      <div className="min-w-0 flex-1 space-y-1.5">
        <p className="text-xs text-slate-400">Page publique (les clients vérifient leur ticket)</p>
        <div className="flex gap-1.5">
          <a href={path} target="_blank" rel="noreferrer" className="flex-1 truncate text-sm text-sky-300 hover:underline" data-testid="public-link">{base}</a>
          <Button size="icon" variant="ghost" onClick={() => copy(base)} className="h-7 w-7 text-slate-400"><Copy className="w-3.5 h-3.5" /></Button>
        </div>
        <a href={`${path}/live`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg bg-fuchsia-600 hover:bg-fuchsia-700 text-white text-sm font-semibold" data-testid="live-link">
          <MonitorPlay className="w-4 h-4" /> Écran de tirage en direct
        </a>
      </div>
    </div>
  );
};

const LotteryTab = ({ currentUser }) => {
  const [campaign, setCampaign] = useState(null);
  const [history, setHistory] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [mode, setMode] = useState("view");
  const [refreshKey, setRefreshKey] = useState(0);
  const isAdmin = currentUser?.role === "admin";

  const load = useCallback(async () => {
    try {
      const [cur, all] = await Promise.all([axios.get(`${API}/lottery/campaigns/current`), axios.get(`${API}/lottery/campaigns`)]);
      setCampaign(cur.data.campaign);
      setHistory((all.data.campaigns || []).filter((c) => c.id !== cur.data.campaign?.id));
      setRefreshKey((k) => k + 1);
    } catch {
      toast.error("Impossible de charger le tirage au sort");
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => { load(); const t = setInterval(load, 15000); return () => clearInterval(t); }, [load]);

  const archive = async (c) => {
    if (!window.confirm(`Archiver la campagne « ${c.name} » ? Elle disparaîtra de la page publique.`)) return;
    try { await axios.post(`${API}/lottery/campaigns/${c.id}/archive`); toast.success("Campagne archivée"); load(); }
    catch (err) { toast.error(err?.response?.data?.detail || "Erreur"); }
  };

  if (!loaded) return <p className="text-slate-500 text-sm p-6">Chargement…</p>;

  const counts = campaign?.counts || {};
  const status = campaign ? STATUS_META[campaign.status] : null;
  const canCreate = isAdmin && (!campaign || campaign.status === "drawn" || campaign.status === "archived");

  return (
    <div className="space-y-4" data-testid="lottery-tab">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl grid place-items-center bg-rose-500/20"><Ticket className="w-6 h-6 text-rose-300" /></div>
          <div>
            <h2 className="text-white font-black text-lg leading-tight">Tirage au sort</h2>
            <p className="text-slate-400 text-xs">Un ticket {poolLabel(campaign, "standard")} dès {fmt(campaign?.standard_min || 2000)} F d'achat, {poolLabel(campaign, "premium")} dès {fmt(campaign?.premium_min || 5000)} F.</p>
          </div>
        </div>
        <div className="flex gap-2">
          {campaign && mode === "view" && isAdmin && (
            <Button variant="outline" onClick={() => setMode("edit")} className="h-10 border-slate-600 text-slate-300" data-testid="edit-campaign-btn"><Settings2 className="w-4 h-4 mr-1" /> {campaign.status === "drawn" ? "Renommer" : "Réglages & renommer"}</Button>
          )}
          {canCreate && mode === "view" && (
            <Button onClick={() => setMode("create")} className="h-10 bg-rose-600 hover:bg-rose-700 font-semibold" data-testid="new-campaign-btn"><Plus className="w-4 h-4 mr-1" /> Nouvelle campagne</Button>
          )}
        </div>
      </div>

      {mode === "create" && <CampaignForm currentUser={currentUser} onSaved={() => { setMode("view"); load(); }} onCancel={() => setMode("view")} />}
      {mode === "edit" && campaign && <CampaignForm campaign={campaign} currentUser={currentUser} onSaved={() => { setMode("view"); load(); }} onCancel={() => setMode("view")} />}

      {!campaign && mode === "view" && (
        <div className="rounded-2xl border border-dashed border-slate-700 bg-slate-900/40 p-8 text-center" data-testid="no-campaign">
          <Ticket className="w-10 h-10 text-slate-600 mx-auto mb-2" />
          <p className="text-white font-semibold">Aucune campagne de tirage</p>
          <p className="text-slate-400 text-sm mt-1">{isAdmin ? "Créez une campagne : les tickets seront ensuite émis automatiquement à chaque facture payée." : "L'administrateur n'a pas encore lancé de campagne."}</p>
        </div>
      )}

      {campaign && mode === "view" && (
        <>
          <div className="rounded-2xl border border-slate-700/60 bg-slate-900/60 p-3 flex items-center justify-between gap-3 flex-wrap" data-testid="campaign-header">
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <p className="text-white font-bold truncate" data-testid="campaign-title">{campaign.name}</p>
                <Badge className={`text-[10px] border ${status.cls}`} data-testid="campaign-status">{status.label}</Badge>
              </div>
              <p className="text-slate-400 text-xs">Du {fdate(campaign.start_date)} au {fdate(campaign.end_date)}{campaign.description ? ` · ${campaign.description}` : ""}</p>
            </div>
            <div className="flex gap-2 text-xs text-slate-300">
              {["standard", "premium"].map((p) => (
                <span key={p} className={`px-2 py-1 rounded-lg border ${POOL_META[p].border} ${POOL_META[p].bg} ${POOL_META[p].text}`}>{(campaign.prizes?.[p] || []).length} lot{(campaign.prizes?.[p] || []).length > 1 ? "s" : ""} {poolLabel(campaign, p)}</span>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <KpiTile label="Participants" value={counts.total || 0} sub="tickets émis" color="#f43f5e" testid="kpi-total" />
            <KpiTile label={`Tickets ${poolLabel(campaign, "standard")}`} value={counts.standard || 0} sub={`≥ ${fmt(campaign.standard_min)} F`} color={POOL_META.standard.color} testid="kpi-standard" />
            <KpiTile label={`Tickets ${poolLabel(campaign, "premium")}`} value={counts.premium || 0} sub={`≥ ${fmt(campaign.premium_min)} F`} color={POOL_META.premium.color} testid="kpi-premium" />
            <KpiTile label="Achats concernés" value={`${fmt(counts.amount)} F`} sub="cumul des factures" color="#10b981" testid="kpi-amount" />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-[1fr_380px] gap-3">
            <WinnersPanel campaign={campaign} currentUser={currentUser} onChanged={load} />
            <PublicLinks campaign={campaign} />
          </div>

          <div className="flex items-center gap-2 text-slate-300 text-sm font-bold uppercase tracking-wider"><Users className="w-4 h-4" /> Participants</div>
          <ParticipantsList campaign={campaign} currentUser={currentUser} refreshKey={refreshKey} />
        </>
      )}

      {history.length > 0 && (
        <details className="rounded-2xl border border-slate-700/60 bg-slate-900/40" data-testid="campaign-history">
          <summary className="cursor-pointer px-4 py-3 text-slate-300 text-sm font-semibold flex items-center gap-2"><History className="w-4 h-4" /> Campagnes précédentes ({history.length})</summary>
          <div className="px-4 pb-3 space-y-2">
            {history.map((c) => (
              <div key={c.id} className="flex items-center justify-between gap-2 bg-slate-900/60 rounded-xl px-3 py-2 border border-slate-800">
                <div className="min-w-0">
                  <p className="text-white text-sm font-medium truncate">{c.name}</p>
                  <p className="text-slate-500 text-xs">{fdate(c.start_date)} → {fdate(c.end_date)} · {c.counts?.total || 0} tickets · {(c.winners || []).length} gagnant{(c.winners || []).length > 1 ? "s" : ""}</p>
                </div>
                <div className="flex items-center gap-2">
                  <a href={`/tirage/${c.slug}`} target="_blank" rel="noreferrer" className="text-sky-300 text-xs inline-flex items-center gap-1"><Link2 className="w-3 h-3" /> Public</a>
                  {isAdmin && <Button size="icon" variant="ghost" onClick={() => archive(c)} className="h-8 w-8 text-slate-400 hover:text-red-300" title="Archiver"><Archive className="w-4 h-4" /></Button>}
                </div>
              </div>
            ))}
          </div>
        </details>
      )}
    </div>
  );
};

export default LotteryTab;
