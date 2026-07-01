/**
 * CaisseVerticalHub — Sidebar Desktop "Rail + Panneau" (Layout A validé).
 *
 *   ┌─────┬──────────────┬─────────────────────
 *   │Rail │  Panneau     │  Zone contenu
 *   │64px │  256px items │  reste de l'écran
 *   └─────┴──────────────┴─────────────────────
 *
 *  ‣ Rail 64px : logo + 6 icônes de familles + bouton recherche
 *      Cliquer/survoler une icône ouvre le panneau des items de cette famille.
 *  ‣ Panneau 256px : header (icône + label + desc) + liste verticale des items
 *      L'item actif est mis en évidence. Badges live à droite.
 *  ‣ Mode "collapsed" (localStorage) : cache le panneau, le rail seul reste (64px).
 *  ‣ Auto-sélection de la famille contenant l'onglet actif (activeTab).
 *
 * Le composant expose la même API que la version précédente :
 *   props : activeTab, setActiveTab, currentUser, badges, unreadNotesCount,
 *           fieldStockPendingCount, cuisineNeedsPending, onOpenPalette,
 *           onCollapseChange
 *   onCollapseChange(true)  → CaissePage applique md:pl-16 (rail seul)
 *   onCollapseChange(false) → CaissePage applique md:pl-80 (rail + panneau)
 */
import React, { useEffect, useMemo, useState } from "react";
import {
  Sunrise, LayoutGrid, Printer, Calculator, FileText, Building2,
  ShoppingCart, ClipboardList, ClipboardCheck, Truck, BookOpen,
  Activity, BarChart3, Receipt, Wallet, Coins, Package, Users,
  RefreshCw, MessageSquare, Settings, KeyRound, Sparkles, Globe,
  Search, Command, ChevronsLeft, ChevronsRight,
  Briefcase, Boxes, TrendingUp, BookMarked, ChefHat, ShieldCheck,
  UserCircle,
} from "lucide-react";

