/**
 * CaisseTopNav — Barre de navigation horizontale illustrée pour mobile.
 *
 * Style "tableau de bord visuel" : chaque module = une carte avec fond dégradé,
 * grosse icône blanche centrée, badge live, nom en gros dessous.
 *
 * Scrollable horizontalement (5+ modules visibles), placée juste sous le header sticky.
 * Le bouton "≡ Menu" en dernier ouvre la page Hub complète pour les autres modules.
 *
 * Remplace la bottom nav ancienne : affichée UNIQUEMENT sur mobile (< md).
 */
import React from "react";
import {
  LayoutGrid, Calculator, Printer, FileText, ArrowLeftRight, BarChart3,
  Sunrise, Sparkles, Truck, ClipboardCheck, Menu as MenuIcon,
} from "lucide-react";

// Configuration — modules essentiels de la Caisse
const MODULES = [
  { key: "tables", label: "Tables", icon: LayoutGrid, from: "#0d9488", to: "#0891b2", target: "tables", roles: ["manager", "admin"] },
  { key: "commande", label: "Commande", icon: Calculator, from: "#f59e0b", to: "#ea580c", target: "commande", roles: ["server", "manager", "admin"] },
  { key: "bons", label: "Bons", icon: Printer, from: "#f97316", to: "#dc2626", target: "bons", badge: "bons" },
  { key: "invoices", label: "Factures", icon: FileText, from: "#3b82f6", to: "#1d4ed8", target: "invoices" },
  { key: "reversement", label: "Reversement", icon: ArrowLeftRight, from: "#06b6d4", to: "#0369a1", target: "hebdo", subTarget: "reversement", roles: ["manager", "admin"] },
  { key: "stats", label: "Stats", icon: BarChart3, from: "#22c55e", to: "#15803d", target: "stats", badge: "stats", roles: ["admin"] },
  { key: "journee", label: "Journée", icon: Sunrise, from: "#f59e0b", to: "#b45309", target: "journee", roles: ["admin", "manager"] },
  { key: "recoupement", label: "Cuisine IA", icon: Sparkles, from: "#a855f7", to: "#6d28d9", target: "recoupement", badge: "cuisine_needs", roles: ["admin"] },
  { key: "field_stock", label: "Stock", icon: ClipboardCheck, from: "#10b981", to: "#047857", target: "field_stock", badge: "field_stock", roles: ["manager", "admin"] },
  { key: "po", label: "Fournisseurs", icon: Truck, from: "#0ea5e9", to: "#0369a1", target: "po", badge: "po", roles: ["admin"] },
];

