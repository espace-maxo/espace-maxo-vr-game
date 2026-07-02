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
import { X, Save, Printer, Plus, Trash2, Loader2, ChevronLeft, ChevronRight, FileText } from "lucide-react";

const API = `${process.env.REACT_APP_BACKEND_URL}/api`;
const fmt = (v) => (Math.round(v || 0)).toLocaleString('fr-FR');
const MONTHS = ["Janvier","Février","Mars","Avril","Mai","Juin","Juillet","Août","Septembre","Octobre","Novembre","Décembre"];

export default function PayslipModal({ open, onClose, salaryId, initialYear, initialMonth }) {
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
      setNotes(d.notes || "");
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

  // Calcul temps réel — Formule : Net = jours travaillés × (salaire mensuel / 26)
  const workDays = data?.work_days_per_month || 26;
  const dailyRate = data?.daily_rate || 0;
  // Si dates fournies → jours effectifs = nombre de jours calendaires entre start/end (clampé au mois)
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
      daysInPeriod = calendarDaysWorked; // jours effectifs directs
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
  const net = Math.round(gross + bonusTot - deductTot - creditTot - (parseFloat(advance) || 0));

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
      });
      setData(r.data);
      toast.success("Fiche de paie enregistrée");
    } catch (e) {
      toast.error("Erreur : " + (e?.response?.data?.detail || e.message));
    } finally { setSaving(false); }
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
            <p className="text-white font-black text-[15px] tracking-tight truncate">
              Fiche de paie {data?.employee?.name ? `— ${data.employee.name}` : ""}
            </p>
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

              {/* Bloc 4 : Bons à crédit (lecture seule) */}
              <div className="p-3 rounded-xl bg-purple-950/30 border border-purple-500/30 space-y-2">
                <div className="flex items-center justify-between">
                  <p className="ps-lbl text-purple-300">Bons à crédit du mois</p>
                  <span className="text-purple-200 text-[10.5px] italic">(auto — Opérations → Bons à crédit)</span>
                </div>
                {(!data.credit_orders || data.credit_orders.length === 0) ? (
                  <p className="text-slate-500 italic text-[11.5px] text-center py-2">Aucun bon à crédit ce mois</p>
                ) : (
                  <div className="space-y-1">
                    {data.credit_orders.map((c) => (
                      <div key={c.id} className="flex items-center gap-2 text-[11.5px]">
                        <span className="text-slate-500 font-mono">{c.date}</span>
                        <span className="text-slate-300 flex-1 truncate">{c.description}</span>
                        <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${c.status === 'settled' ? 'bg-emerald-500/20 text-emerald-300' : 'bg-purple-500/20 text-purple-300'}`}>
                          {c.status}
                        </span>
                        <span className="text-purple-300 ps-mono">{fmt(c.total)} F</span>
                      </div>
                    ))}
                    <div className="flex items-center justify-between pt-1.5 mt-1.5 border-t border-purple-500/30">
                      <span className="text-purple-200 font-bold text-[12px]">Total bons à crédit</span>
                      <span className="text-purple-200 ps-mono text-[13px]">{fmt(creditTot)} F</span>
                    </div>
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
                <div className="flex justify-between text-purple-300 text-[12.5px]"><span>− Bons crédit</span><span className="ps-mono">{fmt(creditTot)} F</span></div>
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
        <div className="flex items-center gap-2 px-4 py-3 border-t border-slate-800 bg-slate-900/70">
          <button onClick={print} disabled={!data} className="flex items-center gap-1.5 h-9 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-[12.5px] disabled:opacity-50" data-testid="payslip-print">
            <Printer className="w-3.5 h-3.5" strokeWidth={2.4} />
            Imprimer PDF
          </button>
          <div className="flex-1" />
          <button onClick={save} disabled={saving} className="flex items-center gap-1.5 h-9 px-4 rounded-lg bg-emerald-500 hover:bg-emerald-600 text-slate-900 font-bold text-[12.5px] disabled:opacity-50" data-testid="payslip-save">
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
  const line = (lbl, val, color = '') => `<tr><td style="padding:4px 8px;border-bottom:1px solid #e5e7eb;">${lbl}</td><td style="padding:4px 8px;text-align:right;font-family:monospace;font-weight:700;border-bottom:1px solid #e5e7eb;color:${color}">${val}</td></tr>`;
  const bonusRows = (extra.bonuses || []).map(b => line(`+ ${b.label || '(bonus)'}`, `${fmt(b.amount)} F`, '#059669')).join('');
  const dedRows = (extra.deductions || []).map(x => line(`− ${x.label || '(retenue)'}`, `${fmt(x.amount)} F`, '#dc2626')).join('');
  const creditRows = (d.credit_orders || []).map(c => `<tr><td style="padding:3px 8px;font-size:11px;">${c.date}</td><td style="padding:3px 8px;font-size:11px;">${c.description}</td><td style="padding:3px 8px;text-align:right;font-family:monospace;font-size:11px;">${fmt(c.total)} F</td></tr>`).join('') || '<tr><td colspan="3" style="padding:6px 8px;font-style:italic;color:#94a3b8;text-align:center;font-size:11px;">Aucun bon à crédit</td></tr>';

  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>Fiche de paie ${emp.name} — ${d.period}</title>
<style>
  @media print { @page { size: A4; margin: 12mm; } }
  body { font-family: 'Helvetica Neue', Arial, sans-serif; color: #1e293b; padding: 20px; max-width: 780px; margin: auto; font-size: 13px; }
  .hd { display: flex; align-items: center; gap: 16px; border-bottom: 3px solid #f59e0b; padding-bottom: 12px; margin-bottom: 20px; }
  .logo { width: 60px; height: 60px; background: #f59e0b; border-radius: 12px; display: flex; align-items: center; justify-content: center; font-weight: 900; font-size: 26px; color: #0f172a; }
  h1 { margin: 0; font-size: 22px; font-weight: 900; letter-spacing: -0.02em; }
  .sub { color: #64748b; font-size: 12px; margin-top: 2px; }
  h2 { font-size: 12px; text-transform: uppercase; letter-spacing: 0.1em; color: #64748b; margin: 16px 0 6px; font-weight: 700; }
  table { width: 100%; border-collapse: collapse; }
  td { padding: 4px 8px; }
  .net { background: #ecfdf5; padding: 12px 16px; border-radius: 8px; border: 2px solid #10b981; margin-top: 20px; }
  .net .val { font-size: 22px; font-weight: 900; color: #059669; font-family: monospace; }
  .foot { margin-top: 40px; display: flex; justify-content: space-between; gap: 30px; font-size: 11px; color: #64748b; }
  .sig { border-top: 1px solid #cbd5e1; padding-top: 4px; width: 45%; }
</style></head><body>

  <div class="hd">
    <div class="logo">M</div>
    <div style="flex:1">
      <h1>Fiche de paie</h1>
      <div class="sub">Maxo Vr Gaming · ${MONTHS[d.month - 1]} ${d.year}</div>
    </div>
    <div style="text-align:right">
      <div style="font-weight:700;font-size:14px">${emp.name || ''}</div>
      <div style="color:#64748b;font-size:11px">${emp.role_title || ''}${emp.matricule ? ' · ' + emp.matricule : ''}</div>
    </div>
  </div>

  <h2>Présence &amp; base</h2>
  <table>
    ${line('Salaire mensuel de base', `${fmt(d.base_monthly)} F`)}
    ${line('Taux journalier', `${fmt(d.daily_rate)} F/j (${d.work_days_per_month}j ouvrés)`)}
    ${(extra.periodStart || extra.periodEnd) ? line('Période travaillée', `du ${extra.periodStart || `01/${String(d.month).padStart(2,'0')}`} au ${extra.periodEnd || `${extra.daysInMonth}/${String(d.month).padStart(2,'0')}`} — ${extra.calendarDaysWorked} j cal. → ${extra.daysInPeriod} j ouvrés`) : ''}
    ${line('Jours d\'absence', `${extra.daysAbsent} j`)}
    ${line('Congés pris (payés)', `${extra.leaveTaken} j`)}
    ${line('Jours payés', `${extra.daysPaid} / ${(extra.periodStart || extra.periodEnd) ? extra.daysInPeriod : d.work_days_per_month}`)}
  </table>

  <h2>Éléments de rémunération</h2>
  <table>
    ${line('Salaire brut', `${fmt(extra.gross)} F`)}
    ${bonusRows}
    ${dedRows}
    ${(parseFloat(extra.advance) || 0) > 0 ? line('− Avance déjà versée', `${fmt(extra.advance)} F`, '#dc2626') : ''}
  </table>

  <h2>Bons à crédit du mois</h2>
  <table style="border:1px solid #e5e7eb;border-radius:6px;overflow:hidden">
    <thead><tr style="background:#f3e8ff;color:#6b21a8;font-weight:700;font-size:11px;text-transform:uppercase;letter-spacing:0.08em"><td style="padding:6px 8px">Date</td><td style="padding:6px 8px">Description</td><td style="padding:6px 8px;text-align:right">Montant</td></tr></thead>
    <tbody>${creditRows}</tbody>
    <tfoot><tr style="background:#faf5ff"><td colspan="2" style="padding:6px 8px;font-weight:700;color:#6b21a8">Total bons à crédit à déduire</td><td style="padding:6px 8px;text-align:right;font-family:monospace;font-weight:900;color:#6b21a8">${fmt(d.credit_orders_total)} F</td></tr></tfoot>
  </table>

  <div class="net">
    <div style="display:flex;justify-content:space-between;align-items:center">
      <div>
        <div style="text-transform:uppercase;letter-spacing:0.1em;font-size:11px;color:#059669;font-weight:700">Net à payer</div>
        ${extra.notes ? `<div style="font-size:11px;color:#64748b;margin-top:4px">${extra.notes}</div>` : ''}
      </div>
      <div class="val">${fmt(extra.net)} F</div>
    </div>
  </div>

  <div class="foot">
    <div class="sig">Signature Employeur</div>
    <div class="sig" style="text-align:right">Signature ${emp.name || 'Employé'}</div>
  </div>

  <div style="text-align:center;color:#94a3b8;font-size:10px;margin-top:30px">Émise le ${new Date().toLocaleDateString('fr-FR')} · Maxo Vr Gaming — Caisse Pro</div>

</body></html>`;
}
