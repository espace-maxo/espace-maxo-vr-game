/**
 * CaisseVerticalHub — Sidebar desktop avec TOUS les modules en cartes illustrées.
 *
 * Chaque module = carte horizontale compacte avec :
 *   - Icône blanche dans une pastille (à gauche)
 *   - Nom en blanc gras (au centre)
 *   - Badge rouge à droite si applicable
 *   - Fond en dégradé de la couleur du module
 *   - Effet grain + halo lumineux + ring blanc sur l'actif
 *
 * Groupé par famille (petit titre uppercase gris entre les groupes).
 * Header fixe : Logo + user + recherche.
 * Scrollable verticalement (max-height: 100vh).
 */
import React, { useEffect, useMemo, useState } from "react";
import {
  Sunrise, LayoutGrid, Printer, Calculator, FileText, Building2,
  ShoppingCart, ClipboardList, ClipboardCheck, Truck, BookOpen,
  Activity, BarChart3, Receipt, Wallet, Coins, Package, Users,
  RefreshCw, MessageSquare, Settings, KeyRound, Sparkles, Globe,
  Search, Command, PanelLeftClose, PanelLeftOpen,
} from "lucide-react";

// Chaque module a from + to (dégradé)
const MENU = [
  {
    key: "operations", label: "Opérations",
    items: [
      { value: "tables", label: "Tables", icon: LayoutGrid, from: "#0d9488", to: "#0891b2", roles: ["manager", "admin"] },
      { value: "commande", label: "Prise de commandes", icon: Calculator, from: "#f59e0b", to: "#ea580c", roles: ["server", "manager", "admin"] },
      { value: "bons", label: "Bons", icon: Printer, from: "#f97316", to: "#dc2626", badge: "bons" },
      { value: "invoices", label: "Factures", icon: FileText, from: "#3b82f6", to: "#1d4ed8" },
      { value: "proforma", label: "Proforma", icon: FileText, from: "#2563eb", to: "#1e40af", roles: ["manager", "admin"] },
      { value: "locations", label: "Locations", icon: Building2, from: "#a855f7", to: "#7c3aed", roles: ["manager", "admin"] },
    ],
  },
  {
    key: "stock", label: "Stock & Appro",
    items: [
      { value: "achats", label: "Achats", icon: ShoppingCart, from: "#a855f7", to: "#7c3aed", badge: "achats", roles: ["admin"] },
      { value: "courses", label: "Appro Manager", icon: ShoppingCart, from: "#f59e0b", to: "#c2410c", roles: ["admin"], testid: "tab-appro-manager" },
      { value: "needs", label: "Besoins", icon: ClipboardList, from: "#6366f1", to: "#4338ca", badge: "needs", roles: ["manager", "admin"], testid: "tab-needs" },
      { value: "field_stock", label: "Point de stock", icon: ClipboardCheck, from: "#10b981", to: "#047857", badge: "field_stock", roles: ["manager", "admin"], testid: "tab-field-stock" },
      { value: "po", label: "Fournisseurs & BC", icon: Truck, from: "#0ea5e9", to: "#0369a1", badge: "po", roles: ["admin"], testid: "tab-po" },
    ],
  },
  {
    key: "finances", label: "Finances & Rapports",
    items: [
      { value: "journee", label: "Journée", icon: Sunrise, from: "#f59e0b", to: "#b45309", roles: ["admin", "manager"], testid: "tab-journee" },
      { value: "point_caisse", label: "Point de la Caisse", icon: Receipt, from: "#10b981", to: "#047857", roles: ["admin", "manager"], testid: "tab-point-caisse" },
      { value: "stats", label: "Statistiques", icon: BarChart3, from: "#22c55e", to: "#15803d", badge: "stats", roles: ["admin"] },
      { value: "forecasts", label: "Journal", icon: BookOpen, from: "#a855f7", to: "#7c3aed", roles: ["admin"], testid: "tab-forecasts" },
      { value: "hebdo", label: "Faire le point", icon: BarChart3, from: "#06b6d4", to: "#0369a1", roles: ["manager", "admin"], testid: "caisse-tab-hebdo" },
      { value: "activite", label: "Activité & Historique", icon: Activity, from: "#10b981", to: "#065f46", hideRoles: ["manager"] },
      { value: "current-accounts", label: "Compte courant", icon: Wallet, from: "#059669", to: "#065f46", roles: ["admin"], testid: "tab-current-accounts" },
      { value: "tips", label: "Pourboires", icon: Coins, from: "#eab308", to: "#a16207", badge: "tips", testid: "tab-tips" },
    ],
  },
  {
    key: "catalog", label: "Catalogue & Clients",
    items: [
      { value: "products", label: "Produits", icon: Package, from: "#a855f7", to: "#7c3aed" },
      { value: "clients", label: "Clients", icon: Users, from: "#ec4899", to: "#be185d" },
      { value: "subscriptions", label: "Abonnements", icon: RefreshCw, from: "#06b6d4", to: "#0369a1", roles: ["manager", "admin"] },
      { value: "instructions", label: "Notes", icon: MessageSquare, from: "#14b8a6", to: "#0f766e", badge: "notes", roles: ["manager", "admin"] },
    ],
  },
  {
    key: "kitchen", label: "Cuisine & Jeux",
    items: [
      { value: "recoupement", label: "Rapports Cuisine & Jeux", icon: Sparkles, from: "#06b6d4", to: "#7c3aed", badge: "cuisine_needs", roles: ["admin"], testid: "tab-recoupement" },
    ],
  },
  {
    key: "admin", label: "Administration",
    items: [
      { value: "users", label: "Utilisateurs", icon: Settings, from: "#ef4444", to: "#b91c1c", roles: ["admin"] },
      { value: "guest-codes", label: "Codes Invité", icon: KeyRound, from: "#f59e0b", to: "#b45309", roles: ["admin"], testid: "tab-guest-codes" },
      { value: "audit", label: "Audit", icon: ClipboardList, from: "#f43f5e", to: "#9f1239", roles: ["admin"], testid: "tab-audit" },
      { value: "customer-reviews", label: "Avis clients", icon: MessageSquare, from: "#ec4899", to: "#9d174d", badge: "reviews", roles: ["admin"], testid: "tab-customer-reviews" },
      { value: "site-notifications", label: "Notifs Site", icon: Globe, from: "#10b981", to: "#047857", roles: ["admin"], testid: "tab-site-notifications" },
    ],
  },
];

