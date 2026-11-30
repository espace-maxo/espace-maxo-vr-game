import React, { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronRight, ChevronsLeft, ChevronsRight, Search } from "lucide-react";
import { familiesForRole, findMenuItem } from "./caisseMenu";
import { MenuTile } from "./MenuTile";

const LS_KEY = "caisse_sidebar_collapsed_v1";
export const SIDEBAR_W = 260;
export const RAIL_W = 72;

const ROLE_LABEL = { admin: "Administrateur", manager: "Resp. Op.", server: "Agent" };

export default function CaisseSidebar({
  activeTab, setActiveTab, currentUser, onOpenPalette, onCollapseChange,
}) {
  const role = currentUser?.role || "server";
  const families = useMemo(() => familiesForRole(role), [role]);
  const { family: activeFamily } = useMemo(() => findMenuItem(activeTab), [activeTab]);

  const isDesktop = () => typeof window !== "undefined" && window.matchMedia("(min-width: 1024px)").matches;
  const readPref = () => { try { return localStorage.getItem(LS_KEY); } catch { return null; } };

  const [collapsed, setCollapsed] = useState(() => (isDesktop() ? readPref() === "1" : true));
  const [openFamily, setOpenFamily] = useState(activeFamily?.key || null);
  const [flyout, setFlyout] = useState(null);
  const rootRef = useRef(null);

  useEffect(() => { onCollapseChange?.(collapsed); }, [collapsed]);
  useEffect(() => { if (activeFamily?.key) setOpenFamily(activeFamily.key); }, [activeFamily?.key]);

  useEffect(() => {
    const mql = window.matchMedia("(min-width: 1024px)");
    const handler = (e) => setCollapsed(e.matches ? readPref() === "1" : true);
    mql.addEventListener("change", handler);
    return () => mql.removeEventListener("change", handler);
  }, []);

  useEffect(() => {
    const h = (e) => { if (rootRef.current && !rootRef.current.contains(e.target)) setFlyout(null); };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);

  const toggleCollapsed = () => {
    const next = !collapsed;
    setCollapsed(next);
    setFlyout(null);
    if (isDesktop()) { try { localStorage.setItem(LS_KEY, next ? "1" : "0"); } catch { /* ignore */ } }
  };

  const select = (value) => { setActiveTab(value); setFlyout(null); };

  const onFamilyClick = (f, e) => {
    if (f.items.length === 1) return select(f.items[0].value);
    if (collapsed) {
      if (flyout?.key === f.key) return setFlyout(null);
      const top = e.currentTarget.getBoundingClientRect().top;
      const maxTop = Math.max(8, window.innerHeight - (f.items.length * 40 + 64));
      return setFlyout({ key: f.key, top: Math.min(top, maxTop) });
    }
    setOpenFamily(openFamily === f.key ? null : f.key);
  };

  const flyFamily = flyout ? families.find((f) => f.key === flyout.key) : null;
  const width = collapsed ? RAIL_W : SIDEBAR_W;
  const name = currentUser?.full_name || currentUser?.username || "—";

  return (
    <aside
      ref={rootRef}
      className="csb hidden md:flex flex-col fixed left-0 top-0 bottom-0 z-[60] bg-slate-950 border-r border-slate-800/80"
      style={{ width, transition: "width 200ms cubic-bezier(0.16,1,0.3,1)" }}
      data-testid="caisse-sidebar"
      data-collapsed={collapsed}
    >
      <style>{`
        .csb, .csb * { font-family: 'Space Grotesk', 'Outfit', system-ui, sans-serif; }
        .csb-row { display:flex; align-items:center; gap:12px; width:100%; border-radius:12px; padding:8px 10px; color:rgb(203,213,225); transition: background-color 140ms ease, color 140ms ease; text-align:left; }
        .csb-row:hover { background: rgba(30,41,59,0.7); color:#fff; }
        .csb-row[data-active="true"] { background: rgba(30,41,59,0.9); color:#fff; }
        .csb-row:hover .menu-tile { transform: translateY(-1px); }
        .csb-sub { display:flex; align-items:center; gap:10px; width:100%; border-radius:10px; padding:7px 10px 7px 12px; color:rgb(148,163,184); font-size:13.5px; font-weight:600; transition: background-color 140ms ease, color 140ms ease; text-align:left; position:relative; }
        .csb-sub:hover { background: rgba(30,41,59,0.6); color:#fff; }
        .csb-sub[data-active="true"] { color:#fff; background: color-mix(in srgb, var(--hex) 14%, transparent); }
        .csb-sub[data-active="true"]::before { content:""; position:absolute; left:0; top:8px; bottom:8px; width:3px; border-radius:3px; background: var(--hex); }
        .csb-scroll { scrollbar-width: thin; scrollbar-color: rgba(71,85,105,0.5) transparent; }
        @keyframes csb-fold { from { opacity:0; transform: translateY(-4px);} to { opacity:1; transform:none; } }
        .csb-fold { animation: csb-fold 180ms cubic-bezier(0.16,1,0.3,1); }
        @keyframes csb-fly { from { opacity:0; transform: translateX(-6px);} to { opacity:1; transform:none; } }
        .csb-fly { animation: csb-fly 160ms cubic-bezier(0.16,1,0.3,1); }
      `}</style>

      <div className={`flex items-center h-16 flex-shrink-0 border-b border-slate-800/70 ${collapsed ? "justify-center px-2" : "px-4 gap-3"}`}>
        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-400 to-amber-600 flex items-center justify-center shadow-lg shadow-amber-500/25 flex-shrink-0">
          <span className="text-slate-950 font-black text-lg">M</span>
        </div>
        {!collapsed && (
          <div className="min-w-0 leading-tight csb-fold">
            <p className="text-white font-black text-[15px] tracking-tight">Caisse Pro</p>
            <p className="text-slate-500 text-[10px] uppercase tracking-[0.18em] font-bold">Espace Maxo</p>
          </div>
        )}
      </div>

      <div className={`px-3 pt-3 ${collapsed ? "px-3" : ""}`}>
        <button
          type="button"
          onClick={onOpenPalette}
          className={`w-full flex items-center gap-2.5 rounded-xl border border-slate-800 bg-slate-900/70 hover:bg-slate-800 text-slate-400 hover:text-white transition ${collapsed ? "justify-center h-11" : "px-3 h-11"}`}
          title="Rechercher un module (Ctrl+K)"
          data-testid="sidebar-search-btn"
        >
          <Search className="w-4 h-4" strokeWidth={2.4} />
          {!collapsed && <span className="text-[13px] font-medium flex-1 text-left">Rechercher…</span>}
          {!collapsed && <kbd className="text-[10px] text-slate-500 px-1.5 py-0.5 rounded bg-slate-800">⌘K</kbd>}
        </button>
      </div>

      <nav className="csb-scroll flex-1 overflow-y-auto overflow-x-visible px-3 py-3 space-y-1" data-testid="sidebar-nav">
        {families.map((f) => {
          const isFamActive = activeFamily?.key === f.key;
          const isOpen = !collapsed && openFamily === f.key && f.items.length > 1;
          return (
            <div key={f.key} className="relative">
              <button
                type="button"
                onClick={(e) => onFamilyClick(f, e)}
                className={`csb-row ${collapsed ? "justify-center !px-0" : ""}`}
                data-active={isFamActive}
                title={collapsed ? f.label : undefined}
                data-testid={`sidebar-family-${f.key}`}
              >
                <MenuTile icon={f.icon} hex={f.hex} size={collapsed ? "md" : "sm"} active={isFamActive} />
                {!collapsed && (
                  <>
                    <span className="flex-1 text-[14px] font-bold tracking-tight truncate">{f.label}</span>
                    {f.items.length > 1 && (
                      <ChevronDown className={`w-4 h-4 text-slate-500 transition-transform duration-200 ${isOpen ? "rotate-180" : ""}`} strokeWidth={2.4} />
                    )}
                  </>
                )}
              </button>

              {isOpen && (
                <div className="csb-fold mt-1 mb-2 ml-[22px] pl-3 border-l border-slate-800/80 space-y-0.5">
                  {f.items.map((it) => (
                    <button
                      key={it.value}
                      type="button"
                      onClick={() => select(it.value)}
                      className="csb-sub"
                      style={{ "--hex": it.hex }}
                      data-active={activeTab === it.value}
                      data-testid={it.testid || `sidebar-item-${it.value}`}
                    >
                      <MenuTile icon={it.icon} hex={it.hex} size="xs" active={activeTab === it.value} />
                      <span className="truncate">{it.label}</span>
                    </button>
                  ))}
                </div>
              )}

            </div>
          );
        })}
      </nav>

      {collapsed && flyFamily && (
        <div
          className="csb-fly fixed w-64 rounded-2xl bg-slate-900 border border-slate-700/80 shadow-2xl shadow-black/50 p-2 z-[80]"
          style={{ left: RAIL_W + 8, top: flyout.top }}
          data-testid={`sidebar-flyout-${flyFamily.key}`}
        >
          <div className="flex items-center gap-2 px-2 py-1.5 mb-1">
            <MenuTile icon={flyFamily.icon} hex={flyFamily.hex} size="xs" />
            <p className="text-[11px] uppercase tracking-[0.15em] font-bold text-slate-400">{flyFamily.label}</p>
          </div>
          {flyFamily.items.map((it) => (
            <button
              key={it.value}
              type="button"
              onClick={() => select(it.value)}
              className="csb-sub"
              style={{ "--hex": it.hex }}
              data-active={activeTab === it.value}
              data-testid={it.testid || `sidebar-item-${it.value}`}
            >
              <MenuTile icon={it.icon} hex={it.hex} size="xs" active={activeTab === it.value} />
              <span className="truncate flex-1">{it.label}</span>
              <ChevronRight className="w-3.5 h-3.5 text-slate-600" />
            </button>
          ))}
        </div>
      )}

      <div className="flex-shrink-0 border-t border-slate-800/70 p-3 space-y-2">
        <div className={`flex items-center gap-3 ${collapsed ? "justify-center" : "px-1"}`} data-testid="sidebar-user">
          <div className="w-9 h-9 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center text-amber-300 font-black text-sm flex-shrink-0" title={name}>
            {String(name).charAt(0).toUpperCase()}
          </div>
          {!collapsed && (
            <div className="min-w-0 flex-1 leading-tight csb-fold">
              <p className="text-white text-[13px] font-bold truncate">{name}</p>
              <p className="text-slate-500 text-[10px] uppercase tracking-[0.15em] font-bold">{ROLE_LABEL[role] || role}</p>
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={toggleCollapsed}
          className="w-full h-9 rounded-lg flex items-center justify-center gap-2 text-slate-500 hover:text-white hover:bg-slate-800/70 text-[12px] font-semibold transition"
          title={collapsed ? "Déplier le menu" : "Replier le menu"}
          data-testid="sidebar-collapse-btn"
        >
          {collapsed ? <ChevronsRight className="w-4 h-4" /> : <><ChevronsLeft className="w-4 h-4" /><span>Replier</span></>}
        </button>
      </div>
    </aside>
  );
}
