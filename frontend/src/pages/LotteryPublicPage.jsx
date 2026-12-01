import React, { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import axios from "axios";
import { Ticket, Trophy, Search, Gift, Calendar, Users, Sparkles } from "lucide-react";

const API = `${process.env.REACT_APP_BACKEND_URL}/api`;
const fmt = (n) => new Intl.NumberFormat("fr-FR").format(Math.round(Number(n) || 0));
const fdate = (d) => (d ? new Date(d.length === 10 ? `${d}T00:00:00` : d).toLocaleDateString("fr-FR", { day: "2-digit", month: "long", year: "numeric" }) : "");
const POOL = {
  standard: { label: "STANDARD", color: "#38bdf8" },
  premium: { label: "PREMIUM", color: "#fbbf24" },
};

const TicketChecker = ({ slug }) => {
  const [num, setNum] = useState("");
  const [res, setRes] = useState(null);
  const [busy, setBusy] = useState(false);
  const check = async (e) => {
    e?.preventDefault();
    if (!num.trim()) return;
    setBusy(true);
    try { setRes((await axios.get(`${API}/lottery/public/${slug}/check`, { params: { number: num } })).data); }
    catch { setRes({ error: true }); }
    finally { setBusy(false); }
  };
  return (
    <form onSubmit={check} className="rounded-3xl border border-white/10 bg-white/5 backdrop-blur p-5 space-y-3" data-testid="ticket-checker">
      <p className="text-white font-bold flex items-center gap-2"><Search className="w-4 h-4 text-rose-300" /> Vérifier mon ticket</p>
      <div className="flex gap-2">
        <input value={num} onChange={(e) => setNum(e.target.value.toUpperCase())} placeholder="STD-XXXX-XXXX" className="flex-1 h-12 rounded-xl bg-black/40 border border-white/15 px-4 font-mono tracking-widest text-white placeholder:text-white/30 focus:outline-none focus:border-rose-400" data-testid="check-input" />
        <button type="submit" disabled={busy} className="h-12 px-5 rounded-xl bg-rose-500 hover:bg-rose-400 text-white font-bold transition-colors" data-testid="check-btn">OK</button>
      </div>
      {res && (
        <div className={`rounded-2xl p-4 text-sm ${res.found ? "bg-emerald-500/15 border border-emerald-400/30" : "bg-red-500/10 border border-red-400/30"}`} data-testid="check-result">
          {res.error && <p className="text-red-200">Vérification impossible pour le moment.</p>}
          {!res.error && !res.found && <p className="text-red-200">Aucun ticket <span className="font-mono">{res.number}</span> dans ce tirage. Vérifiez le numéro sur votre reçu.</p>}
          {res.found && (
            <div className="space-y-1">
              <p className="text-white font-bold font-mono tracking-widest text-lg">{res.number}</p>
              <p className="text-emerald-100">Ticket <span className="font-bold" style={{ color: POOL[res.pool]?.color }}>{res.pool_label || POOL[res.pool]?.label}</span> · émis le {fdate(res.issued_at)} · <span className="text-emerald-300">participation enregistrée ✓</span></p>
              {res.status === "drawn" && (res.is_winner
                ? <p className="text-amber-200 font-bold flex items-center gap-1 text-base"><Trophy className="w-4 h-4" /> Félicitations ! Vous remportez le lot n°{res.prize_rank} : {res.prize_label}</p>
                : <p className="text-white/70">Ce ticket n'a pas été tiré au sort cette fois-ci. Merci pour votre participation !</p>)}
              {res.status !== "drawn" && <p className="text-white/60">Le tirage n'a pas encore eu lieu. Revenez ici après la date du tirage.</p>}
            </div>
          )}
        </div>
      )}
    </form>
  );
};

export default function LotteryPublicPage() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    if (slug) return;
    axios.get(`${API}/lottery/public-current`).then((r) => {
      if (r.data.slug) navigate(`/tirage/${r.data.slug}`, { replace: true });
      else setErr("Aucun tirage au sort en cours pour le moment.");
    }).catch(() => setErr("Service indisponible."));
  }, [slug, navigate]);

  useEffect(() => {
    if (!slug) return;
    const load = () => axios.get(`${API}/lottery/public/${slug}`).then((r) => setData(r.data)).catch(() => setErr("Ce tirage est introuvable."));
    load();
    const t = setInterval(load, 20000);
    return () => clearInterval(t);
  }, [slug]);

  return (
    <div className="min-h-screen bg-[#0b0a14] text-white relative overflow-hidden" style={{ fontFamily: "'Outfit', 'Segoe UI', sans-serif" }}>
      <div className="absolute -top-40 -left-40 w-[500px] h-[500px] rounded-full bg-rose-600/20 blur-3xl" />
      <div className="absolute -bottom-40 -right-40 w-[500px] h-[500px] rounded-full bg-amber-500/15 blur-3xl" />
      <div className="relative max-w-3xl mx-auto px-4 py-10 space-y-6">
        <div className="flex items-center gap-3">
          <div className="w-14 h-14 rounded-2xl bg-rose-500/20 border border-rose-400/30 grid place-items-center"><Ticket className="w-7 h-7 text-rose-300" /></div>
          <div>
            <p className="text-xs uppercase tracking-[0.3em] text-rose-300/80">Espace Maxo</p>
            <h1 className="text-3xl sm:text-4xl font-black leading-tight" data-testid="public-title">{data?.name || "Tirage au sort"}</h1>
          </div>
        </div>
        {err && <p className="rounded-2xl bg-white/5 border border-white/10 p-6 text-white/70" data-testid="public-error">{err}</p>}
        {data && (
          <>
            <div className="flex flex-wrap gap-2 text-sm">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/5 border border-white/10 px-3 py-1.5"><Calendar className="w-4 h-4 text-rose-300" /> {fdate(data.start_date)} → {fdate(data.end_date)}</span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/5 border border-white/10 px-3 py-1.5" data-testid="public-participants"><Users className="w-4 h-4 text-sky-300" /> {data.counts?.total || 0} participant{(data.counts?.total || 0) > 1 ? "s" : ""}</span>
              <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 border ${data.status === "drawn" ? "bg-fuchsia-500/20 border-fuchsia-400/30 text-fuchsia-200" : "bg-emerald-500/15 border-emerald-400/30 text-emerald-200"}`} data-testid="public-status">
                <Sparkles className="w-4 h-4" /> {data.status === "drawn" ? "Tirage effectué" : data.status === "closed" ? "Tirage imminent" : "Campagne en cours"}
              </span>
            </div>
            {data.description && <p className="text-white/70">{data.description}</p>}

            <TicketChecker slug={slug} />

            <div className="grid sm:grid-cols-2 gap-4">
              {["standard", "premium"].map((pool) => (
                <div key={pool} className="rounded-3xl border border-white/10 bg-white/5 p-5" data-testid={`public-pool-${pool}`}>
                  <div className="flex items-center justify-between">
                    <p className="font-black tracking-wider" style={{ color: POOL[pool].color }}>Ticket {data.pool_labels?.[pool] || POOL[pool].label}</p>
                    <span className="text-xs text-white/60">{data.counts?.[pool] || 0} ticket{(data.counts?.[pool] || 0) > 1 ? "s" : ""}</span>
                  </div>
                  <p className="text-white/60 text-sm mt-1">Pour tout achat à partir de <b className="text-white">{fmt(data[`${pool}_min`])} F</b></p>
                  <div className="mt-3 space-y-1.5">
                    {(data.prizes?.[pool] || []).map((p) => (
                      <div key={p.rank} className="flex items-center gap-2 text-sm"><Gift className="w-4 h-4 text-white/50" /> <span className="text-white/60">Lot n°{p.rank} :</span> <span className="text-white font-medium">{p.label}</span></div>
                    ))}
                    {!(data.prizes?.[pool] || []).length && <p className="text-white/40 text-sm">Lots annoncés prochainement</p>}
                  </div>
                </div>
              ))}
            </div>

            {data.status === "drawn" && (
              <div className="rounded-3xl border border-amber-400/30 bg-gradient-to-br from-amber-500/15 to-rose-500/10 p-5" data-testid="public-winners">
                <p className="font-black text-lg flex items-center gap-2"><Trophy className="w-5 h-5 text-amber-300" /> Tickets gagnants</p>
                <p className="text-white/60 text-sm">Tirage effectué le {fdate(data.drawn_at)}. Présentez votre reçu avec le numéro gagnant à l'accueil.</p>
                <div className="mt-3 grid sm:grid-cols-2 gap-2">
                  {data.winners.sort((a, b) => (a.pool === b.pool ? a.rank - b.rank : a.pool === "premium" ? -1 : 1)).map((w) => (
                    <div key={w.ticket_number} className="rounded-2xl bg-black/30 border border-white/10 p-3">
                      <p className="text-[11px] uppercase tracking-wider" style={{ color: POOL[w.pool].color }}>{data.pool_labels?.[w.pool] || POOL[w.pool].label} · Lot n°{w.rank}</p>
                      <p className="font-mono text-xl font-black tracking-widest">{w.ticket_number}</p>
                      <p className="text-white/70 text-sm">{w.prize}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
            <p className="text-center text-white/30 text-xs pt-4">Les numéros de ticket sont générés aléatoirement et chaque ticket a les mêmes chances dans son urne.</p>
          </>
        )}
      </div>
    </div>
  );
}
