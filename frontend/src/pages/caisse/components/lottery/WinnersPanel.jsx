import React, { useState } from "react";
import axios from "axios";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Trophy, Gift, Loader2, Sparkles, CheckCircle2, Lock, Unlock } from "lucide-react";
import { API, POOL_META, poolLabel } from "./lotteryUtils";

const WinnersPanel = ({ campaign, currentUser, onChanged }) => {
  const [busy, setBusy] = useState("");
  const isAdmin = currentUser?.role === "admin";
  const today = new Date().toISOString().slice(0, 10);
  const stillRunning = campaign.status === "active" && campaign.end_date >= today;
  const counts = campaign.counts || {};
  const by = currentUser?.full_name || currentUser?.username || "Administrateur";

  const act = async (key, fn, okMsg) => {
    setBusy(key);
    try { await fn(); if (okMsg) toast.success(okMsg); onChanged?.(); }
    catch (err) { toast.error(err?.response?.data?.detail || "Erreur"); }
    finally { setBusy(""); }
  };

  const draw = (force) => {
    const n = (campaign.prizes?.standard?.length || 0) + (campaign.prizes?.premium?.length || 0);
    const pl = (n, w) => `${n || 0} ${w}${(n || 0) > 1 ? "s" : ""}`;
    const msg = force
      ? `La campagne est encore en cours. Forcer le tirage maintenant ?\n\n${pl(counts.total, "ticket")} · ${pl(n, "lot")}. Cette action est définitive.`
      : `Lancer le tirage au sort ?\n\n${pl(counts.standard, "ticket")} ${poolLabel(campaign, "standard")} · ${pl(counts.premium, "ticket")} ${poolLabel(campaign, "premium")} · ${pl(n, "lot")}.\nCette action est définitive.`;
    if (!window.confirm(msg)) return;
    act("draw", () => axios.post(`${API}/lottery/campaigns/${campaign.id}/draw`, { force: !!force, drawn_by: by }), "🎉 Tirage effectué !");
  };

  if (campaign.status !== "drawn") {
    return (
      <div className="rounded-2xl border border-rose-500/30 bg-gradient-to-br from-rose-950/40 to-slate-900/60 p-4" data-testid="draw-panel">
        <div className="flex items-start gap-3">
          <div className="w-12 h-12 rounded-2xl bg-rose-500/20 grid place-items-center shrink-0"><Trophy className="w-6 h-6 text-rose-300" /></div>
          <div className="flex-1 min-w-0">
            <p className="text-white font-bold">Tirage au sort</p>
            <p className="text-slate-400 text-sm">
              {stillRunning
                ? `La campagne se termine le ${new Date(campaign.end_date + "T00:00:00").toLocaleDateString("fr-FR")}. Le tirage se lance à la clôture.`
                : "La campagne est terminée : vous pouvez lancer le tirage. Projetez l'écran en direct dans la salle avant de cliquer."}
            </p>
            {isAdmin && (
              <div className="flex flex-wrap gap-2 mt-3">
                {campaign.status === "active" && (
                  <Button variant="outline" disabled={!!busy} onClick={() => { if (window.confirm("Clôturer la campagne ? Plus aucun ticket ne sera émis.")) act("close", () => axios.post(`${API}/lottery/campaigns/${campaign.id}/close`), "Campagne clôturée"); }} className="h-10 border-amber-500/50 text-amber-300 hover:bg-amber-500/10" data-testid="close-campaign-btn">
                    {busy === "close" ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : <Lock className="w-4 h-4 mr-1" />} Clôturer la campagne
                  </Button>
                )}
                {campaign.status === "closed" && (
                  <Button variant="outline" disabled={!!busy} onClick={() => act("reopen", () => axios.post(`${API}/lottery/campaigns/${campaign.id}/reopen`), "Campagne rouverte")} className="h-10 border-slate-600 text-slate-300" data-testid="reopen-campaign-btn">
                    <Unlock className="w-4 h-4 mr-1" /> Rouvrir
                  </Button>
                )}
                <Button disabled={!!busy || !counts.total} onClick={() => draw(stillRunning)} className="h-10 bg-rose-600 hover:bg-rose-700 font-bold" data-testid="draw-btn">
                  {busy === "draw" ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : <Sparkles className="w-4 h-4 mr-1" />} {stillRunning ? "Forcer le tirage" : "Lancer le tirage"}
                </Button>
              </div>
            )}
            {!counts.total && <p className="text-xs text-slate-500 mt-2">Aucun ticket émis : le tirage n'est pas possible.</p>}
          </div>
        </div>
      </div>
    );
  }

  const winners = campaign.winners || [];
  return (
    <div className="rounded-2xl border border-fuchsia-500/30 bg-gradient-to-br from-fuchsia-950/40 to-slate-900/60 p-4 space-y-3" data-testid="winners-panel">
      <div className="flex items-center gap-2">
        <Gift className="w-5 h-5 text-fuchsia-300" />
        <p className="text-white font-bold">Gagnants</p>
        <span className="text-xs text-slate-400">tirage du {new Date(campaign.drawn_at).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })} · {campaign.drawn_by}</span>
      </div>
      {["premium", "standard"].map((pool) => {
        const list = winners.filter((w) => w.pool === pool).sort((a, b) => a.rank - b.rank);
        if (!list.length) return null;
        const meta = POOL_META[pool];
        return (
          <div key={pool} className={`rounded-xl border ${meta.border} ${meta.bg} p-3 space-y-1.5`} data-testid={`winners-${pool}`}>
            <p className={`text-[11px] font-black uppercase tracking-wider ${meta.text}`}>Urne {poolLabel(campaign, pool)}</p>
            {list.map((w) => (
              <div key={w.ticket_id} className="flex items-center gap-3 bg-slate-900/60 rounded-lg px-3 py-2">
                <span className="w-9 h-9 rounded-full bg-fuchsia-500/20 text-fuchsia-200 grid place-items-center text-xs font-black shrink-0">{w.rank}{w.rank === 1 ? "er" : "e"}</span>
                <div className="flex-1 min-w-0">
                  <p className={`font-mono font-black tracking-widest ${meta.text}`} data-testid={`winner-number-${w.ticket_id}`}>{w.ticket_number}</p>
                  <p className="text-slate-300 text-sm truncate">{w.prize}</p>
                </div>
                {isAdmin ? (
                  <Button size="sm" variant={w.claimed ? "default" : "outline"} disabled={!!busy} onClick={() => act(w.ticket_id, () => axios.post(`${API}/lottery/campaigns/${campaign.id}/winners/${w.ticket_id}/claim`, { claimed: !w.claimed, by }))} className={w.claimed ? "h-9 bg-emerald-600 hover:bg-emerald-700" : "h-9 border-slate-600 text-slate-300"} data-testid={`claim-${w.ticket_id}`}>
                    <CheckCircle2 className="w-4 h-4 mr-1" /> {w.claimed ? "Lot remis" : "Marquer remis"}
                  </Button>
                ) : w.claimed && <span className="text-xs text-emerald-300">Lot remis</span>}
              </div>
            ))}
          </div>
        );
      })}
      {!winners.length && <p className="text-slate-400 text-sm">Aucun gagnant (aucun ticket ou aucun lot défini).</p>}
    </div>
  );
};

export default WinnersPanel;
