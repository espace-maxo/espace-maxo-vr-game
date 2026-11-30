import React, { forwardRef, useEffect, useImperativeHandle, useMemo, useState } from "react";
import { ChevronRight, Search } from "lucide-react";
import { flatItemsForRole } from "./caisseMenu";
import { MenuTile } from "./MenuTile";

export default forwardRef(function AdminMegaMenu({ setActiveTab, currentUser }, ref) {
  const role = currentUser?.role || "server";
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const items = useMemo(() => flatItemsForRole(role), [role]);

  useEffect(() => {
    const h = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "k") { e.preventDefault(); setOpen((v) => !v); }
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  useImperativeHandle(ref, () => ({ openPalette: () => setOpen(true), openSheet: () => setOpen(true) }), []);

  const q = search.trim().toLowerCase();
  const results = (q
    ? items.filter((i) => i.label.toLowerCase().includes(q) || i.familyLabel.toLowerCase().includes(q) || (i.sub || "").toLowerCase().includes(q))
    : items).slice(0, 30);

  const pick = (value) => { setActiveTab(value); setOpen(false); setSearch(""); };

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[9000] bg-slate-950/85 backdrop-blur-md flex items-start justify-center pt-[12vh] px-4" onClick={() => setOpen(false)} data-testid="menu-palette">
      <div className="w-full max-w-xl bg-slate-900 border border-slate-700/80 rounded-2xl shadow-2xl overflow-hidden" onClick={(e) => e.stopPropagation()} style={{ fontFamily: "'Space Grotesk', sans-serif" }}>
        <div className="flex items-center gap-3 px-4 h-14 border-b border-slate-800">
          <Search className="w-4 h-4 text-amber-400" strokeWidth={2.4} />
          <input
            autoFocus
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher un module…"
            className="flex-1 bg-transparent outline-none text-white text-[15px] placeholder:text-slate-500"
            data-testid="menu-palette-input"
          />
          <kbd className="text-[10px] text-slate-400 px-2 py-1 rounded bg-slate-800">esc</kbd>
        </div>
        <div className="max-h-[55vh] overflow-y-auto p-2">
          {results.length === 0 ? (
            <p className="text-slate-500 text-sm text-center py-8">Aucun résultat pour « {search} »</p>
          ) : results.map((it) => (
            <button key={it.value} type="button" onClick={() => pick(it.value)} className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-slate-800/80 transition text-left group" data-testid={`menu-palette-item-${it.value}`}>
              <MenuTile icon={it.icon} hex={it.hex} size="sm" />
              <div className="min-w-0 flex-1">
                <p className="text-white text-[14px] font-semibold truncate">{it.label}</p>
                <p className="text-slate-500 text-[11px] truncate">{it.familyLabel}{it.sub ? ` · ${it.sub}` : ""}</p>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-600 group-hover:text-amber-400 transition" />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
});
