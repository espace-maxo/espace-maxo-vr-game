/**
 * BeninRestooTab — Compte partenaire Benin Restoo (factures à crédit, règlements, solde dû).
 * Admin + Responsable des opérations.
 */
import React, { useCallback, useEffect, useState } from "react";
import axios from "axios";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Truck, Wallet, CheckCircle2, Plus, Loader2, Trash2, FileText, RefreshCw, Printer } from "lucide-react";

const API = `${process.env.REACT_APP_BACKEND_URL}/api`;
const fmt = (v) => Math.round(v || 0).toLocaleString("fr-FR");
const METHOD_LABEL = { cash: "Espèces", mobile: "Mobile Money", bank: "Virement / Banque", cheque: "Chèque" };
const monthStart = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`; };
const today = () => new Date().toISOString().slice(0, 10);

const BeninRestooTab = ({ currentUser }) => {
  const [start, setStart] = useState(monthStart());
  const [end, setEnd] = useState(today());
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [form, setForm] = useState({ amount: "", date: today(), method: "mobile", reference: "", notes: "" });
  const [saving, setSaving] = useState(false);
  const isAdmin = currentUser?.role === "admin";
  const actor = { actor_name: currentUser?.full_name || currentUser?.username || "", actor_role: currentUser?.role || "" };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await axios.get(`${API}/partners/benin-restoo/summary`, { params: { start, end } });
      setData(r.data);
    } catch { toast.error("Erreur de chargement du compte Benin Restoo"); }
    finally { setLoading(false); }
  }, [start, end]);
  useEffect(() => { load(); }, [load]);

  const addSettlement = async () => {
    const amount = parseFloat(form.amount);
    if (!amount || amount <= 0) { toast.error("Saisissez un montant valide"); return; }
    const due = data?.balance_due || 0;
    if (amount > due && !window.confirm(`Ce règlement (${fmt(amount)} F) dépasse le solde dû (${fmt(due)} F).\nL'excédent sera enregistré comme avance de Benin Restoo. Continuer ?`)) return;
    setSaving(true);
    try {
      await axios.post(`${API}/partners/benin-restoo/settlements`, { ...form, amount, ...actor });
      toast.success(`Règlement de ${fmt(amount)} F enregistré`);
      setForm({ amount: "", date: today(), method: "mobile", reference: "", notes: "" });
      load();
    } catch (e) { toast.error(e?.response?.data?.detail || "Erreur"); }
    finally { setSaving(false); }
  };

  const removeSettlement = async (id) => {
    if (!window.confirm("Supprimer ce règlement ?")) return;
    try {
      await axios.delete(`${API}/partners/benin-restoo/settlements/${id}`, { params: { actor_role: currentUser?.role } });
      toast.success("Règlement supprimé"); load();
    } catch (e) { toast.error(e?.response?.data?.detail || "Erreur"); }
  };

  const printStatement = () => {
    if (!data) return;
    const p = data.period;
    const w = window.open("", "_blank");
    if (!w) { toast.error("Autorisez les pop-ups"); return; }
    const rows = (p.invoices || []).map((i) => `<tr><td>${(i.created_at || "").slice(0, 10)}</td><td>${i.invoice_number || ""}</td><td>${i.validation_status === "validated" ? "Validée" : "En attente"}</td><td style="text-align:right;font-family:monospace">${fmt(i.total)}</td></tr>`).join("");
    const srows = (p.settlements || []).map((s) => `<tr><td>${s.date}</td><td>${METHOD_LABEL[s.method] || s.method}${s.reference ? " · " + s.reference : ""}</td><td>${s.recorded_by || ""}</td><td style="text-align:right;font-family:monospace">${fmt(s.amount)}</td></tr>`).join("");
    w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Relevé Benin Restoo</title><style>
      @page{size:A4;margin:12mm}body{font-family:Segoe UI,Arial,sans-serif;color:#0f172a;font-size:11px}
      h1{font-size:18px;margin:0}h2{font-size:12px;text-transform:uppercase;letter-spacing:.1em;color:#475569;margin:16px 0 6px;border-left:4px solid #0f766e;padding-left:8px}
      table{width:100%;border-collapse:collapse}td,th{padding:5px 6px;border-bottom:1px solid #e2e8f0;text-align:left;font-size:10.5px}th{background:#f1f5f9;font-size:9px;text-transform:uppercase;color:#475569}
      .kpis{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:12px 0}.kpi{border:1px solid #cbd5e1;border-radius:6px;padding:8px}.kpi .l{font-size:9px;text-transform:uppercase;color:#64748b;font-weight:700}.kpi .v{font-size:16px;font-weight:800;font-family:monospace}
    </style></head><body>
      <h1>ESPACE MAXO — Relevé de compte Benin Restoo</h1>
      <div style="color:#64748b">Période ${start} → ${end} · Édité le ${new Date().toLocaleString("fr-FR")}</div>
      <div class="kpis">
        <div class="kpi"><div class="l">Facturé sur la période</div><div class="v">${fmt(p.invoiced)} F</div></div>
        <div class="kpi"><div class="l">Réglé sur la période</div><div class="v" style="color:#047857">${fmt(p.settled)} F</div></div>
        <div class="kpi"><div class="l">Solde dû total (toutes périodes)</div><div class="v" style="color:#b45309">${fmt(data.balance_due)} F</div></div>
      </div>
      <h2>Factures à crédit (${(p.invoices || []).length})</h2>
      <table><thead><tr><th>Date</th><th>N° facture</th><th>Statut</th><th style="text-align:right">Montant (F)</th></tr></thead><tbody>${rows || '<tr><td colspan="4" style="color:#94a3b8">Aucune</td></tr>'}</tbody></table>
      <h2>Règlements reçus (${(p.settlements || []).length})</h2>
      <table><thead><tr><th>Date</th><th>Mode · Référence</th><th>Enregistré par</th><th style="text-align:right">Montant (F)</th></tr></thead><tbody>${srows || '<tr><td colspan="4" style="color:#94a3b8">Aucun</td></tr>'}</tbody></table>
      <div style="display:flex;justify-content:space-between;margin-top:28px"><div>Pour Espace Maxo<br/><br/><br/>______________</div><div>Pour Benin Restoo<br/><br/><br/>______________</div></div>
    </body></html>`);
    w.document.close(); setTimeout(() => { w.focus(); w.print(); }, 400);
  };

  const p = data?.period || { invoices: [], settlements: [], invoiced: 0, settled: 0 };

  return (
    <div className="space-y-4" data-testid="benin-restoo-tab">
      <div className="flex items-start gap-3 flex-wrap">
        <div className="p-2.5 rounded-xl bg-teal-500/15 border border-teal-500/30"><Truck className="w-6 h-6 text-teal-300" /></div>
        <div className="flex-1 min-w-0">
          <h2 className="text-white text-xl font-black leading-tight">Benin Restoo — compte partenaire</h2>
          <p className="text-slate-400 text-sm">Factures à crédit (le partenaire règle plus tard) et règlements reçus</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <Input type="date" value={start} onChange={(e) => setStart(e.target.value)} className="bg-slate-800 border-slate-700 text-white w-auto h-9" data-testid="br-start" />
          <span className="text-slate-500">→</span>
          <Input type="date" value={end} onChange={(e) => setEnd(e.target.value)} className="bg-slate-800 border-slate-700 text-white w-auto h-9" data-testid="br-end" />
          <Button size="sm" variant="outline" onClick={load} disabled={loading} className="border-slate-600 text-slate-200 h-9">{loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}</Button>
          <Button size="sm" onClick={printStatement} disabled={!data} className="h-9 bg-teal-500 hover:bg-teal-400 text-slate-950 font-black" data-testid="br-print"><Printer className="w-4 h-4 mr-1" /> Relevé PDF</Button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Card className={`bg-slate-900 ${(data?.balance_due || 0) < 0 ? "border-emerald-500/40" : "border-amber-500/40"}`}><CardContent className="p-4">
          <p className={`text-[10px] uppercase tracking-widest font-black ${(data?.balance_due || 0) < 0 ? "text-emerald-300/80" : "text-amber-300/80"}`}>{(data?.balance_due || 0) < 0 ? "Avance versée par Benin Restoo" : "Solde dû par Benin Restoo"}</p>
          <p className={`text-3xl font-black font-mono mt-1 ${(data?.balance_due || 0) < 0 ? "text-emerald-200" : "text-amber-200"}`} data-testid="br-balance">{fmt(Math.abs(data?.balance_due || 0))} F</p>
          <p className="text-xs text-slate-500 mt-1">{data?.invoice_count || 0} facture(s) au total · réglé {fmt(data?.total_settled)} F</p>
        </CardContent></Card>
        <Card className="bg-slate-900 border-teal-500/40"><CardContent className="p-4">
          <p className="text-[10px] uppercase tracking-widest font-black text-teal-300/80">Facturé sur la période</p>
          <p className="text-3xl font-black text-teal-200 font-mono mt-1" data-testid="br-period-invoiced">{fmt(p.invoiced)} F</p>
          <p className="text-xs text-slate-500 mt-1">{p.invoices.length} facture(s) à crédit</p>
        </CardContent></Card>
        <Card className="bg-slate-900 border-emerald-500/40"><CardContent className="p-4">
          <p className="text-[10px] uppercase tracking-widest font-black text-emerald-300/80">Réglé sur la période</p>
          <p className="text-3xl font-black text-emerald-200 font-mono mt-1" data-testid="br-period-settled">{fmt(p.settled)} F</p>
          <p className="text-xs text-slate-500 mt-1">{p.settlements.length} règlement(s)</p>
        </CardContent></Card>
      </div>

      <Card className="bg-slate-900 border-emerald-500/30" data-testid="br-settlement-form">
        <CardContent className="p-4">
          <p className="text-white font-bold mb-3 flex items-center gap-2"><Plus className="w-4 h-4 text-emerald-300" /> Enregistrer un règlement reçu de Benin Restoo</p>
          <div className="grid grid-cols-2 md:grid-cols-6 gap-2">
            <Input type="number" min="0" placeholder="Montant (F)" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} className="bg-slate-800 border-slate-700 text-white font-mono" data-testid="br-amount" />
            <Input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} className="bg-slate-800 border-slate-700 text-white" data-testid="br-date" />
            <select value={form.method} onChange={(e) => setForm({ ...form, method: e.target.value })} className="h-10 rounded-md bg-slate-800 border border-slate-700 text-white px-2 text-sm" data-testid="br-method">
              {Object.entries(METHOD_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            <Input placeholder="Référence (n° transaction)" value={form.reference} onChange={(e) => setForm({ ...form, reference: e.target.value })} className="bg-slate-800 border-slate-700 text-white" data-testid="br-reference" />
            <Input placeholder="Note" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="bg-slate-800 border-slate-700 text-white" />
            <Button onClick={addSettlement} disabled={saving} className="bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black" data-testid="br-save-settlement">
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4 mr-1" />} Enregistrer
            </Button>
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card className="bg-slate-900 border-slate-700" data-testid="br-invoices">
          <CardContent className="p-4">
            <p className="text-teal-200 font-bold text-sm uppercase tracking-wider mb-2 flex items-center gap-2"><FileText className="w-4 h-4" /> Factures à crédit ({p.invoices.length})</p>
            {p.invoices.length === 0 ? <p className="text-slate-500 text-sm py-4 text-center">Aucune facture Benin Restoo sur la période</p> : (
              <div className="space-y-1.5 max-h-[420px] overflow-y-auto pr-1">
                {p.invoices.map((i) => (
                  <div key={i.id} className="flex items-center justify-between rounded-lg bg-slate-800/60 border border-slate-700 px-3 py-2" data-testid={`br-invoice-${i.id}`}>
                    <div>
                      <p className="text-white font-bold text-sm">{i.invoice_number}</p>
                      <p className="text-slate-400 text-xs">{new Date(i.created_at).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}{i.table_number && Number(i.table_number) !== 99 ? ` · Table ${i.table_number}` : ""}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-teal-200 font-black font-mono">{fmt(i.total)} F</p>
                      <Badge className={`text-[10px] ${i.validation_status === "validated" ? "bg-emerald-500/20 text-emerald-200" : "bg-amber-500/20 text-amber-200"}`}>{i.validation_status === "validated" ? "Validée" : "En attente"}</Badge>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
        <Card className="bg-slate-900 border-slate-700" data-testid="br-settlements">
          <CardContent className="p-4">
            <p className="text-emerald-200 font-bold text-sm uppercase tracking-wider mb-2 flex items-center gap-2"><Wallet className="w-4 h-4" /> Règlements reçus ({p.settlements.length})</p>
            {p.settlements.length === 0 ? <p className="text-slate-500 text-sm py-4 text-center">Aucun règlement sur la période</p> : (
              <div className="space-y-1.5 max-h-[420px] overflow-y-auto pr-1">
                {p.settlements.map((s) => (
                  <div key={s.id} className="flex items-center justify-between rounded-lg bg-slate-800/60 border border-slate-700 px-3 py-2" data-testid={`br-settlement-${s.id}`}>
                    <div>
                      <p className="text-white font-bold text-sm">{s.date} · {METHOD_LABEL[s.method] || s.method}</p>
                      <p className="text-slate-400 text-xs">{s.reference ? `Réf. ${s.reference} · ` : ""}par {s.recorded_by}{s.notes ? ` · ${s.notes}` : ""}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <p className="text-emerald-200 font-black font-mono">+{fmt(s.amount)} F</p>
                      {isAdmin && <button type="button" onClick={() => removeSettlement(s.id)} className="text-slate-500 hover:text-rose-300" title="Supprimer" data-testid={`br-delete-${s.id}`}><Trash2 className="w-4 h-4" /></button>}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
};

export default BeninRestooTab;
