import React from "react";
import { LayoutGrid as MenuIcon } from "lucide-react";
import { BOTTOM_NAV, findMenuItem, itemVisible } from "./caisseMenu";
import { MenuTile } from "./MenuTile";

export default function CaisseBottomNav({ activeTab, setActiveTab, currentUser, onOpenMenu, menuOpen = false }) {
  const role = currentUser?.role || "server";
  const slots = BOTTOM_NAV
    .filter((s) => itemVisible(s, role))
    .map((s) => findMenuItem(s.value).item)
    .filter((it) => it && itemVisible(it, role))
    .slice(0, 4);

  return (
    <nav
      className="cbn md:hidden fixed bottom-0 left-0 right-0 z-[70] bg-slate-950/95 backdrop-blur-md border-t border-slate-800/80"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      data-testid="caisse-bottom-nav"
    >
      <style>{`
        .cbn, .cbn * { font-family: 'Space Grotesk', 'Outfit', system-ui, sans-serif; }
        .cbn-btn { display:flex; flex-direction:column; align-items:center; justify-content:center; gap:4px; flex:1; height:64px; color: rgb(148,163,184); transition: color 140ms ease, transform 100ms ease; }
        .cbn-btn:active { transform: scale(0.94); }
        .cbn-btn[data-active="true"] { color: #fff; }
        .cbn-label { font-size:10.5px; font-weight:700; letter-spacing:0.01em; line-height:1; max-width:72px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
      `}</style>
      <div className="flex items-stretch px-1">
        {slots.map((it) => {
          const active = activeTab === it.value && !menuOpen;
          return (
            <button
              key={it.value}
              type="button"
              onClick={() => setActiveTab(it.value)}
              className="cbn-btn"
              data-active={active}
              data-testid={`bottomnav-${it.value}`}
            >
              <MenuTile icon={it.icon} hex={it.hex} size="sm" active={active} />
              <span className="cbn-label">{it.value === "commande" ? "Commande" : it.label}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={onOpenMenu}
          className="cbn-btn"
          data-active={menuOpen}
          data-testid="bottomnav-menu"
        >
          <MenuTile icon={MenuIcon} hex="#fbbf24" size="sm" active={menuOpen} />
          <span className="cbn-label">Menu</span>
        </button>
      </div>
    </nav>
  );
}