// ─── Configuration des familles + items ──────────────────────────────────
// Chaque famille définit une couleur hex (accent). Les items définissent
// leur propre couleur hex pour l'icône + la puce badge.
const FAMILIES = [
  {
    key: "operations", label: "Opérations", icon: Briefcase, hex: "#f59e0b",
    desc: "Tables, commandes, factures",
    items: [
      { value: "tables", label: "Tables", icon: LayoutGrid, hex: "#0d9488", roles: ["manager", "admin"] },
      { value: "commande", label: "Prise de commandes", icon: Calculator, hex: "#f59e0b", roles: ["server", "manager", "admin"] },
      { value: "bons", label: "Bons", icon: Printer, hex: "#f97316", badge: "bons" },
      { value: "invoices", label: "Factures", icon: FileText, hex: "#3b82f6" },
      { value: "proforma", label: "Proforma", icon: FileText, hex: "#2563eb", roles: ["manager", "admin"] },
      { value: "locations", label: "Locations", icon: Building2, hex: "#a855f7", roles: ["manager", "admin"] },
    ],
  },
  {
    key: "stock", label: "Stock & Appro", icon: Boxes, hex: "#0ea5e9",
    desc: "Achats, besoins, fournisseurs",
    items: [
      { value: "achats", label: "Achats", icon: ShoppingCart, hex: "#a855f7", badge: "achats", roles: ["admin"] },
      { value: "courses", label: "Appro Manager", icon: ShoppingCart, hex: "#f59e0b", roles: ["admin"], testid: "tab-appro-manager" },
      { value: "needs", label: "Besoins", icon: ClipboardList, hex: "#6366f1", badge: "needs", roles: ["manager", "admin"], testid: "tab-needs" },
      { value: "field_stock", label: "Point de stock", icon: ClipboardCheck, hex: "#10b981", badge: "field_stock", roles: ["manager", "admin"], testid: "tab-field-stock" },
      { value: "po", label: "Fournisseurs & BC", icon: Truck, hex: "#0ea5e9", badge: "po", roles: ["admin"], testid: "tab-po" },
    ],
  },
  {
    key: "finances", label: "Finances & Rapports", icon: TrendingUp, hex: "#10b981",
    desc: "Stats, journal, comptes",
    items: [
      { value: "journee", label: "Journée", icon: Sunrise, hex: "#f59e0b", roles: ["admin", "manager"], testid: "tab-journee" },
      { value: "point_caisse", label: "Point de la Caisse", icon: Receipt, hex: "#10b981", roles: ["admin", "manager"], testid: "tab-point-caisse" },
      { value: "stats", label: "Statistiques", icon: BarChart3, hex: "#22c55e", badge: "stats", roles: ["admin"] },
      { value: "forecasts", label: "Journal", icon: BookOpen, hex: "#a855f7", roles: ["admin"], testid: "tab-forecasts" },
      { value: "hebdo", label: "Faire le point", icon: BarChart3, hex: "#06b6d4", roles: ["manager", "admin"], testid: "caisse-tab-hebdo" },
      { value: "activite", label: "Activité & Historique", icon: Activity, hex: "#10b981", hideRoles: ["manager"] },
      { value: "current-accounts", label: "Compte courant", icon: Wallet, hex: "#059669", roles: ["admin"], testid: "tab-current-accounts" },
      { value: "tips", label: "Pourboires", icon: Coins, hex: "#eab308", badge: "tips", testid: "tab-tips" },
    ],
  },
  {
    key: "catalog", label: "Catalogue & Clients", icon: BookMarked, hex: "#ec4899",
    desc: "Produits, clients, notes",
    items: [
      { value: "products", label: "Produits", icon: Package, hex: "#a855f7" },
      { value: "clients", label: "Clients", icon: Users, hex: "#ec4899" },
      { value: "subscriptions", label: "Abonnements", icon: RefreshCw, hex: "#06b6d4", roles: ["manager", "admin"] },
      { value: "instructions", label: "Notes", icon: MessageSquare, hex: "#14b8a6", badge: "notes", roles: ["manager", "admin"] },
    ],
  },
  {
    key: "kitchen", label: "Cuisine & Jeux", icon: ChefHat, hex: "#06b6d4",
    desc: "Recoupement IA",
    items: [
      { value: "recoupement", label: "Rapports Cuisine & Jeux", icon: Sparkles, hex: "#06b6d4", badge: "cuisine_needs", roles: ["admin"], testid: "tab-recoupement" },
    ],
  },
  {
    key: "admin", label: "Administration", icon: ShieldCheck, hex: "#ef4444",
    desc: "Utilisateurs, audit, avis",
    items: [
      { value: "users", label: "Utilisateurs", icon: Settings, hex: "#ef4444", roles: ["admin"] },
      { value: "guest-codes", label: "Codes Invité", icon: KeyRound, hex: "#f59e0b", roles: ["admin"], testid: "tab-guest-codes" },
      { value: "audit", label: "Audit", icon: ClipboardList, hex: "#f43f5e", roles: ["admin"], testid: "tab-audit" },
      { value: "customer-reviews", label: "Avis clients", icon: MessageSquare, hex: "#ec4899", badge: "reviews", roles: ["admin"], testid: "tab-customer-reviews" },
      { value: "site-notifications", label: "Notifs Site", icon: Globe, hex: "#10b981", roles: ["admin"], testid: "tab-site-notifications" },
    ],
  },
  // Famille synthétique pour les vues perso (server / manager)
  {
    key: "me", label: "Mon espace", icon: UserCircle, hex: "#6366f1",
    desc: "Mes vues personnelles",
    items: [
      { value: "mon_point", label: "Mon Point", icon: ClipboardList, hex: "#6366f1", roles: ["server"] },
      { value: "points_agents", label: "Points Agents", icon: ClipboardList, hex: "#6366f1", roles: ["manager"] },
    ],
  },
];

const visible = (item, role) => {
  if (item.hideRoles?.includes(role)) return false;
  if (!item.roles || item.roles.length === 0) return true;
  return item.roles.includes(role);
};

