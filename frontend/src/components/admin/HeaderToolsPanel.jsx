import React, { useEffect, useRef } from "react";
import { ChefHat, Gamepad2, QrCode, Bell, BellOff, Percent, UtensilsCrossed, X, Wrench } from "lucide-react";
import { MenuTile, CountBadge } from "./MenuTile";

function ToolButton({ icon, hex, label, hint, onClick, badge, active, testid }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="htp-tool"
      data-active={!!active}
      style={{ "--hex": hex }}
      data-testid={testid}
    >
      <span className="relative">
        <MenuTile icon={icon} hex={hex} size="md" active={!!active} />
        {badge > 0 && <CountBadge value={badge} className="absolute -top-1.5 -right-1.5 ring-2 ring-slate-900" />}
      </span>
      <span className="min-w-0 text-left">
        <span className="block text-white text-[13px] font-bold leading-tight truncate">{label}</span>
        {hint && <span className="block text-slate-500 text-[10.5px] leading-tight truncate">{hint}</span>}
      </span>
    </button>
  );
}

export default function HeaderToolsPanel({
  open, onClose, currentUser,
  onKitchenTracker, kitchenUnreadCount = 0,
  onJeuxBons, onShare,
  notifEnabled, onToggleNotif,
  onDiscountAuth, discountAuthActive,
  onMenuModifications, menuModifCount = 0,
  statusSlot, extraSlot,
}) {
  const ref = useRef(null);
  const role = currentUser?.role;
  const isStaff = role === "admin" || role === "manager";

  useEffect(() => {
    if (!open) return undefined;
    const h = (e) => {
      if (ref.current?.contains(e.target)) return;
      if (e.target.closest?.('[role="dialog"],[data-radix-popper-content-wrapper],[data-testid="header-tools-btn"]')) return;
      onClose?.();
    };
    const k = (e) => { if (e.key === "Escape") onClose?.(); };
    document.addEventListener("mousedown", h);
    window.addEventListener("keydown", k);
    return () => { document.removeEventListener("mousedown", h); window.removeEventListener("keydown", k); };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      ref={ref}
      className="htp absolute right-0 top-full mt-2 w-[360px] max-w-[calc(100vw-1rem)] rounded-2xl bg-slate-900 border border-slate-700/80 shadow-2xl shadow-black/60 overflow-hidden z-[100]"
      data-testid="header-tools-panel"
    >
      <style>{`
        .htp, .htp * { font-family: 'Space Grotesk', 'Outfit', system-ui, sans-serif; }
        @keyframes htp-in { from { opacity:0; transform: translateY(-6px) scale(0.98);} to { opacity:1; transform:none; } }
        .htp { animation: htp-in 180ms cubic-bezier(0.16,1,0.3,1); transform-origin: top right; }
        .htp-tool { display:flex; align-items:center; gap:10px; padding:10px; border-radius:14px; background: rgba(15,23,42,0.8); border:1px solid rgba(51,65,85,0.5); min-height:62px; transition: border-color 140ms ease, background-color 140ms ease, transform 100ms ease; }
        .htp-tool:hover { background: rgba(30,41,59,0.8); }
        .htp-tool:active { transform: scale(0.97); }
        .htp-tool[data-active="true"] { border-color: var(--hex); }
      `}</style>

      <div className="flex items-center justify-between px-4 h-12 border-b border-slate-800">
        <p className="text-white font-bold text-[13px] flex items-center gap-2"><Wrench className="w-4 h-4 text-amber-400" /> Outils</p>
        <button type="button" onClick={onClose} className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800" aria-label="Fermer" data-testid="header-tools-close">
          <X className="w-4 h-4" />
        </button>
      </div>

      {statusSlot && (
        <div className="px-4 py-3 border-b border-slate-800 flex items-center flex-wrap gap-2" data-testid="header-tools-status">
          {statusSlot}
        </div>
      )}

      <div className="p-3 grid grid-cols-2 gap-2">
        {isStaff && (
          <ToolButton icon={ChefHat} hex="#f59e0b" label="Suivi cuisine" hint="Temps réel" badge={kitchenUnreadCount} onClick={() => { onClose?.(); onKitchenTracker?.(); }} testid="tool-kitchen-tracker" />
        )}
        {isStaff && (
          <ToolButton icon={Gamepad2} hex="#a855f7" label="Bons Coach" hint="Jeux & VR" onClick={() => { onClose?.(); onJeuxBons?.(); }} testid="tool-jeux-bons" />
        )}
        {isStaff && (
          <ToolButton icon={Percent} hex="#10b981" label="Remises" hint={discountAuthActive ? "Autorisation active" : "Autorisation"} active={discountAuthActive} onClick={() => { onClose?.(); onDiscountAuth?.(); }} testid="tool-discount-auth" />
        )}
        <ToolButton icon={QrCode} hex="#3b82f6" label="Partager" hint="QR code & lien" onClick={() => { onClose?.(); onShare?.(); }} testid="tool-share" />
        {isStaff && (
          <ToolButton icon={notifEnabled ? Bell : BellOff} hex={notifEnabled ? "#f59e0b" : "#64748b"} label={notifEnabled ? "Son activé" : "Son coupé"} hint="Alertes sonores" active={notifEnabled} onClick={onToggleNotif} testid="tool-notif-toggle" />
        )}
        {role === "admin" && (
          <ToolButton icon={UtensilsCrossed} hex="#ec4899" label="Modifs menu" hint="Produits & prix" badge={menuModifCount} onClick={() => { onClose?.(); onMenuModifications?.(); }} testid="tool-menu-modifications" />
        )}
      </div>

      {extraSlot && (
        <div className="px-3 pb-3 flex items-center flex-wrap gap-2" data-testid="header-tools-extra">
          {extraSlot}
        </div>
      )}
    </div>
  );
}
