import React, { useState } from "react";
import { ShoppingCart, ShoppingBag } from "lucide-react";
import AchatsTab from "./AchatsTab";
import CoursesTab from "./CoursesTab";
import { MenuTile } from "../../../components/admin/MenuTile";

const VIEWS = [
  { key: "achats", label: "Achats & dépenses", hint: "Demandes, validation, stock", icon: ShoppingCart, hex: "#a855f7" },
  { key: "courses", label: "À acheter", hint: "Liste de courses & paiements", icon: ShoppingBag, hex: "#f59e0b" },
];

export default function AchatsApproTab({ ctx, initialView = "achats" }) {
  const [view, setView] = useState(initialView);
  return (
    <div className="space-y-4" data-testid="achats-appro-tab">
      <div className="flex items-center gap-2 flex-wrap" role="tablist" data-testid="achats-appro-switch">
        {VIEWS.map((v) => {
          const active = view === v.key;
          return (
            <button
              key={v.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setView(v.key)}
              className={`flex items-center gap-2.5 pl-1.5 pr-4 py-1.5 rounded-xl border transition ${active ? "bg-slate-800 border-slate-600" : "bg-slate-900/60 border-slate-800 hover:bg-slate-800/70"}`}
              data-testid={`achats-appro-view-${v.key}`}
            >
              <MenuTile icon={v.icon} hex={v.hex} size="sm" active={active} />
              <span className="text-left leading-tight">
                <span className={`block text-[13px] font-bold ${active ? "text-white" : "text-slate-300"}`}>{v.label}</span>
                <span className="block text-[10.5px] text-slate-500">{v.hint}</span>
              </span>
            </button>
          );
        })}
      </div>
      {view === "achats" ? <AchatsTab ctx={ctx} /> : <CoursesTab currentUser={ctx.currentUser} />}
    </div>
  );
}
