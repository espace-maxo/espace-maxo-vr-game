import React, { useEffect, useRef, useState, useCallback } from "react";
import { useParams } from "react-router-dom";
import axios from "axios";
import { Ticket, Trophy, Users, RotateCcw } from "lucide-react";

const API = `${process.env.REACT_APP_BACKEND_URL}/api`;
const ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
const POOL = { standard: { label: "STANDARD", color: "#38bdf8" }, premium: { label: "PREMIUM", color: "#fbbf24" } };
const randomNumber = (pool) => {
  const b = Array.from({ length: 8 }, () => ALPHABET[Math.floor(Math.random() * ALPHABET.length)]).join("");
  return `${pool === "premium" ? "PRM" : "STD"}-${b.slice(0, 4)}-${b.slice(4)}`;
};

const FloatingNumbers = ({ sample }) => (
  <div className="absolute inset-0 overflow-hidden pointer-events-none" aria-hidden>
    {(sample || []).slice(0, 40).map((s, i) => (
      <span
        key={`${s.number}-${i}`}
        className="absolute font-mono text-white/10 text-sm sm:text-base animate-[floatUp_linear_infinite]"
        style={{ left: `${(i * 37) % 100}%`, animationDuration: `${14 + (i % 7) * 3}s`, animationDelay: `${-(i * 1.7) % 20}s`, color: s.pool === "premium" ? "rgba(251,191,36,0.18)" : "rgba(56,189,248,0.16)" }}
      >{s.number}</span>
    ))}
  </div>
);

const WinnerSlot = ({ winner, sample, revealed, spinning, labels }) => {
  const [display, setDisplay] = useState(winner.ticket_number);
  useEffect(() => {
    if (!spinning) { setDisplay(winner.ticket_number); return; }
    const pool = (sample || []).filter((s) => s.pool === winner.pool).map((s) => s.number);
    const id = setInterval(() => setDisplay(pool.length > 3 ? pool[Math.floor(Math.random() * pool.length)] : randomNumber(winner.pool)), 70);
    return () => clearInterval(id);
  }, [spinning, winner, sample]);
  if (!revealed && !spinning) return null;
  return (
    <div className={`rounded-3xl border p-5 sm:p-6 transition-all duration-500 ${spinning ? "border-white/20 bg-white/5 scale-[1.02]" : "border-amber-400/40 bg-gradient-to-br from-amber-500/15 to-rose-500/10 shadow-[0_0_60px_rgba(251,191,36,0.15)]"}`} data-testid={`live-winner-${winner.ticket_number}`}>
      <p className="text-xs sm:text-sm uppercase tracking-[0.3em]" style={{ color: POOL[winner.pool].color }}>{labels?.[winner.pool] || POOL[winner.pool].label} · Lot n°{winner.rank}</p>
      <p className={`font-mono font-black tracking-[0.1em] whitespace-nowrap text-2xl sm:text-4xl lg:text-5xl my-2 ${spinning ? "text-white/70 blur-[0.5px]" : "text-white"}`}>{display}</p>
      <p className={`text-base sm:text-xl text-white/80 transition-opacity ${spinning ? "opacity-0" : "opacity-100"}`}>{winner.prize}</p>
    </div>
  );
};

