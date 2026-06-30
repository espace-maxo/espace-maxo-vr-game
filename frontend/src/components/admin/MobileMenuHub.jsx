/**
 * MobileMenuHub — Page Hub plein écran pour la navigation mobile.
 *
 * Remplace le drawer Sheet à accordéon (jugé peu lisible) par une vraie
 * "page d'accueil de navigation" mobile-native :
 *
 *   Vue 1 (FAMILIES) : grosses cartes 2 colonnes des 6 familles
 *     ├ icône XL colorée
 *     ├ nom de la famille (gros)
 *     ├ description courte
 *     ├ pastille "N modules"
 *     └ badge live
 *
 *   Vue 2 (ITEMS d'une famille sélectionnée) : liste verticale des sous-modules
 *     ├ icône colorée + label + sous-libellé + badge + chevron
 *     └ Bouton "Retour aux catégories" en haut
 *
 *   Header sticky : titre dynamique + bouton fermer + recherche
 */
import React, { useEffect, useState } from "react";
import {
  Sunrise, LayoutGrid, Printer, Calculator, FileText, Building2,
  ShoppingCart, ClipboardList, ClipboardCheck, Truck, BookOpen,
  Activity, BarChart3, Receipt, Wallet, Coins, Package, Users,
  RefreshCw, MessageSquare, Settings, KeyRound, Sparkles, Globe,
  ChevronRight, ArrowLeft, Search, Briefcase, Boxes, TrendingUp,
  BookMarked, ShieldCheck, ChefHat, X,
} from "lucide-react";

