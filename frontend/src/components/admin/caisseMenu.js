import {
  LayoutGrid, Calculator, Printer, Receipt, FileSignature, Building2, CalendarDays,
  ShoppingCart, ClipboardList, CheckCheck, Boxes,
  Sunrise, BadgePercent, TrendingUp, BookOpen, Scale, Truck, Landmark, Banknote, Coins,
  PackageSearch, Users, Sparkles, MessageSquareText,
  BellRing, UserCog, KeyRound, ShieldCheck, Star, Globe, UserCheck,
  Briefcase, Warehouse, PiggyBank, BookMarked, Bell, Shield, UserCircle, Ticket, CalendarRange,
} from "lucide-react";

export const FAMILIES = [
  {
    key: "operations", label: "Opérations", short: "Opérations", icon: Briefcase, hex: "#f59e0b",
    desc: "Tables, commandes, factures",
    items: [
      { value: "tables", label: "Tables", sub: "Plan de salle", icon: LayoutGrid, hex: "#14b8a6", roles: ["manager", "admin"], testid: "nav-tables" },
      { value: "commande", label: "Prise de commandes", sub: "Encaissement", icon: Calculator, hex: "#f59e0b", roles: ["server", "manager", "admin"], testid: "nav-commande" },
      { value: "bons", label: "Bons", sub: "Tickets en cours", icon: Printer, hex: "#f97316", badge: "bons", testid: "nav-bons" },
      { value: "invoices", label: "Factures", sub: "Historique", icon: Receipt, hex: "#3b82f6", testid: "nav-invoices" },
      { value: "proforma", label: "Proforma", sub: "Devis & offres", icon: FileSignature, hex: "#6366f1", roles: ["manager", "admin"], testid: "nav-proforma" },
      { value: "locations", label: "Locations", sub: "Salles & équipements", icon: Building2, hex: "#a855f7", roles: ["manager", "admin"], testid: "nav-locations" },
      { value: "planning", label: "Planning hebdo", sub: "Équipes & horaires", icon: CalendarDays, hex: "#0ea5e9", roles: ["manager", "admin"], testid: "tab-planning" },
    ],
  },
  {
    key: "stock", label: "Stock & Appro", short: "Stock", icon: Warehouse, hex: "#0ea5e9",
    desc: "Achats, besoins, inventaire",
    items: [
      { value: "achats", label: "Achats", sub: "Dépenses & validation", icon: ShoppingCart, hex: "#a855f7", badge: "achats", roles: ["admin"], testid: "nav-achats" },
      { value: "needs", label: "Besoins", sub: "Listing du terrain", icon: ClipboardList, hex: "#6366f1", badge: "needs", roles: ["manager", "admin"], testid: "tab-needs" },
      { value: "valid_demands", label: "Demandes valides", sub: "Besoins · Achats · Crédit", icon: CheckCheck, hex: "#22c55e", roles: ["manager", "admin"], testid: "tab-valid-demands" },
      { value: "field_stock", label: "Point de stock", sub: "Inventaire", icon: Boxes, hex: "#10b981", badge: "field_stock", roles: ["manager", "admin"], testid: "tab-field-stock" },
    ],
  },
  {
    key: "finances", label: "Finances", short: "Finances", icon: PiggyBank, hex: "#10b981",
    desc: "Journée, caisse, rapports",
    items: [
      { value: "journee", label: "Journée", sub: "Ouverture / Clôture", icon: Sunrise, hex: "#f59e0b", roles: ["admin", "manager"], testid: "tab-journee" },
      { value: "point_caisse", label: "Point de la Caisse", sub: "Fin de journée", icon: BadgePercent, hex: "#10b981", roles: ["admin", "manager"], testid: "tab-point-caisse" },
      { value: "stats", label: "Statistiques", sub: "Performance", icon: TrendingUp, hex: "#22c55e", badge: "stats", roles: ["admin"], testid: "nav-stats" },
      { value: "monthly_history", label: "Historique mensuel", sub: "Ventes mois par mois", icon: CalendarRange, hex: "#0ea5e9", roles: ["admin"], testid: "nav-monthly-history" },
      { value: "forecasts", label: "Journal", sub: "Mouvements", icon: BookOpen, hex: "#a855f7", roles: ["admin"], testid: "tab-forecasts" },
      { value: "hebdo", label: "Faire le point", sub: "Synthèse hebdo", icon: Scale, hex: "#06b6d4", roles: ["manager", "admin"], testid: "caisse-tab-hebdo" },
      { value: "benin_restoo", label: "Benin Restoo", sub: "Paiements différés", icon: Truck, hex: "#14b8a6", roles: ["admin", "manager"], testid: "tab-benin-restoo" },
      { value: "current-accounts", label: "Compte courant", sub: "Solde & relevés", icon: Landmark, hex: "#059669", roles: ["admin"], testid: "tab-current-accounts" },
      { value: "salaries", label: "Salaires", sub: "Paie & stagiaires", icon: Banknote, hex: "#84cc16", roles: ["admin"], testid: "tab-salaries" },
      { value: "tips", label: "Pourboires", sub: "Cagnotte", icon: Coins, hex: "#eab308", badge: "tips", testid: "tab-tips" },
    ],
  },
  {
    key: "catalog", label: "Catalogue", short: "Catalogue", icon: BookMarked, hex: "#ec4899",
    desc: "Produits, clients, notes",
    items: [
      { value: "products", label: "Produits", sub: "Référentiel", icon: PackageSearch, hex: "#a855f7", testid: "nav-products" },
      { value: "clients", label: "Clients", sub: "Fidélité & CRM", icon: Users, hex: "#ec4899", testid: "nav-clients" },
      { value: "lottery", label: "Tirage au sort", sub: "Tickets & gagnants", icon: Ticket, hex: "#f43f5e", roles: ["manager", "admin"], testid: "nav-lottery" },
      { value: "subscriptions", label: "Abonnements", sub: "Forfaits", icon: Sparkles, hex: "#06b6d4", roles: ["manager", "admin"], testid: "nav-subscriptions" },
      { value: "instructions", label: "Notes", sub: "Mémo équipe", icon: MessageSquareText, hex: "#14b8a6", badge: "notes", roles: ["manager", "admin"], testid: "nav-instructions" },
    ],
  },
  {
    key: "notifications", label: "Notifications", short: "Notifs", icon: Bell, hex: "#f97316",
    desc: "Tout ce qui attend une action",
    items: [
      { value: "notifications", label: "Toutes les notifications", sub: "Liste consolidée", icon: BellRing, hex: "#f97316", roles: ["manager", "admin"], testid: "tab-notifications" },
    ],
  },
  {
    key: "admin", label: "Administration", short: "Admin", icon: Shield, hex: "#f43f5e",
    desc: "Utilisateurs, audit, site",
    items: [
      { value: "users", label: "Utilisateurs", sub: "Comptes & droits", icon: UserCog, hex: "#ef4444", roles: ["admin"], testid: "nav-users" },
      { value: "guest-codes", label: "Codes Invité", sub: "Accès temporaires", icon: KeyRound, hex: "#f59e0b", roles: ["admin"], testid: "tab-guest-codes" },
      { value: "audit", label: "Audit", sub: "Traçabilité", icon: ShieldCheck, hex: "#f43f5e", roles: ["admin"], testid: "tab-audit" },
      { value: "customer-reviews", label: "Avis clients", sub: "Feedback public", icon: Star, hex: "#ec4899", badge: "reviews", roles: ["admin"], testid: "tab-customer-reviews" },
      { value: "site-notifications", label: "Notifs Site", sub: "Bannières & alertes", icon: Globe, hex: "#10b981", roles: ["admin"], testid: "tab-site-notifications" },
    ],
  },
  {
    key: "me", label: "Mon espace", short: "Moi", icon: UserCircle, hex: "#6366f1",
    desc: "Mes performances",
    items: [
      { value: "mon_point", label: "Mon Point", sub: "Mes performances", icon: UserCheck, hex: "#6366f1", roles: ["server"], testid: "nav-mon-point" },
      { value: "points_agents", label: "Points Agents", sub: "Suivi équipe", icon: UserCheck, hex: "#6366f1", roles: ["manager"], testid: "nav-points-agents" },
    ],
  },
];

