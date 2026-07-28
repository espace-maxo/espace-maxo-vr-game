/**
 * PersonnelAgentRecap — Récap par agent des bons personnel du mois.
 *
 * Regroupe les bons par `employee_name` et affiche pour chacun UNE bulle globale :
 * "Total dû = À retenir sur salaire (authorized + settled) + Non autorisé (cancelled)".
 * Mini-breakdown en dessous : X F à retenir · Y F non autorisé · Z F en attente (prix normal).
 *
 * Utilisé dans ManagerOrdersTab et EmployeeOrdersTab.
 */
import React, { useMemo } from "react";
import { Users } from "lucide-react";

const PersonnelAgentRecap = ({ orders = [], accent = "violet", formatPrice, dataTestId = "personnel-agent-recap" }) => {
  const fmt = typeof formatPrice === "function" ? formatPrice : (v) => Number(v || 0).toLocaleString("fr-FR");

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
        });
      }
      const bucket = map.get(key);
      bucket.count += 1;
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
            <div
              key={a.name}
              className={`rounded-xl border bg-slate-800/40 ${c.ring} p-2.5 transition-colors`}
              data-testid={`recap-agent-${a.name}`}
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
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default PersonnelAgentRecap;