const MENU = [
  {
    key: "operations", label: "Opérations", icon: Briefcase, accent: "amber",
    desc: "Tables, commandes, factures",
    items: [
      { value: "tables", label: "Tables", sub: "Plan de salle", icon: LayoutGrid, color: "teal", roles: ["manager", "admin"] },
      { value: "commande", label: "Prise de commandes", sub: "Encaissement", icon: Calculator, color: "amber", roles: ["server", "manager", "admin"] },
      { value: "bons", label: "Bons", sub: "Tickets en cours", icon: Printer, color: "orange", badge: "bons" },
      { value: "invoices", label: "Factures", sub: "Historique", icon: FileText, color: "blue" },
      { value: "proforma", label: "Proforma", sub: "Devis & offres", icon: FileText, color: "blue", roles: ["manager", "admin"] },
      { value: "locations", label: "Locations", sub: "Salles & équipements", icon: Building2, color: "purple", roles: ["manager", "admin"] },
    ],
  },
  {
    key: "stock", label: "Stock & Appro", icon: Boxes, accent: "sky",
    desc: "Achats, besoins, fournisseurs",
    items: [
      { value: "achats", label: "Achats", sub: "Dépenses & sorties", icon: ShoppingCart, color: "purple", badge: "achats", roles: ["admin"] },
      { value: "courses", label: "Appro Manager", sub: "Demandes terrain", icon: ShoppingCart, color: "amber", roles: ["admin"], testid: "tab-appro-manager" },
      { value: "needs", label: "Besoins", sub: "Listing du terrain", icon: ClipboardList, color: "indigo", badge: "needs", roles: ["manager", "admin"] },
      { value: "field_stock", label: "Point de stock", sub: "Inventaire temps réel", icon: ClipboardCheck, color: "emerald", badge: "field_stock", roles: ["manager", "admin"] },
      { value: "po", label: "Fournisseurs & BC", sub: "Bons de commande", icon: Truck, color: "sky", badge: "po", roles: ["admin"] },
    ],
  },
  {
    key: "finances", label: "Finances & Rapports", icon: TrendingUp, accent: "emerald",
    desc: "Stats, journal, comptes",
    items: [
      { value: "journee", label: "Journée", sub: "Ouverture / Clôture", icon: Sunrise, color: "amber", roles: ["admin", "manager"] },
      { value: "point_caisse", label: "Point de la Caisse", sub: "Fin de journée", icon: Receipt, color: "emerald", roles: ["admin", "manager"] },
      { value: "stats", label: "Statistiques", sub: "Performance globale", icon: BarChart3, color: "green", badge: "stats", roles: ["admin"] },
      { value: "forecasts", label: "Journal", sub: "Mouvements détaillés", icon: BookOpen, color: "purple", roles: ["admin"] },
      { value: "hebdo", label: "Faire le point", sub: "Synthèse hebdo", icon: BarChart3, color: "cyan", roles: ["manager", "admin"] },
      { value: "activite", label: "Activité & Historique", sub: "Logs d'opérations", icon: Activity, color: "emerald", hideRoles: ["manager"] },
      { value: "current-accounts", label: "Compte courant", sub: "Solde & relevés", icon: Wallet, color: "emerald", roles: ["admin"] },
      { value: "tips", label: "Pourboires", sub: "Cagnotte & distribution", icon: Coins, color: "amber", badge: "tips" },
    ],
  },
  {
    key: "catalog", label: "Catalogue & Clients", icon: BookMarked, accent: "pink",
    desc: "Produits, clients, notes",
    items: [
      { value: "products", label: "Produits", sub: "Référentiel", icon: Package, color: "purple" },
      { value: "clients", label: "Clients", sub: "Fidélité & CRM", icon: Users, color: "pink" },
      { value: "subscriptions", label: "Abonnements", sub: "Forfaits récurrents", icon: RefreshCw, color: "cyan", roles: ["manager", "admin"] },
      { value: "instructions", label: "Notes", sub: "Mémo équipe", icon: MessageSquare, color: "teal", badge: "notes", roles: ["manager", "admin"] },
    ],
  },
  {
    key: "kitchen", label: "Cuisine & Jeux", icon: ChefHat, accent: "rose",
    desc: "Recoupement IA",
    items: [
      { value: "recoupement", label: "Rapports Cuisine & Jeux", sub: "Analyse IA croisée", icon: Sparkles, color: "cyan", badge: "cuisine_needs", roles: ["admin"] },
    ],
  },
  {
    key: "admin", label: "Administration", icon: ShieldCheck, accent: "rose",
    desc: "Utilisateurs, audit, avis",
    items: [
      { value: "users", label: "Utilisateurs", sub: "Comptes & droits", icon: Settings, color: "red", roles: ["admin"] },
      { value: "guest-codes", label: "Codes Invité", sub: "Accès temporaires", icon: KeyRound, color: "amber", roles: ["admin"] },
      { value: "audit", label: "Audit", sub: "Traçabilité complète", icon: ClipboardList, color: "rose", roles: ["admin"] },
      { value: "customer-reviews", label: "Avis clients", sub: "Feedback public", icon: MessageSquare, color: "pink", badge: "reviews", roles: ["admin"] },
      { value: "site-notifications", label: "Notifs Site", sub: "Bannières & alertes", icon: Globe, color: "emerald", roles: ["admin"] },
    ],
  },
];

const SOLO = [
  { value: "mon_point", label: "Mon Point", sub: "Mes performances", icon: ClipboardList, color: "indigo", roles: ["server"] },
  { value: "points_agents", label: "Points Agents", sub: "Suivi équipe", icon: ClipboardList, color: "indigo", roles: ["manager"] },
];

