/**
 * PersonnelAgentRecap — Récap par agent des bons personnel du mois.
 *
 * Regroupe les bons par `employee_name` et affiche pour chacun UNE bulle globale :
 * "Total dû = À retenir sur salaire (authorized + settled) + Non autorisé (cancelled)".
 * Mini-breakdown en dessous : X F à retenir · Y F non autorisé · Z F en attente (prix normal).
 *
 * Utilisé dans ManagerOrdersTab et EmployeeOrdersTab.
 */
import React, { useMemo, useState } from "react";
import { Users, X, Calendar, ChefHat, CheckCircle, Clock, AlertTriangle } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

const STATUS_META = {
  authorized: { label: "Autorisé", color: "emerald", Icon: CheckCircle },
  settled: { label: "Réglé sur salaire", color: "slate", Icon: CheckCircle },
  pending_manager: { label: "En attente Resp. Op.", color: "amber", Icon: Clock },
  pending_director: { label: "En attente Direction", color: "blue", Icon: Clock },
  cancelled: { label: "NON AUTORISÉ", color: "red", Icon: AlertTriangle },
};

const PersonnelAgentRecap = ({ orders = [], accent = "violet", formatPrice, dataTestId = "personnel-agent-recap" }) => {
  const fmt = typeof formatPrice === "function" ? formatPrice : (v) => Number(v || 0).toLocaleString("fr-FR");
  const [selectedAgent, setSelectedAgent] = useState(null); // { name, position, orders } quand modal ouvert

  const byAgent = useMemo(() => {
    const map = new Map();
    for (const o of orders || []) {
      const key = o.employee_name || "—";
      if (!map.has(key)) {
        map.set(key, {
          name: key,
          position: o.employee_position || "",
          authorized: 0,
          settled: 0,
          pending: 0,
          not_authorized: 0,
          count: 0,
          orders: [], // 🆕 pour le modal détail
        });
      }
      const bucket = map.get(key);
      bucket.count += 1;
      bucket.orders.push(o);
      const status = o.status;
      const total = Number(o.total || 0);
      const subtotal = Number(o.subtotal || 0);
      if (status === "authorized") bucket.authorized += total;
      else if (status === "settled") bucket.settled += total;
      else if (status === "pending_manager" || status === "pending_director") bucket.pending += subtotal;
      else if (status === "cancelled") bucket.not_authorized += subtotal;
    }
    return Array.from(map.values())
      .map((b) => ({
        ...b,
        total_due: b.authorized + b.settled + b.not_authorized,
      }))
      .sort((a, b) => b.total_due - a.total_due);
  }, [orders]);

  if (byAgent.length === 0) return null;

  const accentMap = {
    violet: {
      ring: "border-violet-500/40 hover:border-violet-500/70",
      bubble: "bg-gradient-to-br from-violet-600 to-violet-800 border-violet-400/50",
      text: "text-violet-200",
      title: "text-violet-300",
    },
    pink: {
      ring: "border-pink-500/40 hover:border-pink-500/70",
      bubble: "bg-gradient-to-br from-pink-600 to-pink-800 border-pink-400/50",
      text: "text-pink-200",
      title: "text-pink-300",
    },
  };
  const c = accentMap[accent] || accentMap.violet;

  return (
    <div className="mb-3" data-testid={dataTestId}>
      <div className="flex items-center gap-2 mb-2">
        <Users className={`w-4 h-4 ${c.title}`} strokeWidth={2.4} />
        <h4 className={`text-[13px] font-bold ${c.title}`}>
          Récap par agent <span className="text-slate-500 font-normal text-[11.5px]">— {byAgent.length} agent{byAgent.length > 1 ? "s" : ""}</span>
        </h4>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
        {byAgent.map((a) => {
          const dueColor = a.not_authorized > 0 ? "text-red-300" : c.text;
          return (
            <button
              key={a.name}
              type="button"
              onClick={() => setSelectedAgent(a)}
              className={`text-left rounded-xl border bg-slate-800/40 ${c.ring} p-2.5 transition-all hover:bg-slate-800/70 hover:shadow-lg hover:-translate-y-0.5 cursor-pointer`}
              data-testid={`recap-agent-${a.name}`}
              title="Cliquer pour voir le détail date par date"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <p className="text-white font-bold text-[13px] truncate leading-tight">{a.name}</p>
                  <p className="text-slate-500 text-[10.5px] truncate">{a.position || "—"} · {a.count} bon{a.count > 1 ? "s" : ""}</p>
                </div>
                {/* 🫧 BULLE GLOBALE : total dû = à retenir + non autorisé */}
                <div className={`${c.bubble} rounded-full px-3 py-1.5 border shadow-md flex-shrink-0`}>
                  <p className="text-white font-black text-[14px] tabular-nums leading-none whitespace-nowrap">{fmt(a.total_due)}<span className="text-white/70 text-[10px] ml-0.5">F</span></p>
                </div>
              </div>
              {/* Mini-breakdown */}
              <div className="flex flex-wrap gap-x-2.5 gap-y-0.5 mt-2 text-[10.5px]">
                {a.authorized + a.settled > 0 && (
                  <span className="text-emerald-300">
                    À retenir : <span className="font-bold tabular-nums">{fmt(a.authorized + a.settled)} F</span>
                  </span>
                )}
                {a.not_authorized > 0 && (
                  <span className="text-red-300">
                    Non autorisé : <span className="font-bold tabular-nums">{fmt(a.not_authorized)} F</span>
                  </span>
                )}
                {a.pending > 0 && (
                  <span className="text-amber-300">
                    En attente : <span className="font-bold tabular-nums">{fmt(a.pending)} F</span>
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>

      {/* 🆕 Modal détail date par date */}
      <Dialog open={!!selectedAgent} onOpenChange={(v) => { if (!v) setSelectedAgent(null); }}>
        <DialogContent
          className={`bg-slate-900 border ${accent === "pink" ? "border-pink-500/50" : "border-violet-500/50"} text-white rounded-2xl max-h-[92vh] overflow-y-auto p-4 sm:p-6`}
          style={{ width: "min(calc(100vw - 1.5rem), 44rem)" }}
          data-testid="agent-detail-modal"
        >
          {selectedAgent && (() => {
            const sorted = [...(selectedAgent.orders || [])].sort((a, b) => (b.created_at || "").localeCompare(a.created_at || ""));
            return (
              <>
                <DialogHeader>
                  <DialogTitle className={`${c.title} flex items-center gap-2 text-lg`}>
                    <Users className="w-5 h-5" />
                    {selectedAgent.name}
                    <span className={`ml-auto ${c.bubble} rounded-full px-3 py-1 border text-white text-[13px] font-black tabular-nums`}>
                      {fmt(selectedAgent.total_due)} F
                    </span>
                  </DialogTitle>
                  <p className="text-slate-400 text-[12px]">{selectedAgent.position || "—"} · {selectedAgent.count} bon{selectedAgent.count > 1 ? "s" : ""}</p>
                </DialogHeader>

                {/* Mini stats */}
                <div className="grid grid-cols-3 gap-2 mt-3">
                  <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/30 p-2 text-center">
                    <p className="text-emerald-200 text-[9.5px] uppercase font-bold">À retenir</p>
                    <p className="text-emerald-100 text-[15px] font-black tabular-nums">{fmt(selectedAgent.authorized + selectedAgent.settled)} F</p>
                  </div>
                  <div className="rounded-lg bg-red-500/10 border border-red-500/30 p-2 text-center">
                    <p className="text-red-200 text-[9.5px] uppercase font-bold">Non autorisé</p>
                    <p className="text-red-100 text-[15px] font-black tabular-nums">{fmt(selectedAgent.not_authorized)} F</p>
                  </div>
                  <div className="rounded-lg bg-amber-500/10 border border-amber-500/30 p-2 text-center">
                    <p className="text-amber-200 text-[9.5px] uppercase font-bold">En attente</p>
                    <p className="text-amber-100 text-[15px] font-black tabular-nums">{fmt(selectedAgent.pending)} F</p>
                  </div>
                </div>

                {/* Liste chronologique */}
                <div className="mt-4 space-y-2 max-h-[420px] overflow-y-auto pr-1" data-testid="agent-detail-list">
                  {sorted.map((o) => {
                    const meta = STATUS_META[o.status] || { label: o.status, color: "slate", Icon: Clock };
                    const Icn = meta.Icon;
                    const isCancelled = o.status === "cancelled";
                    const isPending = o.status === "pending_manager" || o.status === "pending_director";
                    const shownAmount = (isCancelled || isPending) ? o.subtotal : o.total;
                    const dateStr = (o.created_at || "").slice(0, 10);
                    const timeStr = (o.created_at || "").slice(11, 16);
                    const items = (o.items || []).map((it) => `${it.quantity}× ${it.name}`).join(" · ");
                    return (
                      <div
                        key={o.id}
                        className={`rounded-lg border p-2.5 ${
                          isCancelled ? "bg-red-950/25 border-red-500/40"
                          : isPending ? "bg-amber-950/20 border-amber-500/30"
                          : "bg-slate-800/60 border-slate-700"
                        }`}
                        data-testid={`agent-detail-order-${o.id}`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 text-[11.5px] mb-0.5 flex-wrap">
                              <Calendar className="w-3 h-3 text-slate-500" />
                              <span className="text-slate-300 font-semibold tabular-nums">{dateStr}</span>
                              <span className="text-slate-600">·</span>
                              <span className="text-slate-500 tabular-nums">{timeStr}</span>
                              <span className={`ml-1 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[9.5px] font-black uppercase tracking-wide bg-${meta.color}-500/20 text-${meta.color}-300 border border-${meta.color}-500/40`}>
                                <Icn className="w-2.5 h-2.5" /> {meta.label}
                              </span>
                            </div>
                            <p className="text-white text-[12px] flex items-start gap-1.5">
                              <ChefHat className="w-3 h-3 text-slate-500 flex-shrink-0 mt-0.5" />
                              <span className="line-clamp-2">{items || "—"}</span>
                            </p>
                            {isCancelled && o.cancellation_reason && (
                              <p className="text-red-300 text-[10.5px] mt-0.5 italic">Motif : {o.cancellation_reason}</p>
                            )}
                            {o.regularization_reason && (
                              <p className="text-blue-300 text-[10.5px] mt-0.5 italic">Régularisé : {o.regularization_reason}</p>
                            )}
                          </div>
                          <div className="text-right flex-shrink-0">
                            <p className={`font-black text-[15px] tabular-nums ${
                              isCancelled ? "text-red-200"
                              : isPending ? "text-amber-200"
                              : "text-emerald-200"
                            }`}>
                              {fmt(shownAmount)} F
                            </p>
                            <p className="text-slate-500 text-[9.5px]">
                              {isCancelled ? "dû" : isPending ? "prix normal" : "à retenir"}
                            </p>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="mt-3 flex justify-end">
                  <Button
                    variant="outline"
                    onClick={() => setSelectedAgent(null)}
                    className="border-slate-600 text-slate-300 hover:bg-slate-700 h-9"
                    data-testid="agent-detail-close"
                  >
                    <X className="w-4 h-4 mr-1.5" /> Fermer
                  </Button>
                </div>
              </>
            );
          })()}
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default PersonnelAgentRecap;
