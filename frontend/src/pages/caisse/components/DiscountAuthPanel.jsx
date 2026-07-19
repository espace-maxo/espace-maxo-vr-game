/**
 * DiscountAuthPanel — Fév 2026
 *
 * Panneau Admin permettant :
 *   • d'ouvrir une "fenêtre d'autorisation" pour que le Resp. Op. applique
 *     des réductions (durée en minutes OU fenêtre horaire absolue)
 *   • de fixer un plafond (max %, max F CFA)
 *   • de révoquer l'autorisation en cours
 *   • de voir le journal des réductions appliquées
 */
import React, { useState, useEffect, useCallback } from "react";
import axios from "axios";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  ShieldCheck, ShieldOff, Clock, Percent, Coins, Loader2, RefreshCw,
  KeyRound, History, TrendingDown,
} from "lucide-react";

const API = `${process.env.REACT_APP_BACKEND_URL}/api`;

const fmtRemaining = (s) => {
  if (!s || s <= 0) return "—";
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h > 0) return `${h}h ${String(m).padStart(2, "0")}m`;
  return `${m} min`;
};

export default function DiscountAuthPanel({ currentUser }) {
  const [active, setActive] = useState(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [tick, setTick] = useState(Date.now());
  // Form state
  const [mode, setMode] = useState("duration"); // duration | window
  const [durationMin, setDurationMin] = useState(120);
  const [validFrom, setValidFrom] = useState("");
  const [validUntil, setValidUntil] = useState("");
  const [maxPct, setMaxPct] = useState(30);
  const [maxAmt, setMaxAmt] = useState(10000);
  const [notes, setNotes] = useState("");
  // 🆕 Restriction produits
  const [restrictProducts, setRestrictProducts] = useState(false);
  const [allowedProductIds, setAllowedProductIds] = useState([]);
  const [allowedCategoryIds, setAllowedCategoryIds] = useState([]);
  const [availableCategories, setAvailableCategories] = useState([]);
  const [productSearch, setProductSearch] = useState("");
  const [availableProducts, setAvailableProducts] = useState([]);
  // Log
  const [log, setLog] = useState([]);
  const [logTotal, setLogTotal] = useState(0);

  const fetchActive = useCallback(async () => {
    setLoading(true);
    try {
      const r = await axios.get(`${API}/discounts/authorizations/active`);
      setActive(r.data.active ? { ...r.data.authorization, remaining_seconds: r.data.remaining_seconds } : null);
    } catch { /* silent */ }
    finally { setLoading(false); }
  }, []);

  const fetchLog = useCallback(async () => {
    try {
      const today = new Date().toISOString().slice(0, 10);
      const r = await axios.get(`${API}/discounts/log`, { params: { limit: 20, date_from: today } });
      setLog(r.data.log || []);
      setLogTotal(r.data.total_saved || 0);
    } catch { /* silent */ }
  }, []);

  // 🆕 Fetch catalogue produits (pour restriction éventuelle)
  const fetchProducts = useCallback(async () => {
    try {
      const r = await axios.get(`${API}/caisse/products`);
      const list = Array.isArray(r.data) ? r.data : (r.data.products || []);
      setAvailableProducts(list);
      // Déduit les catégories depuis les produits (name unique par category_id)
      const catMap = {};
      for (const p of list) {
        const cid = p.category_id || p.category;
        if (cid && !catMap[cid]) {
          catMap[cid] = { id: cid, name: p.category_name || p.category_label || cid };
        }
      }
      setAvailableCategories(Object.values(catMap).sort((a, b) => (a.name || "").localeCompare(b.name || "")));
    } catch { /* silent */ }
  }, []);

  useEffect(() => {
    fetchActive();
    fetchLog();
    fetchProducts();
  }, [fetchActive, fetchLog, fetchProducts]);

  // Tick clock for remaining display
  useEffect(() => {
    const t = setInterval(() => setTick(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const remainingSeconds = active
    ? Math.max(0, Math.floor((new Date(active.valid_until).getTime() - tick) / 1000))
    : 0;

  const grant = async () => {
    setBusy(true);
    try {
      const body = {
        granted_by: currentUser?.full_name || currentUser?.username || "Admin",
        granted_by_role: "admin",
        max_percent: parseFloat(maxPct) || null,
        max_amount: parseFloat(maxAmt) || null,
        notes,
        allowed_product_ids: restrictProducts ? allowedProductIds : [],
        allowed_category_ids: restrictProducts ? allowedCategoryIds : [],
      };
      if (mode === "duration") {
        body.duration_minutes = parseInt(durationMin) || 60;
      } else {
        if (!validFrom || !validUntil) {
          toast.error("Renseignez les 2 dates");
          setBusy(false);
          return;
        }
        body.valid_from = new Date(validFrom).toISOString();
        body.valid_until = new Date(validUntil).toISOString();
      }
      await axios.post(`${API}/discounts/authorizations`, body);
      toast.success("Autorisation ouverte");
      setNotes("");
      setRestrictProducts(false);
      setAllowedProductIds([]);
      setAllowedCategoryIds([]);
      setProductSearch("");
      fetchActive();
    } catch (e) {
      toast.error(e?.response?.data?.detail || "Erreur");
    } finally { setBusy(false); }
  };

  const revoke = async () => {
    if (!active) return;
    if (!window.confirm("Révoquer l'autorisation en cours ?")) return;
    setBusy(true);
    try {
      await axios.post(`${API}/discounts/authorizations/${active.id}/revoke`, {
        revoked_by: currentUser?.full_name || "Admin",
        reason: "Révocation manuelle",
      });
      toast.success("Autorisation révoquée");
      fetchActive();
    } catch (e) {
      toast.error(e?.response?.data?.detail || "Erreur");
    } finally { setBusy(false); }
  };

  return (
    <div className="space-y-4" data-testid="discount-auth-panel">
      {/* Statut actuel */}
      <Card className={`border-2 ${active
        ? "bg-gradient-to-br from-emerald-950/50 via-emerald-900/20 to-slate-900/80 border-emerald-500/50"
        : "bg-slate-900/70 border-slate-700"}`}>
        <CardContent className="p-4">
          <div className="flex items-start gap-3 flex-wrap">
            <div className={`w-12 h-12 rounded-xl flex items-center justify-center flex-shrink-0 ${
              active ? "bg-emerald-500/25 border border-emerald-500/50" : "bg-slate-800 border border-slate-700"
            }`}>
              {active ? <ShieldCheck className="w-6 h-6 text-emerald-300" /> : <ShieldOff className="w-6 h-6 text-slate-500" />}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-[10px] uppercase tracking-widest font-bold text-slate-400">Autorisation Remises</p>
              <h3 className={`font-black text-lg leading-tight ${active ? "text-emerald-200" : "text-slate-300"}`}>
                {active ? "OUVERTE" : "FERMÉE"}
              </h3>
              {active && (
                <div className="mt-1 space-y-0.5 text-[11px]">
                  <p className="text-slate-300">
                    Expire dans <span className="font-mono font-black text-emerald-300 text-sm">{fmtRemaining(remainingSeconds)}</span>
                    <span className="text-slate-500 ml-2">
                      (jusqu&apos;au {new Date(active.valid_until).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })})
                    </span>
                  </p>
                  <div className="flex items-center gap-2 flex-wrap mt-1">
                    {active.max_percent !== null && (
                      <Badge className="bg-cyan-500/20 text-cyan-200 border border-cyan-500/40 text-[10px]">
                        <Percent className="w-2.5 h-2.5 mr-0.5" /> Max {active.max_percent}%
                      </Badge>
                    )}
                    {active.max_amount !== null && (
                      <Badge className="bg-amber-500/20 text-amber-200 border border-amber-500/40 text-[10px]">
                        <Coins className="w-2.5 h-2.5 mr-0.5" /> Max {Number(active.max_amount).toLocaleString("fr-FR")} F
                      </Badge>
                    )}
                    {active.allowed_product_ids && active.allowed_product_ids.length > 0 && (
                      <Badge className="bg-violet-500/20 text-violet-200 border border-violet-500/40 text-[10px] font-bold" title={active.allowed_product_ids.map(id => availableProducts.find(p => p.id === id)?.name).filter(Boolean).join(", ")}>
                        🎯 {active.allowed_product_ids.length} article{active.allowed_product_ids.length > 1 ? "s" : ""} éligible{active.allowed_product_ids.length > 1 ? "s" : ""}
                      </Badge>
                    )}
                    {active.allowed_category_ids && active.allowed_category_ids.length > 0 && (
                      <Badge className="bg-cyan-500/20 text-cyan-200 border border-cyan-500/40 text-[10px] font-bold" title={active.allowed_category_ids.map(id => availableCategories.find(c => c.id === id)?.name).filter(Boolean).join(", ")}>
                        📁 {active.allowed_category_ids.length} catégorie{active.allowed_category_ids.length > 1 ? "s" : ""}
                      </Badge>
                    )}
                    <span className="text-slate-500 text-[10px]">par <b className="text-slate-400">{active.granted_by}</b></span>
                  </div>
                  {active.notes && <p className="text-slate-400 italic mt-1">« {active.notes} »</p>}
                </div>
              )}
              {!active && (
                <p className="text-slate-500 text-xs mt-1">
                  Ouvrez une fenêtre ci-dessous pour autoriser le Resp. Op. à appliquer des réductions.
                </p>
              )}
            </div>
            {active && (
              <Button
                onClick={revoke}
                disabled={busy}
                variant="outline"
                className="border-rose-500/40 text-rose-300 hover:bg-rose-500/10"
                data-testid="discount-auth-revoke"
              >
                <ShieldOff className="w-4 h-4 mr-1" /> Révoquer
              </Button>
            )}
            <Button
              onClick={() => { fetchActive(); fetchLog(); }}
              variant="ghost"
              size="sm"
              className="text-slate-400 hover:text-white"
              data-testid="discount-auth-refresh"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Formulaire d'octroi */}
      {!active && (
        <Card className="bg-slate-900/60 border-slate-700">
          <CardHeader>
            <CardTitle className="text-white text-base flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-amber-400" /> Ouvrir une fenêtre d&apos;autorisation
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* Mode choice */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setMode("duration")}
                className={`p-3 rounded-xl border-2 text-left transition-all ${
                  mode === "duration"
                    ? "bg-emerald-500/15 border-emerald-500/60 text-white"
                    : "bg-slate-900/50 border-slate-700 text-slate-400 hover:border-slate-600"
                }`}
                data-testid="discount-auth-mode-duration"
              >
                <div className="flex items-center gap-2 mb-1">
                  <Clock className="w-4 h-4" />
                  <span className="font-bold text-sm">Durée</span>
                </div>
                <p className="text-[11px] text-slate-500">Dès maintenant pour X minutes</p>
              </button>
              <button
                type="button"
                onClick={() => setMode("window")}
                className={`p-3 rounded-xl border-2 text-left transition-all ${
                  mode === "window"
                    ? "bg-emerald-500/15 border-emerald-500/60 text-white"
                    : "bg-slate-900/50 border-slate-700 text-slate-400 hover:border-slate-600"
                }`}
                data-testid="discount-auth-mode-window"
              >
                <div className="flex items-center gap-2 mb-1">
                  <Clock className="w-4 h-4" />
                  <span className="font-bold text-sm">Fenêtre horaire</span>
                </div>
                <p className="text-[11px] text-slate-500">Date/heure début → fin</p>
              </button>
            </div>

            {mode === "duration" ? (
              <div>
                <Label className="text-slate-400 text-xs uppercase tracking-wider">Durée (minutes)</Label>
                <div className="flex gap-2 mt-1 flex-wrap">
                  {[30, 60, 120, 180, 240, 480].map(m => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setDurationMin(m)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold ${
                        durationMin === m ? "bg-emerald-500/30 text-emerald-100 border border-emerald-500/50" : "bg-slate-800 text-slate-400 border border-slate-700 hover:border-slate-600"
                      }`}
                    >
                      {m < 60 ? `${m}m` : `${Math.floor(m/60)}h${m%60 ? ` ${m%60}m` : ""}`}
                    </button>
                  ))}
                  <Input
                    type="number"
                    value={durationMin}
                    onChange={e => setDurationMin(e.target.value)}
                    className="bg-slate-900 border-slate-700 text-white h-8 w-24 text-center font-mono"
                    min={1}
                    data-testid="discount-auth-duration-input"
                  />
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <Label className="text-slate-400 text-xs uppercase tracking-wider">Début</Label>
                  <Input
                    type="datetime-local"
                    value={validFrom}
                    onChange={e => setValidFrom(e.target.value)}
                    className="bg-slate-900 border-slate-700 text-white h-9 mt-1"
                    data-testid="discount-auth-from"
                  />
                </div>
                <div>
                  <Label className="text-slate-400 text-xs uppercase tracking-wider">Fin</Label>
                  <Input
                    type="datetime-local"
                    value={validUntil}
                    onChange={e => setValidUntil(e.target.value)}
                    className="bg-slate-900 border-slate-700 text-white h-9 mt-1"
                    data-testid="discount-auth-until"
                  />
                </div>
              </div>
            )}

            {/* Plafonds */}
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label className="text-slate-400 text-xs uppercase tracking-wider">Taux max (%)</Label>
                <Input
                  type="number"
                  value={maxPct}
                  onChange={e => setMaxPct(e.target.value)}
                  min={0} max={100}
                  className="bg-slate-900 border-slate-700 text-white h-9 mt-1 font-mono"
                  data-testid="discount-auth-max-percent"
                />
              </div>
              <div>
                <Label className="text-slate-400 text-xs uppercase tracking-wider">Forfait max (F)</Label>
                <Input
                  type="number"
                  value={maxAmt}
                  onChange={e => setMaxAmt(e.target.value)}
                  min={0}
                  className="bg-slate-900 border-slate-700 text-white h-9 mt-1 font-mono"
                  data-testid="discount-auth-max-amount"
                />
              </div>
            </div>

            <div>
              <Label className="text-slate-400 text-xs uppercase tracking-wider">Notes (optionnel)</Label>
              <Input
                value={notes}
                onChange={e => setNotes(e.target.value)}
                placeholder="Ex : Happy hour vendredi soir"
                className="bg-slate-900 border-slate-700 text-white h-9 mt-1"
                data-testid="discount-auth-notes"
              />
            </div>

            {/* 🆕 Restriction produits */}
            <div className="border border-slate-700 rounded-xl p-3 bg-slate-950/50">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={restrictProducts}
                  onChange={e => { setRestrictProducts(e.target.checked); if (!e.target.checked) setAllowedProductIds([]); }}
                  className="w-4 h-4 accent-emerald-500 cursor-pointer"
                  data-testid="discount-auth-restrict-toggle"
                />
                <span className="text-sm font-bold text-white">Restreindre à certains articles uniquement</span>
              </label>
              <p className="text-[11px] text-slate-500 mt-1 ml-6">
                Si activé, seuls les produits sélectionnés pourront recevoir une remise du Resp. Op. (les remises sur facture entière sont désactivées).
              </p>

              {restrictProducts && (
                <div className="mt-3 space-y-3" data-testid="discount-auth-products-selector">
                  {/* 🆕 Sélecteur de catégories (rapide) */}
                  {availableCategories.length > 0 && (
                    <div>
                      <p className="text-[10px] uppercase tracking-widest text-slate-400 font-bold mb-1.5">Catégories entières (rapide)</p>
                      <div className="flex flex-wrap gap-1.5">
                        {availableCategories.map(c => {
                          const selected = allowedCategoryIds.includes(c.id);
                          return (
                            <button
                              key={c.id}
                              type="button"
                              onClick={() => setAllowedCategoryIds(a => selected ? a.filter(x => x !== c.id) : [...a, c.id])}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors ${
                                selected
                                  ? "bg-cyan-500/25 text-cyan-100 border-cyan-500/60"
                                  : "bg-slate-900/50 text-slate-400 border-slate-700 hover:border-slate-600"
                              }`}
                              data-testid={`discount-auth-cat-toggle-${c.id}`}
                            >
                              {selected ? "✓ " : ""}{c.name}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div>
                    <p className="text-[10px] uppercase tracking-widest text-slate-400 font-bold mb-1.5">Articles précis (en plus des catégories)</p>
                    {/* Search bar */}
                    <div className="relative">
                      <Input
                        value={productSearch}
                        onChange={e => setProductSearch(e.target.value)}
                        placeholder="🔍 Rechercher un article…"
                        className="bg-slate-900 border-slate-700 text-white h-9"
                        data-testid="discount-auth-product-search"
                      />
                    </div>
                  </div>

                  {/* Selected chips */}
                  {allowedProductIds.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 p-2 bg-emerald-500/5 border border-emerald-500/30 rounded-lg">
                      <span className="text-[10px] uppercase tracking-widest text-emerald-300 font-bold w-full mb-1">
                        Articles éligibles ({allowedProductIds.length})
                      </span>
                      {allowedProductIds.map(id => {
                        const p = availableProducts.find(x => x.id === id);
                        return (
                          <button
                            key={id}
                            type="button"
                            onClick={() => setAllowedProductIds(a => a.filter(x => x !== id))}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-200 border border-emerald-500/40 text-[11px] hover:bg-rose-500/20 hover:text-rose-200 hover:border-rose-500/40 transition-colors"
                            title="Retirer"
                          >
                            {p?.name || id.slice(0, 6)}
                            <span className="opacity-70">×</span>
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        onClick={() => setAllowedProductIds([])}
                        className="text-[10px] text-slate-500 hover:text-rose-300 underline ml-auto"
                      >
                        Tout retirer
                      </button>
                    </div>
                  )}

                  {/* List of products (filtered) */}
                  <div className="max-h-56 overflow-y-auto border border-slate-800 rounded-lg divide-y divide-slate-800/70">
                    {(() => {
                      const q = productSearch.toLowerCase().trim();
                      const filtered = availableProducts
                        .filter(p => !q || (p.name || "").toLowerCase().includes(q) || (p.code || "").toLowerCase().includes(q));
                      if (filtered.length === 0) {
                        return <p className="p-3 text-center text-slate-500 text-xs">Aucun article trouvé</p>;
                      }
                      return filtered.slice(0, 80).map(p => {
                        const selected = allowedProductIds.includes(p.id);
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => setAllowedProductIds(a => selected ? a.filter(x => x !== p.id) : [...a, p.id])}
                            className={`w-full flex items-center gap-2 px-3 py-1.5 text-left transition-colors text-xs ${
                              selected ? "bg-emerald-500/10 text-emerald-100" : "bg-slate-900/40 text-slate-300 hover:bg-slate-800/60"
                            }`}
                            data-testid={`discount-auth-product-toggle-${p.id}`}
                          >
                            <input
                              type="checkbox"
                              checked={selected}
                              readOnly
                              className="w-4 h-4 accent-emerald-500 pointer-events-none"
                            />
                            <span className="flex-1 truncate">{p.name}</span>
                            {p.price !== undefined && (
                              <span className="text-slate-500 font-mono text-[10px]">{Number(p.price).toLocaleString("fr-FR")} F</span>
                            )}
                          </button>
                        );
                      });
                    })()}
                  </div>
                  {restrictProducts && allowedProductIds.length === 0 && allowedCategoryIds.length === 0 && (
                    <p className="text-[11px] text-amber-400 italic">⚠ Aucune catégorie ni article sélectionné — le Resp. Op. ne pourra rien remiser.</p>
                  )}
                </div>
              )}
            </div>

            <Button
              onClick={grant}
              disabled={busy}
              className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
              data-testid="discount-auth-grant"
            >
              {busy ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <ShieldCheck className="w-4 h-4 mr-2" />}
              Ouvrir l&apos;autorisation
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Journal des réductions du jour */}
      <Card className="bg-slate-900/60 border-slate-700">
        <CardHeader>
          <CardTitle className="text-white text-base flex items-center justify-between">
            <span className="flex items-center gap-2">
              <History className="w-4 h-4 text-cyan-400" /> Réductions du jour
            </span>
            <Badge className="bg-rose-500/20 text-rose-200 border border-rose-500/40 font-mono">
              <TrendingDown className="w-3 h-3 mr-1" />
              -{Number(logTotal).toLocaleString("fr-FR")} F
            </Badge>
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {log.length === 0 ? (
            <p className="p-6 text-center text-slate-500 text-sm">Aucune réduction appliquée aujourd&apos;hui.</p>
          ) : (
            <div className="rounded-xl border border-slate-800 bg-slate-900/60 overflow-hidden mx-3 mb-3">
              <div className="overflow-x-auto max-h-96 overflow-y-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-950/70 border-b border-slate-800 sticky top-0 z-10">
                    <tr className="text-left text-slate-400">
                      <th className="py-2.5 px-3 font-semibold uppercase text-[10px] tracking-widest">Heure</th>
                      <th className="py-2.5 px-3 font-semibold uppercase text-[10px] tracking-widest">Qui</th>
                      <th className="py-2.5 px-3 font-semibold uppercase text-[10px] tracking-widest">Sur</th>
                      <th className="py-2.5 px-3 font-semibold uppercase text-[10px] tracking-widest text-right">Remise</th>
                      <th className="py-2.5 px-3 font-semibold uppercase text-[10px] tracking-widest text-right">Économie</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80">
                    {log.map((l, idx) => (
                      <tr
                        key={l.id}
                        className={`border-l-2 border-l-rose-500 hover:bg-rose-500/5 ${idx % 2 === 1 ? "bg-slate-900/40" : "bg-slate-900/20"}`}
                        data-testid={`discount-log-row-${l.id}`}
                      >
                        <td className="py-2 px-3 text-slate-400 font-mono text-[11px] whitespace-nowrap">
                          {new Date(l.applied_at).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}
                        </td>
                        <td className="py-2 px-3 text-white whitespace-nowrap">
                          <span className="font-medium">{l.applied_by}</span>
                          <Badge className={`ml-1.5 text-[9px] ${l.applied_by_role === "admin" ? "bg-violet-500/20 text-violet-200 border border-violet-500/40" : "bg-cyan-500/20 text-cyan-200 border border-cyan-500/40"}`}>
                            {l.applied_by_role}
                          </Badge>
                        </td>
                        <td className="py-2 px-3 text-slate-300 truncate max-w-[200px]">
                          {l.scope === "order" ? (
                            <Badge className="bg-amber-500/15 text-amber-200 border border-amber-500/40 text-[10px]">Facture entière</Badge>
                          ) : (
                            <span title={l.product_name}>{l.product_name || "—"}</span>
                          )}
                        </td>
                        <td className="py-2 px-3 text-right font-mono font-bold text-rose-300 whitespace-nowrap">
                          {l.discount_type === "percent" ? `-${l.discount_value}%` : `-${Number(l.discount_value).toLocaleString("fr-FR")} F`}
                        </td>
                        <td className="py-2 px-3 text-right font-mono text-slate-400 whitespace-nowrap">
                          -{Number(l.amount_saved).toLocaleString("fr-FR")} F
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