const COLOR = {
  amber: { hex: "#f59e0b", bg: "bg-amber-500/15", border: "border-amber-500/40", text: "text-amber-300", solid: "bg-amber-500", from: "from-amber-500/20" },
  teal: { hex: "#14b8a6", bg: "bg-teal-500/15", border: "border-teal-500/40", text: "text-teal-300", solid: "bg-teal-500", from: "from-teal-500/20" },
  orange: { hex: "#f97316", bg: "bg-orange-500/15", border: "border-orange-500/40", text: "text-orange-300", solid: "bg-orange-500", from: "from-orange-500/20" },
  blue: { hex: "#3b82f6", bg: "bg-blue-500/15", border: "border-blue-500/40", text: "text-blue-300", solid: "bg-blue-500", from: "from-blue-500/20" },
  purple: { hex: "#a855f7", bg: "bg-purple-500/15", border: "border-purple-500/40", text: "text-purple-300", solid: "bg-purple-500", from: "from-purple-500/20" },
  sky: { hex: "#0ea5e9", bg: "bg-sky-500/15", border: "border-sky-500/40", text: "text-sky-300", solid: "bg-sky-500", from: "from-sky-500/20" },
  emerald: { hex: "#10b981", bg: "bg-emerald-500/15", border: "border-emerald-500/40", text: "text-emerald-300", solid: "bg-emerald-500", from: "from-emerald-500/20" },
  indigo: { hex: "#6366f1", bg: "bg-indigo-500/15", border: "border-indigo-500/40", text: "text-indigo-300", solid: "bg-indigo-500", from: "from-indigo-500/20" },
  cyan: { hex: "#06b6d4", bg: "bg-cyan-500/15", border: "border-cyan-500/40", text: "text-cyan-300", solid: "bg-cyan-500", from: "from-cyan-500/20" },
  pink: { hex: "#ec4899", bg: "bg-pink-500/15", border: "border-pink-500/40", text: "text-pink-300", solid: "bg-pink-500", from: "from-pink-500/20" },
  green: { hex: "#22c55e", bg: "bg-green-500/15", border: "border-green-500/40", text: "text-green-300", solid: "bg-green-500", from: "from-green-500/20" },
  rose: { hex: "#f43f5e", bg: "bg-rose-500/15", border: "border-rose-500/40", text: "text-rose-300", solid: "bg-rose-500", from: "from-rose-500/20" },
  red: { hex: "#ef4444", bg: "bg-red-500/15", border: "border-red-500/40", text: "text-red-300", solid: "bg-red-500", from: "from-red-500/20" },
};

const visible = (item, role) => {
  if (item.hideRoles?.includes(role)) return false;
  if (!item.roles || item.roles.length === 0) return true;
  return item.roles.includes(role);
};

