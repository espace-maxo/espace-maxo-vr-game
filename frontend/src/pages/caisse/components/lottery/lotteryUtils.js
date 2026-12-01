import { toast } from "sonner";

export const API = `${process.env.REACT_APP_BACKEND_URL}/api`;
export const fmt = (n) => new Intl.NumberFormat("fr-FR").format(Math.round(Number(n) || 0));

export const POOL_META = {
  standard: { label: "STANDARD", short: "STD", color: "#38bdf8", bg: "bg-sky-500/15", text: "text-sky-300", border: "border-sky-500/40" },
  premium: { label: "PREMIUM", short: "PRM", color: "#fbbf24", bg: "bg-amber-500/15", text: "text-amber-300", border: "border-amber-500/40" },
};

export const poolLabel = (campaign, pool) => campaign?.pool_labels?.[pool] || POOL_META[pool]?.label || pool;

export const STATUS_META = {
  active: { label: "En cours", cls: "bg-emerald-500/20 text-emerald-300 border-emerald-500/40" },
  closed: { label: "Clôturée · en attente du tirage", cls: "bg-amber-500/20 text-amber-300 border-amber-500/40" },
  drawn: { label: "Tirage effectué", cls: "bg-fuchsia-500/20 text-fuchsia-300 border-fuchsia-500/40" },
  archived: { label: "Archivée", cls: "bg-slate-500/20 text-slate-300 border-slate-500/40" },
};

export const fdate = (d) => {
  if (!d) return "";
  try {
    const dt = new Date(d.length === 10 ? `${d}T00:00:00` : d);
    return dt.toLocaleDateString("fr-FR", { day: "2-digit", month: "long", year: "numeric" });
  } catch {
    return d;
  }
};

export const announceLotteryTicket = (ticket) => {
  if (!ticket?.number) return;
  const label = ticket.pool_label || POOL_META[ticket.pool]?.label || "STANDARD";
  toast.success(`🎟️ Ticket ${label} attribué : ${ticket.number}`, {
    description: "Le numéro est imprimé sur le reçu du client.",
    duration: 9000,
  });
};
