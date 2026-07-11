/**
 * AdminSidebar — Sidebar verticale fixe à gauche (desktop ≥ md).
 *
 * Style Notion / Linear / Stripe :
 *   - 6 familles toujours visibles en colonne verticale
 *   - Au clic, la famille s'expand inline (accordion vertical) → pas de dropdown qui couvre l'écran
 *   - La famille de l'item actif est pré-dépliée automatiquement
 *   - Item actif : barre accent gauche + gradient subtil + texte coloré
 *   - Mode rétracté (mode icônes uniquement, 64px) avec tooltips au hover — persistant en localStorage
 *   - Bouton recherche Ctrl+K en bas de la sidebar
 *
 * Largeurs : déplié = 256px (w-64) · rétracté = 64px (w-16)
 * Le container principal doit recevoir `md:pl-64` (ou `md:pl-16` si collapsed).
 */
import React, { useEffect, useMemo, useState } from "react";
import {
  Sunrise, LayoutGrid, Printer, Calculator, FileText, Building2, CalendarDays,
  ShoppingCart, ClipboardList, ClipboardCheck, Truck, BookOpen,
  Activity, BarChart3, Receipt, Wallet, Coins, Package, Users,
  RefreshCw, MessageSquare, Settings, KeyRound, Sparkles, Globe,
  ChevronRight, Search, Briefcase, Boxes, TrendingUp,
  BookMarked, ShieldCheck, ChefHat, Command, PanelLeftClose, PanelLeftOpen,
} from "lucide-react";

const MENU = [
  {
    key: "operations", label: "Opérations", icon: Briefcase, accent: "amber",
    items: [
      { value: "tables", label: "Tables", icon: LayoutGrid, color: "teal", roles: ["manager", "admin"] },
      { value: "commande", label: "Prise de commandes", icon: Calculator, color: "amber", roles: ["server", "manager", "admin"] },
      { value: "bons", label: "Bons", icon: Printer, color: "orange", badge: "bons" },
      { value: "invoices", label: "Factures", icon: FileText, color: "blue" },
      { value: "proforma", label: "Proforma", icon: FileText, color: "blue", roles: ["manager", "admin"] },
      { value: "locations", label: "Locations", icon: Building2, color: "purple", roles: ["manager", "admin"] },
      { value: "planning", label: "Planning hebdo", icon: CalendarDays, color: "blue", roles: ["manager", "admin"], testid: "tab-planning" },
    ],
  },
  {
    key: "stock", label: "Stock & Appro", icon: Boxes, accent: "sky",
    items: [
      { value: "achats", label: "Achats", icon: ShoppingCart, color: "purple", badge: "achats", roles: ["admin"] },
      { value: "courses", label: "Appro Manager", icon: ShoppingCart, color: "amber", roles: ["admin"], testid: "tab-appro-manager" },
      { value: "needs", label: "Besoins", icon: ClipboardList, color: "indigo", badge: "needs", roles: ["manager", "admin"], testid: "tab-needs" },
      { value: "field_stock", label: "Point de stock", icon: ClipboardCheck, color: "emerald", badge: "field_stock", roles: ["manager", "admin"], testid: "tab-field-stock" },
      { value: "po", label: "Fournisseurs & BC", icon: Truck, color: "sky", badge: "po", roles: ["admin"], testid: "tab-po" },
    ],
  },
  {
    key: "finances", label: "Finances & Rapports", icon: TrendingUp, accent: "emerald",
    items: [
      { value: "journee", label: "Journée", icon: Sunrise, color: "amber", roles: ["admin", "manager"], testid: "tab-journee" },
      { value: "point_caisse", label: "Point de la Caisse", icon: Receipt, color: "emerald", roles: ["admin", "manager"], testid: "tab-point-caisse" },
      { value: "stats", label: "Statistiques", icon: BarChart3, color: "green", badge: "stats", roles: ["admin"] },
      { value: "forecasts", label: "Journal", icon: BookOpen, color: "purple", roles: ["admin"], testid: "tab-forecasts" },
      { value: "hebdo", label: "Faire le point", icon: BarChart3, color: "cyan", roles: ["manager", "admin"], testid: "caisse-tab-hebdo" },
      { value: "activite", label: "Activité & Historique", icon: Activity, color: "emerald", hideRoles: ["manager"] },
      { value: "current-accounts", label: "Compte courant", icon: Wallet, color: "emerald", roles: ["admin"], testid: "tab-current-accounts" },
      { value: "tips", label: "Pourboires", icon: Coins, color: "amber", badge: "tips", testid: "tab-tips" },
    ],
  },
  {
    key: "catalog", label: "Catalogue & Clients", icon: BookMarked, accent: "pink",
    items: [
      { value: "products", label: "Produits", icon: Package, color: "purple" },
      { value: "clients", label: "Clients", icon: Users, color: "pink" },
      { value: "subscriptions", label: "Abonnements", icon: RefreshCw, color: "cyan", roles: ["manager", "admin"] },
      { value: "instructions", label: "Notes", icon: MessageSquare, color: "teal", badge: "notes", roles: ["manager", "admin"] },
    ],
  },
  {
    key: "kitchen", label: "Cuisine & Jeux", icon: ChefHat, accent: "rose",
    items: [
      { value: "recoupement", label: "Rapports Cuisine & Jeux", icon: Sparkles, color: "cyan", badge: "cuisine_needs", roles: ["admin"], testid: "tab-recoupement" },
    ],
  },
  {
    key: "admin", label: "Administration", icon: ShieldCheck, accent: "rose",
    items: [
      { value: "users", label: "Utilisateurs", icon: Settings, color: "red", roles: ["admin"] },
      { value: "guest-codes", label: "Codes Invité", icon: KeyRound, color: "amber", roles: ["admin"], testid: "tab-guest-codes" },
      { value: "audit", label: "Audit", icon: ClipboardList, color: "rose", roles: ["admin"], testid: "tab-audit" },
      { value: "customer-reviews", label: "Avis clients", icon: MessageSquare, color: "pink", badge: "reviews", roles: ["admin"], testid: "tab-customer-reviews" },
      { value: "site-notifications", label: "Notifs Site", icon: Globe, color: "emerald", roles: ["admin"], testid: "tab-site-notifications" },
    ],
  },
];

