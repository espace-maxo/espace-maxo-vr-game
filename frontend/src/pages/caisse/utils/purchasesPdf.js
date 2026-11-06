/**
 * purchasesPdf.js — Export PDF des achats d'un mois (fenêtre imprimable → Enregistrer en PDF).
 */
import axios from "axios";
import { toast } from "sonner";

const API = `${process.env.REACT_APP_BACKEND_URL}/api`;
const fmt = (v) => Math.round(v || 0).toLocaleString("fr-FR");
const MONTHS = ["Janvier", "Février", "Mars", "Avril", "Mai", "Juin", "Juillet", "Août", "Septembre", "Octobre", "Novembre", "Décembre"];
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const PAY_LABEL = { cash: "Espèces", especes: "Espèces", mobile: "Mobile Money", mobile_money: "Mobile Money", momo: "Mobile Money", bank: "Banque", virement: "Virement", cheque: "Chèque", credit: "Crédit fournisseur", wallet: "Porte-monnaie" };
const STATUS_LABEL = { approved: "Validé", completed: "Terminé", pending: "À valider", admin_review: "En validation", revision_requested: "À réviser", rejected: "Refusé", cancelled: "Annulé" };

const dateOf = (e) => (e.posting_date || e.created_at || e.approved_at || e.completed_at || "").slice(0, 10);
const frDate = (iso) => (iso ? new Date(iso).toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" }) : "—");

const sumBy = (list, keyFn) => {
  const m = {};
  for (const e of list) { const k = keyFn(e) || "Autre"; m[k] = (m[k] || 0) + Number(e.amount || 0); }
  return Object.entries(m).sort((a, b) => b[1] - a[1]);
};

const CSS = `
  @page { size: A4; margin: 12mm; }
  body { font-family: 'Segoe UI', Arial, sans-serif; color:#0f172a; margin:0; font-size:10.5px }
  header.main { padding:6px 0 10px; border-bottom:2px solid #0f172a; margin-bottom:12px; display:flex;justify-content:space-between;align-items:center }
  header.main h1 { margin:0;font-size:19px;letter-spacing:-0.02em }
  header.main .sub { color:#64748b;font-size:11px;margin-top:2px }
  h2 { font-size:12px;text-transform:uppercase;letter-spacing:0.1em;color:#475569;margin:16px 0 6px;border-left:4px solid #7c3aed;padding-left:8px }
  table { width:100%; border-collapse:collapse; }
  thead td { padding:5px 6px;font-size:9px;text-transform:uppercase;letter-spacing:0.08em;font-weight:700;color:#475569;background:#f1f5f9 }
  tbody td { padding:4.5px 6px;font-size:10px;border-bottom:1px solid #e2e8f0;vertical-align:top }
  tbody tr:nth-child(even) td { background:#fafafa }
  tfoot td { padding:6px;font-size:11px;font-weight:800;background:#f5f3ff;border-top:2px solid #5b21b6 }
  .mono { font-family: monospace } .r { text-align:right } .c { text-align:center }
  .kpis { display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-bottom:6px }
  .kpi { border:1px solid #cbd5e1;border-radius:6px;padding:8px 10px }
  .kpi .l { font-size:9px;text-transform:uppercase;letter-spacing:0.1em;color:#64748b;font-weight:700 }
  .kpi .v { font-size:15px;font-weight:800;font-family:monospace;margin-top:2px }
  .grid2 { display:grid;grid-template-columns:1fr 1fr;gap:14px }
  .muted { color:#94a3b8 } .pend { color:#b45309 }
  .bar { height:6px;background:#ede9fe;border-radius:3px;overflow:hidden } .bar i { display:block;height:100%;background:#7c3aed }
`;

export async function printMonthlyPurchasesPDF(ym) {
  const [y, m] = (ym || "").split("-").map(Number);
  if (!y || !m) { toast.error("Mois invalide"); return; }
  const period = `${MONTHS[m - 1]} ${y}`;
  const w = window.open("", "_blank");
  if (!w) { toast.error("Le navigateur a bloqué l'ouverture — autorisez les pop-ups"); return; }
  w.document.write(`<html><body style="font-family:sans-serif;padding:40px;color:#334155">Génération du PDF des achats de ${esc(period)}…</body></html>`);

  let all = [];
  try {
    const r = await axios.get(`${API}/expenses`, { params: { include_archived: true } });
    all = Array.isArray(r.data) ? r.data : r.data?.expenses || [];
  } catch { w.close(); toast.error("Impossible de charger les achats"); return; }

  const inMonth = all.filter((e) => dateOf(e).startsWith(ym) && !["rejected", "cancelled"].includes(e.status));
  if (inMonth.length === 0) { w.close(); toast.error(`Aucun achat pour ${period}`); return; }
  const done = inMonth.filter((e) => ["approved", "completed"].includes(e.status));
  const pending = inMonth.filter((e) => !["approved", "completed"].includes(e.status));
  const total = done.reduce((s, e) => s + Number(e.amount || 0), 0);
  const totalPending = pending.reduce((s, e) => s + Number(e.amount || 0), 0);
  const byCat = sumBy(done, (e) => e.category);
  const byPay = sumBy(done, (e) => PAY_LABEL[e.payment_mode] || e.payment_mode || "Non précisé");
  const bySup = sumBy(done, (e) => e.supplier_name || e.supplier).slice(0, 12);
  const byReq = sumBy(done, (e) => e.requested_by);
  const sorted = [...inMonth].sort((a, b) => dateOf(a).localeCompare(dateOf(b)));

  const row = (e, i) => {
    const items = Array.isArray(e.items) && e.items.length ? e.items.map((it) => `${esc(it.name || it.description || "")}${it.quantity ? ` ×${it.quantity}` : ""}`).join(", ") : "";
    const isDone = ["approved", "completed"].includes(e.status);
    return `<tr>
      <td class="muted">${i + 1}</td>
      <td class="mono">${frDate(dateOf(e))}${e.is_regularization ? '<br/><span class="muted" style="font-size:8.5px">régul.</span>' : ""}</td>
      <td><b>${esc(e.description || "—")}</b>${items ? `<br/><span class="muted" style="font-size:9px">${items}</span>` : ""}</td>
      <td>${esc(e.supplier_name || e.supplier || "—")}</td>
      <td>${esc(e.category || "—")}</td>
      <td>${esc(PAY_LABEL[e.payment_mode] || e.payment_mode || "—")}${e.funded_by_account_name ? `<br/><span class="muted" style="font-size:8.5px">${esc(e.funded_by_account_name)}</span>` : ""}</td>
      <td>${esc(e.requested_by || "—")}</td>
      <td class="c ${isDone ? "" : "pend"}">${STATUS_LABEL[e.status] || e.status}</td>
      <td class="r mono" style="font-weight:700;${isDone ? "" : "color:#b45309"}">${fmt(e.amount)}</td>
    </tr>`;
  };

  const sideTable = (title, entries, tot) => `
    <h2>${title}</h2>
    <table><tbody>${entries.map(([k, v]) => `<tr>
      <td style="width:45%"><b>${esc(k)}</b></td>
      <td style="width:35%"><div class="bar"><i style="width:${tot ? Math.round((v / tot) * 100) : 0}%"></i></div></td>
      <td class="r mono" style="font-weight:700">${fmt(v)} <span class="muted" style="font-size:8.5px">${tot ? Math.round((v / tot) * 100) : 0}%</span></td>
    </tr>`).join("")}</tbody></table>`;

  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Achats ${esc(period)}</title><style>${CSS}</style></head><body>
    <header class="main">
      <div>
        <h1>ESPACE MAXO — Achats &amp; Dépenses de ${esc(period)}</h1>
        <div class="sub">${inMonth.length} achat(s) · ${done.length} validé(s)/terminé(s) · ${pending.length} en attente · Édité le ${new Date().toLocaleString("fr-FR")}</div>
      </div>
      <div style="text-align:right;font-size:11px;color:#64748b">Total achats validés<br/><b style="color:#5b21b6;font-size:17px" class="mono">${fmt(total)} F CFA</b></div>
    </header>
    <div class="kpis">
      <div class="kpi"><div class="l">Achats validés</div><div class="v" style="color:#5b21b6">${fmt(total)} F</div><div class="muted" style="font-size:9px">${done.length} opération(s)</div></div>
      <div class="kpi"><div class="l">En attente de validation</div><div class="v" style="color:#b45309">${fmt(totalPending)} F</div><div class="muted" style="font-size:9px">${pending.length} opération(s)</div></div>
      <div class="kpi"><div class="l">Panier moyen</div><div class="v">${fmt(done.length ? total / done.length : 0)} F</div></div>
      <div class="kpi"><div class="l">Fournisseurs</div><div class="v">${new Set(done.map((e) => e.supplier_name || e.supplier).filter(Boolean)).size}</div></div>
    </div>
    <div class="grid2">
      <div>${sideTable("Répartition par catégorie", byCat, total)}</div>
      <div>${sideTable("Répartition par mode de paiement", byPay, total)}</div>
    </div>
    <div class="grid2">
      <div>${bySup.length ? sideTable("Principaux fournisseurs", bySup, total) : ""}</div>
      <div>${byReq.length ? sideTable("Par demandeur", byReq, total) : ""}</div>
    </div>
    <h2>Détail des achats — ${esc(period)}</h2>
    <table>
      <thead><tr><td>#</td><td>Date</td><td>Désignation</td><td>Fournisseur</td><td>Catégorie</td><td>Paiement</td><td>Demandeur</td><td class="c">Statut</td><td class="r">Montant (F)</td></tr></thead>
      <tbody>${sorted.map(row).join("")}</tbody>
      <tfoot>
        <tr><td colspan="8">TOTAL ACHATS VALIDÉS / TERMINÉS — ${esc(period.toUpperCase())}</td><td class="r mono" style="color:#5b21b6">${fmt(total)}</td></tr>
        ${pending.length ? `<tr><td colspan="8" style="font-weight:600;color:#b45309;background:#fffbeb">En attente de validation (non inclus dans le total)</td><td class="r mono" style="color:#b45309;background:#fffbeb">${fmt(totalPending)}</td></tr>` : ""}
      </tfoot>
    </table>
    <div style="display:flex;justify-content:space-between;margin-top:28px;font-size:10.5px">
      <div>Visa Direction<br/><br/><br/>______________________</div>
      <div>Visa Comptabilité<br/><br/><br/>______________________</div>
    </div>
    <p style="margin-top:16px;font-size:9px;color:#94a3b8;text-align:center">Espace Maxo SARL · Fijrosse, Cotonou · IFU 3202214184317 · RCCM RB/COT/22 B 32037<br/>Document confidentiel généré depuis Caisse Pro</p>
  </body></html>`;

  w.document.open(); w.document.write(html); w.document.close();
  setTimeout(() => { try { w.focus(); w.print(); } catch { /* fermé */ } }, 400);
}