const SOLO_ITEMS = [
  { value: "mon_point", label: "Mon Point", icon: ClipboardList, from: "#6366f1", to: "#4338ca", roles: ["server"] },
  { value: "points_agents", label: "Points Agents", icon: ClipboardList, from: "#6366f1", to: "#4338ca", roles: ["manager"] },
];

const visible = (item, role) => {
  if (item.hideRoles?.includes(role)) return false;
  if (!item.roles || item.roles.length === 0) return true;
  return item.roles.includes(role);
};

const LS_KEY = "caisse_vhub_collapsed_v1";

export default function CaisseVerticalHub({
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
    () => MENU.map((f) => ({ ...f, items: f.items.filter((i) => visible(i, role)) })).filter((f) => f.items.length > 0),
    [role]
  );
  const visibleSolo = useMemo(() => SOLO_ITEMS.filter((i) => visible(i, role)), [role]);

  return (
    <aside
      className={`cvh-root hidden md:flex fixed top-0 left-0 h-screen z-40 flex-col border-r border-slate-800/80 bg-gradient-to-b from-slate-950 via-slate-950 to-slate-900 transition-[width] duration-300 ease-out ${
        collapsed ? "w-16" : "w-72"
      }`}
      data-testid="admin-sidebar"
    >
      <style>{`
        .cvh-root, .cvh-root * { font-family: 'Space Grotesk', 'Outfit', system-ui, sans-serif; }
        .cvh-scroll { overflow-y: auto; scrollbar-width: thin; scrollbar-color: rgba(148,163,184,0.2) transparent; }
        .cvh-scroll::-webkit-scrollbar { width: 6px; }
        .cvh-scroll::-webkit-scrollbar-track { background: transparent; }
        .cvh-scroll::-webkit-scrollbar-thumb { background: rgba(148,163,184,0.2); border-radius: 3px; }

        .cvh-card {
          position: relative;
          width: 100%;
          border-radius: 12px;
          padding: 8px 10px;
          display: flex;
          align-items: center;
          gap: 10px;
          transition: transform 180ms cubic-bezier(0.16, 1, 0.3, 1), box-shadow 180ms;
          border: 1px solid rgba(255,255,255,0.06);
          overflow: hidden;
        }
        .cvh-card::before {
          content: '';
          position: absolute; inset: 0;
          background-image: radial-gradient(rgba(255,255,255,0.15) 1px, transparent 1px);
          background-size: 4px 4px;
          opacity: 0.35;
          pointer-events: none;
        }
        .cvh-card::after {
          content: '';
          position: absolute; top: -18px; left: -18px;
          width: 50px; height: 50px;
          background: rgba(255,255,255,0.14);
          border-radius: 50%;
          filter: blur(6px);
          pointer-events: none;
        }
        .cvh-card:hover { transform: translateX(2px); }
        .cvh-card:active { transform: scale(0.98); }
        .cvh-card[data-active="true"] {
          box-shadow: 0 0 0 2px rgba(255,255,255,0.4) inset, 0 4px 12px -4px rgba(0,0,0,0.5);
          transform: translateX(3px);
        }
        .cvh-card[data-active="true"]::before { opacity: 0.6; }

        .cvh-icon-box {
          width: 34px; height: 34px;
          border-radius: 10px;
          background: rgba(255,255,255,0.22);
          display: flex; align-items: center; justify-content: center;
          box-shadow: 0 2px 4px rgba(0,0,0,0.2);
          flex-shrink: 0;
        }
        .cvh-card[data-active="true"] .cvh-icon-box { background: rgba(255,255,255,0.38); }

        .cvh-label {
          font-size: 13px;
          font-weight: 700;
          color: white;
          letter-spacing: 0.01em;
          text-shadow: 0 1px 2px rgba(0,0,0,0.4);
          line-height: 1.1;
          flex: 1;
          min-width: 0;
        }

        .cvh-badge {
          min-width: 20px; height: 20px;
          padding: 0 5px;
          border-radius: 9999px;
          background: linear-gradient(180deg, #f43f5e 0%, #be123c 100%);
          box-shadow: 0 1px 0 rgba(255,255,255,0.3) inset, 0 2px 4px rgba(0,0,0,0.35);
          color: white;
          font-family: 'JetBrains Mono', monospace;
          font-size: 11px;
          font-weight: 700;
          line-height: 20px;
          text-align: center;
          border: 1.5px solid rgba(15, 23, 42, 0.85);
          flex-shrink: 0;
        }

        .cvh-group-title {
          font-size: 10px;
          font-weight: 800;
          letter-spacing: 0.15em;
          text-transform: uppercase;
          color: rgb(100, 116, 139);
          padding: 12px 6px 4px;
        }

        .cvh-tooltip-host { position: relative; }
        .cvh-tooltip {
          position: absolute; left: calc(100% + 8px); top: 50%; transform: translateY(-50%);
          background: rgb(15, 23, 42); border: 1px solid rgb(51, 65, 85);
          padding: 4px 10px; border-radius: 6px;
          white-space: nowrap; font-size: 12px; font-weight: 600; color: white;
          opacity: 0; pointer-events: none; transition: opacity 160ms; z-index: 100;
          box-shadow: 0 8px 20px -8px rgba(0,0,0,0.6);
        }
        .cvh-tooltip-host:hover .cvh-tooltip { opacity: 1; }

        .cvh-kbd {
          font-family: 'JetBrains Mono', monospace;
          background: linear-gradient(180deg, rgba(51,65,85,0.8) 0%, rgba(30,41,59,0.9) 100%);
          box-shadow: 0 1px 0 rgba(255,255,255,0.07) inset, 0 1px 2px rgba(0,0,0,0.4);
        }
      `}</style>

      {/* Header — Logo + toggle */}
      <div className={`relative flex items-center ${collapsed ? "justify-center" : "justify-between"} px-3 py-3.5 border-b border-slate-800/80 flex-shrink-0`}>
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-500 to-amber-600 flex items-center justify-center shadow-lg shadow-amber-500/30 flex-shrink-0">
            <span className="text-slate-900 font-black text-lg">M</span>
          </div>
          {!collapsed && (
            <div className="min-w-0">
              <p className="text-white font-black text-[15px] tracking-tight leading-tight truncate">Caisse Pro</p>
              <p className="text-slate-500 text-[10.5px] uppercase tracking-[0.15em] font-bold leading-tight truncate">
                {currentUser?.role === "admin" ? "Administrateur" : currentUser?.full_name || "—"}
              </p>
            </div>
          )}
        </div>
        {!collapsed && (
          <button
            type="button"
            onClick={() => setCollapsed(true)}
            className="p-1.5 rounded-lg hover:bg-slate-800/70 text-slate-400 hover:text-white transition flex-shrink-0"
            title="Réduire"
            data-testid="sidebar-collapse-btn"
          >
            <PanelLeftClose className="w-4 h-4" strokeWidth={2.2} />
          </button>
        )}
      </div>

      {/* Recherche */}
      {!collapsed ? (
        <div className="relative px-3 pt-3 pb-1 flex-shrink-0">
          <button
            type="button"
            onClick={onOpenPalette}
            className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-[12.5px] font-medium text-slate-400 hover:text-white bg-slate-900/60 hover:bg-slate-800/80 transition border border-slate-700/50 hover:border-slate-600"
            data-testid="sidebar-search-btn"
          >
            <Search className="w-3.5 h-3.5" strokeWidth={2.4} />
            <span className="flex-1 text-left">Rechercher…</span>
            <kbd className="cvh-kbd inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] rounded text-slate-300">
              <Command className="w-2.5 h-2.5" /> K
            </kbd>
          </button>
        </div>
      ) : (
        <div className="relative px-2 pt-3 pb-1 flex-shrink-0 cvh-tooltip-host">
          <button
            type="button"
            onClick={onOpenPalette}
            className="w-full h-10 flex items-center justify-center rounded-lg text-slate-400 hover:text-white bg-slate-900/60 hover:bg-slate-800/80 transition border border-slate-700/50"
          >
            <Search className="w-4 h-4" strokeWidth={2.4} />
            <span className="cvh-tooltip">Rechercher (⌘K)</span>
          </button>
        </div>
      )}

      {/* Liste des modules en cartes illustrées empilées */}
      <nav className="cvh-scroll relative flex-1 px-2 py-1.5">
        {visibleMenu.map((family) => (
          <div key={family.key}>
            {!collapsed && (
              <p className="cvh-group-title">{family.label}</p>
            )}
            {collapsed && <div className="h-2" />}
            <div className="space-y-1.5">
              {family.items.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.value;
                const bVal = item.badge ? resolveBadge(item.badge) : 0;

                if (collapsed) {
                  // Mode rétracté : icône seule dans une petite carte carrée avec tooltip
                  return (
                    <div key={item.value} className="cvh-tooltip-host">
                      <button
                        type="button"
                        onClick={() => setActiveTab(item.value)}
                        data-active={isActive}
                        className="cvh-card"
                        style={{ background: `linear-gradient(135deg, ${item.from} 0%, ${item.to} 100%)`, padding: "8px", justifyContent: "center" }}
                        data-testid={item.testid || `sidebar-item-${item.value}`}
                      >
                        <div className="cvh-icon-box">
                          <Icon className="w-4 h-4 text-white" strokeWidth={2.4} />
                        </div>
                      </button>
                      <span className="cvh-tooltip">{item.label}{bVal > 0 ? ` (${bVal})` : ""}</span>
                    </div>
                  );
                }

                return (
                  <button
                    key={item.value}
                    type="button"
                    onClick={() => setActiveTab(item.value)}
                    data-active={isActive}
                    className="cvh-card"
                    style={{ background: `linear-gradient(135deg, ${item.from} 0%, ${item.to} 100%)` }}
                    data-testid={item.testid || `sidebar-item-${item.value}`}
                  >
                    <div className="cvh-icon-box">
                      <Icon className="w-4 h-4 text-white" strokeWidth={2.4} />
                    </div>
                    <span className="cvh-label">{item.label}</span>
                    {bVal > 0 && (
                      <span className={`cvh-badge ${item.badge === "cuisine_needs" && cuisineNeedsPending.urgent > 0 ? "animate-pulse" : ""}`}>
                        {bVal > 99 ? "99+" : bVal}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}

        {/* Solo items */}
        {visibleSolo.length > 0 && (
          <div>
            {!collapsed && <p className="cvh-group-title">Mon espace</p>}
            {collapsed && <div className="h-2" />}
            <div className="space-y-1.5">
              {visibleSolo.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.value;
                if (collapsed) {
                  return (
                    <div key={item.value} className="cvh-tooltip-host">
                      <button
                        type="button"
                        onClick={() => setActiveTab(item.value)}
                        data-active={isActive}
                        className="cvh-card"
                        style={{ background: `linear-gradient(135deg, ${item.from} 0%, ${item.to} 100%)`, padding: "8px", justifyContent: "center" }}
                      >
                        <div className="cvh-icon-box">
                          <Icon className="w-4 h-4 text-white" strokeWidth={2.4} />
                        </div>
                      </button>
                      <span className="cvh-tooltip">{item.label}</span>
                    </div>
                  );
                }
                return (
                  <button
                    key={item.value}
                    type="button"
                    onClick={() => setActiveTab(item.value)}
                    data-active={isActive}
                    className="cvh-card"
                    style={{ background: `linear-gradient(135deg, ${item.from} 0%, ${item.to} 100%)` }}
                  >
                    <div className="cvh-icon-box">
                      <Icon className="w-4 h-4 text-white" strokeWidth={2.4} />
                    </div>
                    <span className="cvh-label">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
        <div className="h-4" />
      </nav>

      {/* Footer — bouton expand */}
      {collapsed && (
        <div className="relative border-t border-slate-800/80 p-2 flex-shrink-0 cvh-tooltip-host">
          <button
            type="button"
            onClick={() => setCollapsed(false)}
            className="w-full h-10 flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/70 transition"
            data-testid="sidebar-expand-btn"
          >
            <PanelLeftOpen className="w-4 h-4" strokeWidth={2.4} />
            <span className="cvh-tooltip">Déplier</span>
          </button>
        </div>
      )}
    </aside>
  );
}