export default function MobileMenuHub({
  open,
  onClose,
  activeTab,
  setActiveTab,
  currentUser,
  badges = {},
  unreadNotesCount = 0,
  fieldStockPendingCount = 0,
  cuisineNeedsPending = { pending: 0, urgent: 0 },
}) {
  const role = currentUser?.role || "server";
  const [view, setView] = useState("families"); // 'families' | 'items'
  const [selectedFamily, setSelectedFamily] = useState(null);
  const [search, setSearch] = useState("");

  const families = MENU
    .map((f) => ({ ...f, items: f.items.filter((i) => visible(i, role)) }))
    .filter((f) => f.items.length > 0);
  const soloItems = SOLO.filter((i) => visible(i, role));

  useEffect(() => {
    if (!open) {
      setTimeout(() => { setView("families"); setSelectedFamily(null); setSearch(""); }, 200);
    }
  }, [open]);

  const resolveBadge = (key) => {
    if (key === "notes") return unreadNotesCount || badges.notes || 0;
    if (key === "field_stock") return fieldStockPendingCount || 0;
    if (key === "cuisine_needs") return cuisineNeedsPending.pending || 0;
    return badges[key] || 0;
  };

  const familyBadgeTotal = (family) =>
    family.items.reduce((acc, it) => acc + (it.badge ? resolveBadge(it.badge) : 0), 0);

  const goToItem = (value) => {
    setActiveTab(value);
    onClose?.();
  };

  // Recherche globale (cross-family)
  const allItems = [
    ...families.flatMap((f) => f.items.map((i) => ({ ...i, familyKey: f.key, familyLabel: f.label, familyAccent: f.accent }))),
    ...soloItems.map((i) => ({ ...i, familyKey: "solo", familyLabel: "Mon espace", familyAccent: "indigo" })),
  ];
  const searchResults = search.trim()
    ? allItems.filter((i) =>
        i.label.toLowerCase().includes(search.toLowerCase()) ||
        (i.sub || "").toLowerCase().includes(search.toLowerCase()) ||
        i.familyLabel.toLowerCase().includes(search.toLowerCase())
      )
    : [];

  if (!open) return null;

  const currentFamily = selectedFamily ? families.find((f) => f.key === selectedFamily) : null;

  return (
    <div
      className="mmh-root fixed inset-0 z-[8500] bg-gradient-to-b from-slate-950 via-slate-950 to-slate-900 md:hidden flex flex-col"
      data-testid="mobile-menu-hub"
    >
      <style>{`
        .mmh-root, .mmh-root * { font-family: 'Space Grotesk', 'Outfit', system-ui, sans-serif; }
        .mmh-grain {
          background-image: radial-gradient(rgba(255,255,255,0.025) 1px, transparent 1px);
          background-size: 4px 4px;
        }
        @keyframes mmh-fade-in {
          from { opacity: 0; transform: translateY(8px); }
          to { opacity: 1; transform: translateY(0); }
        }
        .mmh-card { animation: mmh-fade-in 280ms cubic-bezier(0.16,1,0.3,1); }
        .mmh-card:active { transform: scale(0.97); }

        @keyframes mmh-slide {
          from { opacity: 0; transform: translateX(20px); }
          to { opacity: 1; transform: translateX(0); }
        }
        .mmh-slide { animation: mmh-slide 220ms cubic-bezier(0.16,1,0.3,1); }

        .mmh-badge {
          background: linear-gradient(180deg, #f43f5e 0%, #be123c 100%);
          box-shadow: 0 1px 0 rgba(255,255,255,0.25) inset, 0 2px 6px rgba(244,63,94,0.45);
          font-family: 'JetBrains Mono', monospace;
          font-feature-settings: 'tnum';
        }
      `}</style>
      <div className="absolute inset-0 mmh-grain opacity-40 pointer-events-none" />

      {/* Halo coloré derrière selon la famille sélectionnée */}
      {currentFamily && (
        <div
          className="absolute inset-0 pointer-events-none opacity-30"
          style={{ background: `radial-gradient(ellipse at top, ${COLOR[currentFamily.accent]?.hex || "#f59e0b"}33 0%, transparent 60%)` }}
        />
      )}

      {/* Header sticky */}
      <div className="relative z-10 flex items-center gap-2 px-3 pt-4 pb-3 border-b border-slate-800/80 flex-shrink-0">
        {view === "items" && currentFamily ? (
          <button
            type="button"
            onClick={() => { setView("families"); setSelectedFamily(null); }}
            className="flex items-center justify-center w-10 h-10 rounded-lg bg-slate-800/70 hover:bg-slate-800 text-white flex-shrink-0"
            data-testid="hub-back-btn"
          >
            <ArrowLeft className="w-5 h-5" strokeWidth={2.4} />
          </button>
        ) : (
          <div className="flex items-center gap-2 flex-shrink-0">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-500 to-amber-600 flex items-center justify-center shadow-lg shadow-amber-500/30">
              <span className="text-slate-900 font-black text-lg">M</span>
            </div>
          </div>
        )}
        <div className="min-w-0 flex-1">
          {view === "items" && currentFamily ? (
            <>
              <p className="text-slate-500 text-[10px] uppercase tracking-[0.15em] font-bold leading-none mb-0.5">Catégorie</p>
              <p className={`text-[17px] font-black tracking-tight ${COLOR[currentFamily.accent]?.text || "text-amber-300"}`}>{currentFamily.label}</p>
            </>
          ) : (
            <>
              <p className="text-white font-black text-[17px] tracking-tight leading-tight">Caisse Pro</p>
              <p className="text-slate-500 text-[11px] uppercase tracking-[0.15em] font-bold leading-tight">Navigation</p>
            </>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          className="flex items-center justify-center w-10 h-10 rounded-lg bg-slate-800/70 hover:bg-slate-800 text-white flex-shrink-0"
          data-testid="hub-close-btn"
        >
          <X className="w-5 h-5" strokeWidth={2.4} />
        </button>
      </div>

      {/* Recherche (toujours visible) */}
      <div className="relative z-10 px-3 pt-3 flex-shrink-0">
        <div className="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-slate-800/60 border border-slate-700/60">
          <Search className="w-4.5 h-4.5 text-slate-400" strokeWidth={2.4} />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher un module…"
            className="flex-1 bg-transparent border-0 outline-none text-white text-[14px] placeholder:text-slate-500"
            data-testid="hub-search-input"
          />
          {search && (
            <button onClick={() => setSearch("")} className="text-slate-500 hover:text-white">
              <X className="w-3.5 h-3.5" strokeWidth={2.4} />
            </button>
          )}
        </div>
      </div>

      {/* Contenu scrollable */}
      <div className="relative z-10 flex-1 overflow-y-auto px-3 py-3 pb-6">
        {search.trim() ? (
          /* ── Résultats de recherche ── */
          <div className="space-y-2 mmh-slide">
            {searchResults.length === 0 ? (
              <p className="text-slate-500 text-sm italic text-center py-12">Aucun résultat pour « {search} »</p>
            ) : (
              searchResults.map((item) => {
                const Icon = item.icon;
                const c = COLOR[item.color] || COLOR.amber;
                const isActive = activeTab === item.value;
                return (
                  <button
                    key={item.value}
                    type="button"
                    onClick={() => goToItem(item.value)}
                    className={`w-full flex items-center gap-3 p-3 rounded-xl text-left ${
                      isActive ? `bg-gradient-to-r ${c.from} to-transparent ring-1 ring-inset ${c.border}` : "bg-slate-800/40 border border-slate-700/50"
                    }`}
                  >
                    <div className={`w-12 h-12 rounded-xl flex items-center justify-center ${c.bg} border ${c.border} flex-shrink-0`}>
                      <Icon className={`w-6 h-6 ${c.text}`} strokeWidth={2.2} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className={`text-[15px] font-bold tracking-tight leading-tight ${isActive ? c.text : "text-white"}`}>{item.label}</p>
                      <p className="text-slate-500 text-[12px] leading-tight mt-0.5 truncate">
                        {item.familyLabel}{item.sub ? ` · ${item.sub}` : ""}
                      </p>
                    </div>
                    <ChevronRight className="w-5 h-5 text-slate-500 flex-shrink-0" strokeWidth={2.4} />
                  </button>
                );
              })
            )}
          </div>
        ) : view === "families" ? (
          /* ── Vue 1 : grosses cartes des familles ── */
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2.5">
              {families.map((family) => {
                const Icon = family.icon;
                const c = COLOR[family.accent] || COLOR.amber;
                const bCount = familyBadgeTotal(family);
                return (
                  <button
                    key={family.key}
                    type="button"
                    onClick={() => { setSelectedFamily(family.key); setView("items"); }}
                    className={`mmh-card relative flex flex-col items-start gap-2 p-4 rounded-2xl text-left bg-gradient-to-br ${c.from} to-slate-900/60 border ${c.border} transition-transform`}
                    data-testid={`hub-family-${family.key}`}
                  >
                    {bCount > 0 && (
                      <span className="mmh-badge absolute top-2.5 right-2.5 min-w-[22px] h-[22px] px-2 rounded-full text-white text-[11px] font-bold flex items-center justify-center">
                        {bCount > 99 ? "99+" : bCount}
                      </span>
                    )}
                    <div className={`w-14 h-14 rounded-2xl flex items-center justify-center ${c.bg} border ${c.border}`}>
                      <Icon className={`w-7 h-7 ${c.text}`} strokeWidth={2.2} />
                    </div>
                    <div className="min-w-0 w-full">
                      <p className={`text-[15px] font-black tracking-tight leading-tight ${c.text}`}>{family.label}</p>
                      <p className="text-slate-400 text-[11.5px] leading-tight mt-0.5 truncate">{family.desc}</p>
                    </div>
                    <div className="flex items-center justify-between w-full mt-1">
                      <p className="text-slate-500 text-[10.5px] font-bold uppercase tracking-wider">
                        {family.items.length} module{family.items.length > 1 ? "s" : ""}
                      </p>
                      <ChevronRight className={`w-4 h-4 ${c.text} opacity-70`} strokeWidth={2.6} />
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Solo items */}
            {soloItems.length > 0 && (
              <div className="pt-2 space-y-2">
                <p className="text-slate-500 text-[10.5px] uppercase tracking-[0.15em] font-bold px-1">Mon espace</p>
                {soloItems.map((item) => {
                  const Icon = item.icon;
                  const c = COLOR[item.color] || COLOR.amber;
                  return (
                    <button
                      key={item.value}
                      type="button"
                      onClick={() => goToItem(item.value)}
                      className="mmh-card w-full flex items-center gap-3 p-3 rounded-xl bg-slate-800/60 border border-slate-700/50 text-left"
                    >
                      <div className={`w-12 h-12 rounded-xl flex items-center justify-center ${c.bg} border ${c.border} flex-shrink-0`}>
                        <Icon className={`w-6 h-6 ${c.text}`} strokeWidth={2.2} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-white text-[15px] font-bold tracking-tight leading-tight">{item.label}</p>
                        <p className="text-slate-500 text-[12px] leading-tight">{item.sub}</p>
                      </div>
                      <ChevronRight className="w-5 h-5 text-slate-500" strokeWidth={2.4} />
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          /* ── Vue 2 : items de la famille sélectionnée ── */
          <div className="space-y-2 mmh-slide">
            {currentFamily?.items.map((item) => {
              const Icon = item.icon;
              const c = COLOR[item.color] || COLOR.amber;
              const isActive = activeTab === item.value;
              const bVal = item.badge ? resolveBadge(item.badge) : 0;
              return (
                <button
                  key={item.value}
                  type="button"
                  onClick={() => goToItem(item.value)}
                  className={`w-full flex items-center gap-3 p-3.5 rounded-xl text-left transition-transform active:scale-[0.98] ${
                    isActive
                      ? `bg-gradient-to-r ${c.from} to-transparent ring-1 ring-inset ${c.border}`
                      : "bg-slate-800/50 border border-slate-700/50"
                  }`}
                  data-testid={`hub-item-${item.value}`}
                >
                  <div className={`w-13 h-13 w-12 h-12 rounded-xl flex items-center justify-center ${c.bg} border ${c.border} flex-shrink-0`}>
                    <Icon className={`w-6 h-6 ${c.text}`} strokeWidth={2.2} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className={`text-[15.5px] font-black tracking-tight leading-tight ${isActive ? c.text : "text-white"}`}>{item.label}</p>
                    {item.sub && (
                      <p className="text-slate-400 text-[12px] leading-tight mt-0.5">{item.sub}</p>
                    )}
                  </div>
                  {bVal > 0 && (
                    <span className="mmh-badge min-w-[22px] h-[22px] px-2 rounded-full text-white text-[11px] font-bold flex items-center justify-center flex-shrink-0">
                      {bVal > 99 ? "99+" : bVal}
                    </span>
                  )}
                  <ChevronRight className="w-5 h-5 text-slate-500 flex-shrink-0" strokeWidth={2.4} />
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
