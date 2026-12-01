import React, { useEffect, useState, useCallback } from "react";
import axios from "axios";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Search, Pencil, Check, X, Trophy, Loader2 } from "lucide-react";
import { API, POOL_META, fmt, poolLabel } from "./lotteryUtils";

const TicketRow = ({ t, canEdit, onSaved }) => {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(t.customer_name || "");
  const [phone, setPhone] = useState(t.customer_phone || "");
  const [busy, setBusy] = useState(false);
  const meta = POOL_META[t.pool] || POOL_META.standard;

  const save = async () => {
    setBusy(true);
    try {
      await axios.put(`${API}/lottery/tickets/${t.id}`, { customer_name: name, customer_phone: phone });
      toast.success("Participant mis à jour");
      setEditing(false);
      onSaved?.();
    } catch (err) {
      toast.error(err?.response?.data?.detail || "Erreur");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={`grid grid-cols-1 sm:grid-cols-[150px_1fr_110px_110px_auto] gap-x-3 gap-y-1 items-center px-3 py-2 border-b border-slate-800/80 last:border-0 ${t.is_winner ? "bg-fuchsia-500/10" : ""}`} data-testid={`ticket-row-${t.id}`}>
      <div className="flex items-center gap-2">
        <span className={`font-mono font-bold text-sm tracking-wider ${meta.text}`} data-testid={`ticket-number-${t.id}`}>{t.number}</span>
        {t.is_winner && <Trophy className="w-4 h-4 text-fuchsia-300" title={`Gagnant lot n°${t.prize_rank}`} />}
      </div>
      <div className="min-w-0 text-sm">
        {editing ? (
          <div className="flex gap-2">
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nom du client" className="h-8 bg-slate-900 border-slate-600 text-white text-sm" data-testid={`ticket-name-input-${t.id}`} />
            <Input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Téléphone" className="h-8 bg-slate-900 border-slate-600 text-white text-sm w-36" data-testid={`ticket-phone-input-${t.id}`} />
          </div>
        ) : (
          <>
            <span className="text-white font-medium">{t.customer_name || "Client"}</span>
            {t.customer_phone && <span className="text-slate-400 ml-2">{t.customer_phone}</span>}
            <span className="text-slate-500 text-xs ml-2">{t.bon_number || t.invoice_number}</span>
          </>
        )}
      </div>
      <span className="text-emerald-300 font-bold text-sm tabular-nums sm:text-right">{fmt(t.amount)} F</span>
      <span className="text-slate-400 text-xs sm:text-right">{new Date(t.issued_at).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</span>
      <div className="flex justify-end">
        {canEdit && !editing && (
          <Button size="icon" variant="ghost" onClick={() => setEditing(true)} className="h-8 w-8 text-slate-400 hover:text-white" data-testid={`ticket-edit-${t.id}`}><Pencil className="w-3.5 h-3.5" /></Button>
        )}
        {editing && (
          <>
            <Button size="icon" variant="ghost" disabled={busy} onClick={save} className="h-8 w-8 text-emerald-400" data-testid={`ticket-save-${t.id}`}>{busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-4 h-4" />}</Button>
            <Button size="icon" variant="ghost" onClick={() => setEditing(false)} className="h-8 w-8 text-slate-400"><X className="w-4 h-4" /></Button>
          </>
        )}
      </div>
    </div>
  );
};

const ParticipantsList = ({ campaign, currentUser, refreshKey }) => {
  const [pool, setPool] = useState("all");
  const [q, setQ] = useState("");
  const [tickets, setTickets] = useState([]);
  const [counts, setCounts] = useState({ standard: 0, premium: 0, total: 0 });
  const [loading, setLoading] = useState(true);
  const canEdit = ["admin", "manager"].includes(currentUser?.role);

  const load = useCallback(async () => {
    if (!campaign?.id) return;
    try {
      const params = {};
      if (pool !== "all") params.pool = pool;
      if (q.trim()) params.q = q.trim();
      const res = await axios.get(`${API}/lottery/campaigns/${campaign.id}/tickets`, { params });
      setTickets(res.data.tickets || []);
      setCounts(res.data.counts || {});
    } catch {
      toast.error("Impossible de charger les participants");
    } finally {
      setLoading(false);
    }
  }, [campaign?.id, pool, q]);

  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [load, refreshKey]);

  return (
    <div className="rounded-2xl border border-slate-700 bg-slate-900/60 overflow-hidden" data-testid="participants-list">
      <div className="flex flex-col sm:flex-row sm:items-center gap-2 p-3 border-b border-slate-700/60">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="N° de ticket, client, téléphone, n° de bon…" className="h-10 pl-9 bg-slate-900 border-slate-600 text-white" data-testid="participants-search" />
        </div>
        <div className="flex gap-1">
          {[["all", `Tous · ${counts.total || 0}`], ["standard", `${poolLabel(campaign, "standard")} · ${counts.standard || 0}`], ["premium", `${poolLabel(campaign, "premium")} · ${counts.premium || 0}`]].map(([k, label]) => (
            <button key={k} type="button" onClick={() => setPool(k)} className={`h-10 px-3 rounded-lg text-xs font-bold border transition-colors ${pool === k ? "bg-rose-600 border-rose-500 text-white" : "bg-slate-900 border-slate-700 text-slate-300 hover:border-slate-500"}`} data-testid={`pool-filter-${k}`}>{label}</button>
          ))}
        </div>
      </div>
      <div className="hidden sm:grid grid-cols-[150px_1fr_110px_110px_auto] gap-x-3 px-3 py-1.5 text-[10px] uppercase tracking-wider text-slate-500 border-b border-slate-800">
        <span>Ticket</span><span>Participant</span><span className="text-right">Achat</span><span className="text-right">Émis le</span><span />
      </div>
      <div className="max-h-[60vh] overflow-y-auto">
        {loading && <p className="p-6 text-center text-slate-500 text-sm" data-testid="participants-loading">Chargement…</p>}
        {!loading && tickets.length === 0 && <p className="p-6 text-center text-slate-500 text-sm" data-testid="participants-empty">Aucun ticket émis pour l'instant. Les tickets apparaissent dès qu'un client paie {fmt(campaign?.standard_min)} F ou plus.</p>}
        {!loading && tickets.map((t) => <TicketRow key={t.id} t={t} canEdit={canEdit} onSaved={load} />)}
      </div>
      {tickets.length > 0 && (
        <div className="px-3 py-2 border-t border-slate-700/60 text-xs text-slate-400 flex items-center justify-between">
          <span>{tickets.length} ticket{tickets.length > 1 ? "s" : ""} affiché{tickets.length > 1 ? "s" : ""}</span>
          <Badge className="bg-slate-800 text-slate-300 border border-slate-700">Chaque ticket = 1 chance dans son urne</Badge>
        </div>
      )}
    </div>
  );
};

export default ParticipantsList;