export const itemVisible = (item, role) => {
  if (item.hideRoles?.includes(role)) return false;
  if (!item.roles || item.roles.length === 0) return true;
  return item.roles.includes(role);
};

export const familiesForRole = (role) =>
  FAMILIES.map((f) => ({ ...f, items: f.items.filter((i) => itemVisible(i, role)) })).filter((f) => f.items.length > 0);

export const findMenuItem = (tab) => {
  for (const f of FAMILIES) {
    const it = f.items.find((i) => i.value === tab);
    if (it) return { item: it, family: f };
  }
  return { item: null, family: null };
};

export const flatItemsForRole = (role) =>
  familiesForRole(role).flatMap((f) => f.items.map((i) => ({ ...i, familyKey: f.key, familyLabel: f.label, familyHex: f.hex })));

export const BOTTOM_NAV = [
  { value: "commande", roles: ["server", "manager", "admin"] },
  { value: "tables", roles: ["manager", "admin"] },
  { value: "mon_point", roles: ["server"] },
  { value: "bons" },
  { value: "invoices" },
];

// Accès rapides affichés en tête du menu téléphone
export const MOBILE_QUICK_ACCESS = [
  { value: "achats", label: "Achats" },
  { value: "monthly_history", label: "Historique mensuel" },
  { value: "journee", label: "Ouverture de la journée" },
  { value: "invoices", label: "Factures" },
];
