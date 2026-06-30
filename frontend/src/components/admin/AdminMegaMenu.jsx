/**
 * AdminMegaMenu — Top-bar de navigation refondue pour la Caisse Pro.
 *
 * Remplace l'ancien `TabsList` à 30+ onglets aplatis par un menu pro :
 *   - 6 grandes familles (Opérations / Stock & Appro / Finances / Catalogue / Cuisine & Jeux / Admin)
 *   - Chaque famille déploie un mega-dropdown avec ses sous-modules
 *   - Breadcrumb "famille › module" en dessous, badges live
 *   - Filtré dynamiquement selon le rôle (admin / manager / server)
 *   - Style dark obsidian + accents dorés, micro-interactions
 *
 * Garde Radix Tabs en interne : ce composant pilote juste activeTab via onChange().
 */
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Sunrise, LayoutGrid, Printer, Calculator, FileText, Building2,
  ShoppingCart, ClipboardList, ClipboardCheck, Truck, BookOpen,
  Activity, BarChart3, Receipt, Wallet, Coins, Package, Users,
  RefreshCw, MessageSquare, Settings, KeyRound, Sparkles, Globe,
  ChevronDown, Search, Briefcase, Boxes, TrendingUp, BookMarked,
  ShieldCheck, ChefHat, X,
} from "lucide-react";

// ─────────────────────────── Configuration des familles ───────────────────────────
// Chaque item = { value (=tab id), label, icon, color (tailwind base), badge?, testid?, roles }
// roles = liste des rôles autorisés (vide = tous)

const MENU = [
  {
    key: "operations",
    label: "Opérations",
    short: "Opérations",
    icon: Briefcase,
    accent: "amber",
    description: "Tables, commandes, factures, locations",
    items: [
      { value: "tables", label: "Tables", icon: LayoutGrid, color: "teal", roles: ["manager", "admin"] },
      { value: "commande", label: "Prise de commandes", icon: Calculator, color: "amber", roles: ["server", "manager", "admin"] },
      { value: "bons", label: "Bons", icon: Printer, color: "orange", badge: "bons" },
      { value: "invoices", label: "Factures", icon: FileText, color: "blue" },
      { value: "proforma", label: "Proforma", icon: FileText, color: "blue", roles: ["manager", "admin"] },
      { value: "locations", label: "Locations", icon: Building2, color: "purple", roles: ["manager", "admin"] },
    ],
  },
  {
    key: "stock",
    label: "Stock & Appro",
    short: "Stock",
    icon: Boxes,
    accent: "sky",
    description: "Achats, fournisseurs, besoins, point de stock",
    items: [
      { value: "achats", label: "Achats", icon: ShoppingCart, color: "purple", badge: "achats", roles: ["admin"] },
      { value: "courses", label: "Appro Manager", icon: ShoppingCart, color: "amber", roles: ["admin"], testid: "tab-appro-manager" },
      { value: "needs", label: "Besoins", icon: ClipboardList, color: "indigo", badge: "needs", roles: ["manager", "admin"], testid: "tab-needs" },
      { value: "field_stock", label: "Point de stock", icon: ClipboardCheck, color: "emerald", badge: "field_stock", roles: ["manager", "admin"], testid: "tab-field-stock" },
      { value: "po", label: "Fournisseurs & BC", icon: Truck, color: "sky", badge: "po", roles: ["admin"], testid: "tab-po" },
    ],
  },
  {
    key: "finances",
    label: "Finances & Rapports",
    short: "Finances",
    icon: TrendingUp,
    accent: "emerald",
    description: "Journée, point de caisse, statistiques, journal",
    items: [
      { value: "journee", label: "Journée", icon: Sunrise, color: "amber", roles: ["admin", "manager"], testid: "tab-journee" },
      { value: "point_caisse", label: "Point de la Caisse", icon: Receipt, color: "emerald", roles: ["admin", "manager"], testid: "tab-point-caisse" },
      { value: "stats", label: "Statistiques & Rapport", icon: BarChart3, color: "green", badge: "stats", roles: ["admin"] },
      { value: "forecasts", label: "Journal", icon: BookOpen, color: "purple", roles: ["admin"], testid: "tab-forecasts" },
      { value: "hebdo", label: "Faire le point", icon: BarChart3, color: "cyan", roles: ["manager", "admin"], testid: "caisse-tab-hebdo" },
      { value: "activite", label: "Activité & Historique", icon: Activity, color: "emerald", hideRoles: ["manager"] },
      { value: "current-accounts", label: "Compte courant", icon: Wallet, color: "emerald", roles: ["admin"], testid: "tab-current-accounts" },
      { value: "tips", label: "Pourboires", icon: Coins, color: "amber", badge: "tips", testid: "tab-tips" },
    ],
  },
  {
    key: "catalog",
    label: "Catalogue & Clients",
    short: "Catalogue",
    icon: BookMarked,
    accent: "pink",
    description: "Produits, clients, abonnements, notes",
    items: [
      { value: "products", label: "Produits", icon: Package, color: "purple" },
      { value: "clients", label: "Clients", icon: Users, color: "pink" },
      { value: "subscriptions", label: "Abonnements", icon: RefreshCw, color: "cyan", roles: ["manager", "admin"] },
      { value: "instructions", label: "Notes", icon: MessageSquare, color: "teal", badge: "notes", roles: ["manager", "admin"] },
    ],
  },
  {
    key: "kitchen",
    label: "Cuisine & Jeux",
    short: "Cuisine",
    icon: ChefHat,
    accent: "rose",
    description: "Rapports recoupement IA cuisine & jeux",
    items: [
      { value: "recoupement", label: "Rapports Cuisine & Jeux", icon: Sparkles, color: "cyan", badge: "cuisine_needs", roles: ["admin"], testid: "tab-recoupement" },
    ],
  },
  {
    key: "admin",
    label: "Administration",
    short: "Admin",
    icon: ShieldCheck,
    accent: "rose",
    description: "Utilisateurs, audit, codes invité, avis & notifs",
    items: [
      { value: "users", label: "Utilisateurs", icon: Settings, color: "red", roles: ["admin"] },
      { value: "guest-codes", label: "Codes Invité", icon: KeyRound, color: "amber", roles: ["admin"], testid: "tab-guest-codes" },
      { value: "audit", label: "Audit", icon: ClipboardList, color: "rose", roles: ["admin"], testid: "tab-audit" },
      { value: "customer-reviews", label: "Avis clients", icon: MessageSquare, color: "pink", badge: "reviews", roles: ["admin"], testid: "tab-customer-reviews" },
      { value: "site-notifications", label: "Notifs Site", icon: Globe, color: "emerald", roles: ["admin"], testid: "tab-site-notifications" },
    ],
  },
];

