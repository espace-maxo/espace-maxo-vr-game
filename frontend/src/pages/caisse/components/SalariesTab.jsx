/**
 * SalariesTab — Gestion des salaires des employés.
 *
 * Permet à l'administrateur d'ajouter / modifier / supprimer / archiver
 * un employé et son salaire mensuel. Le total mensuel des employés actifs
 * est automatiquement intégré aux dépenses dans l'Historique mensuel
 * sous la catégorie "Salaires".
 */
import React, { useEffect, useState } from "react";
import axios from "axios";
import { toast } from "sonner";
import { Plus, Edit2, Trash2, X, Check, Users, TrendingUp, Loader2, RefreshCw, FileText } from "lucide-react";
import PayslipModal from "./PayslipModal";

const API = `${process.env.REACT_APP_BACKEND_URL}/api`;

const fmt = (v) => (v || 0).toLocaleString('fr-FR');

const emptyForm = () => ({
  name: "",
  role_title: "",
  matricule: "",
  monthly_amount: "",
  work_days_per_month: 26,
  leave_balance_days: 0,
  notes: "",
  start_date: "",
  end_date: "",
  mobile_money: "",
  marital_status: "",
  children_count: 0,
});

export default function SalariesTab({ currentUser }) {
  const isAdmin = currentUser?.role === "admin";
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState({ count: 0, total_monthly: 0 });
  const [loading, setLoading] = useState(false);
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState(emptyForm());
  const [editingId, setEditingId] = useState(null);
  const [payslipFor, setPayslipFor] = useState(null); // salary id ouvert dans la modale fiche paie

  const load = async () => {
    setLoading(true);
    try {
      const [list, tot] = await Promise.all([
        axios.get(`${API}/salaries`),
        axios.get(`${API}/salaries/total`),
      ]);
      setItems(list.data || []);
      setTotal(tot.data || { count: 0, total_monthly: 0 });
    } catch (e) {
      toast.error("Erreur chargement salaires : " + (e?.response?.data?.detail || e.message));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const submit = async () => {
    if (!form.name.trim()) { toast.error("Nom obligatoire"); return; }
    const amt = parseFloat(form.monthly_amount);
    if (!Number.isFinite(amt) || amt < 0) { toast.error("Montant invalide"); return; }
    try {
      const payload = {
        name: form.name.trim(),
        role_title: form.role_title.trim(),
        matricule: form.matricule.trim(),
        monthly_amount: amt,
        work_days_per_month: parseInt(form.work_days_per_month) || 26,
        leave_balance_days: parseFloat(form.leave_balance_days) || 0,
        notes: form.notes.trim(),
        start_date: form.start_date || null,
        end_date: form.end_date || null,
        mobile_money: (form.mobile_money || "").trim(),
        marital_status: form.marital_status || "",
        children_count: parseInt(form.children_count) || 0,
      };
      if (editingId) {
        await axios.patch(`${API}/salaries/${editingId}`, payload);
        toast.success("Salaire mis à jour");
      } else {
        await axios.post(`${API}/salaries`, payload);
        toast.success("Employé ajouté");
      }
      setForm(emptyForm()); setShowAdd(false); setEditingId(null);
      load();
    } catch (e) {
      toast.error("Erreur : " + (e?.response?.data?.detail || e.message));
    }
  };

  const startEdit = (row) => {
    setForm({
      name: row.name || "",
      role_title: row.role_title || "",
      matricule: row.matricule || "",
      monthly_amount: String(row.monthly_amount || ""),
      work_days_per_month: row.work_days_per_month || 26,
      leave_balance_days: row.leave_balance_days || 0,
      notes: row.notes || "",
      start_date: row.start_date || "",
      end_date: row.end_date || "",
      mobile_money: row.mobile_money || "",
      marital_status: row.marital_status || "",
      children_count: row.children_count || 0,
    });
    setEditingId(row.id);
    setShowAdd(true);
  };

  const toggleActive = async (row) => {
    try {
      await axios.patch(`${API}/salaries/${row.id}`, { active: !row.active });
      toast.success(row.active ? "Employé archivé" : "Employé réactivé");
      load();
    } catch (e) {
      toast.error("Erreur : " + (e?.response?.data?.detail || e.message));
    }
  };

  const removeItem = async (row) => {
    if (!confirm(`Supprimer définitivement "${row.name}" ? Cette action est irréversible.`)) return;
    try {
      await axios.delete(`${API}/salaries/${row.id}`);
      toast.success("Employé supprimé");
      load();
    } catch (e) {
      toast.error("Erreur : " + (e?.response?.data?.detail || e.message));
    }
  };

  if (!isAdmin) {
    return (
      <div className="p-8 text-center text-slate-400">
        Cette section est réservée à l&apos;administrateur.
      </div>
    );
  }

  const activeItems = items.filter((i) => i.active);
  const archivedItems = items.filter((i) => !i.active);

  return (
    <div className="sal-root space-y-3" data-testid="salaries-tab">
      <style>{`
        .sal-root, .sal-root * { font-family: 'Space Grotesk', 'Outfit', system-ui, sans-serif; }
        .sal-title { font-size: 17px; font-weight: 800; letter-spacing: -0.01em; color: white; }
        @media (min-width: 640px) { .sal-title { font-size: 20px; } }
        .sal-kpi {
          display: flex; align-items: center; gap: 10px;
          padding: 12px 14px;
          border-radius: 12px;
          background: rgba(30, 41, 59, 0.5);
          border: 1px solid rgba(71, 85, 105, 0.4);
          border-left-width: 3px;
        }
        .sal-kpi-label { font-size: 10px; font-weight: 700; letter-spacing: 0.14em; text-transform: uppercase; color: rgb(148, 163, 184); }
        .sal-kpi-value { font-size: 18px; font-weight: 800; font-family: 'JetBrains Mono', monospace; }
        .sal-row {
          display: flex; align-items: center; gap: 10px;
          padding: 10px 12px;
          border-radius: 10px;
          background: rgba(30, 41, 59, 0.4);
          border: 1px solid rgba(71, 85, 105, 0.3);
          transition: background-color 140ms;
        }
        .sal-row:hover { background: rgba(51, 65, 85, 0.6); }
        .sal-row.archived { opacity: 0.55; }
        .sal-icon-btn {
          width: 32px; height: 32px; border-radius: 8px;
          display: flex; align-items: center; justify-content: center;
          background: rgba(30, 41, 59, 0.6);
          border: 1px solid rgba(71, 85, 105, 0.4);
          color: rgb(203, 213, 225);
          transition: background-color 140ms, color 140ms;
          flex-shrink: 0;
        }
        .sal-icon-btn:hover { background: rgba(51, 65, 85, 0.9); color: white; }
        .sal-input {
          width: 100%;
          background: rgba(15, 23, 42, 0.8);
          border: 1px solid rgb(51, 65, 85);
          border-radius: 8px;
          padding: 8px 12px;
          color: white;
          font-size: 13px;
        }
        .sal-input:focus { outline: none; border-color: rgb(16, 185, 129); }
        .sal-label { font-size: 10px; font-weight: 700; letter-spacing: 0.1em; text-transform: uppercase; color: rgb(148, 163, 184); margin-bottom: 4px; display: block; }
      `}</style>

      {/* HEADER — Espace Maxo branding */}
      <div className="flex items-center gap-3 p-3 rounded-xl bg-gradient-to-r from-slate-900/80 to-slate-900/40 border border-slate-700/50">
        <img
          src="/logo_espace_maxo.png"
          alt="Espace Maxo"
          className="h-10 w-auto object-contain flex-shrink-0"
        />
        <div className="flex-1 min-w-0">
          <p className="sal-title truncate">Gestion RH & Paie</p>
          <p className="text-slate-500 text-[11px] leading-tight">Espace Maxo · Employés & bulletins de paie</p>
        </div>
        <button
          type="button"
          onClick={() => { setForm(emptyForm()); setEditingId(null); setShowAdd((s) => !s); }}
          className="h-9 px-3 rounded-lg font-bold text-[12.5px] flex items-center gap-1.5 text-white"
          style={{ background: '#a92e2e' }}
          data-testid="salaries-add-toggle"
        >
          <Plus className="w-4 h-4" strokeWidth={2.6} />
          {showAdd ? "Fermer" : "Ajouter"}
        </button>
        <button
          type="button"
          onClick={load}
          disabled={loading}
          className="sal-icon-btn"
          title="Actualiser"
        >
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" strokeWidth={2.4} />}
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-2">
        <div className="sal-kpi" style={{ borderLeftColor: '#10b981' }}>
          <Users className="w-5 h-5 text-emerald-400 flex-shrink-0" strokeWidth={2.2} />
          <div className="min-w-0 flex-1">
            <p className="sal-kpi-label">Employés actifs</p>
            <p className="sal-kpi-value text-emerald-300">{total.count}</p>
          </div>
        </div>
        <div className="sal-kpi" style={{ borderLeftColor: '#f59e0b' }}>
          <TrendingUp className="w-5 h-5 text-amber-400 flex-shrink-0" strokeWidth={2.2} />
          <div className="min-w-0 flex-1">
            <p className="sal-kpi-label">Charge mensuelle</p>
            <p className="sal-kpi-value text-amber-300" data-testid="salaries-total-monthly">
              {fmt(total.total_monthly)}<span className="text-[11px] text-amber-400/70 ml-0.5">F</span>
            </p>
          </div>
        </div>
      </div>

      {/* FORM Add/Edit */}
      {showAdd && (
        <div className="p-4 rounded-xl bg-slate-900/70 border border-emerald-500/30 space-y-3" data-testid="salaries-form">
          <p className="text-emerald-300 font-black text-[13px] tracking-tight">
            {editingId ? "Modifier l'employé" : "Nouvel employé"}
          </p>
          <div className="grid grid-cols-2 gap-2">
            <div className="col-span-2">
              <label className="sal-label">Nom complet *</label>
              <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="sal-input" placeholder="Ex: Jean Dupont" data-testid="salaries-input-name" />
            </div>
            <div>
              <label className="sal-label">Poste</label>
              <input value={form.role_title} onChange={(e) => setForm({ ...form, role_title: e.target.value })} className="sal-input" placeholder="Ex: Serveur" data-testid="salaries-input-role" />
            </div>
            <div>
              <label className="sal-label">Matricule</label>
              <input value={form.matricule} onChange={(e) => setForm({ ...form, matricule: e.target.value })} className="sal-input" placeholder="Ex: EMP-001" />
            </div>
            <div>
              <label className="sal-label">Salaire mensuel (F) *</label>
              <input type="number" value={form.monthly_amount} onChange={(e) => setForm({ ...form, monthly_amount: e.target.value })} className="sal-input" placeholder="0" data-testid="salaries-input-amount" />
            </div>
            <div>
              <label className="sal-label">Jours ouvrés / mois</label>
              <input type="number" min="1" max="31" value={form.work_days_per_month} onChange={(e) => setForm({ ...form, work_days_per_month: e.target.value })} className="sal-input" />
            </div>
            <div>
              <label className="sal-label">Solde congés (jours)</label>
              <input type="number" step="0.5" value={form.leave_balance_days} onChange={(e) => setForm({ ...form, leave_balance_days: e.target.value })} className="sal-input" placeholder="0" />
            </div>
            <div>
              <label className="sal-label">Date d&apos;entrée / embauche</label>
              <input type="date" value={form.start_date} onChange={(e) => setForm({ ...form, start_date: e.target.value })} className="sal-input" />
            </div>
            <div>
              <label className="sal-label">Date de sortie</label>
              <input type="date" value={form.end_date} onChange={(e) => setForm({ ...form, end_date: e.target.value })} className="sal-input" />
            </div>
            <div>
              <label className="sal-label">N° Mobile Money</label>
              <input value={form.mobile_money} onChange={(e) => setForm({ ...form, mobile_money: e.target.value })} className="sal-input" placeholder="Ex: 97 00 00 00" />
            </div>
            <div>
              <label className="sal-label">Situation familiale</label>
              <select value={form.marital_status} onChange={(e) => setForm({ ...form, marital_status: e.target.value })} className="sal-input">
                <option value="">—</option>
                <option value="Célibataire">Célibataire</option>
                <option value="Marié(e)">Marié(e)</option>
                <option value="Divorcé(e)">Divorcé(e)</option>
                <option value="Veuf(ve)">Veuf(ve)</option>
              </select>
            </div>
            <div>
              <label className="sal-label">Enfants à charge</label>
              <input type="number" min="0" value={form.children_count} onChange={(e) => setForm({ ...form, children_count: e.target.value })} className="sal-input" />
            </div>
            <div className="col-span-2">
              <label className="sal-label">Notes</label>
              <input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="sal-input" placeholder="Commentaire libre" />
            </div>
          </div>
          <div className="flex items-center gap-2 justify-end">
            <button type="button" onClick={() => { setShowAdd(false); setEditingId(null); setForm(emptyForm()); }} className="h-9 px-3 rounded-lg bg-slate-700 hover:bg-slate-600 text-slate-200 text-[12.5px] font-semibold">
              Annuler
            </button>
            <button type="button" onClick={submit} className="h-9 px-4 rounded-lg bg-emerald-500 hover:bg-emerald-600 text-slate-900 font-bold text-[12.5px] flex items-center gap-1.5" data-testid="salaries-submit">
              <Check className="w-4 h-4" strokeWidth={2.6} />
              {editingId ? "Enregistrer" : "Ajouter"}
            </button>
          </div>
        </div>
      )}

      {/* LISTE Actifs */}
      <div>
        <p className="text-[10.5px] uppercase tracking-[0.13em] font-bold text-emerald-400 mb-1.5 px-1">
          Employés actifs ({activeItems.length})
        </p>
        {activeItems.length === 0 && (
          <p className="text-slate-500 text-[12.5px] italic px-1 py-4 text-center rounded-lg bg-slate-900/40 border border-dashed border-slate-800/60">
            Aucun employé actif — cliquez sur &laquo; Ajouter &raquo; pour créer le premier.
          </p>
        )}
        <div className="space-y-1.5">
          {activeItems.map((row) => (
            <div key={row.id} className="sal-row" data-testid={`salary-row-${row.id}`}>
              <div className="w-9 h-9 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center flex-shrink-0">
                <span className="text-emerald-300 font-black text-[13px]">
                  {(row.name || "?").slice(0, 1).toUpperCase()}
                </span>
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-white font-bold text-[13.5px] tracking-tight leading-tight truncate">{row.name}</p>
                <p className="text-slate-500 text-[11px] leading-tight truncate">
                  {row.role_title || "—"}
                  {row.start_date && <span className="text-slate-600"> · depuis {row.start_date}</span>}
                </p>
              </div>
              <p className="text-amber-300 font-mono font-bold text-[14px] whitespace-nowrap">
                {fmt(row.monthly_amount)}<span className="text-[10px] text-amber-400/70 ml-0.5">F</span>
              </p>
              <button type="button" onClick={() => setPayslipFor(row.id)} className="sal-icon-btn hover:!bg-emerald-500/20 hover:!text-emerald-300" title="Fiche de paie" data-testid={`salary-payslip-${row.id}`}>
                <FileText className="w-3.5 h-3.5" strokeWidth={2.4} />
              </button>
              <button type="button" onClick={() => startEdit(row)} className="sal-icon-btn" title="Modifier" data-testid={`salary-edit-${row.id}`}>
                <Edit2 className="w-3.5 h-3.5" strokeWidth={2.4} />
              </button>
              <button type="button" onClick={() => toggleActive(row)} className="sal-icon-btn" title="Archiver">
                <X className="w-3.5 h-3.5" strokeWidth={2.4} />
              </button>
              <button type="button" onClick={() => removeItem(row)} className="sal-icon-btn hover:!bg-rose-500/30 hover:!text-rose-300" title="Supprimer" data-testid={`salary-delete-${row.id}`}>
                <Trash2 className="w-3.5 h-3.5" strokeWidth={2.4} />
              </button>
            </div>
          ))}
        </div>
      </div>

      {archivedItems.length > 0 && (
        <div>
          <p className="text-[10.5px] uppercase tracking-[0.13em] font-bold text-slate-500 mb-1.5 px-1">
            Archivés ({archivedItems.length})
          </p>
          <div className="space-y-1.5">
            {archivedItems.map((row) => (
              <div key={row.id} className="sal-row archived">
                <div className="w-9 h-9 rounded-lg bg-slate-700/40 flex items-center justify-center flex-shrink-0">
                  <span className="text-slate-400 font-black text-[13px]">
                    {(row.name || "?").slice(0, 1).toUpperCase()}
                  </span>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-slate-300 font-bold text-[13.5px] tracking-tight leading-tight truncate">{row.name}</p>
                  <p className="text-slate-500 text-[11px] leading-tight truncate">
                    {row.role_title || "—"}{row.end_date && <span> · fin {row.end_date}</span>}
                  </p>
                </div>
                <p className="text-slate-500 font-mono text-[13px] whitespace-nowrap">
                  {fmt(row.monthly_amount)} F
                </p>
                <button type="button" onClick={() => toggleActive(row)} className="sal-icon-btn hover:!bg-emerald-500/20 hover:!text-emerald-300" title="Réactiver">
                  <Check className="w-3.5 h-3.5" strokeWidth={2.4} />
                </button>
                <button type="button" onClick={() => removeItem(row)} className="sal-icon-btn hover:!bg-rose-500/30 hover:!text-rose-300" title="Supprimer">
                  <Trash2 className="w-3.5 h-3.5" strokeWidth={2.4} />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Modale fiche de paie */}
      <PayslipModal
        open={!!payslipFor}
        onClose={() => setPayslipFor(null)}
        salaryId={payslipFor}
        currentUser={currentUser}
      />
    </div>
  );
}
