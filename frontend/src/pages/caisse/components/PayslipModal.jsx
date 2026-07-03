/**
 * PayslipModal — Modale d'édition de la fiche de paie mensuelle d'un employé.
 *
 * Fonctionnalités :
 *  - Chargement / calcul automatique via GET /salaries/{id}/payslip/{year}/{month}
 *  - Édition : jours d'absence, congés pris, primes, retenues manuelles, avance versée
 *  - Bons à crédit récupérés en LECTURE SEULE depuis /employee-orders (source de vérité)
 *  - Sauvegarde POST /salaries/{id}/payslip/{year}/{month}
 *  - Impression PDF (window.print sur une vue mise en page A4)
 */
import React, { useEffect, useState, useRef } from "react";
import axios from "axios";
import { toast } from "sonner";
import { X, Save, Printer, Plus, Trash2, Loader2, ChevronLeft, ChevronRight, FileText, Lock, Unlock, AlertTriangle } from "lucide-react";

const API = `${process.env.REACT_APP_BACKEND_URL}/api`;
const fmt = (v) => (Math.round(v || 0)).toLocaleString('fr-FR');
const MONTHS = ["Janvier","Février","Mars","Avril","Mai","Juin","Juillet","Août","Septembre","Octobre","Novembre","Décembre"];