// Items hors-famille (Server / Manager spécifiques)
const SOLO_ITEMS = [
  { value: "mon_point", label: "Mon Point", icon: ClipboardList, color: "indigo", roles: ["server"] },
  { value: "points_agents", label: "Points Agents", icon: ClipboardList, color: "indigo", roles: ["manager"] },
];

// Couleurs Tailwind statiques (whitelist pour purge)
const COLOR_CLASSES = {
  amber: { bg: "bg-amber-500/15", border: "border-amber-500/40", text: "text-amber-300", glow: "shadow-amber-500/30", solid: "bg-amber-500" },
  teal: { bg: "bg-teal-500/15", border: "border-teal-500/40", text: "text-teal-300", glow: "shadow-teal-500/30", solid: "bg-teal-500" },
  orange: { bg: "bg-orange-500/15", border: "border-orange-500/40", text: "text-orange-300", glow: "shadow-orange-500/30", solid: "bg-orange-500" },
  blue: { bg: "bg-blue-500/15", border: "border-blue-500/40", text: "text-blue-300", glow: "shadow-blue-500/30", solid: "bg-blue-500" },
  purple: { bg: "bg-purple-500/15", border: "border-purple-500/40", text: "text-purple-300", glow: "shadow-purple-500/30", solid: "bg-purple-500" },
  sky: { bg: "bg-sky-500/15", border: "border-sky-500/40", text: "text-sky-300", glow: "shadow-sky-500/30", solid: "bg-sky-500" },
  emerald: { bg: "bg-emerald-500/15", border: "border-emerald-500/40", text: "text-emerald-300", glow: "shadow-emerald-500/30", solid: "bg-emerald-500" },
  indigo: { bg: "bg-indigo-500/15", border: "border-indigo-500/40", text: "text-indigo-300", glow: "shadow-indigo-500/30", solid: "bg-indigo-500" },
  cyan: { bg: "bg-cyan-500/15", border: "border-cyan-500/40", text: "text-cyan-300", glow: "shadow-cyan-500/30", solid: "bg-cyan-500" },
  pink: { bg: "bg-pink-500/15", border: "border-pink-500/40", text: "text-pink-300", glow: "shadow-pink-500/30", solid: "bg-pink-500" },
  green: { bg: "bg-green-500/15", border: "border-green-500/40", text: "text-green-300", glow: "shadow-green-500/30", solid: "bg-green-500" },
  rose: { bg: "bg-rose-500/15", border: "border-rose-500/40", text: "text-rose-300", glow: "shadow-rose-500/30", solid: "bg-rose-500" },
  red: { bg: "bg-red-500/15", border: "border-red-500/40", text: "text-red-300", glow: "shadow-red-500/30", solid: "bg-red-500" },
};

