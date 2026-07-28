import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Users, UserCog } from "lucide-react";
import EmployeeOrdersTab from './EmployeeOrdersTab';
import ManagerOrdersTab from './ManagerOrdersTab';

const API = process.env.REACT_APP_BACKEND_URL + "/api";

/**
 * Onglet groupé "Bons à crédit" :
 *  - Employés : plafond mensuel configurable (défaut 10 000 F)
 *  - Responsable Op. & Log  : plafond mensuel configurable (défaut 15 000 F)
 *
 * Les deux partagent la mécanique : remise 50%, double autorisation séquentielle (Responsable Op. & Log → D.G.),
 * stock déduit après les 2 autorisations, clôture mensuelle qui retient sur salaires.
 * 🆕 Fév 2026 : les plafonds sont lus depuis /api/admin/caisse-thresholds.
 */
const CreditOrdersGroupedTab = ({ currentUser, formatPrice, products }) => {
  const [empCap, setEmpCap] = useState(10000);
  const [mgrCap, setMgrCap] = useState(15000);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const r = await axios.get(`${API}/admin/caisse-thresholds`);
        if (cancelled) return;
        const e = Number(r.data?.employee_monthly_cap);
        const m = Number(r.data?.manager_monthly_cap);
        if (Number.isFinite(e) && e >= 0) setEmpCap(e);
        if (Number.isFinite(m) && m >= 0) setMgrCap(m);
      } catch {}
    })();
    return () => { cancelled = true; };
  }, []);

  const fmt = typeof formatPrice === "function" ? formatPrice : (v) => Number(v || 0).toLocaleString("fr-FR");

  return (
    <Tabs defaultValue="credit-employes" className="w-full" data-testid="credit-grouped-tab">
      <TabsList className="bg-slate-900/50 border border-slate-700/50 mb-4">
        <TabsTrigger value="credit-employes" className="data-[state=active]:bg-pink-500 data-[state=active]:text-white" data-testid="credit-tab-employes">
          <Users className="w-4 h-4 mr-1.5" /> Employés <span className="ml-2 text-[10px] opacity-70">{fmt(empCap)} F/mois</span>
        </TabsTrigger>
        <TabsTrigger value="credit-gerante" className="data-[state=active]:bg-violet-500 data-[state=active]:text-white" data-testid="credit-tab-gerante">
          <UserCog className="w-4 h-4 mr-1.5" /> Resp. Op. <span className="ml-2 text-[10px] opacity-70">{fmt(mgrCap)} F/mois</span>
        </TabsTrigger>
      </TabsList>

      <TabsContent value="credit-employes">
        <EmployeeOrdersTab currentUser={currentUser} formatPrice={formatPrice} products={products} />
      </TabsContent>

      <TabsContent value="credit-gerante">
        <ManagerOrdersTab currentUser={currentUser} formatPrice={formatPrice} products={products} />
      </TabsContent>
    </Tabs>
  );
};

export default CreditOrdersGroupedTab;