export default function PayslipModal({ open, onClose, salaryId, initialYear, initialMonth, currentUser }) {
  const now = new Date();
  const [year, setYear] = useState(initialYear || now.getFullYear());
  const [month, setMonth] = useState(initialMonth || (now.getMonth() + 1));
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  // Form fields (mirror of overrides)
  const [daysAbsent, setDaysAbsent] = useState(0);
  const [leaveTaken, setLeaveTaken] = useState(0);
  const [advance, setAdvance] = useState(0);
  const [bonuses, setBonuses] = useState([]);
  const [deductions, setDeductions] = useState([]);
  const [manualCredits, setManualCredits] = useState([]);
  const [availableSystemBons, setAvailableSystemBons] = useState([]);
  const [notes, setNotes] = useState("");
  const [periodStart, setPeriodStart] = useState("");   // ISO YYYY-MM-DD
  const [periodEnd, setPeriodEnd] = useState("");       // ISO YYYY-MM-DD
  // Ref pour préserver la saisie utilisateur pendant l'auto-navigation
  const pendingDatesRef = useRef(null);

  // Handlers : quand l'utilisateur choisit une date HORS du mois affiché,
  // on bascule automatiquement la fiche sur ce mois-là (auto-navigation)
  // en préservant les 2 dates saisies via le ref.
  const handlePeriodStartChange = (val) => {
    setPeriodStart(val);
    if (val) {
      const [y, m] = val.split("-").map((x) => parseInt(x, 10));
      if (y && m && (y !== year || m !== month)) {
        pendingDatesRef.current = { start: val, end: periodEnd };
        setYear(y); setMonth(m);
      }
    }
  };
  const handlePeriodEndChange = (val) => {
    setPeriodEnd(val);
    if (val && !periodStart) {
      const [y, m] = val.split("-").map((x) => parseInt(x, 10));
      if (y && m && (y !== year || m !== month)) {
        pendingDatesRef.current = { start: periodStart, end: val };
        setYear(y); setMonth(m);
      }
    }
  };

  const load = async () => {
    if (!salaryId) return;
    setLoading(true);
    try {
      const r = await axios.get(`${API}/salaries/${salaryId}/payslip/${year}/${month}`);
      const d = r.data;
      setData(d);
      setDaysAbsent(d.days_absent || 0);
      setLeaveTaken(d.leave_days_taken || 0);
      setAdvance(d.advance_paid || 0);
      setBonuses(d.bonuses || []);
      setDeductions(d.deductions || []);
      setManualCredits(d.manual_credits || []);
      setNotes(d.notes || "");
      // Charge les bons système disponibles pour ce mois (excluant ceux déjà auto-liés)
      try {
        const ordersRes = await axios.get(`${API}/employee-orders`, {
          params: { employee_id: salaryId, month: `${year}-${String(month).padStart(2, '0')}` },
        });
        const linkedIds = new Set((d.credit_orders || []).map(c => c.id));
        setAvailableSystemBons((ordersRes.data?.orders || []).filter(o => !linkedIds.has(o.id) && o.status !== 'rejected'));
      } catch (e) {
        setAvailableSystemBons([]);
      }
      // Si l'utilisateur venait de saisir des dates hors mois (auto-nav),
      // on restaure ses valeurs — sinon on prend celles de la fiche.
      if (pendingDatesRef.current) {
        setPeriodStart(pendingDatesRef.current.start || "");
        setPeriodEnd(pendingDatesRef.current.end || "");
        pendingDatesRef.current = null;
      } else {
        setPeriodStart(d.period_start_date || "");
        setPeriodEnd(d.period_end_date || "");
      }
    } catch (e) {
      toast.error("Erreur : " + (e?.response?.data?.detail || e.message));
    } finally { setLoading(false); }
  };

  useEffect(() => { if (open) load(); }, [open, salaryId, year, month]);

  // Calcul temps réel — Formule : Net = jours ouvrés (hors dimanches) × (salaire mensuel / 26)
  const workDays = data?.work_days_per_month || 26;
  const dailyRate = data?.daily_rate || 0;
  // Si dates fournies → jours effectifs = jours calendaires HORS DIMANCHES entre start/end (clampé au mois)
  const daysInMonth = new Date(year, month, 0).getDate();
  const monthStart = `${year}-${String(month).padStart(2, '0')}-01`;
  const monthEnd = `${year}-${String(month).padStart(2, '0')}-${String(daysInMonth).padStart(2, '0')}`;
  let daysInPeriod = workDays;
  let calendarDaysWorked = daysInMonth;
  if (periodStart || periodEnd) {
    const psStr = periodStart || monthStart;
    const peStr = periodEnd || monthEnd;
    const ps = new Date(psStr);
    const pe = new Date(peStr);
    const ms = new Date(monthStart);
    const me = new Date(monthEnd);
    const psC = ps < ms ? ms : ps;
    const peC = pe > me ? me : pe;
    if (!isNaN(psC) && !isNaN(peC) && peC >= psC) {
      calendarDaysWorked = Math.round((peC - psC) / 86400000) + 1;
      // Compte les jours ouvrés hors dimanches
      let working = 0;
      for (let i = 0; i < calendarDaysWorked; i++) {
        const d = new Date(psC.getTime() + i * 86400000);
        if (d.getDay() !== 0) working += 1; // getDay() 0 = dimanche
      }
      daysInPeriod = working;
    } else {
      calendarDaysWorked = 0;
      daysInPeriod = 0;
    }
  }
  const daysPaid = Math.max(0, Math.round((daysInPeriod - daysAbsent) * 100) / 100);
  const gross = Math.round(dailyRate * daysPaid);
  const bonusTot = bonuses.reduce((s, b) => s + (parseFloat(b.amount) || 0), 0);
  const deductTot = deductions.reduce((s, d) => s + (parseFloat(d.amount) || 0), 0);
  const creditTot = data?.credit_orders_total || 0;
  const manualCredTot = manualCredits.reduce((s, c) => s + (parseFloat(c.amount) || 0), 0);
  const net = Math.round(gross + bonusTot - deductTot - creditTot - manualCredTot - (parseFloat(advance) || 0));

  const save = async () => {
    setSaving(true);
    try {
      const r = await axios.post(`${API}/salaries/${salaryId}/payslip/${year}/${month}`, {
        days_absent: daysAbsent,
        leave_days_taken: leaveTaken,
        bonuses,
        deductions,
        advance_paid: parseFloat(advance) || 0,
        notes,
        period_start_date: periodStart || null,
        period_end_date: periodEnd || null,
        manual_credits: manualCredits,
      });
      setData(r.data);
      toast.success("Fiche de paie enregistrée");
    } catch (e) {
      toast.error("Erreur : " + (e?.response?.data?.detail || e.message));
    } finally { setSaving(false); }
  };

  const promoteManualCredit = async (index) => {
    if (!window.confirm("Convertir ce bon manuel en bon officiel du système (Opérations → Bons à crédit) ?")) return;
    try {
      const r = await axios.post(`${API}/salaries/${salaryId}/payslip/${year}/${month}/promote-manual/${index}`);
      if (r.data?.payslip) {
        setData(r.data.payslip);
        setManualCredits(r.data.payslip.manual_credits || []);
      }
      toast.success("Bon promu en bon officiel du système");
    } catch (e) {
      toast.error("Erreur : " + (e?.response?.data?.detail || e.message));
    }
  };

  const attachSystemBon = async (bonId) => {
    const bon = availableSystemBons.find(b => b.id === bonId);
    if (!bon) return;
    // Ajoute une entrée manual_credits liée à l'employee_order (label + amount + date + employee_order_id)
    setManualCredits([...manualCredits, {
      label: `[Bon système] ${(bon.items || []).map(i => i.name).join(', ') || 'Bon à crédit'}`,
      amount: bon.total || 0,
      date: (bon.created_at || "").slice(0, 10),
      employee_order_id: bon.id,
    }]);
    // Retire de la liste des disponibles
    setAvailableSystemBons(availableSystemBons.filter(b => b.id !== bonId));
    toast.success("Bon système rattaché — n'oubliez pas d'enregistrer");
  };

  const signBulletin = async () => {
    if (!data) return;
    // Sauver d'abord au cas où des changements non sauvés
    await save();
    if (!window.confirm("Verrouiller ce bulletin ? Une fois signé, toute modification sera détectée par la signature SHA-256.")) return;
    try {
      const r = await axios.post(`${API}/salaries/${salaryId}/payslip/${year}/${month}/sign`, {
        signed_by: currentUser?.username || currentUser?.name || "admin",
      });
      setData(r.data);
      toast.success("Bulletin verrouillé et signé");
    } catch (e) {
      toast.error("Erreur : " + (e?.response?.data?.detail || e.message));
    }
  };

  const unsignBulletin = async () => {
    if (!data) return;
    if (!window.confirm("Retirer le verrouillage de ce bulletin ? Le hash de signature sera effacé.")) return;
    try {
      const r = await axios.post(`${API}/salaries/${salaryId}/payslip/${year}/${month}/unsign`);
      setData(r.data);
      toast.success("Verrouillage retiré");
    } catch (e) {
      toast.error("Erreur : " + (e?.response?.data?.detail || e.message));
    }
  };

  const print = () => {
    if (!data) return;
    const win = window.open('', '_blank', 'width=800,height=1000');
    win.document.write(buildPrintHTML(data, {
      gross, daysPaid, bonusTot, deductTot, net, notes, advance,
      bonuses, deductions, leaveTaken, daysAbsent,
      periodStart, periodEnd, daysInPeriod, calendarDaysWorked, daysInMonth,
    }));
    win.document.close();
    win.focus();
    setTimeout(() => { win.print(); }, 500);
  };

  const addBonus = () => setBonuses([...bonuses, { label: "", amount: "" }]);
  const addDeduction = () => setDeductions([...deductions, { label: "", amount: "" }]);
  const updateLine = (list, setList, idx, field, val) => {
    const next = [...list];
    next[idx] = { ...next[idx], [field]: val };
    setList(next);
  };
  const removeLine = (list, setList, idx) => setList(list.filter((_, i) => i !== idx));

  const shiftMonth = (delta) => {
    let m = month + delta;
    let y = year;
    if (m < 1) { m = 12; y -= 1; } else if (m > 12) { m = 1; y += 1; }
    setMonth(m); setYear(y);
  };

  if (!open) return null;

  return (
    <div className="ps-root fixed inset-0 z-[9000] flex items-center justify-center p-2 sm:p-4" data-testid="payslip-modal">
      <style>{`
        .ps-root, .ps-root * { font-family: 'Space Grotesk', 'Outfit', system-ui, sans-serif; }
        .ps-lbl { font-size: 10px; font-weight: 700; letter-spacing: 0.13em; text-transform: uppercase; color: rgb(148, 163, 184); }
        .ps-inp {
          width: 100%; background: rgba(15, 23, 42, 0.8);
          border: 1px solid rgb(51, 65, 85);
          border-radius: 6px; padding: 6px 10px;
          color: white; font-size: 12.5px;
          font-family: 'JetBrains Mono', monospace;
        }
        .ps-inp:focus { outline: none; border-color: rgb(16, 185, 129); }
        .ps-row {
          display: flex; align-items: center; gap: 6px;
          padding: 6px 10px; border-radius: 8px;
          background: rgba(30, 41, 59, 0.5);
          border: 1px solid rgba(71, 85, 105, 0.3);
        }
        .ps-mono { font-family: 'JetBrains Mono', monospace; font-weight: 700; }
      `}</style>

      <div className="fixed inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full max-w-2xl max-h-[90vh] bg-slate-900 border border-slate-700 rounded-xl overflow-hidden flex flex-col shadow-2xl">
        {/* Header */}
        <div className="flex items-center gap-2 px-4 py-3 border-b border-slate-800 bg-slate-900/70">
          <FileText className="w-5 h-5 text-emerald-400" strokeWidth={2.4} />
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <p className="text-white font-black text-[15px] tracking-tight truncate">
                Fiche de paie {data?.employee?.name ? `— ${data.employee.name}` : ""}
              </p>
              {data?.signed && !data?.tampered && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-[9.5px] font-black uppercase tracking-wider" data-testid="payslip-signed-badge">
                  <Lock className="w-2.5 h-2.5" strokeWidth={3} /> Verrouillé
                </span>
              )}
              {data?.tampered && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-500/15 border border-rose-500/40 text-rose-300 text-[9.5px] font-black uppercase tracking-wider" data-testid="payslip-tampered-badge">
                  <AlertTriangle className="w-2.5 h-2.5" strokeWidth={3} /> Altéré
                </span>
              )}
            </div>
            <p className="text-slate-500 text-[11px]">
              {MONTHS[month - 1]} {year} · {workDays}j ouvrés{(periodStart || periodEnd) ? ` · prorata ${daysInPeriod}j` : ""}
            </p>
          </div>
          <button onClick={() => shiftMonth(-1)} className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 flex items-center justify-center text-slate-300" title="Mois précédent" data-testid="payslip-prev-month">
            <ChevronLeft className="w-4 h-4" strokeWidth={2.4} />
          </button>
          <input
            type="month"
            value={`${year}-${String(month).padStart(2, '0')}`}
            onChange={(e) => {
              const v = e.target.value;
              if (!v) return;
              const [y, m] = v.split("-").map((x) => parseInt(x, 10));
              if (y && m) { setYear(y); setMonth(m); }
            }}
            className="h-8 px-2 rounded-lg bg-slate-800 border border-slate-700 text-slate-200 text-[12px] font-semibold hover:bg-slate-700"
            title="Sélectionner le mois de paie"
            data-testid="payslip-month-picker"
          />
          <button onClick={() => shiftMonth(1)} className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 flex items-center justify-center text-slate-300" title="Mois suivant" data-testid="payslip-next-month">
            <ChevronRight className="w-4 h-4" strokeWidth={2.4} />
          </button>
          <button onClick={onClose} className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 flex items-center justify-center text-slate-300" data-testid="payslip-close">
            <X className="w-4 h-4" strokeWidth={2.4} />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {loading ? (
            <div className="flex items-center justify-center py-16 text-slate-400">
              <Loader2 className="w-5 h-5 animate-spin mr-2" /> Chargement…
            </div>
          ) : !data ? (
            <p className="text-slate-500 text-center py-16">Aucune donnée.</p>
          ) : (
            <>
              {/* Alerte falsification si tampered */}
              {data?.tampered && (
                <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-500/50 flex items-start gap-2" data-testid="payslip-tampered-warning">
                  <AlertTriangle className="w-4 h-4 text-rose-400 flex-shrink-0 mt-0.5" strokeWidth={2.4} />
                  <div className="text-[11.5px] text-rose-200 leading-snug">
                    <b>Signature invalide.</b> Le bulletin a été modifié après son verrouillage. La signature stockée ne correspond plus au contenu actuel. Contactez l&apos;administration.
                  </div>
                </div>
              )}

              {/* Bloc 0 : Période de travail effective (prorata mi-mois) */}
              <div className="p-3 rounded-xl bg-cyan-950/30 border border-cyan-500/30 space-y-2">
                <div className="flex items-center justify-between">
                  <p className="ps-lbl text-cyan-300">Période de travail dans le mois</p>
                  {(periodStart || periodEnd) && (
                    <button
                      type="button"
                      onClick={() => { setPeriodStart(""); setPeriodEnd(""); }}
                      className="text-slate-500 hover:text-slate-300 text-[10.5px] underline"
                      data-testid="payslip-period-reset"
                    >
                      Mois complet
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="ps-lbl block mb-1">Date début</label>
                    <input
                      type="date"
                      value={periodStart}
                      onChange={(e) => handlePeriodStartChange(e.target.value)}
                      className="ps-inp"
                      data-testid="payslip-period-start"
                    />
                  </div>
                  <div>
                    <label className="ps-lbl block mb-1">Date fin</label>
                    <input
                      type="date"
                      value={periodEnd}
                      onChange={(e) => handlePeriodEndChange(e.target.value)}
                      className="ps-inp"
                      data-testid="payslip-period-end"
                    />
                  </div>
                </div>
                <p className="text-cyan-200/70 text-[10.5px] leading-snug">
                  {(periodStart || periodEnd)
                    ? `${calendarDaysWorked} jours de travail effectif × (${fmt(data?.base_monthly)} / ${workDays}) = ${fmt(dailyRate * calendarDaysWorked)} F`
                    : `Aucune date saisie = mois complet (${workDays} j).`}
                </p>
              </div>

              {/* Bloc 1 : Base & présence */}
              <div className="p-3 rounded-xl bg-slate-800/40 border border-slate-700/50 space-y-2.5">
                <p className="ps-lbl text-emerald-400">Présence &amp; base</p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <div>
                    <label className="ps-lbl block mb-1">Poste</label>
                    <p className="text-white text-[13px] font-semibold truncate">{data.employee?.role_title || "—"}</p>
                  </div>
                  <div>
                    <label className="ps-lbl block mb-1">Matricule</label>
                    <p className="text-white text-[13px] font-semibold truncate">{data.employee?.matricule || "—"}</p>
                  </div>
                  <div>
                    <label className="ps-lbl block mb-1">Salaire mensuel</label>
                    <p className="text-amber-300 ps-mono text-[13px]">{fmt(data.base_monthly)} F</p>
                  </div>
                  <div>
                    <label className="ps-lbl block mb-1">Taux journalier</label>
                    <p className="text-amber-300 ps-mono text-[13px]">{fmt(data.daily_rate)} F</p>
                  </div>
                  <div>
                    <label className="ps-lbl block mb-1">Jours absents</label>
                    <input type="number" min="0" max={workDays} value={daysAbsent} onChange={(e) => setDaysAbsent(parseInt(e.target.value) || 0)} className="ps-inp" data-testid="payslip-days-absent" />
                  </div>
                  <div>
                    <label className="ps-lbl block mb-1">Congés pris</label>
                    <input type="number" min="0" value={leaveTaken} onChange={(e) => setLeaveTaken(parseInt(e.target.value) || 0)} className="ps-inp" data-testid="payslip-leave-days" />
                  </div>
                  <div>
                    <label className="ps-lbl block mb-1">Jours de travail</label>
                    <p className="text-emerald-300 ps-mono text-[13px]" data-testid="payslip-days-paid">{daysPaid} / {(periodStart || periodEnd) ? daysInPeriod : workDays}</p>
                  </div>
                  <div>
                    <label className="ps-lbl block mb-1">Solde congés</label>
                    <p className="text-cyan-300 ps-mono text-[13px]">{data.leave_balance_days || 0} j</p>
                  </div>
                </div>
              </div>

              {/* Bloc 2 : Primes */}
              <div className="p-3 rounded-xl bg-slate-800/40 border border-slate-700/50 space-y-2">
                <div className="flex items-center justify-between">
                  <p className="ps-lbl text-emerald-400">Primes &amp; bonus</p>
                  <button type="button" onClick={addBonus} className="text-emerald-400 text-[11.5px] font-bold flex items-center gap-1 hover:text-emerald-300" data-testid="payslip-add-bonus">
                    <Plus className="w-3 h-3" strokeWidth={2.6} /> Ajouter
                  </button>
                </div>
                {bonuses.length === 0 ? (
                  <p className="text-slate-600 italic text-[11.5px] text-center py-2">Aucune prime</p>
                ) : bonuses.map((b, i) => (
                  <div key={i} className="ps-row">
                    <input value={b.label} onChange={(e) => updateLine(bonuses, setBonuses, i, 'label', e.target.value)} placeholder="Ex: Prime performance" className="ps-inp flex-1 !font-sans" />
                    <input type="number" value={b.amount} onChange={(e) => updateLine(bonuses, setBonuses, i, 'amount', e.target.value)} placeholder="0" className="ps-inp w-28 text-right" />
                    <button onClick={() => removeLine(bonuses, setBonuses, i)} className="text-slate-500 hover:text-rose-400 p-1">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              {/* Bloc 3 : Retenues manuelles */}
              <div className="p-3 rounded-xl bg-slate-800/40 border border-slate-700/50 space-y-2">
                <div className="flex items-center justify-between">
                  <p className="ps-lbl text-rose-400">Retenues manuelles</p>
                  <button type="button" onClick={addDeduction} className="text-rose-400 text-[11.5px] font-bold flex items-center gap-1 hover:text-rose-300">
                    <Plus className="w-3 h-3" strokeWidth={2.6} /> Ajouter
                  </button>
                </div>
                {deductions.length === 0 ? (
                  <p className="text-slate-600 italic text-[11.5px] text-center py-2">Aucune retenue</p>
                ) : deductions.map((d, i) => (
                  <div key={i} className="ps-row">
                    <input value={d.label} onChange={(e) => updateLine(deductions, setDeductions, i, 'label', e.target.value)} placeholder="Ex: Absence non justifiée" className="ps-inp flex-1 !font-sans" />
                    <input type="number" value={d.amount} onChange={(e) => updateLine(deductions, setDeductions, i, 'amount', e.target.value)} placeholder="0" className="ps-inp w-28 text-right" />
                    <button onClick={() => removeLine(deductions, setDeductions, i)} className="text-slate-500 hover:text-rose-400 p-1">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
                <div className="pt-1 flex items-center gap-2">
                  <label className="ps-lbl text-amber-400 flex-1">Avance déjà versée</label>
                  <input type="number" value={advance} onChange={(e) => setAdvance(e.target.value)} className="ps-inp w-32 text-right" data-testid="payslip-advance" />
                  <span className="text-amber-400 text-[11px] font-bold">F</span>
                </div>
              </div>

              {/* Bloc 4 : Bons à crédit — auto (employee-orders) + saisie manuelle */}
              <div className="p-3 rounded-xl bg-purple-950/30 border border-purple-500/30 space-y-2">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <p className="ps-lbl text-purple-300">Bons à crédit du mois</p>
                  <div className="flex items-center gap-2">
                    {availableSystemBons.length > 0 && !data?.signed && (
                      <select
                        value=""
                        onChange={(e) => { if (e.target.value) attachSystemBon(e.target.value); }}
                        className="ps-inp !py-1 !text-[11px] !bg-purple-950 !border-purple-500/40 max-w-[220px]"
                        data-testid="payslip-attach-system-bon"
                      >
                        <option value="">+ Rattacher un bon système…</option>
                        {availableSystemBons.map(b => (
                          <option key={b.id} value={b.id}>
                            {(b.items || []).map(i => i.name).join(', ').slice(0, 30) || 'Bon'} — {fmt(b.total)} F ({b.status})
                          </option>
                        ))}
                      </select>
                    )}
                    <button
                      type="button"
                      onClick={() => setManualCredits([...manualCredits, { label: "", amount: 0, date: `${year}-${String(month).padStart(2,'0')}-${String(new Date().getDate()).padStart(2,'0')}` }])}
                      disabled={data?.signed}
                      className="text-purple-300 hover:text-purple-200 text-[11px] font-bold flex items-center gap-1 disabled:opacity-40"
                      data-testid="payslip-add-manual-credit"
                    >
                      <Plus className="w-3 h-3" strokeWidth={2.6} />
                      Nouveau bon
                    </button>
                  </div>
                </div>

                {/* Bons AUTO (lecture seule depuis employee_orders) */}
                {data.credit_orders && data.credit_orders.length > 0 && (
                  <div className="space-y-1">
                    {data.credit_orders.map((c) => (
                      <div key={c.id} className="flex items-center gap-2 text-[11.5px]">
                        <span className="text-slate-500 font-mono">{c.date}</span>
                        <span className="text-slate-300 flex-1 truncate">{c.description}</span>
                        <span className="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase bg-purple-500/20 text-purple-300" title="Bon issu de Opérations → Bons à crédit">
                          auto
                        </span>
                        <span className="text-purple-300 ps-mono">{fmt(c.total)} F</span>
                      </div>
                    ))}
                  </div>
                )}

                {/* Bons MANUELS (saisie libre) */}
                {manualCredits.length > 0 && (
                  <div className="space-y-1 pt-1">
                    {manualCredits.map((c, i) => (
                      <div key={i} className="flex items-center gap-1.5">
                        <input
                          type="date"
                          value={c.date || ""}
                          onChange={(e) => { const arr = [...manualCredits]; arr[i] = { ...c, date: e.target.value }; setManualCredits(arr); }}
                          disabled={data?.signed || !!c.employee_order_id}
                          className="ps-inp !w-28 !text-[10.5px] !py-1 !px-1.5"
                        />
                        <input
                          value={c.label || ""}
                          onChange={(e) => { const arr = [...manualCredits]; arr[i] = { ...c, label: e.target.value }; setManualCredits(arr); }}
                          disabled={data?.signed || !!c.employee_order_id}
                          placeholder="Description du bon"
                          className="ps-inp !flex-1 !py-1"
                        />
                        <input
                          type="number"
                          value={c.amount || 0}
                          onChange={(e) => { const arr = [...manualCredits]; arr[i] = { ...c, amount: parseFloat(e.target.value) || 0 }; setManualCredits(arr); }}
                          disabled={data?.signed || !!c.employee_order_id}
                          className="ps-inp !w-24 !text-right !py-1"
                        />
                        {c.employee_order_id ? (
                          <span className="px-1.5 py-0.5 rounded text-[9px] font-black uppercase bg-purple-500/25 text-purple-200 border border-purple-500/40" title="Rattaché à un bon officiel du système">
                            LIÉ
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => promoteManualCredit(i)}
                            disabled={data?.signed || !c.label || !c.amount}
                            className="text-emerald-300 hover:text-emerald-200 text-[10px] font-black disabled:opacity-40 px-1"
                            title="Convertir en bon officiel du système (Opérations)"
                          >
                            → SYS
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setManualCredits(manualCredits.filter((_, idx) => idx !== i))}
                          disabled={data?.signed}
                          className="w-6 h-6 rounded bg-rose-500/20 hover:bg-rose-500/40 text-rose-300 flex items-center justify-center disabled:opacity-40"
                        >
                          <Trash2 className="w-3 h-3" strokeWidth={2.4} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {(!data.credit_orders || data.credit_orders.length === 0) && manualCredits.length === 0 && (
                  <p className="text-slate-500 italic text-[11.5px] text-center py-2">Aucun bon à crédit ce mois — cliquez sur &quot;Nouveau bon&quot; ou rattachez un bon système existant.</p>
                )}

                {(creditTot > 0 || manualCredTot > 0) && (
                  <div className="flex items-center justify-between pt-1.5 mt-1.5 border-t border-purple-500/30">
                    <span className="text-purple-200 font-bold text-[12px]">Total bons à crédit</span>
                    <span className="text-purple-200 ps-mono text-[13px]">{fmt(creditTot + manualCredTot)} F</span>
                  </div>
                )}
              </div>

              {/* Notes */}
              <div className="p-3 rounded-xl bg-slate-800/40 border border-slate-700/50">
                <label className="ps-lbl block mb-1">Notes</label>
                <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} className="ps-inp !font-sans" placeholder="Commentaire libre pour la fiche" />
              </div>

              {/* Récap total */}
              <div className="p-4 rounded-xl bg-gradient-to-br from-emerald-950/70 to-teal-950/50 border-2 border-emerald-500/40 space-y-1">
                <div className="flex justify-between text-slate-300 text-[12.5px]"><span>Salaire brut ({daysPaid}j)</span><span className="ps-mono">{fmt(gross)} F</span></div>
                <div className="flex justify-between text-emerald-300 text-[12.5px]"><span>+ Primes</span><span className="ps-mono">{fmt(bonusTot)} F</span></div>
                <div className="flex justify-between text-rose-300 text-[12.5px]"><span>− Retenues</span><span className="ps-mono">{fmt(deductTot)} F</span></div>
                <div className="flex justify-between text-purple-300 text-[12.5px]"><span>− Bons crédit</span><span className="ps-mono">{fmt(creditTot + manualCredTot)} F</span></div>
                <div className="flex justify-between text-amber-300 text-[12.5px]"><span>− Avance</span><span className="ps-mono">{fmt(parseFloat(advance) || 0)} F</span></div>
                <div className="flex justify-between text-white font-black text-[16px] pt-2 mt-1 border-t border-emerald-500/40">
                  <span>NET À PAYER</span>
                  <span className="ps-mono text-emerald-300" data-testid="payslip-net">{fmt(net)} F</span>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Footer actions */}
        <div className="flex items-center gap-2 px-4 py-3 border-t border-slate-800 bg-slate-900/70 flex-wrap">
          <button onClick={print} disabled={!data} className="flex items-center gap-1.5 h-9 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-[12.5px] disabled:opacity-50" data-testid="payslip-print">
            <Printer className="w-3.5 h-3.5" strokeWidth={2.4} />
            Imprimer PDF
          </button>
          {data?.signed ? (
            <button onClick={unsignBulletin} disabled={!data} className="flex items-center gap-1.5 h-9 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-[12.5px] disabled:opacity-50" data-testid="payslip-unsign" title="Retirer le verrouillage">
              <Unlock className="w-3.5 h-3.5" strokeWidth={2.4} />
              Déverrouiller
            </button>
          ) : (
            <button onClick={signBulletin} disabled={!data} className="flex items-center gap-1.5 h-9 px-3 rounded-lg text-slate-900 font-bold text-[12.5px] disabled:opacity-50" style={{ background: '#a92e2e', color: 'white' }} data-testid="payslip-sign" title="Verrouiller et signer avec SHA-256">
              <Lock className="w-3.5 h-3.5" strokeWidth={2.6} />
              Verrouiller & signer
            </button>
          )}
          <div className="flex-1" />
          <button onClick={save} disabled={saving || data?.signed} className="flex items-center gap-1.5 h-9 px-4 rounded-lg bg-emerald-500 hover:bg-emerald-600 text-slate-900 font-bold text-[12.5px] disabled:opacity-50" data-testid="payslip-save" title={data?.signed ? "Bulletin verrouillé — déverrouillez pour modifier" : ""}>
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" strokeWidth={2.6} />}
            Enregistrer
          </button>
        </div>
      </div>
    </div>
  );
}

function buildPrintHTML(d, extra) {
  const emp = d.employee || {};
  const co = d.company || {};
  const bulletin_no = d.bulletin_number || `MAXO-${d.year}-${String(d.month).padStart(2,'0')}`;
  const printed = new Date().toLocaleDateString('fr-FR');
  const logoUrl = `${window.location.origin}/logo_espace_maxo.png`;
  const verifyUrl = `${window.location.origin}/verify-bulletin/${bulletin_no}`;
  const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=110x110&margin=2&data=${encodeURIComponent(verifyUrl)}`;
  // Formattage FR : espaces insécables comme séparateurs de milliers
  const fmtMoney = (v) => {
    const n = Math.round(Number(v) || 0);
    return n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0');
  };
  const fmtDate = (iso) => {
    if (!iso) return "—";
    const s = String(iso).slice(0, 10);
    const [y, m, day] = s.split("-");
    return y && m && day ? `${day}/${m}/${y}` : iso;
  };
  // Montant en lettres (français) — pour signature légale
  const numberToWordsFR = (num) => {
    if (num === 0) return "zéro";
    const units = ["", "un", "deux", "trois", "quatre", "cinq", "six", "sept", "huit", "neuf", "dix", "onze", "douze", "treize", "quatorze", "quinze", "seize", "dix-sept", "dix-huit", "dix-neuf"];
    const tens = ["", "", "vingt", "trente", "quarante", "cinquante", "soixante", "soixante", "quatre-vingt", "quatre-vingt"];
    const under100 = (n) => {
      if (n < 20) return units[n];
      const t = Math.floor(n / 10), u = n % 10;
      if (t === 7 || t === 9) {
        const base = tens[t];
        const extra = 10 + u;
        return (t === 7 && u === 1) ? "soixante-et-onze" : `${base}-${units[extra]}`;
      }
      if (t === 8 && u === 0) return "quatre-vingts";
      if (u === 0) return tens[t];
      if (u === 1 && t !== 8) return `${tens[t]}-et-un`;
      return `${tens[t]}-${units[u]}`;
    };
    const under1000 = (n) => {
      if (n < 100) return under100(n);
      const c = Math.floor(n / 100), r = n % 100;
      let cent = c === 1 ? "cent" : `${units[c]} cent`;
      if (c > 1 && r === 0) cent += "s";
      return r === 0 ? cent : `${cent} ${under100(r)}`;
    };
    const parts = [];
    const millions = Math.floor(num / 1000000);
    const thousands = Math.floor((num % 1000000) / 1000);
    const rest = num % 1000;
    if (millions > 0) parts.push(millions === 1 ? "un million" : `${under1000(millions)} millions`);
    if (thousands > 0) parts.push(thousands === 1 ? "mille" : `${under1000(thousands)} mille`);
    if (rest > 0) parts.push(under1000(rest));
    return parts.join(" ");
  };
  const netInWords = (() => {
    const w = numberToWordsFR(Math.round(extra.net || 0));
    return w.charAt(0).toUpperCase() + w.slice(1) + " francs CFA";
  })();

  const kv = (label, value) => `<div style="display:flex;justify-content:space-between;padding:3px 0;font-size:11px;border-bottom:1px dotted #e2e8f0"><span style="color:#64748b">${label}</span><span style="font-weight:600;color:#1e293b">${value || '—'}</span></div>`;
  const line = (lbl, val, color = '#1e293b') => `<tr><td style="padding:5px 10px;border-bottom:1px solid #f1f5f9;font-size:12px">${lbl}</td><td style="padding:5px 10px;text-align:right;font-family:'Courier New',monospace;font-weight:700;border-bottom:1px solid #f1f5f9;color:${color};font-size:12px">${val}</td></tr>`;
  const bonusRows = (extra.bonuses || []).map(b => line(`+ ${b.label || '(prime)'}`, `${fmtMoney(b.amount)} F`, '#065f46')).join('');
  const dedRows = (extra.deductions || []).map(x => line(`− ${x.label || '(retenue)'}`, `${fmtMoney(x.amount)} F`, '#991b1b')).join('');
  const creditRows = (d.credit_orders || []).map(c => `<tr><td style="padding:4px 8px;font-size:11px">${fmtDate(c.date)}</td><td style="padding:4px 8px;font-size:11px">${c.description}</td><td style="padding:4px 8px;text-align:right;font-family:monospace;font-size:11px">${fmtMoney(c.total)} F</td></tr>`).join('');
  const manualCredRows = (d.manual_credits || []).map(c => `<tr><td style="padding:4px 8px;font-size:11px">${fmtDate(c.date)}</td><td style="padding:4px 8px;font-size:11px">${c.label || '(bon manuel)'}</td><td style="padding:4px 8px;text-align:right;font-family:monospace;font-size:11px">${fmtMoney(c.amount)} F</td></tr>`).join('');
  const allCredRows = creditRows + manualCredRows || '<tr><td colspan="3" style="padding:6px 8px;font-style:italic;color:#94a3b8;text-align:center;font-size:11px">Aucun bon à crédit ce mois</td></tr>';
  const totalCreditsAll = (d.credit_orders_total || 0) + (d.manual_credits_total || 0);

  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>Bulletin ${bulletin_no} — ${emp.name || ''}</title>
<style>
  @media print { @page { size: A4; margin: 10mm; } }
  * { box-sizing: border-box; }
  body { font-family: 'Helvetica Neue', 'Segoe UI', Arial, sans-serif; color: #1e293b; padding: 8px 16px; max-width: 800px; margin: auto; font-size: 12.5px; }
  .brand { display: flex; align-items: center; justify-content: space-between; padding-bottom: 12px; margin-bottom: 14px; border-bottom: 3px solid #a92e2e; }
  .brand-l { display: flex; align-items: center; gap: 14px; }
  .brand-l img { height: 62px; width: auto; }
  .co-name { font-size: 15px; font-weight: 900; letter-spacing: 0.02em; color: #1F3661; margin: 0; }
  .co-meta { font-size: 10.5px; color: #64748b; line-height: 1.5; margin-top: 2px; }
  .bulletin-box { text-align: right; }
  .bulletin-box .lbl { font-size: 9.5px; letter-spacing: 0.15em; text-transform: uppercase; color: #a92e2e; font-weight: 700; }
  .bulletin-box .num { font-family: 'Courier New', monospace; font-size: 15px; font-weight: 900; color: #1F3661; letter-spacing: 0.05em; margin-top: 1px; }
  .bulletin-box .period { font-size: 11px; color: #64748b; margin-top: 4px; text-transform: uppercase; letter-spacing: 0.1em; }
  h2 { font-size: 10.5px; text-transform: uppercase; letter-spacing: 0.13em; color: #a92e2e; margin: 14px 0 6px; font-weight: 800; }
  .grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
  .card { padding: 10px 12px; border: 1px solid #e2e8f0; border-radius: 6px; background: #f8fafc; }
  .card-title { font-size: 10px; font-weight: 800; letter-spacing: 0.15em; text-transform: uppercase; color: #1F3661; padding-bottom: 5px; margin-bottom: 6px; border-bottom: 1px solid #cbd5e1; }
  table { width: 100%; border-collapse: collapse; }
  .net-box { margin-top: 16px; background: #1F3661; color: white; border-radius: 8px; padding: 14px 18px; display: flex; justify-content: space-between; align-items: center; }
  .net-box .lbl { font-size: 11px; letter-spacing: 0.16em; text-transform: uppercase; font-weight: 700; opacity: 0.85; }
  .net-box .val { font-family: 'Courier New', monospace; font-size: 26px; font-weight: 900; letter-spacing: 0.02em; }
  .sig-block { margin-top: 32px; display: flex; justify-content: space-between; gap: 40px; font-size: 11px; color: #475569; }
  .sig { flex: 1; }
  .sig .line { border-top: 1px solid #94a3b8; padding-top: 4px; margin-top: 60px; text-align: center; font-weight: 600; }
  .legal { margin-top: 20px; padding-top: 10px; border-top: 1px dotted #cbd5e1; font-size: 9.5px; color: #94a3b8; text-align: center; line-height: 1.5; }
</style></head><body>

  <!-- ENTÊTE -->
  <div class="brand">
    <div class="brand-l">
      <img src="${logoUrl}" alt="Espace Maxo" />
      <div>
        <p class="co-name">${co.name || 'ESPACE MAXO SARL'}</p>
        <div class="co-meta">
          ${co.tagline || 'Restaurant & Jeux VR'}<br/>
          ${co.address || ''}<br/>
          IFU : ${co.ifu || '—'} · RCCM : ${co.rccm || '—'}${co.phone ? '<br/>Tél : ' + co.phone : ''}
        </div>
      </div>
    </div>
    <div class="bulletin-box">
      <div class="lbl">Bulletin de paie</div>
      <div class="num">${bulletin_no}</div>
      <div class="period">${MONTHS[d.month - 1]} ${d.year}</div>
    </div>
  </div>

  <!-- IDENTITÉ EMPLOYÉ -->
  <div class="grid2">
    <div class="card">
      <div class="card-title">Employé</div>
      ${kv('Nom & Prénom', `<b>${emp.name || '—'}</b>`)}
      ${kv('Matricule', emp.matricule)}
      ${kv('Poste', emp.role_title)}
      ${kv("Date d'embauche", fmtDate(emp.start_date))}
      ${emp.marital_status ? kv('Situation familiale', `${emp.marital_status}${emp.children_count ? ' · ' + emp.children_count + ' enfant(s)' : ''}`) : ''}
      ${emp.mobile_money ? kv('Mobile Money', emp.mobile_money) : ''}
    </div>
    <div class="card">
      <div class="card-title">Période & base</div>
      ${kv('Période travaillée', (extra.periodStart || extra.periodEnd) ? `du ${fmtDate(extra.periodStart)} au ${fmtDate(extra.periodEnd)}` : 'Mois complet')}
      ${kv('Jours de travail effectifs', `<b>${extra.daysPaid} jour(s)</b>`)}
      ${kv('Taux journalier', `${fmtMoney(d.daily_rate)} F/j (÷ ${d.work_days_per_month})`)}
      ${kv('Salaire mensuel de base', `${fmtMoney(d.base_monthly)} F`)}
      ${extra.daysAbsent > 0 ? kv("Jours d'absence", `${extra.daysAbsent} j`) : ''}
      ${extra.leaveTaken > 0 ? kv('Congés pris (payés)', `${extra.leaveTaken} j`) : ''}
    </div>
  </div>

  <!-- ÉLÉMENTS DE RÉMUNÉRATION -->
  <h2>Éléments de rémunération</h2>
  <table style="border:1px solid #e2e8f0;border-radius:6px;overflow:hidden">
    ${line('Salaire brut (' + extra.daysPaid + ' j × ' + fmtMoney(d.daily_rate) + ')', `<b>${fmtMoney(extra.gross)} F</b>`)}
    ${bonusRows}
    ${dedRows}
    ${(parseFloat(extra.advance) || 0) > 0 ? line('− Avance déjà versée', `${fmtMoney(extra.advance)} F`, '#991b1b') : ''}
  </table>

  ${((d.credit_orders && d.credit_orders.length > 0) || (d.manual_credits && d.manual_credits.length > 0)) ? `
  <h2>Bons à crédit du mois</h2>
  <table style="border:1px solid #e2e8f0;border-radius:6px;overflow:hidden">
    <thead><tr style="background:#faf5ff;color:#6b21a8;font-weight:700;font-size:10.5px;text-transform:uppercase;letter-spacing:0.08em"><td style="padding:6px 8px">Date</td><td style="padding:6px 8px">Description</td><td style="padding:6px 8px;text-align:right">Montant</td></tr></thead>
    <tbody>${allCredRows}</tbody>
    <tfoot><tr style="background:#f3e8ff"><td colspan="2" style="padding:6px 8px;font-weight:700;color:#6b21a8;font-size:11px">Total bons à crédit</td><td style="padding:6px 8px;text-align:right;font-family:monospace;font-weight:900;color:#6b21a8;font-size:12px">− ${fmtMoney(totalCreditsAll)} F</td></tr></tfoot>
  </table>
  ` : ''}

  <!-- NET À PAYER -->
  <div class="net-box">
    <div style="flex:1">
      <div class="lbl">Net à payer — ${MONTHS[d.month - 1]} ${d.year}</div>
      <div style="font-size:11px;font-style:italic;opacity:0.85;margin-top:6px;line-height:1.4">
        Arrêté à la somme de <b>${netInWords}</b>
      </div>
      ${extra.notes ? `<div style="font-size:10.5px;opacity:0.75;margin-top:4px">${extra.notes}</div>` : ''}
    </div>
    <div class="val">${fmtMoney(extra.net)} F CFA</div>
  </div>

  <!-- SIGNATURES -->
  <div class="sig-block">
    <div class="sig">
      <div style="font-weight:700;color:#a92e2e;font-size:10.5px;letter-spacing:0.1em;text-transform:uppercase">Employeur</div>
      <div class="line">${co.name || 'ESPACE MAXO SARL'}</div>
    </div>
    <div class="sig">
      <div style="font-weight:700;color:#a92e2e;font-size:10.5px;letter-spacing:0.1em;text-transform:uppercase;text-align:right">Employé — bon pour accord</div>
      <div class="line">${emp.name || ''}</div>
    </div>
  </div>

  <!-- FOOTER LÉGAL + QR code de vérification -->
  <div style="margin-top:22px;display:flex;align-items:center;gap:14px;padding:10px 14px;border:1px solid #e2e8f0;border-radius:6px;background:#f8fafc">
    <img src="${qrUrl}" alt="QR vérification" style="width:70px;height:70px;flex-shrink:0" />
    <div style="flex:1;font-size:10px;color:#475569;line-height:1.5">
      <div style="font-weight:800;color:#1F3661;font-size:10.5px;letter-spacing:0.1em;text-transform:uppercase;margin-bottom:3px">Bulletin authentique</div>
      Scannez le QR code pour vérifier l'authenticité de ce bulletin en ligne.<br/>
      Réf. : <b>${bulletin_no}</b> · ${verifyUrl}<br/>
      ${d.signed ? `<span style="font-family:monospace;font-size:8.5px;color:#94a3b8">Signature SHA-256 : ${(d.signature || '').substring(0, 40)}…</span>` : `<span style="color:#a92e2e;font-weight:700;font-size:9.5px">⚠ Bulletin non verrouillé — signature non générée</span>`}
    </div>
  </div>

  <div class="legal">
    Émis le ${printed} · Ce bulletin de paie est établi par ${co.name || 'ESPACE MAXO SARL'} conformément à la législation en vigueur au Bénin.<br/>
    À conserver par l&apos;employé et l&apos;employeur — Toute contestation doit être signalée dans un délai de 30 jours.
  </div>

</body></html>`;
}