export default function LotteryLivePage() {
  const { slug } = useParams();
  const [data, setData] = useState(null);
  const [revealIdx, setRevealIdx] = useState(-1);
  const [spinIdx, setSpinIdx] = useState(-1);
  const started = useRef(false);

  const load = useCallback(() => axios.get(`${API}/lottery/public/${slug}/live`).then((r) => setData(r.data)).catch(() => {}), [slug]);
  useEffect(() => { load(); const t = setInterval(load, 5000); return () => clearInterval(t); }, [load]);

  const winners = (data?.winners || []).slice().sort((a, b) => (a.pool === b.pool ? b.rank - a.rank : a.pool === "standard" ? -1 : 1));

  const playReveal = useCallback(() => {
    setRevealIdx(-1);
    let i = 0;
    const step = () => {
      if (i >= winners.length) { setSpinIdx(-1); return; }
      setSpinIdx(i);
      setTimeout(() => { setRevealIdx(i); i += 1; setTimeout(step, 1200); }, 2800);
    };
    step();
  }, [winners.length]);

  useEffect(() => {
    if (data?.status === "drawn" && winners.length && !started.current) { started.current = true; playReveal(); }
  }, [data?.status, winners.length, playReveal]);

  const counts = data?.counts || {};
  return (
    <div className="min-h-screen bg-[#07060d] text-white relative overflow-hidden" style={{ fontFamily: "'Outfit', 'Segoe UI', sans-serif" }}>
      <style>{`@keyframes floatUp { from { transform: translateY(110vh); } to { transform: translateY(-20vh); } }`}</style>
      <div className="absolute -top-60 left-1/2 -translate-x-1/2 w-[900px] h-[600px] rounded-full bg-rose-600/15 blur-3xl" />
      <FloatingNumbers sample={data?.sample_numbers} />
      <div className="relative max-w-5xl mx-auto px-4 py-8 sm:py-12 flex flex-col min-h-screen">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-rose-500/20 border border-rose-400/30 grid place-items-center"><Ticket className="w-6 h-6 text-rose-300" /></div>
            <div>
              <p className="text-[11px] uppercase tracking-[0.35em] text-rose-300/80">Espace Maxo · Tirage au sort</p>
              <h1 className="text-2xl sm:text-4xl font-black leading-tight" data-testid="live-title">{data?.name || "…"}</h1>
            </div>
          </div>
          <div className="flex gap-2 text-sm">
            <span className="rounded-full bg-white/5 border border-white/10 px-4 py-2 inline-flex items-center gap-2" data-testid="live-participants"><Users className="w-4 h-4 text-sky-300" /> <b className="text-xl tabular-nums">{counts.total || 0}</b> participants</span>
            <span className="rounded-full bg-white/5 border border-white/10 px-4 py-2 hidden sm:inline-flex items-center gap-3">
              <span style={{ color: POOL.standard.color }}>{data?.pool_labels?.standard || "STANDARD"} <b>{counts.standard || 0}</b></span>
              <span style={{ color: POOL.premium.color }}>{data?.pool_labels?.premium || "PREMIUM"} <b>{counts.premium || 0}</b></span>
            </span>
          </div>
        </div>

        <div className="flex-1 flex flex-col justify-center py-10">
          {data && data.status !== "drawn" && (
            <div className="text-center space-y-4" data-testid="live-waiting">
              <div className="mx-auto w-28 h-28 rounded-full border-4 border-rose-400/30 border-t-rose-400 animate-spin" style={{ animationDuration: "3s" }} />
              <p className="text-3xl sm:text-5xl font-black">Le tirage va bientôt commencer</p>
              <p className="text-white/60 text-lg">{counts.total || 0} tickets dans les urnes · Gardez votre reçu à portée de main</p>
              <div className="flex justify-center gap-3 flex-wrap pt-4">
                {["premium", "standard"].map((p) => (data.prizes?.[p] || []).map((pr) => (
                  <span key={`${p}-${pr.rank}`} className="rounded-2xl bg-white/5 border border-white/10 px-4 py-2 text-sm"><span style={{ color: POOL[p].color }} className="font-bold">{data.pool_labels?.[p] || POOL[p].label}</span> · Lot n°{pr.rank} : {pr.label}</span>
                )))}
              </div>
            </div>
          )}
          {data?.status === "drawn" && (
            <div className="space-y-4" data-testid="live-results">
              <p className="text-center text-xs uppercase tracking-[0.4em] text-amber-300/80 flex items-center justify-center gap-2"><Trophy className="w-4 h-4" /> Les gagnants</p>
              <div className="grid gap-4 sm:grid-cols-2">
                {winners.map((w, i) => <WinnerSlot key={`${w.pool}-${w.rank}-${w.ticket_number}`} winner={w} sample={data.sample_numbers} labels={data.pool_labels} revealed={i <= revealIdx} spinning={i === spinIdx} />)}
              </div>
              {spinIdx === -1 && revealIdx >= winners.length - 1 && (
                <div className="text-center pt-6">
                  <p className="text-2xl sm:text-3xl font-black">Félicitations aux gagnants ! 🎉</p>
                  <p className="text-white/60">Présentez votre reçu avec le numéro gagnant à l'accueil.</p>
                  <button type="button" onClick={() => { started.current = true; playReveal(); }} className="mt-4 inline-flex items-center gap-2 rounded-full bg-white/10 hover:bg-white/15 border border-white/15 px-5 py-2.5 text-sm" data-testid="live-replay"><RotateCcw className="w-4 h-4" /> Rejouer l'animation</button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
