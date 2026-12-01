import React, { useEffect, useMemo, useState } from "react";
import { ArrowLeft, ChevronRight, Search, X, Lock, LogOut } from "lucide-react";
import { familiesForRole, findMenuItem, flatItemsForRole, itemVisible, MOBILE_QUICK_ACCESS } from "./caisseMenu";
import { MenuTile } from "./MenuTile";

const ROLE_LABEL = { admin: "Administrateur", manager: "Resp. Op.", server: "Agent" };

export default function MobileMenuHub({ open, onClose, activeTab, setActiveTab, currentUser, onLock, onLogout }) {
  const role = currentUser?.role || "server";
  const families = useMemo(() => familiesForRole(role), [role]);
  const allItems = useMemo(() => flatItemsForRole(role), [role]);
  const [familyKey, setFamilyKey] = useState(null);
  const [search, setSearch] = useState("");

  useEffect(() => {
    if (open) { setFamilyKey(null); setSearch(""); }
  }, [open]);

  if (!open) return null;

  const go = (value) => { setActiveTab(value); onClose?.(); };
  const family = familyKey ? families.find((f) => f.key === familyKey) : null;
  const q = search.trim().toLowerCase();
  const results = q ? allItems.filter((i) => i.label.toLowerCase().includes(q) || (i.sub || "").toLowerCase().includes(q) || i.familyLabel.toLowerCase().includes(q)) : [];
  const { item: current } = findMenuItem(activeTab);
  const quick = MOBILE_QUICK_ACCESS.map((q) => ({ ...findMenuItem(q.value).item, quickLabel: q.label })).filter((it) => it?.value && itemVisible(it, role));
  const name = currentUser?.full_name || currentUser?.username || "—";

  const ItemRow = ({ it, showFamily = false }) => {
    const active = activeTab === it.value;
    return (
      <button
        type="button"
        onClick={() => go(it.value)}
        className="mmh-row"
        data-active={active}
        style={{ "--hex": it.hex }}
        data-testid={it.testid || `hub-item-${it.value}`}
      >
        <MenuTile icon={it.icon} hex={it.hex} size="md" active={active} />
        <div className="min-w-0 flex-1 text-left">
          <p className="text-white text-[15px] font-bold tracking-tight leading-tight truncate">{it.label}</p>
          <p className="text-slate-500 text-[12px] leading-tight truncate">{showFamily ? `${it.familyLabel} · ` : ""}{it.sub}</p>
        </div>
        <ChevronRight className="w-4 h-4 text-slate-600 flex-shrink-0" />
      </button>
    );
  };

  return (
    <div className="mmh fixed inset-0 z-[8500] bg-slate-950 md:hidden flex flex-col" data-testid="mobile-menu-hub">
      <style>{`
        .mmh, .mmh * { font-family: 'Space Grotesk', 'Outfit', system-ui, sans-serif; }
        @keyframes mmh-in { from { opacity:0; transform: translateY(8px);} to { opacity:1; transform:none; } }
        .mmh-in { animation: mmh-in 200ms cubic-bezier(0.16,1,0.3,1) both; }
        .mmh-card { display:flex; flex-direction:column; align-items:flex-start; gap:12px; padding:14px; border-radius:18px; background: rgba(15,23,42,0.9); border:1px solid rgba(51,65,85,0.6); text-align:left; min-height:118px; transition: transform 120ms ease, border-color 140ms ease, background-color 140ms ease; }
        .mmh-card:active { transform: scale(0.97); }
        .mmh-card[data-active="true"] { border-color: var(--hex); background: color-mix(in srgb, var(--hex) 10%, rgb(15,23,42)); }
        .mmh-row { display:flex; align-items:center; gap:12px; width:100%; padding:10px 12px; border-radius:14px; background: rgba(15,23,42,0.9); border:1px solid rgba(51,65,85,0.5); transition: transform 120ms ease, border-color 140ms ease; }
        .mmh-row:active { transform: scale(0.985); }
        .mmh-row[data-active="true"] { border-color: var(--hex); }
      `}</style>

      <div className="flex items-center gap-3 px-4 h-16 border-b border-slate-800/80 flex-shrink-0">
        {family ? (
          <button type="button" onClick={() => setFamilyKey(null)} className="w-10 h-10 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-center text-slate-300" data-testid="hub-back-btn">
            <ArrowLeft className="w-5 h-5" />
          </button>
        ) : (
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-400 to-amber-600 flex items-center justify-center shadow-lg shadow-amber-500/25">
            <span className="text-slate-950 font-black text-lg">M</span>
          </div>
        )}
        <div className="min-w-0 flex-1 leading-tight">
          <p className="text-white font-black text-[16px] tracking-tight truncate">{family ? family.label : "Menu"}</p>
          <p className="text-slate-500 text-[11px] font-semibold truncate">{family ? family.desc : (name === (ROLE_LABEL[role] || role) ? name : `${name} · ${ROLE_LABEL[role] || role}`)}</p>
        </div>
        <button type="button" onClick={onClose} className="w-10 h-10 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-center text-slate-300" aria-label="Fermer" data-testid="hub-close-btn">
          <X className="w-5 h-5" />
        </button>
      </div>

      {!family && (
        <div className="px-4 pt-3 flex-shrink-0">
          <div className="flex items-center gap-2 h-12 px-3 rounded-xl bg-slate-900 border border-slate-800">
            <Search className="w-4 h-4 text-slate-500" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher un module…"
              className="flex-1 bg-transparent outline-none text-white text-[15px] placeholder:text-slate-600"
              data-testid="hub-search-input"
            />
          </div>
        </div>
      )}

      <div className="flex-1 overflow-y-auto px-4 py-4 mmh-in" style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 24px)" }}>
        {q ? (
          <div className="space-y-2">
            {results.length === 0 && <p className="text-slate-500 text-sm text-center py-10">Aucun module pour « {search} »</p>}
            {results.map((it) => <ItemRow key={it.value} it={it} showFamily />)}
          </div>
        ) : family ? (
          <div className="space-y-2">
            {family.items.map((it) => <ItemRow key={it.value} it={it} />)}
          </div>
        ) : (
          <>
            {current && (
              <button type="button" onClick={onClose} className="mmh-row mb-4" data-active="true" style={{ "--hex": current.hex }} data-testid="hub-current">
                <MenuTile icon={current.icon} hex={current.hex} size="md" active />
                <div className="min-w-0 flex-1 text-left">
                  <p className="text-slate-500 text-[10px] uppercase tracking-[0.18em] font-bold">Page actuelle</p>
                  <p className="text-white text-[15px] font-bold tracking-tight truncate">{current.label}</p>
                </div>
              </button>
            )}
            {quick.length > 0 && (
              <div className="mb-5" data-testid="hub-quick-access">
                <p className="text-slate-500 text-[10px] uppercase tracking-[0.18em] font-bold mb-2 px-1">Accès rapides</p>
                <div className="grid grid-cols-2 gap-3">
                  {quick.map((it) => {
                    const active = activeTab === it.value;
                    return (
                      <button key={it.value} type="button" onClick={() => go(it.value)} className="mmh-card" data-active={active} style={{ "--hex": it.hex, minHeight: 104 }} data-testid={`hub-quick-${it.value}`}>
                        <MenuTile icon={it.icon} hex={it.hex} size="lg" active={active} />
                        <div className="min-w-0 w-full">
                          <p className="text-white text-[14.5px] font-bold tracking-tight leading-tight">{it.quickLabel}</p>
                          <p className="text-slate-500 text-[11.5px] leading-snug mt-0.5">{it.sub}</p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
            <p className="text-slate-500 text-[10px] uppercase tracking-[0.18em] font-bold mb-2 px-1">Tous les modules</p>
            <div className="grid grid-cols-2 gap-3">
              {families.map((f) => {
                const famActive = f.items.some((i) => i.value === activeTab);
                const single = f.items.length === 1;
                return (
                  <button
                    key={f.key}
                    type="button"
                    onClick={() => (single ? go(f.items[0].value) : setFamilyKey(f.key))}
                    className="mmh-card"
                    data-active={famActive}
                    style={{ "--hex": f.hex }}
                    data-testid={`hub-family-${f.key}`}
                  >
                    <MenuTile icon={f.icon} hex={f.hex} size="lg" active={famActive} />
                    <div className="min-w-0 w-full">
                      <p className="text-white text-[15px] font-bold tracking-tight leading-tight">{f.label}</p>
                      <p className="text-slate-500 text-[11.5px] leading-snug mt-0.5">{single ? f.items[0].sub : `${f.items.length} modules`}</p>
                    </div>
                  </button>
                );
              })}
            </div>
            <div className="mt-6 grid grid-cols-2 gap-3">
              <button type="button" onClick={() => { onClose?.(); onLock?.(); }} className="h-12 rounded-xl bg-slate-900 border border-slate-800 text-amber-300 font-bold text-[14px] flex items-center justify-center gap-2" data-testid="hub-lock-btn">
                <Lock className="w-4 h-4" /> Verrouiller
              </button>
              <button type="button" onClick={() => { onClose?.(); onLogout?.(); }} className="h-12 rounded-xl bg-slate-900 border border-slate-800 text-rose-400 font-bold text-[14px] flex items-center justify-center gap-2" data-testid="hub-logout-btn">
                <LogOut className="w-4 h-4" /> Déconnexion
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
