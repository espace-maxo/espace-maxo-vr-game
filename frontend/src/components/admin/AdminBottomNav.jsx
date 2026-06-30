/**
 * AdminBottomNav — Bottom Navigation native pour mobile.
 *
 * Affichée uniquement < 768px, fixée en bas de l'écran (style iOS/Android).
 * 6 boutons pouces-amis : Tables · Bons · Factures · Reversement · Stats · Menu (≡)
 *
 * Le bouton "Menu" ouvre le drawer complet (AdminMegaMenu mobile sheet).
 * "Reversement" est un raccourci qui active hebdo + sous-onglet reversement.
 *
 * Filtré dynamiquement selon le rôle (admin/manager/server).
 * Le content de l'app doit avoir un `pb-20` pour ne pas être masqué.
 */
import React from "react";
import {
  LayoutGrid, Printer, FileText, ArrowLeftRight, BarChart3, Menu as MenuIcon,
} from "lucide-react";

const SHORTCUTS = [
  { key: "tables", label: "Tables", icon: LayoutGrid, color: "#14b8a6", target: "tables", roles: ["manager", "admin"] },
  { key: "bons", label: "Bons", icon: Printer, color: "#f97316", target: "bons", badge: "bons" },
  { key: "invoices", label: "Factures", icon: FileText, color: "#3b82f6", target: "invoices" },
  { key: "reversement", label: "Reversement", icon: ArrowLeftRight, color: "#06b6d4", target: "hebdo", subTarget: "reversement", roles: ["manager", "admin"] },
  { key: "stats", label: "Stats", icon: BarChart3, color: "#22c55e", target: "stats", badge: "stats", roles: ["admin"] },
];

export default function AdminBottomNav({
  activeTab,
  setActiveTab,
  currentUser,
  badges = {},
  onOpenMenu,
  onReversement, // callback spécial pour reversement → setActiveTab("hebdo") + setHebdoSubTab("reversement")
}) {
  const role = currentUser?.role || "server";

  const visibleShortcuts = SHORTCUTS.filter((s) => !s.roles || s.roles.includes(role));

  const handleClick = (s) => {
    if (s.key === "reversement" && typeof onReversement === "function") {
      onReversement();
      return;
    }
    setActiveTab(s.target);
  };

  const isActive = (s) => {
    if (s.key === "reversement") return activeTab === "hebdo";
    return activeTab === s.target;
  };

  return (
    <nav
      className="abn-root fixed bottom-0 left-0 right-0 z-[7000] md:hidden border-t border-slate-800/80 bg-gradient-to-b from-slate-900/95 to-slate-950/98 backdrop-blur-xl"
      style={{ paddingBottom: "max(env(safe-area-inset-bottom, 0px), 4px)" }}
      data-testid="admin-bottom-nav"
    >
      <style>{`
        .abn-root, .abn-root * { font-family: 'Space Grotesk', 'Outfit', system-ui, sans-serif; }
        .abn-root {
          box-shadow: 0 -10px 30px -10px rgba(0,0,0,0.5);
        }
        .abn-btn {
          position: relative;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 2px;
          padding: 6px 2px 4px;
          min-height: 56px;
          flex: 1;
          transition: all 180ms cubic-bezier(0.16, 1, 0.3, 1);
        }
        .abn-btn:active { transform: scale(0.93); }
        .abn-btn-icon {
          width: 22px; height: 22px;
          display: flex; align-items: center; justify-content: center;
          transition: all 200ms cubic-bezier(0.16, 1, 0.3, 1);
        }
        .abn-btn[data-active="true"] .abn-btn-icon {
          transform: translateY(-2px) scale(1.1);
        }
        .abn-btn-label {
          font-size: 10px;
          font-weight: 600;
          letter-spacing: 0.02em;
          line-height: 1;
        }
        .abn-active-dot {
          position: absolute;
          top: 3px;
          width: 24px; height: 3px;
          border-radius: 0 0 3px 3px;
          background: currentColor;
        }
        .abn-badge {
          position: absolute;
          top: 4px;
          right: calc(50% - 18px);
          min-width: 16px;
          height: 16px;
          padding: 0 4px;
          border-radius: 9999px;
          background: linear-gradient(180deg, #f43f5e 0%, #be123c 100%);
          box-shadow: 0 1px 0 rgba(255,255,255,0.25) inset, 0 2px 4px rgba(244,63,94,0.5);
          color: white;
          font-family: 'JetBrains Mono', monospace;
          font-size: 9px;
          font-weight: 700;
          line-height: 16px;
          text-align: center;
          letter-spacing: -0.02em;
          border: 2px solid rgb(15, 23, 42);
        }
      `}</style>

      <div className="flex items-stretch px-1">
        {visibleShortcuts.map((s) => {
          const Icon = s.icon;
          const active = isActive(s);
          const bVal = s.badge ? badges[s.badge] || 0 : 0;
          return (
            <button
              key={s.key}
              type="button"
              onClick={() => handleClick(s)}
              data-active={active}
              className="abn-btn"
              style={{ color: active ? s.color : "rgb(148, 163, 184)" }}
              data-testid={`bottom-nav-${s.key}`}
            >
              {active && <span className="abn-active-dot" />}
              <div className="abn-btn-icon">
                <Icon strokeWidth={active ? 2.6 : 2} className="w-[20px] h-[20px]" />
              </div>
              <span className="abn-btn-label">{s.label}</span>
              {bVal > 0 && (
                <span className="abn-badge">{bVal > 99 ? "99+" : bVal}</span>
              )}
            </button>
          );
        })}

        {/* Menu (≡) — ouvre le drawer complet */}
        <button
          type="button"
          onClick={onOpenMenu}
          className="abn-btn"
          style={{ color: "rgb(251, 191, 36)" }}
          data-testid="bottom-nav-menu"
        >
          <div className="abn-btn-icon">
            <MenuIcon strokeWidth={2.4} className="w-[20px] h-[20px]" />
          </div>
          <span className="abn-btn-label">Menu</span>
        </button>
      </div>
    </nav>
  );
}