const SOLO_ITEMS = [
  { value: "mon_point", label: "Mon Point", icon: ClipboardList, color: "indigo", roles: ["server"] },
  { value: "points_agents", label: "Points Agents", icon: ClipboardList, color: "indigo", roles: ["manager"] },
];

const COLOR = {
  amber: { text: "text-amber-300", bg: "bg-amber-500/15", border: "border-amber-500/40", solid: "bg-amber-500", from: "from-amber-500/15", hex: "#f59e0b" },
  teal: { text: "text-teal-300", bg: "bg-teal-500/15", border: "border-teal-500/40", solid: "bg-teal-500", from: "from-teal-500/15", hex: "#14b8a6" },
  orange: { text: "text-orange-300", bg: "bg-orange-500/15", border: "border-orange-500/40", solid: "bg-orange-500", from: "from-orange-500/15", hex: "#f97316" },
  blue: { text: "text-blue-300", bg: "bg-blue-500/15", border: "border-blue-500/40", solid: "bg-blue-500", from: "from-blue-500/15", hex: "#3b82f6" },
  purple: { text: "text-purple-300", bg: "bg-purple-500/15", border: "border-purple-500/40", solid: "bg-purple-500", from: "from-purple-500/15", hex: "#a855f7" },
  sky: { text: "text-sky-300", bg: "bg-sky-500/15", border: "border-sky-500/40", solid: "bg-sky-500", from: "from-sky-500/15", hex: "#0ea5e9" },
  emerald: { text: "text-emerald-300", bg: "bg-emerald-500/15", border: "border-emerald-500/40", solid: "bg-emerald-500", from: "from-emerald-500/15", hex: "#10b981" },
  indigo: { text: "text-indigo-300", bg: "bg-indigo-500/15", border: "border-indigo-500/40", solid: "bg-indigo-500", from: "from-indigo-500/15", hex: "#6366f1" },
  cyan: { text: "text-cyan-300", bg: "bg-cyan-500/15", border: "border-cyan-500/40", solid: "bg-cyan-500", from: "from-cyan-500/15", hex: "#06b6d4" },
  pink: { text: "text-pink-300", bg: "bg-pink-500/15", border: "border-pink-500/40", solid: "bg-pink-500", from: "from-pink-500/15", hex: "#ec4899" },
  green: { text: "text-green-300", bg: "bg-green-500/15", border: "border-green-500/40", solid: "bg-green-500", from: "from-green-500/15", hex: "#22c55e" },
  rose: { text: "text-rose-300", bg: "bg-rose-500/15", border: "border-rose-500/40", solid: "bg-rose-500", from: "from-rose-500/15", hex: "#f43f5e" },
  red: { text: "text-red-300", bg: "bg-red-500/15", border: "border-red-500/40", solid: "bg-red-500", from: "from-red-500/15", hex: "#ef4444" },
};

