/**
 * KitchenCockpit — Vue unifiée du cuisinier (Fév 2026)
 *
 * Fusionne Commandes ↔ Fiche Technique en UNE seule expérience :
 *   • Bandeau Timeline SLA (fresh / attention / urgent / prêt à servir)
 *   • Dashboard KPI enrichi (temps moyen, SLA %, top plat, servis aujourd'hui)
 *   • Méga-bulles par table avec ingrédients FT en accordéon inline
 *   • Actions groupées : Démarrer tout · Terminer (+ stock) · Supprimer
 *   • Tri automatique par ancienneté + code couleur SLA
 *
 * L'idée maîtresse : le cuisinier ne quitte JAMAIS cet onglet pour cuisiner.
 */
import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";
import axios from "axios";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Loader2, ChefHat, CheckCircle2, Flame, Timer, Hash, Zap, Trophy, Target,
  ChevronDown, ChevronUp, BookOpen, X, Users, TrendingUp, Utensils, Camera,
} from "lucide-react";

const API = `${process.env.REACT_APP_BACKEND_URL}/api`;

// SLA thresholds (secondes)
const SLA_FRESH = 5 * 60;    // < 5 min
const SLA_ATTENTION = 15 * 60; // 5-15 min
// > 15 min = URGENT

const fmtElapsed = (s) => {
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) {
    const r = s % 60;
    return r === 0 ? `${m}m` : `${m}m ${String(r).padStart(2, "0")}s`;
  }
  const h = Math.floor(m / 60);
  const rm = m % 60;
  if (h < 24) return rm === 0 ? `${h}h` : `${h}h ${String(rm).padStart(2, "0")}m`;
  const d = Math.floor(h / 24);
  return `${d}j+`;
};

const getSlaState = (createdAt, isReady) => {
  if (isReady) return "ready";
  if (!createdAt) return "fresh";
  const elapsed = Math.max(0, (Date.now() - new Date(createdAt).getTime()) / 1000);
  if (elapsed < SLA_FRESH) return "fresh";
  if (elapsed < SLA_ATTENTION) return "attention";
  return "urgent";
};

// Style tokens Bulles Pro par état SLA
const SLA_STYLES = {
  fresh: {
    ring: "ring-2 ring-emerald-500/20",
    border: "border-emerald-500/50",
    bg: "bg-gradient-to-br from-emerald-950/50 via-emerald-900/20 to-slate-900/90",
    chip: "bg-emerald-500/20 text-emerald-200 border-emerald-500/40",
    dot: "bg-emerald-400",
    label: "Nouveau",
  },
  attention: {
    ring: "ring-2 ring-amber-500/25",
    border: "border-amber-500/60",
    bg: "bg-gradient-to-br from-amber-950/60 via-amber-900/25 to-slate-900/90",
    chip: "bg-amber-500/20 text-amber-200 border-amber-500/40",
    dot: "bg-amber-400",
    label: "En cours",
  },
  urgent: {
    ring: "ring-4 ring-rose-500/40 animate-pulse",
    border: "border-rose-500/70",
    bg: "bg-gradient-to-br from-rose-950/70 via-rose-900/30 to-slate-900/90",
    chip: "bg-rose-500/30 text-rose-100 border-rose-500/50",
    dot: "bg-rose-400",
    label: "EN RETARD",
  },
  ready: {
    ring: "ring-2 ring-cyan-500/25",
    border: "border-cyan-500/60",
    bg: "bg-gradient-to-br from-cyan-950/50 via-cyan-900/20 to-slate-900/90",
    chip: "bg-cyan-500/20 text-cyan-200 border-cyan-500/40",
    dot: "bg-cyan-400",
    label: "Prêt à servir",
  },
};

// Hook chrono live
const useNow = (intervalMs = 1000) => {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
};