export default function CaisseTopNav({
  activeTab,
  setActiveTab,
  currentUser,
  badges = {},
  fieldStockPendingCount = 0,
  cuisineNeedsPending = { pending: 0, urgent: 0 },
  onOpenMenu,
  onReversement,
}) {
  const role = currentUser?.role || "server";
  const visibleModules = MODULES.filter((m) => !m.roles || m.roles.includes(role));

  const resolveBadge = (key) => {
    if (key === "field_stock") return fieldStockPendingCount || 0;
    if (key === "cuisine_needs") return cuisineNeedsPending.pending || 0;
    return badges[key] || 0;
  };

  const isActive = (m) => {
    if (m.key === "reversement") return activeTab === "hebdo";
    return activeTab === m.target;
  };

  const handleClick = (m) => {
    if (m.key === "reversement" && typeof onReversement === "function") {
      onReversement();
      return;
    }
    setActiveTab(m.target);
  };

  return (
    <div
      className="ctn-root sticky top-[52px] xs:top-[56px] sm:top-[60px] z-40 bg-slate-900/95 border-b border-slate-800/80 backdrop-blur-md"
      data-testid="caisse-top-nav"
    >
      <style>{`
        .ctn-root, .ctn-root * { font-family: 'Space Grotesk', 'Outfit', system-ui, sans-serif; }
        .ctn-scroll {
          overflow-x: auto;
          -webkit-overflow-scrolling: touch;
          scrollbar-width: none;
        }
        .ctn-scroll::-webkit-scrollbar { display: none; }

        .ctn-card {
          position: relative;
          width: 68px;
          height: 78px;
          flex-shrink: 0;
          border-radius: 14px;
          padding: 8px 4px 6px;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: flex-start;
          gap: 4px;
          transition: transform 200ms cubic-bezier(0.16, 1, 0.3, 1),
                      box-shadow 200ms;
          border: 1px solid rgba(255,255,255,0.06);
          overflow: hidden;
        }
        /* Desktop : cartes plus grandes et plus espacées */
        @media (min-width: 768px) {
          .ctn-card {
            width: 96px;
            height: 108px;
            border-radius: 18px;
            padding: 12px 6px 8px;
            gap: 6px;
          }
          .ctn-card .ctn-icon-box { width: 44px; height: 44px; border-radius: 14px; }
          .ctn-card .ctn-icon-box svg { width: 24px; height: 24px; }
          .ctn-label { font-size: 12px; }
          .ctn-badge { min-width: 22px; height: 22px; font-size: 11px; line-height: 22px; top: 6px; right: 6px; }
        }
        @media (min-width: 1024px) {
          .ctn-card {
            width: 108px;
            height: 118px;
          }
          .ctn-label { font-size: 13px; letter-spacing: 0.03em; }
        }
        .ctn-card::before {
          content: '';
          position: absolute; inset: 0;
          background-image: radial-gradient(rgba(255,255,255,0.15) 1px, transparent 1px);
          background-size: 6px 6px;
          opacity: 0.4;
          pointer-events: none;
        }
        .ctn-card::after {
          content: '';
          position: absolute; top: -20px; left: -20px;
          width: 60px; height: 60px;
          background: rgba(255,255,255,0.12);
          border-radius: 50%;
          filter: blur(8px);
          pointer-events: none;
        }
        .ctn-card:active { transform: scale(0.94); }
        .ctn-card[data-active="true"] {
          box-shadow: 0 0 0 2px rgba(255,255,255,0.35) inset, 0 6px 16px -6px rgba(0,0,0,0.6);
          transform: translateY(-2px);
        }
        .ctn-card[data-active="true"]::before { opacity: 0.7; }

        .ctn-icon-box {
          width: 32px; height: 32px;
          border-radius: 10px;
          background: rgba(255,255,255,0.2);
          display: flex; align-items: center; justify-content: center;
          box-shadow: 0 2px 6px rgba(0,0,0,0.15);
        }
        .ctn-card[data-active="true"] .ctn-icon-box {
          background: rgba(255,255,255,0.35);
        }

        .ctn-label {
          font-size: 10px;
          font-weight: 700;
          color: white;
          letter-spacing: 0.02em;
          text-shadow: 0 1px 2px rgba(0,0,0,0.3);
          line-height: 1;
          text-align: center;
          max-width: 100%;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }

        .ctn-badge {
          position: absolute;
          top: 4px; right: 4px;
          min-width: 18px; height: 18px;
          padding: 0 5px;
          border-radius: 9999px;
          background: linear-gradient(180deg, #f43f5e 0%, #be123c 100%);
          box-shadow: 0 1px 0 rgba(255,255,255,0.3) inset, 0 2px 4px rgba(0,0,0,0.4);
          color: white;
          font-family: 'JetBrains Mono', monospace;
          font-size: 10px;
          font-weight: 700;
          line-height: 18px;
          text-align: center;
          border: 1.5px solid rgba(15, 23, 42, 0.9);
        }

        .ctn-menu {
          background: linear-gradient(135deg, #334155 0%, #0f172a 100%);
          border: 1px dashed rgba(251, 191, 36, 0.4);
        }
        .ctn-menu .ctn-icon-box { background: rgba(251, 191, 36, 0.25); }
      `}</style>

      <div className="ctn-scroll flex items-center gap-2 md:gap-3 px-2.5 md:px-6 py-2.5 md:py-3.5">
        {visibleModules.map((m) => {
          const Icon = m.icon;
          const active = isActive(m);
          const bVal = m.badge ? resolveBadge(m.badge) : 0;
          return (
            <button
              key={m.key}
              type="button"
              onClick={() => handleClick(m)}
              data-active={active}
              className="ctn-card"
              style={{ background: `linear-gradient(135deg, ${m.from} 0%, ${m.to} 100%)` }}
              data-testid={`caisse-topnav-${m.key}`}
            >
              {bVal > 0 && (
                <span className="ctn-badge">{bVal > 99 ? "99+" : bVal}</span>
              )}
              <div className="ctn-icon-box">
                <Icon className="w-5 h-5 text-white" strokeWidth={2.4} />
              </div>
              <span className="ctn-label">{m.label}</span>
            </button>
          );
        })}

        {/* Bouton "Menu" — ouvre la page Hub complète */}
        <button
          type="button"
          onClick={onOpenMenu}
          className="ctn-card ctn-menu"
          data-testid="caisse-topnav-menu"
        >
          <div className="ctn-icon-box">
            <MenuIcon className="w-5 h-5 text-amber-300" strokeWidth={2.4} />
          </div>
          <span className="ctn-label text-amber-200">Plus</span>
        </button>
      </div>
    </div>
  );
}