const itemVisibleForRole = (item, role) => {
  if (item.hideRoles?.includes(role)) return false;
  if (!item.roles || item.roles.length === 0) return true;
  return item.roles.includes(role);
};

const LS_KEY = "caisse_sidebar_collapsed_v1";

export default function AdminSidebar({
  activeTab,
  setActiveTab,
  currentUser,
  badges = {},
  unreadNotesCount = 0,
  fieldStockPendingCount = 0,
  cuisineNeedsPending = { pending: 0, urgent: 0 },
  onOpenPalette,
  onCollapseChange,
}) {
  const role = currentUser?.role || "server";

  const [collapsed, setCollapsedState] = useState(() => {
    if (typeof window === "undefined") return false;
    try { return localStorage.getItem(LS_KEY) === "1"; } catch { return false; }
  });

  const setCollapsed = (v) => {
    setCollapsedState(v);
    try { localStorage.setItem(LS_KEY, v ? "1" : "0"); } catch { /* ignore */ }
    onCollapseChange?.(v);
  };

  // Notifie le parent au mount pour qu'il ajuste le padding
  useEffect(() => {
    onCollapseChange?.(collapsed);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const resolveBadge = (key) => {
    if (key === "notes") return unreadNotesCount || badges.notes || 0;
    if (key === "field_stock") return fieldStockPendingCount || 0;
    if (key === "cuisine_needs") return cuisineNeedsPending.pending || 0;
    return badges[key] || 0;
  };

  const visibleMenu = useMemo(
    () => MENU.map((f) => ({ ...f, items: f.items.filter((i) => itemVisibleForRole(i, role)) })).filter((f) => f.items.length > 0),
    [role]
  );
  const visibleSolo = useMemo(() => SOLO_ITEMS.filter((i) => itemVisibleForRole(i, role)), [role]);

  // Famille de l'item actif
  const activeFamilyKey = useMemo(() => {
    for (const f of MENU) if (f.items.some((i) => i.value === activeTab)) return f.key;
    return null;
  }, [activeTab]);

  // État local : famille dépliée par l'utilisateur (override). Par défaut = la famille active.
  const [expandedFamily, setExpandedFamily] = useState(activeFamilyKey);
  useEffect(() => { if (activeFamilyKey) setExpandedFamily(activeFamilyKey); }, [activeFamilyKey]);

  const familyBadgeTotal = (family) =>
    family.items.reduce((acc, it) => acc + (it.badge ? resolveBadge(it.badge) : 0), 0);

  return (
    <aside
      className={`asb-root hidden md:flex fixed top-0 left-0 h-screen z-40 flex-col bg-gradient-to-b from-slate-950 via-slate-950 to-slate-900 border-r border-slate-800/80 transition-[width] duration-300 ease-out ${
        collapsed ? "w-16" : "w-72"
      }`}
      data-testid="admin-sidebar"
      data-collapsed={collapsed}
    >
      <style>{`
        .asb-root, .asb-root * { font-family: 'Space Grotesk', 'Outfit', system-ui, sans-serif; }
        .asb-root {
          box-shadow: 1px 0 0 rgba(255,255,255,0.02) inset, 4px 0 30px -10px rgba(0,0,0,0.5);
        }
        .asb-grain {
          background-image: radial-gradient(rgba(255,255,255,0.025) 1px, transparent 1px);
          background-size: 4px 4px;
        }
        .asb-scroll::-webkit-scrollbar { width: 6px; }
        .asb-scroll::-webkit-scrollbar-track { background: transparent; }
        .asb-scroll::-webkit-scrollbar-thumb { background: rgba(148, 163, 184, 0.15); border-radius: 3px; }
        .asb-scroll::-webkit-scrollbar-thumb:hover { background: rgba(148, 163, 184, 0.3); }

        @keyframes asb-fold {
          from { opacity: 0; transform: translateY(-4px); max-height: 0; }
          to { opacity: 1; transform: translateY(0); max-height: 800px; }
        }
        .asb-fold { animation: asb-fold 240ms cubic-bezier(0.16, 1, 0.3, 1); overflow: hidden; }

        .asb-badge {
          background: linear-gradient(180deg, #f43f5e 0%, #be123c 100%);
          box-shadow: 0 1px 0 rgba(255,255,255,0.25) inset, 0 1px 4px rgba(244,63,94,0.45);
          font-family: 'JetBrains Mono', monospace;
          font-feature-settings: 'tnum';
          letter-spacing: -0.02em;
        }
        .asb-kbd {
          font-family: 'JetBrains Mono', monospace;
          background: linear-gradient(180deg, rgba(51,65,85,0.8) 0%, rgba(30,41,59,0.9) 100%);
          box-shadow: 0 1px 0 rgba(255,255,255,0.07) inset, 0 1px 2px rgba(0,0,0,0.4);
        }

        .asb-tooltip {
          position: absolute; left: calc(100% + 8px); top: 50%; transform: translateY(-50%);
          background: rgb(15, 23, 42); border: 1px solid rgb(51, 65, 85);
          padding: 4px 10px; border-radius: 6px;
          white-space: nowrap; font-size: 12px; font-weight: 600; color: white;
          opacity: 0; pointer-events: none; transition: opacity 160ms; z-index: 100;
          box-shadow: 0 8px 20px -8px rgba(0,0,0,0.6);
        }
        .asb-tooltip-host:hover .asb-tooltip { opacity: 1; }

        .asb-item { transition: background 160ms, color 160ms; }
        .asb-item-active-bar {
          position: absolute; left: -1px; top: 6px; bottom: 6px; width: 3px;
          border-radius: 0 3px 3px 0;
        }
      `}</style>

      <div className="absolute inset-0 asb-grain opacity-30 pointer-events-none" />

      {/* Header — Logo + toggle collapse */}
      <div className={`relative flex items-center ${collapsed ? "justify-center" : "justify-between"} px-3.5 py-4 border-b border-slate-800/80 flex-shrink-0`}>
        {!collapsed && (
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-500 to-amber-600 flex items-center justify-center shadow-lg shadow-amber-500/30 flex-shrink-0">
              <span className="text-slate-900 font-black text-lg">M</span>
            </div>
            <div className="min-w-0">
              <p className="text-white font-black text-[16px] tracking-tight leading-tight truncate">Caisse Pro</p>
              <p className="text-slate-500 text-[11px] uppercase tracking-[0.15em] font-bold leading-tight truncate">
                {currentUser?.role === "admin" ? "Administrateur" : currentUser?.full_name || "—"}
              </p>
            </div>
          </div>
        )}
        {collapsed && (
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-500 to-amber-600 flex items-center justify-center shadow-lg shadow-amber-500/30">
            <span className="text-slate-900 font-black text-lg">M</span>
          </div>
        )}
        {!collapsed && (
          <button
            type="button"
            onClick={() => setCollapsed(true)}
            className="p-2 rounded-lg hover:bg-slate-800/70 text-slate-400 hover:text-white transition flex-shrink-0"
            title="Réduire la sidebar"
            data-testid="sidebar-collapse-btn"
          >
            <PanelLeftClose className="w-5 h-5" strokeWidth={2.2} />
          </button>
        )}
      </div>

      {/* Recherche */}
      {!collapsed ? (
        <div className="relative px-3 pt-3 pb-1 flex-shrink-0">
          <button
            type="button"
            onClick={onOpenPalette}
            className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-[13.5px] font-medium text-slate-400 hover:text-white bg-slate-900/60 hover:bg-slate-800/80 transition border border-slate-700/50 hover:border-slate-600"
            data-testid="sidebar-search-btn"
          >
            <Search className="w-4 h-4" strokeWidth={2.4} />
            <span className="flex-1 text-left">Rechercher…</span>
            <kbd className="asb-kbd inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10.5px] rounded text-slate-300">
              <Command className="w-2.5 h-2.5" /> K
            </kbd>
          </button>
        </div>
      ) : (
        <div className="relative px-2 pt-3 pb-1 flex-shrink-0 asb-tooltip-host">
          <button
            type="button"
            onClick={onOpenPalette}
            className="relative w-full h-11 flex items-center justify-center rounded-lg text-slate-400 hover:text-white bg-slate-900/60 hover:bg-slate-800/80 transition border border-slate-700/50"
            title="Rechercher (⌘K)"
          >
            <Search className="w-5 h-5" strokeWidth={2.4} />
            <span className="asb-tooltip">Rechercher (⌘K)</span>
          </button>
        </div>
      )}

      {/* Liste des familles */}
      <nav className="relative flex-1 overflow-y-auto asb-scroll px-2 py-2">
        {visibleMenu.map((family) => {
          const Icon = family.icon;
          const c = COLOR[family.accent] || COLOR.amber;
          const isActiveFamily = activeFamilyKey === family.key;
          const isExpanded = !collapsed && expandedFamily === family.key;
          const bCount = familyBadgeTotal(family);

          if (collapsed) {
            // Mode rétracté : seulement les icônes des familles (tooltip au hover)
            return (
              <div
                key={family.key}
                className="relative mb-1 asb-tooltip-host"
                data-testid={`sidebar-family-${family.key}`}
              >
                <button
                  type="button"
                  onClick={() => {
                    // En mode collapsed, un clic déplie la sidebar + ouvre la famille
                    setCollapsed(false);
                    setExpandedFamily(family.key);
                  }}
                  className={`w-full h-11 flex items-center justify-center rounded-lg transition relative ${
                    isActiveFamily ? `${c.bg} ring-1 ring-inset ${c.border}` : "hover:bg-slate-800/70"
                  }`}
                >
                  <Icon className={`w-4.5 h-4.5 ${isActiveFamily ? c.text : "text-slate-300"}`} strokeWidth={isActiveFamily ? 2.4 : 2} />
                  {bCount > 0 && (
                    <span className="asb-badge absolute top-0.5 right-0.5 min-w-[16px] h-[16px] px-1 rounded-full text-white text-[9px] font-bold flex items-center justify-center border-2 border-slate-950">
                      {bCount > 9 ? "9+" : bCount}
                    </span>
                  )}
                </button>
                <span className="asb-tooltip">{family.label}</span>
              </div>
            );
          }

          return (
            <div key={family.key} className="mb-0.5">
              {/* Header de la famille (clickable to expand) */}
              <button
                type="button"
                onClick={() => setExpandedFamily(isExpanded ? null : family.key)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg asb-item ${
                  isActiveFamily && !isExpanded
                    ? `${c.bg} ring-1 ring-inset ${c.border}`
                    : "hover:bg-slate-800/60"
                }`}
                data-testid={`sidebar-family-${family.key}`}
                aria-expanded={isExpanded}
              >
                <Icon className={`w-5 h-5 flex-shrink-0 ${isActiveFamily ? c.text : "text-slate-400"}`} strokeWidth={isActiveFamily ? 2.4 : 2} />
                <span className={`text-[14.5px] font-bold tracking-tight flex-1 text-left truncate ${
                  isActiveFamily ? c.text : "text-slate-100"
                }`}>{family.label}</span>
                {bCount > 0 && (
                  <span className="asb-badge min-w-[20px] h-[20px] px-1.5 rounded-full text-white text-[11px] font-bold flex items-center justify-center">
                    {bCount > 99 ? "99+" : bCount}
                  </span>
                )}
                <ChevronRight className={`w-4 h-4 text-slate-500 transition-transform duration-200 ${isExpanded ? "rotate-90" : ""}`} strokeWidth={2.4} />
              </button>

              {/* Items de la famille (accordion) */}
              {isExpanded && (
                <div className="asb-fold pl-2.5 mt-1 mb-1.5 space-y-0.5">
                  {family.items.map((item) => {
                    const ItemIcon = item.icon;
                    const isActive = activeTab === item.value;
                    const ic = COLOR[item.color] || COLOR.amber;
                    const bVal = item.badge ? resolveBadge(item.badge) : 0;
                    return (
                      <button
                        key={item.value}
                        type="button"
                        onClick={() => setActiveTab(item.value)}
                        className={`relative w-full flex items-center gap-2.5 pl-3.5 pr-2.5 py-2 rounded-md asb-item text-left ${
                          isActive
                            ? `bg-gradient-to-r ${ic.from} to-transparent`
                            : "hover:bg-slate-800/50"
                        }`}
                        data-testid={item.testid || `sidebar-item-${item.value}`}
                      >
                        {isActive && <span className={`asb-item-active-bar ${ic.solid}`} />}
                        <ItemIcon className={`w-4 h-4 flex-shrink-0 ${isActive ? ic.text : "text-slate-500"}`} strokeWidth={isActive ? 2.4 : 2} />
                        <span className={`text-[13.5px] font-medium tracking-tight flex-1 truncate ${
                          isActive ? `${ic.text} font-bold` : "text-slate-200"
                        }`}>{item.label}</span>
                        {bVal > 0 && (
                          <span className={`asb-badge min-w-[19px] h-[19px] px-1.5 rounded-full text-white text-[10.5px] font-bold flex items-center justify-center ${item.badge === "cuisine_needs" && cuisineNeedsPending.urgent > 0 ? "animate-pulse" : ""}`}>
                            {bVal > 99 ? "99+" : bVal}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}

        {/* Solo items */}
        {visibleSolo.length > 0 && (
          <div className={`${collapsed ? "" : "mt-2 pt-2 border-t border-slate-800/60"}`}>
            {visibleSolo.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.value;
              const c = COLOR[item.color] || COLOR.amber;
              if (collapsed) {
                return (
                  <div key={item.value} className="relative mb-1 asb-tooltip-host">
                    <button
                      type="button"
                      onClick={() => setActiveTab(item.value)}
                      className={`w-full h-11 flex items-center justify-center rounded-lg transition ${
                        isActive ? `${c.bg} ring-1 ring-inset ${c.border}` : "hover:bg-slate-800/70"
                      }`}
                    >
                      <Icon className={`w-4 h-4 ${isActive ? c.text : "text-slate-300"}`} strokeWidth={isActive ? 2.4 : 2} />
                    </button>
                    <span className="asb-tooltip">{item.label}</span>
                  </div>
                );
              }
              return (
                <button
                  key={item.value}
                  type="button"
                  onClick={() => setActiveTab(item.value)}
                  className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg asb-item ${
                    isActive ? `${c.bg} ring-1 ring-inset ${c.border}` : "hover:bg-slate-800/60"
                  }`}
                >
                  <Icon className={`w-4 h-4 ${isActive ? c.text : "text-slate-400"}`} strokeWidth={isActive ? 2.4 : 2} />
                  <span className={`text-[12.5px] font-bold tracking-tight ${isActive ? c.text : "text-slate-200"}`}>
                    {item.label}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </nav>

      {/* Footer — bouton expand si collapsed */}
      {collapsed && (
        <div className="relative border-t border-slate-800/80 p-2 flex-shrink-0 asb-tooltip-host">
          <button
            type="button"
            onClick={() => setCollapsed(false)}
            className="w-full h-10 flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/70 transition"
            data-testid="sidebar-expand-btn"
          >
            <PanelLeftOpen className="w-4 h-4" strokeWidth={2.4} />
            <span className="asb-tooltip">Déplier la sidebar</span>
          </button>
        </div>
      )}
    </aside>
  );
}