// ─────────────────────────── Helpers ───────────────────────────
const itemVisibleForRole = (item, role) => {
  if (item.hideRoles && item.hideRoles.includes(role)) return false;
  if (!item.roles || item.roles.length === 0) return true;
  return item.roles.includes(role);
};

const filteredFamily = (family, role) => ({
  ...family,
  items: family.items.filter((i) => itemVisibleForRole(i, role)),
});

// ─────────────────────────── Composant ───────────────────────────
export default function AdminMegaMenu({
  activeTab,
  setActiveTab,
  currentUser,
  badges = {}, // { bons: 5, achats: 2, ... }
  unreadNotesCount = 0,
  fieldStockPendingCount = 0,
  cuisineNeedsPending = { pending: 0, urgent: 0 },
}) {
  const role = currentUser?.role || "server";
  const [openFamily, setOpenFamily] = useState(null);
  const [search, setSearch] = useState("");
  const [paletteOpen, setPaletteOpen] = useState(false);
  const containerRef = useRef(null);

  // Résolution dynamique des badges → couleur + valeur
  const resolveBadge = (key) => {
    if (key === "notes") return unreadNotesCount || badges.notes || 0;
    if (key === "field_stock") return fieldStockPendingCount || 0;
    if (key === "cuisine_needs") return cuisineNeedsPending.pending || 0;
    return badges[key] || 0;
  };

  // Famille filtrée par rôle
  const visibleMenu = useMemo(() => MENU.map((f) => filteredFamily(f, role)).filter((f) => f.items.length > 0), [role]);
  const visibleSolo = useMemo(() => SOLO_ITEMS.filter((i) => itemVisibleForRole(i, role)), [role]);

  // Trouve la famille active à partir de l'activeTab
  const activeFamily = useMemo(() => {
    for (const f of MENU) {
      if (f.items.some((i) => i.value === activeTab)) return f;
    }
    return null;
  }, [activeTab]);

  const activeItem = useMemo(() => {
    if (!activeFamily) return null;
    return activeFamily.items.find((i) => i.value === activeTab) || null;
  }, [activeFamily, activeTab]);

  // Fermer le dropdown quand on clique en dehors
  useEffect(() => {
    const handler = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpenFamily(null);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  // Command palette (Ctrl+K / Cmd+K)
  useEffect(() => {
    const handler = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
      if (e.key === "Escape") {
        setPaletteOpen(false);
        setOpenFamily(null);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  // Tous les items à plat pour la palette de recherche
  const allFlatItems = useMemo(() => {
    const flat = [];
    visibleMenu.forEach((f) => f.items.forEach((i) => flat.push({ ...i, familyKey: f.key, familyLabel: f.label })));
    visibleSolo.forEach((i) => flat.push({ ...i, familyKey: "solo", familyLabel: "Mon espace" }));
    return flat;
  }, [visibleMenu, visibleSolo]);

  const paletteResults = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return allFlatItems.slice(0, 20);
    return allFlatItems.filter((i) =>
      i.label.toLowerCase().includes(q) || i.familyLabel.toLowerCase().includes(q)
    ).slice(0, 30);
  }, [search, allFlatItems]);

  const handleSelect = (value) => {
    setActiveTab(value);
    setOpenFamily(null);
    setPaletteOpen(false);
    setSearch("");
  };

  // Total badges par famille (pour pastille sur le bouton famille)
  const familyBadgeTotal = (family) => {
    return family.items.reduce((acc, it) => acc + (it.badge ? resolveBadge(it.badge) : 0), 0);
  };

  return (
    <div className="mb-4" data-testid="admin-mega-menu" ref={containerRef}>
      <style>{`
        @keyframes mm-fade-in {
          from { opacity: 0; transform: translateY(-4px); }
          to { opacity: 1; transform: translateY(0); }
        }
        .mm-dropdown { animation: mm-fade-in 160ms ease-out; }
        .mm-grain {
          background-image: radial-gradient(rgba(255,255,255,0.025) 1px, transparent 1px);
          background-size: 4px 4px;
        }
      `}</style>

      {/* Bar principale */}
      <div className="relative bg-gradient-to-b from-slate-900/95 to-slate-950/95 border border-slate-800 rounded-xl shadow-xl shadow-black/40 backdrop-blur-md overflow-hidden">
        <div className="absolute inset-0 mm-grain opacity-50 pointer-events-none" />
        <div className="relative flex items-center gap-1 px-2 py-2 overflow-x-auto">
          {/* Boutons familles */}
          {visibleMenu.map((family) => {
            const Icon = family.icon;
            const isActive = activeFamily?.key === family.key;
            const isOpen = openFamily === family.key;
            const c = COLOR_CLASSES[family.accent] || COLOR_CLASSES.amber;
            const bCount = familyBadgeTotal(family);
            return (
              <button
                key={family.key}
                type="button"
                onClick={() => setOpenFamily(isOpen ? null : family.key)}
                className={`relative flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-semibold transition-all duration-200 whitespace-nowrap flex-shrink-0 ${
                  isActive
                    ? `${c.bg} ${c.text} ring-1 ring-inset ${c.border} shadow-md ${c.glow}`
                    : isOpen
                    ? "bg-slate-800/90 text-white"
                    : "text-slate-300 hover:bg-slate-800/70 hover:text-white"
                }`}
                data-testid={`menu-family-${family.key}`}
                aria-expanded={isOpen}
              >
                <Icon className={`w-4 h-4 ${isActive ? c.text : "text-slate-400 group-hover:text-white"}`} />
                <span className="hidden sm:inline">{family.label}</span>
                <span className="inline sm:hidden">{family.short}</span>
                <ChevronDown className={`w-3.5 h-3.5 transition-transform ${isOpen ? "rotate-180" : ""} opacity-70`} />
                {bCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center border-2 border-slate-900 animate-pulse">
                    {bCount > 99 ? "99+" : bCount}
                  </span>
                )}
              </button>
            );
          })}

          {/* Items solo (server / manager) */}
          {visibleSolo.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.value;
            const c = COLOR_CLASSES[item.color] || COLOR_CLASSES.amber;
            return (
              <button
                key={item.value}
                type="button"
                onClick={() => handleSelect(item.value)}
                className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-semibold transition-all whitespace-nowrap flex-shrink-0 ${
                  isActive ? `${c.bg} ${c.text} ring-1 ring-inset ${c.border}` : "text-slate-300 hover:bg-slate-800/70 hover:text-white"
                }`}
                data-testid={`menu-solo-${item.value}`}
              >
                <Icon className="w-4 h-4" />
                <span>{item.label}</span>
              </button>
            );
          })}

          <div className="flex-1" />

          {/* Bouton recherche / palette */}
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            className="flex items-center gap-2 px-3 py-2 rounded-lg text-xs text-slate-400 hover:text-white hover:bg-slate-800/70 transition border border-slate-700/70 flex-shrink-0"
            title="Recherche rapide (Ctrl+K)"
            data-testid="menu-search-btn"
          >
            <Search className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Rechercher</span>
            <kbd className="hidden lg:inline-block ml-1 px-1.5 py-0.5 text-[10px] bg-slate-700/60 rounded border border-slate-600 font-mono">Ctrl K</kbd>
          </button>
        </div>

        {/* Mega-dropdown */}
        {openFamily && (() => {
          const family = visibleMenu.find((f) => f.key === openFamily);
          if (!family) return null;
          const c = COLOR_CLASSES[family.accent] || COLOR_CLASSES.amber;
          return (
            <div
              className={`mm-dropdown relative border-t border-slate-700/50 bg-slate-950/95 backdrop-blur-xl px-3 py-4`}
              data-testid={`menu-dropdown-${family.key}`}
            >
              {/* Halo coloré subtil */}
              <div
                className="absolute inset-0 opacity-20 pointer-events-none"
                style={{
                  background: `radial-gradient(circle at 20% 0%, var(--tw-gradient-from) 0%, transparent 50%)`,
                }}
              />
              <div className="flex items-center gap-2 mb-3 px-1">
                <family.icon className={`w-4 h-4 ${c.text}`} />
                <h3 className="text-white font-bold text-sm">{family.label}</h3>
                <span className="text-slate-500 text-xs">— {family.description}</span>
                <button
                  type="button"
                  onClick={() => setOpenFamily(null)}
                  className="ml-auto text-slate-400 hover:text-white p-1 rounded hover:bg-slate-800"
                  aria-label="Fermer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-1.5">
                {family.items.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeTab === item.value;
                  const itemColor = COLOR_CLASSES[item.color] || COLOR_CLASSES.amber;
                  const bVal = item.badge ? resolveBadge(item.badge) : 0;
                  return (
                    <button
                      key={item.value}
                      type="button"
                      onClick={() => handleSelect(item.value)}
                      className={`relative flex items-start gap-2.5 p-3 rounded-lg text-left transition-all duration-200 group ${
                        isActive
                          ? `${itemColor.bg} ring-1 ring-inset ${itemColor.border} ${itemColor.text}`
                          : "bg-slate-900/60 border border-slate-800 hover:border-slate-600 hover:bg-slate-800/70 text-slate-200"
                      }`}
                      data-testid={item.testid || `menu-item-${item.value}`}
                    >
                      <div className={`flex-shrink-0 w-8 h-8 rounded-md flex items-center justify-center ${itemColor.bg} ${itemColor.border} border`}>
                        <Icon className={`w-4 h-4 ${itemColor.text}`} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className={`text-xs font-semibold leading-tight ${isActive ? itemColor.text : "text-white group-hover:text-white"}`}>
                          {item.label}
                        </p>
                      </div>
                      {bVal > 0 && (
                        <span className={`flex-shrink-0 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center ${item.badge === "cuisine_needs" && cuisineNeedsPending.urgent > 0 ? "animate-pulse" : ""}`}>
                          {bVal > 99 ? "99+" : bVal}
                        </span>
                      )}
                      {isActive && (
                        <div className={`absolute left-0 top-2 bottom-2 w-1 rounded-r ${itemColor.solid}`} />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })()}
      </div>

      {/* Breadcrumb du module actuel */}
      {activeFamily && activeItem && (
        <div className="mt-2 flex items-center gap-1.5 text-xs text-slate-400 px-1" data-testid="menu-breadcrumb">
          <activeFamily.icon className="w-3.5 h-3.5 text-slate-500" />
          <span className="text-slate-500">{activeFamily.label}</span>
          <span className="text-slate-600">›</span>
          <span className="text-amber-300 font-semibold">{activeItem.label}</span>
        </div>
      )}

      {/* ──────── Command Palette (Ctrl+K) ──────── */}
      {paletteOpen && (
        <div
          className="fixed inset-0 z-[9000] bg-slate-950/80 backdrop-blur-sm flex items-start justify-center pt-[15vh] px-4"
          onClick={() => setPaletteOpen(false)}
          data-testid="menu-palette"
        >
          <div
            className="w-full max-w-xl bg-slate-900 border border-amber-500/30 rounded-2xl shadow-2xl shadow-amber-500/10 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2 px-4 py-3 border-b border-slate-800">
              <Search className="w-4 h-4 text-amber-400" />
              <input
                type="text"
                autoFocus
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Rechercher un module… (Stats, Achats, Audit, Tables…)"
                className="flex-1 bg-transparent border-0 outline-none text-white text-sm placeholder:text-slate-500"
                data-testid="menu-palette-input"
              />
              <kbd className="text-[10px] text-slate-500 bg-slate-800 px-1.5 py-0.5 rounded border border-slate-700">esc</kbd>
            </div>
            <div className="max-h-[50vh] overflow-y-auto p-2">
              {paletteResults.length === 0 ? (
                <p className="text-slate-500 text-xs text-center py-6">Aucun résultat</p>
              ) : (
                paletteResults.map((item) => {
                  const Icon = item.icon;
                  const c = COLOR_CLASSES[item.color] || COLOR_CLASSES.amber;
                  return (
                    <button
                      key={item.value}
                      type="button"
                      onClick={() => handleSelect(item.value)}
                      className="w-full flex items-center gap-3 px-3 py-2 rounded-lg hover:bg-slate-800 transition text-left"
                      data-testid={`menu-palette-item-${item.value}`}
                    >
                      <div className={`w-7 h-7 rounded-md flex items-center justify-center ${c.bg} border ${c.border}`}>
                        <Icon className={`w-3.5 h-3.5 ${c.text}`} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-white text-sm font-medium truncate">{item.label}</p>
                        <p className="text-slate-500 text-[10px] truncate">{item.familyLabel}</p>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
