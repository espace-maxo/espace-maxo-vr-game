import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Users, UserCog, ShieldAlert, AlertTriangle, RefreshCw } from "lucide-react";
import { toast } from "sonner";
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
  const isAdmin = currentUser?.role === 'admin';
  const [empCap, setEmpCap] = useState(10000);
  const [mgrCap, setMgrCap] = useState(15000);
  const [showRetroModal, setShowRetroModal] = useState(false);
  const [retroLoading, setRetroLoading] = useState(false);
  const [retroPreview, setRetroPreview] = useState(null); // preview response
  const [refreshKey, setRefreshKey] = useState(0);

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
      } catch { /* silent fallback */ }
    })();
    return () => { cancelled = true; };
  }, []);

  const fmt = typeof formatPrice === "function" ? formatPrice : (v) => Number(v || 0).toLocaleString("fr-FR");

  const openRetroPreview = async () => {
    setRetroLoading(true);
    setRetroPreview(null);
    setShowRetroModal(true);
    try {
      const r = await axios.post(`${API}/admin/personnel-orders/retro-cancel-over-cap?apply=false&scope=both`);
      setRetroPreview(r.data);
    } catch (e) {
      toast.error(e?.response?.data?.detail || "Erreur d'aperçu");
      setShowRetroModal(false);
    } finally { setRetroLoading(false); }
  };

  const confirmRetroApply = async () => {
    if (!retroPreview || retroPreview.total_affected === 0) return;
    setRetroLoading(true);
    try {
      const r = await axios.post(`${API}/admin/personnel-orders/retro-cancel-over-cap?apply=true&scope=both`);
      toast.success(`Rétro-correction appliquée : ${r.data.total_affected} bon(s) marqué(s) NON AUTORISÉ (total dû ${fmt(r.data.total_owed)} F)`);
      setShowRetroModal(false);
      setRetroPreview(null);
      // Force refresh des sous-onglets en changeant la clé
      setRefreshKey((k) => k + 1);
    } catch (e) {
      toast.error(e?.response?.data?.detail || "Erreur d'application");
    } finally { setRetroLoading(false); }
  };

  return (
    <div className="space-y-4">
      {/* 🆕 Barre d'actions admin — Rétro-correction plafond */}
      {isAdmin && (
        <div className="flex flex-wrap items-center gap-2 justify-between px-3 py-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30">
          <div className="flex items-start gap-2 min-w-0 flex-1">
            <ShieldAlert className="w-4 h-4 text-amber-300 flex-shrink-0 mt-0.5" />
            <p className="text-amber-100 text-[12px] leading-snug">
              <span className="font-bold">Rétro-correction admin</span> : marque comme <span className="font-bold text-amber-200">NON AUTORISÉ</span> tous les bons en attente ou autorisés qui dépassent le plafond mensuel actuel, par employé et par mois.
            </p>
          </div>
          <Button
            onClick={openRetroPreview}
            className="bg-amber-600 hover:bg-amber-700 text-white h-9 text-[12.5px] font-semibold flex-shrink-0"
            data-testid="retro-cancel-btn"
          >
            <RefreshCw className="w-3.5 h-3.5 mr-1.5" strokeWidth={2.4} /> Rétro-corriger le plafond
          </Button>
        </div>
      )}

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
          <EmployeeOrdersTab key={`emp-${refreshKey}`} currentUser={currentUser} formatPrice={formatPrice} products={products} />
        </TabsContent>

        <TabsContent value="credit-gerante">
          <ManagerOrdersTab key={`mgr-${refreshKey}`} currentUser={currentUser} formatPrice={formatPrice} products={products} />
        </TabsContent>
      </Tabs>

      {/* Modal aperçu rétro-correction */}
      <Dialog open={showRetroModal} onOpenChange={setShowRetroModal}>
        <DialogContent
          className="bg-slate-900 border-amber-500/60 text-white rounded-2xl max-h-[92vh] overflow-y-auto p-4 sm:p-6"
          style={{ width: "min(calc(100vw - 1.5rem), 42rem)" }}
          data-testid="retro-cancel-modal"
        >
          <DialogHeader>
            <DialogTitle className="text-amber-300 flex items-center gap-2 text-lg">
              <AlertTriangle className="w-5 h-5" /> Rétro-correction du plafond
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-3 mt-2">
            {retroLoading && !retroPreview ? (
              <p className="text-slate-400 text-sm text-center py-8">Analyse en cours…</p>
            ) : retroPreview ? (
              <>
                <div className="grid grid-cols-3 gap-2">
                  <div className="rounded-lg bg-slate-800 p-2.5 text-center">
                    <p className="text-slate-400 text-[10.5px] uppercase">Bons Employés</p>
                    <p className="text-pink-300 text-xl font-black">{retroPreview.employee?.affected?.length || 0}</p>
                    <p className="text-slate-500 text-[10px]">Plafond {fmt(retroPreview.employee?.cap || 0)} F</p>
                  </div>
                  <div className="rounded-lg bg-slate-800 p-2.5 text-center">
                    <p className="text-slate-400 text-[10.5px] uppercase">Bons Resp. Op.</p>
                    <p className="text-violet-300 text-xl font-black">{retroPreview.manager?.affected?.length || 0}</p>
                    <p className="text-slate-500 text-[10px]">Plafond {fmt(retroPreview.manager?.cap || 0)} F</p>
                  </div>
                  <div className="rounded-lg bg-red-500/15 border border-red-500/40 p-2.5 text-center">
                    <p className="text-red-200 text-[10.5px] uppercase font-bold">Total dû</p>
                    <p className="text-red-100 text-xl font-black tabular-nums">{fmt(retroPreview.total_owed || 0)} F</p>
                    <p className="text-red-300 text-[10px]">{retroPreview.total_affected} bon(s)</p>
                  </div>
                </div>

                {retroPreview.total_affected === 0 ? (
                  <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/40 p-3 text-center">
                    <p className="text-emerald-200 font-semibold text-sm">✅ Aucun bon ne dépasse le plafond actuel.</p>
                    <p className="text-emerald-300/80 text-[11px] mt-0.5">Rien à rétro-corriger.</p>
                  </div>
                ) : (
                  <>
                    <p className="text-slate-300 text-[12.5px]">
                      Ces bons seront marqués <span className="font-bold text-red-300">NON AUTORISÉ</span> avec le motif détaillé (dépassement plafond). Les employés devront rembourser <span className="font-bold text-red-200">le total complet des plats sans remise</span>.
                    </p>
                    <div className="max-h-[280px] overflow-y-auto space-y-1.5" data-testid="retro-affected-list">
                      {[...(retroPreview.manager?.affected || []).map(a => ({ ...a, kind: "Resp. Op." })),
                        ...(retroPreview.employee?.affected || []).map(a => ({ ...a, kind: "Employé" }))]
                        .sort((a, b) => (b.created_at || "").localeCompare(a.created_at || ""))
                        .map((a) => (
                        <div key={a.id} className="flex items-center gap-2 p-2 rounded-md bg-red-950/30 border border-red-500/30 text-[11.5px]">
                          <div className="flex-1 min-w-0">
                            <p className="text-red-100 font-semibold truncate">
                              <span className="text-red-300 text-[10px] uppercase mr-1.5">{a.kind}</span>
                              {a.employee_name} · {a.month_period}
                            </p>
                            <p className="text-slate-400 text-[10.5px]">
                              {(a.created_at || "").slice(0, 10)} · avant : <span className="text-slate-300">{a.previous_status}</span>
                            </p>
                          </div>
                          <div className="text-right flex-shrink-0">
                            <p className="text-red-200 font-black tabular-nums">{fmt(a.subtotal)} F</p>
                            <p className="text-slate-500 text-[9.5px]">montant dû</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </>
            ) : null}
          </div>

          <DialogFooter className="mt-3 gap-2">
            <Button
              variant="outline"
              onClick={() => setShowRetroModal(false)}
              className="border-slate-600 text-slate-300 hover:bg-slate-700"
              data-testid="retro-cancel-close"
            >
              Fermer
            </Button>
            {retroPreview && retroPreview.total_affected > 0 && (
              <Button
                onClick={confirmRetroApply}
                disabled={retroLoading}
                className="bg-red-600 hover:bg-red-700 text-white font-bold"
                data-testid="retro-cancel-confirm"
              >
                <AlertTriangle className="w-4 h-4 mr-1.5" />
                Confirmer — Marquer {retroPreview.total_affected} bon(s) NON AUTORISÉ
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default CreditOrdersGroupedTab;
