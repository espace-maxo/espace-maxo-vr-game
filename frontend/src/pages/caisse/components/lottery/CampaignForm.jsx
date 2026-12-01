import React, { useState } from "react";
import axios from "axios";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Plus, Trash2, Save, Loader2, Trophy } from "lucide-react";
import { API, POOL_META, poolLabel } from "./lotteryUtils";

const today = () => new Date().toISOString().slice(0, 10);
const plusDays = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

const emptyForm = () => ({
  name: "Tirage au sort Espace Maxo",
  description: "",
  start_date: today(),
  end_date: plusDays(30),
  standard_min: 2000,
  premium_min: 5000,
  prizes: { standard: [{ rank: 1, label: "" }], premium: [{ rank: 1, label: "" }] },
  pool_labels: { standard: "STANDARD", premium: "PREMIUM" },
});

const PrizeList = ({ pool, label, prizes, onChange, lockStructure }) => {
  const meta = POOL_META[pool];
  const set = (list) => onChange(list.map((p, i) => ({ ...p, rank: i + 1 })));
  return (
    <div className={`rounded-xl border ${meta.border} ${meta.bg} p-3 space-y-2`} data-testid={`prizes-${pool}`}>
      <div className="flex items-center justify-between">
        <p className={`text-xs font-black uppercase tracking-wider ${meta.text} flex items-center gap-1`}><Trophy className="w-3.5 h-3.5" /> Lots {label}</p>
        <span className="text-[11px] text-slate-400">{prizes.length} gagnant{prizes.length > 1 ? "s" : ""}</span>
      </div>
      {prizes.map((p, i) => (
        <div key={i} className="flex items-center gap-2">
          <span className="w-8 h-9 grid place-items-center rounded-lg bg-slate-900/70 text-slate-300 text-xs font-bold shrink-0">{i + 1}{i === 0 ? "er" : "e"}</span>
          <Input value={p.label} onChange={(e) => set(prizes.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} placeholder={`Lot n°${i + 1} (ex : Bon repas 10 000 F)`} className="h-9 bg-slate-900 border-slate-600 text-white text-sm" data-testid={`prize-${pool}-${i}`} />
          {!lockStructure && (
            <Button type="button" size="icon" variant="ghost" onClick={() => set(prizes.filter((_, j) => j !== i))} className="h-9 w-9 text-red-400 hover:bg-red-500/10"><Trash2 className="w-4 h-4" /></Button>
          )}
        </div>
      ))}
      {!lockStructure && (
        <Button type="button" size="sm" variant="outline" onClick={() => set([...prizes, { rank: prizes.length + 1, label: "" }])} className="w-full h-9 border-dashed border-slate-600 text-slate-300" data-testid={`add-prize-${pool}`}>
          <Plus className="w-4 h-4 mr-1" /> Ajouter un lot
        </Button>
      )}
    </div>
  );
};

const CampaignForm = ({ campaign, currentUser, onSaved, onCancel }) => {
  const [form, setForm] = useState(() => (campaign ? {
    name: campaign.name, description: campaign.description || "", start_date: campaign.start_date, end_date: campaign.end_date,
    standard_min: campaign.standard_min, premium_min: campaign.premium_min,
    prizes: { standard: campaign.prizes?.standard || [], premium: campaign.prizes?.premium || [] },
    pool_labels: { standard: poolLabel(campaign, "standard"), premium: poolLabel(campaign, "premium") },
  } : emptyForm()));
  const [saving, setSaving] = useState(false);
  const locked = campaign?.status === "drawn";
  const upd = (p) => setForm((f) => ({ ...f, ...p }));

  const save = async () => {
    if (!form.name.trim()) return toast.error("Donnez un nom à la campagne");
    const prizes = { standard: form.prizes.standard.filter((p) => p.label.trim()), premium: form.prizes.premium.filter((p) => p.label.trim()) };
    if (!prizes.standard.length && !prizes.premium.length) return toast.error("Ajoutez au moins un lot");
    if (!form.pool_labels.standard.trim() || !form.pool_labels.premium.trim()) return toast.error("Donnez un nom à chaque type de ticket");
    setSaving(true);
    try {
      const payload = { ...form, standard_min: Number(form.standard_min), premium_min: Number(form.premium_min), prizes, created_by: currentUser?.full_name || currentUser?.username || "Administrateur" };
      const res = campaign
        ? await axios.put(`${API}/lottery/campaigns/${campaign.id}`, payload)
        : await axios.post(`${API}/lottery/campaigns`, payload);
      const extra = res.data?.extra_winners || [];
      toast.success(campaign ? "Campagne mise à jour — nouveaux noms appliqués partout (reçus, page publique, écran)" : "Campagne lancée ! Les tickets sont désormais émis automatiquement.");
      if (extra.length) toast.info(`🎉 ${extra.length} lot${extra.length > 1 ? "s" : ""} ajouté${extra.length > 1 ? "s" : ""} : gagnant${extra.length > 1 ? "s" : ""} tiré${extra.length > 1 ? "s" : ""} parmi les tickets non gagnants → ${extra.map((w) => w.ticket_number).join(", ")}`, { duration: 12000 });
      onSaved?.(res.data.campaign);
    } catch (err) {
      toast.error(err?.response?.data?.detail || "Erreur lors de l'enregistrement");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="rounded-2xl border border-slate-700 bg-slate-900/60 p-4 space-y-4" data-testid="campaign-form">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="sm:col-span-2">
          <Label className="text-slate-400 text-xs">Nom de la campagne</Label>
          <Input value={form.name} onChange={(e) => upd({ name: e.target.value })} className="h-10 bg-slate-900 border-slate-600 text-white" data-testid="campaign-name" />
        </div>
        <div>
          <Label className="text-sky-300 text-xs">Nom du ticket de base (ex : STANDARD, BRONZE…)</Label>
          <Input value={form.pool_labels.standard} maxLength={30} onChange={(e) => upd({ pool_labels: { ...form.pool_labels, standard: e.target.value } })} className="h-10 bg-slate-900 border-slate-600 text-white font-bold uppercase" data-testid="campaign-label-standard" />
        </div>
        <div>
          <Label className="text-amber-300 text-xs">Nom du ticket supérieur (ex : PREMIUM, GOLD, VIP…)</Label>
          <Input value={form.pool_labels.premium} maxLength={30} onChange={(e) => upd({ pool_labels: { ...form.pool_labels, premium: e.target.value } })} className="h-10 bg-slate-900 border-slate-600 text-white font-bold uppercase" data-testid="campaign-label-premium" />
        </div>
        <div>
          <Label className="text-slate-400 text-xs">Début</Label>
          <Input type="date" value={form.start_date} disabled={locked} onChange={(e) => upd({ start_date: e.target.value })} className="h-10 bg-slate-900 border-slate-600 text-white" data-testid="campaign-start" />
        </div>
        <div>
          <Label className="text-slate-400 text-xs">Fin de campagne (date du tirage)</Label>
          <Input type="date" value={form.end_date} disabled={locked} onChange={(e) => upd({ end_date: e.target.value })} className="h-10 bg-slate-900 border-slate-600 text-white" data-testid="campaign-end" />
        </div>
        <div>
          <Label className="text-sky-300 text-xs">Achat minimum ticket {form.pool_labels.standard || "STANDARD"} (F)</Label>
          <Input type="number" inputMode="numeric" value={form.standard_min} disabled={locked} onChange={(e) => upd({ standard_min: e.target.value })} className="h-10 bg-slate-900 border-slate-600 text-white" data-testid="campaign-standard-min" />
        </div>
        <div>
          <Label className="text-amber-300 text-xs">Achat minimum ticket {form.pool_labels.premium || "PREMIUM"} (F)</Label>
          <Input type="number" inputMode="numeric" value={form.premium_min} disabled={locked} onChange={(e) => upd({ premium_min: e.target.value })} className="h-10 bg-slate-900 border-slate-600 text-white" data-testid="campaign-premium-min" />
        </div>
        <div className="sm:col-span-2">
          <Label className="text-slate-400 text-xs">Message public (facultatif)</Label>
          <Input value={form.description} onChange={(e) => upd({ description: e.target.value })} placeholder="Ex : Tirage le 31 décembre à 20h dans la salle !" className="h-10 bg-slate-900 border-slate-600 text-white" data-testid="campaign-description" />
        </div>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <PrizeList pool="standard" label={form.pool_labels.standard || "STANDARD"} prizes={form.prizes.standard} onChange={(l) => upd({ prizes: { ...form.prizes, standard: l } })} />
        <PrizeList pool="premium" label={form.pool_labels.premium || "PREMIUM"} prizes={form.prizes.premium} onChange={(l) => upd({ prizes: { ...form.prizes, premium: l } })} />
      </div>
      {locked && <p className="text-xs text-amber-300/90" data-testid="locked-note">Tirage déjà effectué : vous pouvez renommer la campagne, les types de tickets et les lots, retirer un lot (son gagnant est retiré) ou en ajouter (un gagnant complémentaire est tiré aussitôt parmi les tickets non gagnants). Les dates et seuils ne changent plus.</p>}
      <div className="flex justify-end gap-2">
        {onCancel && <Button variant="outline" onClick={onCancel} className="border-slate-600 text-slate-300" data-testid="campaign-cancel">Annuler</Button>}
        <Button onClick={save} disabled={saving} className="bg-rose-600 hover:bg-rose-700 font-semibold" data-testid="campaign-save">
          {saving ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : <Save className="w-4 h-4 mr-1" />} {campaign ? "Enregistrer" : "Lancer la campagne"}
        </Button>
      </div>
    </div>
  );
};

export default CampaignForm;