// ==================== SLA TIMELINE BAR ====================
const SLATimelineBar = ({ counts }) => {
  const items = [
    { key: "urgent", label: "En retard", icon: Flame, count: counts.urgent, style: SLA_STYLES.urgent },
    { key: "attention", label: "En cours", icon: Timer, count: counts.attention, style: SLA_STYLES.attention },
    { key: "fresh", label: "Nouveaux", icon: Zap, count: counts.fresh, style: SLA_STYLES.fresh },
    { key: "ready", label: "Prêts", icon: CheckCircle2, count: counts.ready, style: SLA_STYLES.ready },
  ];
  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2" data-testid="sla-timeline-bar">
      {items.map((it) => {
        const Icon = it.icon;
        const active = it.count > 0;
        return (
          <div
            key={it.key}
            data-testid={`sla-band-${it.key}`}
            className={`rounded-2xl border-2 p-3 transition-all ${
              active
                ? `${it.style.bg} ${it.style.border} ${it.key === "urgent" ? it.style.ring : ""}`
                : "bg-slate-900/50 border-slate-800 opacity-70"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className={`text-[10px] uppercase tracking-widest font-bold ${active ? "text-white/90" : "text-slate-500"}`}>{it.label}</p>
                <p className={`text-3xl font-black leading-none mt-1 ${active ? "text-white" : "text-slate-600"}`}>
                  {it.count}
                </p>
              </div>
              <div className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${active ? it.style.chip + " border" : "bg-slate-800/50"}`}>
                <Icon className={`w-5 h-5 ${active ? "" : "text-slate-600"}`} />
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
};

// ==================== KPI DASHBOARD ====================
const KpiDashboard = ({ stats, servedToday, unreadMessages }) => {
  const cards = [
    {
      key: "avg", label: "Temps moyen préparation", value: stats.avgPrepTime ? fmtElapsed(stats.avgPrepTime) : "—",
      icon: Timer, color: "cyan", hint: `${stats.completedToday} bons complétés`,
    },
    {
      key: "sla", label: "SLA 15 min respecté", value: stats.slaRate !== null ? `${stats.slaRate}%` : "—",
      icon: Target, color: stats.slaRate >= 80 ? "emerald" : stats.slaRate >= 50 ? "amber" : "rose",
      hint: `Objectif : ≥ 80%`, progress: stats.slaRate,
    },
    {
      key: "top", label: "Plat n°1 du jour", value: stats.topDish?.name || "—",
      icon: Trophy, color: "amber", hint: stats.topDish ? `commandé ${stats.topDish.count} fois` : "Aucun bon terminé",
    },
    {
      key: "served", label: "Plats servis aujourd'hui", value: String(servedToday || 0),
      icon: Utensils, color: "emerald", hint: "Bons entiers marqués prêts",
    },
  ];
  const COLOR_MAP = {
    emerald: { text: "text-emerald-300", bg: "bg-emerald-500/15", border: "border-emerald-500/40", bar: "bg-emerald-500" },
    cyan:    { text: "text-cyan-300",    bg: "bg-cyan-500/15",    border: "border-cyan-500/40",    bar: "bg-cyan-500"    },
    amber:   { text: "text-amber-300",   bg: "bg-amber-500/15",   border: "border-amber-500/40",   bar: "bg-amber-500"   },
    rose:    { text: "text-rose-300",    bg: "bg-rose-500/15",    border: "border-rose-500/40",    bar: "bg-rose-500"    },
  };
  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3" data-testid="kpi-dashboard">
      {cards.map((c) => {
        const Icon = c.icon;
        const col = COLOR_MAP[c.color] || COLOR_MAP.cyan;
        return (
          <div
            key={c.key}
            className={`relative rounded-2xl border-2 ${col.border} bg-slate-900/70 p-3 sm:p-4 overflow-hidden`}
            data-testid={`kpi-${c.key}`}
          >
            <div className="flex items-center justify-between mb-1.5">
              <div className={`w-8 h-8 rounded-lg ${col.bg} flex items-center justify-center`}>
                <Icon className={`w-4 h-4 ${col.text}`} />
              </div>
              <span className="text-[9px] uppercase tracking-widest font-bold text-slate-500 text-right leading-tight">{c.label}</span>
            </div>
            <p className={`text-lg sm:text-2xl font-black tracking-tight ${col.text} truncate`} title={String(c.value)}>{c.value}</p>
            <p className="text-[10px] text-slate-500 mt-0.5 truncate">{c.hint}</p>
            {typeof c.progress === "number" && (
              <div className="mt-1.5 h-1 bg-slate-800/80 rounded-full overflow-hidden">
                <div
                  className={`h-full ${col.bar} transition-all`}
                  style={{ width: `${Math.min(100, Math.max(0, c.progress))}%` }}
                />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};

// ==================== TABLE MEGA-BUBBLE ====================
const TableBubble = ({
  order, kitchenOrder, now, currentUser,
  onMarkItem, onMarkItemStart, onMarkAllReady, onDeleteTable, onToggleIngredient,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [busy, setBusy] = useState(false);
  const createdAt = order.created_at;
  const allReady = order.all_ready;
  const elapsed = createdAt ? Math.max(0, Math.floor((now - new Date(createdAt).getTime()) / 1000)) : 0;
  const slaState = getSlaState(createdAt, allReady);
  const style = SLA_STYLES[slaState];

  const totalItems = order.items?.length || 0;
  const readyItems = (order.items || []).filter((i) => i.ready).length;
  const inProgressItems = (order.items || []).filter((i) => !i.ready && i.started_at).length;
  const progressPct = totalItems > 0 ? (readyItems / totalItems) * 100 : 0;

  const totalQty = (order.items || []).reduce((s, it) => s + Number(it.quantity || 1), 0);
  const readyQty = (order.items || []).filter((i) => i.ready).reduce((s, it) => s + Number(it.quantity || 1), 0);

  const ingredients = kitchenOrder?.ingredients || [];
  const checkedIng = ingredients.filter((i) => i.checked).length;
  const totalIng = ingredients.length;

  const hasNoStarted = inProgressItems === 0 && readyItems === 0;

  const startAll = async () => {
    setBusy(true);
    try {
      for (const it of order.items || []) {
        if (!it.started_at && !it.ready) {
          await onMarkItemStart(order.id, it.index);
        }
      }
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (e) => {
    e.stopPropagation();
    if (!window.confirm(`Supprimer le bon de la Table ${order.table_number} ?\n\nCe bon disparaîtra aussi côté Caisse Pro.`)) return;
    setBusy(true);
    try {
      await onDeleteTable(order);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className={`relative rounded-3xl border-2 p-4 sm:p-5 transition-all duration-200 hover:shadow-2xl group ${style.bg} ${style.border} ${slaState === "urgent" ? style.ring : ""}`}
      data-testid={`table-bubble-${order.id}`}
      data-sla-state={slaState}
    >
      {/* Bouton delete flottant */}
      <button
        type="button"
        onClick={handleDelete}
        disabled={busy}
        className="absolute top-3 right-3 w-8 h-8 rounded-full bg-rose-500/15 hover:bg-rose-500/40 border border-rose-500/40 hover:border-rose-400 text-rose-300 hover:text-white flex items-center justify-center transition-all opacity-70 group-hover:opacity-100 z-10"
        title="Supprimer ce bon (cascade Caisse)"
        data-testid={`delete-table-${order.id}`}
      >
        {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <X className="w-4 h-4" strokeWidth={2.5} />}
      </button>

      {/* Header */}
      <div className="pr-10 mb-3">
        <div className="flex items-center gap-2 mb-1">
          <div className={`w-8 h-8 rounded-lg flex items-center justify-center border ${style.chip}`}>
            <Hash className="w-4 h-4" strokeWidth={2.5} />
          </div>
          <h3 className="text-white font-black text-lg tracking-tight truncate">
            Table {order.table_number}
          </h3>
          <Badge className={`text-[10px] border font-bold ${style.chip} ml-auto`}>
            <span className={`w-1.5 h-1.5 rounded-full ${style.dot} mr-1 inline-block ${slaState === "urgent" ? "animate-ping" : ""}`} />
            {style.label}
          </Badge>
        </div>
        <div className="flex items-center gap-2 flex-wrap text-[11px] text-slate-300">
          <span className="flex items-center gap-1 font-mono font-bold text-white">
            <Timer className="w-3 h-3" />
            {fmtElapsed(elapsed)}
          </span>
          {order.server_name && (
            <span className="flex items-center gap-1 text-slate-400 truncate max-w-[140px]" title={order.server_name}>
              <Users className="w-3 h-3" /> {order.server_name}
            </span>
          )}
          {order.client_name && (
            <span className="text-slate-500 truncate">· {order.client_name}</span>
          )}
        </div>
      </div>

      {/* Progression items */}
      <div className="mb-3">
        <div className="flex items-center justify-between text-[11px] mb-1">
          <span className="text-slate-400">Plats prêts</span>
          <span className="font-mono font-bold text-white">{readyItems}/{totalItems} <span className="text-slate-500 font-normal">({readyQty}/{totalQty} portions)</span></span>
        </div>
        <div className="h-2 bg-slate-800/80 rounded-full overflow-hidden">
          <div
            className={`h-full transition-all ${
              allReady ? "bg-emerald-500" : progressPct === 100 ? "bg-cyan-500" : "bg-amber-500"
            }`}
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>

      {/* Items list */}
      <div className="space-y-1.5 mb-3">
        {(order.items || []).map((it) => {
          const isInProgress = !!it.started_at && !it.ready;
          return (
            <div
              key={it.index}
              className={`flex items-center gap-2 p-2 rounded-lg transition-colors ${
                it.ready
                  ? "bg-emerald-900/30 border border-emerald-500/30"
                  : isInProgress
                    ? "bg-amber-900/30 border border-amber-500/40"
                    : "bg-slate-900/60 border border-slate-700/60 hover:border-slate-600"
              }`}
              data-testid={`bubble-item-${order.id}-${it.index}`}
            >
              <input
                type="checkbox"
                checked={!!it.ready}
                disabled={it.ready}
                onChange={() => onMarkItem(order.id, it.index)}
                className="w-5 h-5 accent-emerald-500 cursor-pointer flex-shrink-0"
                data-testid={`bubble-item-check-${order.id}-${it.index}`}
              />
              <span className={`flex-1 text-sm truncate ${it.ready ? "line-through text-slate-500" : "text-white"}`}>
                {it.name}
              </span>
              <Badge className="bg-slate-800 text-slate-300 text-[10px] font-mono">×{it.quantity}</Badge>
              {isInProgress && (
                <Badge className="bg-amber-500/30 text-amber-100 border border-amber-500/50 text-[10px]">
                  <Flame className="w-2.5 h-2.5 mr-0.5" /> En cours
                </Badge>
              )}
              {it.ready && (
                <span className="text-[9px] text-emerald-300 font-mono whitespace-nowrap">
                  ✓ {it.ready_at ? new Date(it.ready_at).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }) : ""}
                </span>
              )}
            </div>
          );
        })}
      </div>

      {/* Accordéon Fiche Technique (ingrédients) */}
      {kitchenOrder && totalIng > 0 && (
        <div className="mb-3">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="w-full flex items-center gap-2 px-3 py-2 rounded-lg bg-violet-500/10 hover:bg-violet-500/20 border border-violet-500/30 hover:border-violet-500/50 transition-colors text-violet-200 text-xs font-bold"
            data-testid={`toggle-ingredients-${order.id}`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span className="flex-1 text-left">Ingrédients ({checkedIng}/{totalIng})</span>
            <div className="w-16 h-1 bg-slate-800/60 rounded-full overflow-hidden">
              <div className="h-full bg-violet-400" style={{ width: `${totalIng > 0 ? (checkedIng / totalIng) * 100 : 0}%` }} />
            </div>
            {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
          {expanded && (
            <div className="mt-2 space-y-1 max-h-56 overflow-y-auto pr-1" data-testid={`ingredients-panel-${order.id}`}>
              {ingredients.map((ing, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => onToggleIngredient(kitchenOrder.id, idx, !ing.checked, ing.actual_qty || ing.expected_qty || 0)}
                  className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded border transition-all text-xs ${
                    ing.checked
                      ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-100"
                      : "bg-slate-900/50 border-slate-700 text-slate-300 hover:border-emerald-500/50 hover:bg-slate-800/60"
                  }`}
                  data-testid={`ing-${order.id}-${idx}`}
                >
                  <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center flex-shrink-0 ${
                    ing.checked ? "bg-emerald-500 border-emerald-500" : "border-slate-500"
                  }`}>
                    {ing.checked && <CheckCircle2 className="w-3 h-3 text-white" />}
                  </div>
                  <span className="flex-1 text-left truncate">{ing.product_name}</span>
                  <span className="font-mono text-[10px] text-slate-400 flex-shrink-0">
                    {ing.expected_qty} {ing.unit}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Actions groupées */}
      {!allReady && (
        <div className="flex gap-2 pt-2 border-t border-slate-700/60">
          {hasNoStarted && totalItems > 0 && (
            <Button
              size="sm"
              onClick={startAll}
              disabled={busy}
              className="flex-1 bg-amber-600/30 hover:bg-amber-600/60 text-amber-100 border border-amber-500/50 h-8 text-xs font-bold"
              data-testid={`start-all-${order.id}`}
            >
              {busy ? <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" /> : <Flame className="w-3.5 h-3.5 mr-1" />}
              Démarrer tout
            </Button>
          )}
          <Button
            size="sm"
            onClick={() => onMarkAllReady(order.id)}
            className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white h-8 text-xs font-bold"
            data-testid={`complete-all-${order.id}`}
          >
            <CheckCircle2 className="w-3.5 h-3.5 mr-1" />
            Terminer (+ stock)
          </Button>
        </div>
      )}
      {allReady && (
        <div className="pt-2 border-t border-cyan-500/30 text-center">
          <Badge className="bg-cyan-500/25 text-cyan-100 border border-cyan-500/50 font-bold">
            <CheckCircle2 className="w-3 h-3 mr-1" /> Prêt à servir
          </Badge>
        </div>
      )}
    </div>
  );
};

// ==================== MAIN COCKPIT ====================
const KitchenCockpit = ({
  currentUser, orders, loading, fetchOrders,
  onMarkItem, onMarkItemStart, onMarkAllReady, onDeleteTable,
  servedTodayCount, unreadMessages,
}) => {
  const now = useNow(1000);

  // Kitchen orders (pour ingrédients FT)
  const [koByTable, setKoByTable] = useState({});
  const [koLoading, setKoLoading] = useState(false);

  const fetchKitchenOrders = useCallback(async () => {
    setKoLoading(true);
    try {
      // 🆕 Sync auto : hydrate les kitchen_orders pour les tables actives sans FT liée.
      // Idempotent, silencieux — permet d'afficher l'accordéon Ingrédients dès l'ouverture.
      try { await axios.post(`${API}/kitchen-orders/sync-active-tables`); } catch { /* silent */ }
      const [p, ip] = await Promise.all([
        axios.get(`${API}/kitchen-orders`, { params: { status: "pending" } }),
        axios.get(`${API}/kitchen-orders`, { params: { status: "in_progress" } }),
      ]);
      const all = [...(p.data?.orders || []), ...(ip.data?.orders || [])];
      const byTable = {};
      for (const ko of all) {
        if (ko.caisse_table_id) byTable[ko.caisse_table_id] = ko;
      }
      setKoByTable(byTable);
    } catch { /* silent */ }
    finally { setKoLoading(false); }
  }, []);

  useEffect(() => {
    fetchKitchenOrders();
    const t = setInterval(fetchKitchenOrders, 5000);
    return () => clearInterval(t);
  }, [fetchKitchenOrders]);

  // Stats KPI (complétés aujourd'hui)
  const [stats, setStats] = useState({ avgPrepTime: null, slaRate: null, topDish: null, completedToday: 0 });
  const fetchStats = useCallback(async () => {
    try {
      const r = await axios.get(`${API}/kitchen-orders`, { params: { status: "completed" } });
      const orders = r.data?.orders || [];
      const today = new Date().toISOString().slice(0, 10);
      const todayOrders = orders.filter((o) => (o.completed_at || o.updated_at || "").startsWith(today));
      const prepTimes = todayOrders.map((o) => Number(o.prep_time_seconds || 0)).filter((x) => x > 0);
      const avg = prepTimes.length > 0 ? Math.round(prepTimes.reduce((a, b) => a + b, 0) / prepTimes.length) : null;
      const slaOk = prepTimes.filter((x) => x <= SLA_ATTENTION).length;
      const slaRate = prepTimes.length > 0 ? Math.round((slaOk / prepTimes.length) * 100) : null;
      // Top plat
      const byDish = {};
      for (const o of todayOrders) {
        const name = (o.dish_name || "").trim();
        if (!name) continue;
        byDish[name] = (byDish[name] || 0) + 1;
      }
      let topDish = null;
      for (const [name, count] of Object.entries(byDish)) {
        if (!topDish || count > topDish.count) topDish = { name, count };
      }
      setStats({ avgPrepTime: avg, slaRate, topDish, completedToday: todayOrders.length });
    } catch { /* silent */ }
  }, []);

  useEffect(() => {
    fetchStats();
    const t = setInterval(fetchStats, 60000);
    return () => clearInterval(t);
  }, [fetchStats]);

  // Toggle ingrédient (patch kitchen order)
  const toggleIngredient = useCallback(async (koId, index, checked, actualQty) => {
    try {
      await axios.patch(`${API}/kitchen-orders/${koId}/toggle-ingredient`, {
        index, checked, actual_qty: actualQty !== undefined ? parseFloat(actualQty) : undefined,
      });
      fetchKitchenOrders();
    } catch (e) {
      toast.error(e?.response?.data?.detail || "Erreur ingrédient");
    }
  }, [fetchKitchenOrders]);

  // Suppression avec cascade côté Caisse
  const deleteTable = useCallback(async (order) => {
    try {
      await axios.delete(`${API}/caisse/tables/${order.id}`, {
        params: {
          actor_name: currentUser?.full_name || currentUser?.username || "Cuisinier",
          actor_role: currentUser?.role || "cuisinier",
          reason: "cancelled",
        },
      });
      toast.success(`Bon Table ${order.table_number} supprimé`);
      fetchOrders(true);
      fetchKitchenOrders();
    } catch (e) {
      toast.error(e?.response?.data?.detail || "Erreur");
    }
  }, [currentUser, fetchOrders, fetchKitchenOrders]);

  // Tri : urgent > attention > fresh > ready, puis ancienneté DESC
  const sortedOrders = useMemo(() => {
    const order = { urgent: 0, attention: 1, fresh: 2, ready: 3 };
    return [...(orders || [])].sort((a, b) => {
      const sa = getSlaState(a.created_at, a.all_ready);
      const sb = getSlaState(b.created_at, b.all_ready);
      if (order[sa] !== order[sb]) return order[sa] - order[sb];
      // Plus vieux d'abord
      return new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime();
    });
  }, [orders]);

  // Compteurs Timeline SLA
  const slaCounts = useMemo(() => {
    const c = { urgent: 0, attention: 0, fresh: 0, ready: 0 };
    for (const o of orders || []) {
      const s = getSlaState(o.created_at, o.all_ready);
      c[s] = (c[s] || 0) + 1;
    }
    return c;
  }, [orders]);

  return (
    <div className="space-y-4" data-testid="kitchen-cockpit">
      {/* Timeline SLA */}
      <SLATimelineBar counts={slaCounts} />

      {/* KPI Dashboard */}
      <KpiDashboard stats={stats} servedToday={servedTodayCount} unreadMessages={unreadMessages} />

      {/* Empty state */}
      {orders.length === 0 && !loading && (
        <div className="text-center py-16 px-4" data-testid="cockpit-empty">
          <div className="relative mx-auto w-32 h-32 mb-6">
            <div className="absolute inset-0 bg-amber-500/5 rounded-full blur-2xl" />
            <div className="relative w-full h-full rounded-full bg-slate-900/80 ring-2 ring-amber-500/20 flex items-center justify-center">
              <ChefHat className="w-16 h-16 text-amber-400/70" />
            </div>
          </div>
          <h3 className="text-2xl sm:text-3xl font-black text-slate-200 tracking-tight">Cuisine calme</h3>
          <p className="text-slate-500 text-sm mt-2 max-w-md mx-auto">
            Aucun bon en cours. Les nouvelles commandes apparaîtront ici automatiquement.
          </p>
        </div>
      )}

      {/* Grid méga-bulles par table */}
      {orders.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {sortedOrders.map((o) => (
            <TableBubble
              key={o.id}
              order={o}
              kitchenOrder={koByTable[o.id]}
              now={now}
              currentUser={currentUser}
              onMarkItem={onMarkItem}
              onMarkItemStart={onMarkItemStart}
              onMarkAllReady={onMarkAllReady}
              onDeleteTable={deleteTable}
              onToggleIngredient={toggleIngredient}
            />
          ))}
        </div>
      )}
    </div>
  );
};

export default KitchenCockpit;
