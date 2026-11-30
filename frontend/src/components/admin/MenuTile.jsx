import React from "react";

const SIZES = {
  xs: { box: 24, icon: 13, radius: 7 },
  sm: { box: 32, icon: 16, radius: 9 },
  md: { box: 40, icon: 20, radius: 11 },
  lg: { box: 48, icon: 24, radius: 13 },
};

export function MenuTile({ icon: Icon, hex, size = "sm", active = false, className = "", style = {} }) {
  const s = SIZES[size] || SIZES.sm;
  return (
    <span
      aria-hidden
      className={`menu-tile inline-flex items-center justify-center flex-shrink-0 ${className}`}
      data-active={active}
      style={{
        width: s.box,
        height: s.box,
        borderRadius: s.radius,
        background: active
          ? `linear-gradient(145deg, ${hex} 0%, ${hex}cc 100%)`
          : `linear-gradient(145deg, ${hex}2e 0%, ${hex}14 100%)`,
        border: `1px solid ${active ? `${hex}` : `${hex}55`}`,
        boxShadow: active ? `0 6px 16px -6px ${hex}aa, inset 0 1px 0 rgba(255,255,255,0.25)` : `inset 0 1px 0 rgba(255,255,255,0.06)`,
        color: active ? "#0f172a" : hex,
        transition: "background 160ms ease, box-shadow 160ms ease, transform 160ms ease",
        ...style,
      }}
    >
      {Icon && <Icon style={{ width: s.icon, height: s.icon }} strokeWidth={2.2} />}
    </span>
  );
}

export function CountBadge({ value, className = "" }) {
  if (!value) return null;
  return (
    <span
      className={`inline-flex items-center justify-center min-w-[18px] h-[18px] px-1.5 rounded-full bg-rose-500 text-white text-[10px] font-bold leading-none ${className}`}
      style={{ fontFamily: "'JetBrains Mono', monospace", fontVariantNumeric: "tabular-nums" }}
    >
      {value > 99 ? "99+" : value}
    </span>
  );
}