const LS_COLLAPSED = "caisse_vhub_collapsed_v2";
const LS_FAMILY = "caisse_vhub_family_v2";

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

  // Persistance : état "collapsed" (rail seul) + famille sélectionnée
  const [collapsed, setCollapsedState] = useState(() => {
    if (typeof window === "undefined") return false;
    try { return localStorage.getItem(LS_COLLAPSED) === "1"; } catch { return false; }
  });

  const setCollapsed = (v) => {
    setCollapsedState(v);
    try { localStorage.setItem(LS_COLLAPSED, v ? "1" : "0"); } catch { /* ignore */ }
    onCollapseChange?.(v);
  };

  useEffect(() => {
    onCollapseChange?.(collapsed);
  }, []);

  const resolveBadge = (key) => {
    if (key === "notes") return unreadNotesCount || badges.notes || 0;
    if (key === "field_stock") return fieldStockPendingCount || 0;
    if (key === "cuisine_needs") return cuisineNeedsPending.pending || 0;
    return badges[key] || 0;
  };

  // Familles/items filtrés selon le rôle
  const visibleFamilies = useMemo(
    () => FAMILIES
      .map((f) => ({ ...f, items: f.items.filter((i) => visible(i, role)) }))
      .filter((f) => f.items.length > 0),
    [role]
  );

  // Trouve la famille contenant l'onglet actif
  const familyContaining = (tabValue) =>
    visibleFamilies.find((f) => f.items.some((i) => i.value === tabValue))?.key;

  const [selectedFamily, setSelectedFamilyState] = useState(() => {
    const saved = (typeof window !== "undefined" && (() => {
      try { return localStorage.getItem(LS_FAMILY); } catch { return null; }
    })()) || null;
    return saved || familyContaining(activeTab) || visibleFamilies[0]?.key || "operations";
  });

  const setSelectedFamily = (k) => {
    setSelectedFamilyState(k);
    try { localStorage.setItem(LS_FAMILY, k); } catch { /* ignore */ }
  };

  // Auto-switch de famille quand l'utilisateur change d'onglet actif via un autre canal
  useEffect(() => {
    const fam = familyContaining(activeTab);
    if (fam && fam !== selectedFamily) setSelectedFamily(fam);
  }, [activeTab]);

  const currentFamily = visibleFamilies.find((f) => f.key === selectedFamily) || visibleFamilies[0];

  // Badge total agrégé pour une famille
  const familyTotalBadge = (family) =>
    family.items.reduce((sum, it) => sum + (it.badge ? resolveBadge(it.badge) : 0), 0);

  return (
    <aside
      className={`cvh-root hidden md:flex fixed top-0 left-0 h-screen z-40 flex-row border-r border-slate-800/80 bg-slate-950 transition-[width] duration-300 ease-out ${
        collapsed ? "w-16" : "w-80"
      }`}
      data-testid="admin-sidebar"
    >
      <style>{`
        .cvh-root, .cvh-root * { font-family: 'Space Grotesk', 'Outfit', system-ui, sans-serif; }
        .cvh-scroll { overflow-y: auto; scrollbar-width: thin; scrollbar-color: rgba(148,163,184,0.15) transparent; }
        .cvh-scroll::-webkit-scrollbar { width: 4px; }
        .cvh-scroll::-webkit-scrollbar-track { background: transparent; }
        .cvh-scroll::-webkit-scrollbar-thumb { background: rgba(148,163,184,0.15); border-radius: 2px; }

        /* ── Rail : icônes de familles ─────────────────────────────────── */
        .cvh-fam {
          position: relative;
          width: 44px; height: 44px;
          border-radius: 12px;
          display: flex; align-items: center; justify-content: center;
          transition: background-color 160ms ease, transform 120ms ease;
          background: transparent;
        }
        .cvh-fam:hover { background: rgba(51, 65, 85, 0.6); }
        .cvh-fam:active { transform: scale(0.94); }
        .cvh-fam[data-active="true"] { background: rgba(51, 65, 85, 0.9); }
        .cvh-fam[data-active="true"]::before {
          content: '';
          position: absolute;
          left: -8px; top: 50%;
          transform: translateY(-50%);
          width: 3px; height: 22px;
          border-radius: 2px;
          background: var(--famhex);
        }
        .cvh-fam-badge {
          position: absolute;
          top: 2px; right: 2px;
          min-width: 16px; height: 16px;
          padding: 0 4px;
          border-radius: 5px;
          background: rgb(239, 68, 68);
          color: white;
          font-family: 'JetBrains Mono', monospace;
          font-size: 9.5px;
          font-weight: 700;
          line-height: 16px;
          text-align: center;
          border: 2px solid rgb(2, 6, 23);
        }

        /* ── Panneau : items d'une famille ─────────────────────────────── */
        .cvh-item {
          position: relative;
          width: 100%;
          border-radius: 10px;
          padding: 8px 10px 8px 12px;
          display: flex;
          align-items: center;
          gap: 10px;
          transition: background-color 140ms ease, color 140ms ease;
          background: transparent;
          text-align: left;
        }
        .cvh-item:hover { background: rgba(51, 65, 85, 0.5); }
        .cvh-item:active { transform: scale(0.985); }
        .cvh-item[data-active="true"] {
          background: rgba(51, 65, 85, 0.85);
        }
        .cvh-item-label {
          font-size: 13px;
          font-weight: 600;
          color: rgb(203, 213, 225);
          letter-spacing: -0.01em;
          line-height: 1.2;
          flex: 1;
          min-width: 0;
        }
        .cvh-item[data-active="true"] .cvh-item-label {
          color: white;
          font-weight: 700;
        }

        .cvh-item-badge {
          min-width: 20px; height: 20px;
          padding: 0 6px;
          border-radius: 6px;
          background: rgb(239, 68, 68);
          color: white;
          font-family: 'JetBrains Mono', monospace;
          font-size: 11px;
          font-weight: 700;
          line-height: 20px;
          text-align: center;
          flex-shrink: 0;
        }

        /* ── Tooltip pour icônes du rail ───────────────────────────────── */
        .cvh-tooltip-host { position: relative; }
        .cvh-tooltip {
          position: absolute; left: calc(100% + 10px); top: 50%;
          transform: translateY(-50%);
          background: rgb(15, 23, 42);
          border: 1px solid rgb(51, 65, 85);
          padding: 5px 11px; border-radius: 7px;
          white-space: nowrap;
          font-size: 12px; font-weight: 600; color: white;
          opacity: 0; pointer-events: none;
          transition: opacity 160ms;
          z-index: 100;
          box-shadow: 0 8px 20px -8px rgba(0,0,0,0.6);
        }
        .cvh-tooltip-host:hover .cvh-tooltip { opacity: 1; }

        .cvh-kbd {
          font-family: 'JetBrains Mono', monospace;
          background: rgba(51,65,85,0.6);
          box-shadow: 0 1px 0 rgba(255,255,255,0.05) inset, 0 1px 2px rgba(0,0,0,0.3);
        }
      `}</style>

      {/* ══════════════════════════════════════════════════════════════ */}
      {/* Rail 64px — logo + 6 icônes de familles + toggle + recherche */}
      {/* ══════════════════════════════════════════════════════════════ */}
      <div className="w-16 flex-shrink-0 flex flex-col border-r border-slate-800/60 bg-slate-950 relative z-10">
        {/* Logo */}
        <div className="h-14 flex items-center justify-center border-b border-slate-800/60 flex-shrink-0">
          <div className="w-10 h-10 rounded-xl bg-amber-500 flex items-center justify-center shadow-lg shadow-amber-500/25">
            <span className="text-slate-900 font-black text-[17px]">M</span>
          </div>
        </div>

        {/* Icônes familles */}
        <nav className="flex-1 py-3 px-2.5 space-y-1.5 overflow-y-auto cvh-scroll">
          {visibleFamilies.map((f) => {
            const Icon = f.icon;
            const isSel = selectedFamily === f.key;
            const total = familyTotalBadge(f);
            return (
              <div key={f.key} className="cvh-tooltip-host">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedFamily(f.key);
                    if (collapsed) setCollapsed(false); // rouvre le panneau si replié
                  }}
                  onMouseEnter={() => { if (!collapsed) setSelectedFamily(f.key); }}
                  data-active={isSel}
                  className="cvh-fam"
                  style={{ "--famhex": f.hex }}
                  data-testid={`sidebar-family-${f.key}`}
                >
                  <Icon
                    className="w-[19px] h-[19px]"
                    strokeWidth={2.3}
                    style={{ color: isSel ? f.hex : "#94a3b8" }}
                  />
                  {total > 0 && (
                    <span className="cvh-fam-badge">{total > 99 ? "99+" : total}</span>
                  )}
                </button>
                <span className="cvh-tooltip">{f.label}{total > 0 ? ` · ${total}` : ""}</span>
              </div>
            );
          })}
        </nav>

        {/* Bouton recherche */}
        <div className="border-t border-slate-800/60 px-2.5 py-2 flex-shrink-0 cvh-tooltip-host">
          <button
            type="button"
            onClick={onOpenPalette}
            className="w-11 h-11 rounded-xl flex items-center justify-center bg-slate-900 hover:bg-slate-800 border border-slate-700/60 text-slate-400 hover:text-white transition"
            data-testid="sidebar-search-btn"
          >
            <Search className="w-4 h-4" strokeWidth={2.4} />
          </button>
          <span className="cvh-tooltip">Rechercher · ⌘K</span>
        </div>

        {/* Toggle collapse */}
        <div className="border-t border-slate-800/60 px-2.5 py-2 flex-shrink-0 cvh-tooltip-host">
          <button
            type="button"
            onClick={() => setCollapsed(!collapsed)}
            className="w-11 h-11 rounded-xl flex items-center justify-center hover:bg-slate-800 text-slate-500 hover:text-white transition"
            data-testid={collapsed ? "sidebar-expand-btn" : "sidebar-collapse-btn"}
          >
            {collapsed
              ? <ChevronsRight className="w-4 h-4" strokeWidth={2.4} />
              : <ChevronsLeft className="w-4 h-4" strokeWidth={2.4} />}
          </button>
          <span className="cvh-tooltip">{collapsed ? "Déplier" : "Réduire"}</span>
        </div>
      </div>

      {/* ══════════════════════════════════════════════════════════════ */}
      {/* Panneau 256px — items de la famille sélectionnée */}
      {/* ══════════════════════════════════════════════════════════════ */}
      {!collapsed && currentFamily && (
        <div className="flex-1 flex flex-col bg-slate-900/50">
          {/* Header du panneau */}
          <div className="px-4 pt-4 pb-3 border-b border-slate-800/60 flex-shrink-0">
            <div className="flex items-center gap-2.5">
              <div
                className="w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0"
                style={{ background: `${currentFamily.hex}22`, border: `1px solid ${currentFamily.hex}40` }}
              >
                {React.createElement(currentFamily.icon, {
                  className: "w-4.5 h-4.5 w-5 h-5",
                  strokeWidth: 2.3,
                  style: { color: currentFamily.hex },
                })}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-slate-500 text-[10px] uppercase tracking-[0.15em] font-bold leading-none">Catégorie</p>
                <p
                  className="text-[15.5px] font-black tracking-tight leading-tight mt-0.5 truncate"
                  style={{ color: currentFamily.hex }}
                >
                  {currentFamily.label}
                </p>
              </div>
            </div>
            {currentFamily.desc && (
              <p className="text-slate-500 text-[11.5px] mt-2 leading-tight">{currentFamily.desc}</p>
            )}
          </div>

          {/* Utilisateur + palette rappel */}
          <div className="px-4 pt-3 pb-2 flex-shrink-0">
            <button
              type="button"
              onClick={onOpenPalette}
              className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-[12.5px] font-medium text-slate-400 hover:text-white bg-slate-900/70 hover:bg-slate-800/80 transition border border-slate-700/50 hover:border-slate-600"
            >
              <Search className="w-3.5 h-3.5" strokeWidth={2.4} />
              <span className="flex-1 text-left">Recherche rapide…</span>
              <kbd className="cvh-kbd inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] rounded text-slate-300">
                <Command className="w-2.5 h-2.5" /> K
              </kbd>
            </button>
          </div>

          {/* Liste items */}
          <nav className="cvh-scroll flex-1 px-2.5 pb-4 space-y-0.5">
            {currentFamily.items.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.value;
              const bVal = item.badge ? resolveBadge(item.badge) : 0;
              return (
                <button
                  key={item.value}
                  type="button"
                  onClick={() => setActiveTab(item.value)}
                  data-active={isActive}
                  className="cvh-item"
                  data-testid={item.testid || `sidebar-item-${item.value}`}
                >
                  <Icon
                    className="w-4 h-4 flex-shrink-0"
                    strokeWidth={2.3}
                    style={{ color: item.hex }}
                  />
                  <span className="cvh-item-label">{item.label}</span>
                  {bVal > 0 && (
                    <span className={`cvh-item-badge ${item.badge === "cuisine_needs" && cuisineNeedsPending.urgent > 0 ? "animate-pulse" : ""}`}>
                      {bVal > 99 ? "99+" : bVal}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Footer utilisateur */}
          <div className="border-t border-slate-800/60 px-3 py-2.5 flex-shrink-0">
            <div className="flex items-center gap-2 px-1">
              <div className="w-7 h-7 rounded-full bg-slate-800 flex items-center justify-center flex-shrink-0">
                <span className="text-slate-300 text-[11px] font-black">
                  {(currentUser?.full_name || currentUser?.role || "?").slice(0, 1).toUpperCase()}
                </span>
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-white text-[12.5px] font-bold truncate leading-tight">
                  {currentUser?.full_name || (currentUser?.role === "admin" ? "Administrateur" : "—")}
                </p>
                <p className="text-slate-500 text-[10px] uppercase tracking-[0.14em] font-bold leading-tight">
                  {currentUser?.role || "—"}
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </aside>
  );
}
