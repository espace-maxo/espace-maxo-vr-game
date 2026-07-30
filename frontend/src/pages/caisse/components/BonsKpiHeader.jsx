/**
 * BonsKpiHeader — Bandeau sticky en tête du menu "Bons" (employés & Resp. Op.).
 * Affiche les 4 KPI clés : À retenir · En attente · Non autorisé · Ce mois.
 * Sticky top-0 → reste visible pendant le scroll pour un pilotage constant.
 */
import React from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Wallet, Clock, XCircle, Calendar as CalIcon } from "lucide-react";

const BonsKpiHeader = ({
  filterMonth,
  totalAuthorized = 0,
  totalPending = 0,
  totalNotAuthorized = 0,
  countPending = 0,
  countAuthorized = 0,
  countNotAuthorized = 0,
  countSettled = 0,
  totalSettled = 0,
  maxPerMonth,
  formatPrice = (v) => Number(v || 0).toLocaleString("fr-FR"),
  accent = "violet",
  rightSlot = null,
  monthSlot = null,
  dataTestId = "bons-kpi-header",
}) => {
  const c = accent === "pink"
    ? { border: "border-pink-500/40", ring: "ring-pink-500/20", title: "text-pink-300" }
    : { border: "border-violet-500/40", ring: "ring-violet-500/20", title: "text-violet-300" };

  const kpis = [
    { key: "authorized", Icon: Wallet, tone: "emerald", label: "À retenir sur salaire", amount: totalAuthorized, count: countAuthorized + countSettled, hint: `${countAuthorized + countSettled} bon(s) autorisé(s)/réglé(s)` },
    { key: "pending", Icon: Clock, tone: "amber", label: "En attente de décision", amount: totalPending, count: countPending, hint: `${countPending} bon(s) à valider` },
    { key: "not_authorized", Icon: XCircle, tone: "red", label: "Non autorisés (dû)", amount: totalNotAuthorized, count: countNotAuthorized, hint: `${countNotAuthorized} bon(s) refusé(s)` },
    { key: "month", Icon: CalIcon, tone: "slate", label: filterMonth || "—", amount: null, count: null, hint: maxPerMonth ? `Plafond ${formatPrice(maxPerMonth)} F/mois` : "" },
  ];

  return (
    <div
      className={`sticky top-0 z-30 -mx-3 sm:-mx-4 px-3 sm:px-4 pt-1 pb-3 bg-gradient-to-b from-slate-950 via-slate-950/95 to-slate-950/70 backdrop-blur-md border-b ${c.border}`}
      data-testid={dataTestId}
    >
      {monthSlot && <div className="mb-2">{monthSlot}</div>}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 flex-1 min-w-0">
          {kpis.map(({ key, Icon, tone, label, amount, count, hint }) => (
            <Card
              key={key}
              className={`bg-${tone}-900/15 border-${tone}-500/30 hover:border-${tone}-500/60 transition-colors`}
              data-testid={`${dataTestId}-kpi-${key}`}
            >
              <CardContent className="p-2.5 sm:p-3">
                <div className="flex items-center gap-1.5 mb-0.5">
                  <Icon className={`w-3.5 h-3.5 text-${tone}-300`} />
                  <p className={`text-${tone}-200 text-[10.5px] sm:text-[11px] font-bold uppercase tracking-wider truncate`}>{label}</p>
                </div>
                {amount != null ? (
                  <p className={`text-${tone}-100 text-lg sm:text-2xl font-black tabular-nums leading-tight`}>
                    {formatPrice(amount)}<span className={`text-${tone}-300/70 text-[10px] ml-0.5`}>F</span>
                  </p>
                ) : (
                  <p className={`text-${tone}-100 text-lg sm:text-2xl font-black leading-tight truncate`}>{filterMonth || "—"}</p>
                )}
                <p className={`text-${tone}-400/80 text-[9.5px] sm:text-[10px] truncate`}>{hint}</p>
              </CardContent>
            </Card>
          ))}
        </div>
        {rightSlot && <div className="flex items-center gap-2 flex-shrink-0">{rightSlot}</div>}
      </div>
    </div>
  );
};

export default BonsKpiHeader;
