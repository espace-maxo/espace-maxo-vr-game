import { useState, useMemo } from "react";
import { useApp } from "@/App";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogClose } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";
import axios from "axios";
import { format, parseISO } from "date-fns";
import { fr } from "date-fns/locale";
import { 
  Plus, 
  CalendarDays, 
  ArrowDownLeft, 
  ArrowUpRight,
  Pencil,
  Trash2,
  Repeat,
  Play,
  Pause,
  Save
} from "lucide-react";

// Format currency in FCFA
const formatCurrency = (amount) => {
  if (amount === null || amount === undefined) return '0 FCFA';
  const formatted = new Intl.NumberFormat('fr-FR', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0
  }).format(Math.abs(amount));
  return `${formatted} FCFA`;
};

const frequencyLabels = {
  daily: "Quotidien",
  weekly: "Hebdomadaire",
  monthly: "Mensuel",
  yearly: "Annuel"
};

// Storage key for saved names
const SAVED_NAMES_KEY = 'fiscus_saved_expense_names';

const getSavedNames = () => {
  try {
    const saved = localStorage.getItem(SAVED_NAMES_KEY);
    return saved ? JSON.parse(saved) : {};
  } catch {
    return {};
  }
};

const saveNameToStorage = (categoryName, expenseName) => {
  const saved = getSavedNames();
  if (!saved[categoryName]) saved[categoryName] = [];
  if (!saved[categoryName].includes(expenseName)) {
    saved[categoryName].push(expenseName);
    localStorage.setItem(SAVED_NAMES_KEY, JSON.stringify(saved));
    return true;
  }
  return false;
};

// Default suggestions
const defaultSuggestions = {
  "Salaire": ["Salaire mensuel", "Prime"],
  "Loyer": ["Loyer mensuel"],
  "Électricité": ["Facture électricité"],
  "Abonnements": ["Internet", "Téléphone", "Netflix"],
  "Salaires agents de maison": ["Cuisinière", "Ménagère", "Jardinier", "Gardien"],
  "Salaires restaurant": ["Chef", "Serveur", "Caissier"],
  "Agents de sécurité": ["Vigile jour", "Vigile nuit"]
};

// Recurring Form
const RecurringForm = ({ recurring, categories, onSave, onClose }) => {
  const [formData, setFormData] = useState({
    description: recurring?.description || "",
    amount: recurring?.amount || "",
    type: recurring?.type || "expense",
    category_id: recurring?.category_id || "",
    frequency: recurring?.frequency || "monthly",
    start_date: recurring?.start_date || format(new Date(), "yyyy-MM-dd"),
    end_date: recurring?.end_date || "",
    is_active: recurring?.is_active ?? true
  });
  const [startDateOpen, setStartDateOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [savedNames, setSavedNames] = useState(getSavedNames());

  const filteredCategories = categories.filter(c => c.type === formData.type);
  const selectedCategory = categories.find(c => c.id === formData.category_id);
  const categoryName = selectedCategory?.name || "";
  const defaultItems = defaultSuggestions[categoryName] || [];
  const savedItems = savedNames[categoryName] || [];
  const allSuggestions = [...new Set([...defaultItems, ...savedItems])];
  const filteredSuggestions = formData.description 
    ? allSuggestions.filter(item => item.toLowerCase().includes(formData.description.toLowerCase()))
    : allSuggestions;
  const isNewName = formData.description.trim() && !allSuggestions.some(s => s.toLowerCase() === formData.description.toLowerCase().trim());

  const handleCategoryChange = (categoryId) => {
    setFormData({ ...formData, category_id: categoryId, description: "" });
  };

  const handleSaveName = () => {
    if (selectedCategory && formData.description.trim()) {
      if (saveNameToStorage(selectedCategory.name, formData.description.trim())) {
        setSavedNames(getSavedNames());
        toast.success(`"${formData.description}" enregistré !`);
      }
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.description || !formData.amount || !formData.category_id) {
      toast.error("Veuillez remplir tous les champs obligatoires");
      return;
    }
    setLoading(true);
    try {
      await onSave({ ...formData, amount: parseFloat(formData.amount), end_date: formData.end_date || null });
      onClose();
    } catch (error) {
      toast.error("Erreur lors de l'enregistrement");
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {/* Type Toggle */}
      <div className="flex gap-2">
        <Button type="button" data-testid="recurring-type-income" variant={formData.type === "income" ? "default" : "outline"} className="flex-1" onClick={() => setFormData({ ...formData, type: "income", category_id: "", description: "" })}>
          <ArrowDownLeft className="w-4 h-4 mr-2" />Revenu
        </Button>
        <Button type="button" data-testid="recurring-type-expense" variant={formData.type === "expense" ? "default" : "outline"} className={`flex-1 ${formData.type === "expense" ? "bg-destructive hover:bg-destructive/90" : ""}`} onClick={() => setFormData({ ...formData, type: "expense", category_id: "", description: "" })}>
          <ArrowUpRight className="w-4 h-4 mr-2" />Dépense
        </Button>
      </div>

      {/* Category */}
      <div className="space-y-2">
        <Label>Catégorie *</Label>
        <Select value={formData.category_id} onValueChange={handleCategoryChange}>
          <SelectTrigger data-testid="recurring-category-select"><SelectValue placeholder="Sélectionner une catégorie" /></SelectTrigger>
          <SelectContent>
            {filteredCategories.map((cat) => (
              <SelectItem key={cat.id} value={cat.id}>
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded-full" style={{ backgroundColor: cat.color }} />{cat.name}
                </div>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* Description - Free text with suggestions */}
      <div className="space-y-2">
        <Label>Nom *</Label>
        <div className="relative">
          <Input data-testid="recurring-description" value={formData.description} onChange={(e) => { setFormData({ ...formData, description: e.target.value }); setShowSuggestions(true); }} onFocus={() => setShowSuggestions(true)} onBlur={() => setTimeout(() => setShowSuggestions(false), 200)} placeholder={formData.category_id ? "Tapez le nom..." : "Choisir d'abord une catégorie"} disabled={!formData.category_id} autoComplete="off" />
          {showSuggestions && formData.category_id && filteredSuggestions.length > 0 && (
            <div className="absolute z-50 top-full left-0 right-0 mt-1 bg-white border border-border rounded-lg shadow-lg max-h-40 overflow-y-auto">
              {filteredSuggestions.slice(0, 6).map((item, index) => (
                <button key={index} type="button" className="w-full px-3 py-2 text-left text-sm hover:bg-muted transition-colors" onMouseDown={(e) => { e.preventDefault(); setFormData({ ...formData, description: item }); setShowSuggestions(false); }}>{item}</button>
              ))}
            </div>
          )}
        </div>
        {isNewName && selectedCategory && (
          <Button type="button" variant="outline" size="sm" className="mt-2 text-xs gap-1 border-dashed" onClick={handleSaveName} data-testid="save-recurring-name-btn">
            <Save className="w-3 h-3" />Enregistrer pour plus tard
          </Button>
        )}
      </div>

      {/* Amount */}
      <div className="space-y-2">
        <Label>Montant (FCFA) *</Label>
        <Input data-testid="recurring-amount" type="number" step="1" min="0" value={formData.amount} onChange={(e) => setFormData({ ...formData, amount: e.target.value })} placeholder="0" />
      </div>

      {/* Frequency */}
      <div className="space-y-2">
        <Label>Fréquence</Label>
        <Select value={formData.frequency} onValueChange={(value) => setFormData({ ...formData, frequency: value })}>
          <SelectTrigger data-testid="recurring-frequency-select"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="daily">Quotidien</SelectItem>
            <SelectItem value="weekly">Hebdomadaire</SelectItem>
            <SelectItem value="monthly">Mensuel</SelectItem>
            <SelectItem value="yearly">Annuel</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Start Date */}
      <div className="space-y-2">
        <Label>Date de début</Label>
        <Popover open={startDateOpen} onOpenChange={setStartDateOpen}>
          <PopoverTrigger asChild>
            <Button variant="outline" data-testid="recurring-start-date" className="w-full justify-start text-left font-normal">
              <CalendarDays className="mr-2 h-4 w-4" />{format(parseISO(formData.start_date), "PPP", { locale: fr })}
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-auto p-0" align="start">
            <Calendar mode="single" selected={parseISO(formData.start_date)} onSelect={(date) => { if (date) { setFormData({ ...formData, start_date: format(date, "yyyy-MM-dd") }); setStartDateOpen(false); } }} locale={fr} initialFocus />
          </PopoverContent>
        </Popover>
      </div>

      {/* Active Toggle */}
      <div className="flex items-center justify-between">
        <Label htmlFor="is_active">Actif</Label>
        <Switch id="is_active" data-testid="recurring-active-switch" checked={formData.is_active} onCheckedChange={(checked) => setFormData({ ...formData, is_active: checked })} />
      </div>

      {/* Submit */}
      <div className="flex gap-2 pt-4">
        <DialogClose asChild><Button type="button" variant="outline" className="flex-1">Annuler</Button></DialogClose>
        <Button type="submit" data-testid="save-recurring-btn" className="flex-1" disabled={loading}>{loading ? "Enregistrement..." : recurring ? "Modifier" : "Créer"}</Button>
      </div>
    </form>
  );
};

// Recurring Card
const RecurringCard = ({ recurring, category, onEdit, onDelete, onGenerate }) => {
  const isExpense = recurring.type === 'expense';
  
  return (
    <Card className={`bento-card group ${!recurring.is_active ? 'opacity-60' : ''}`} data-testid={`recurring-card-${recurring.id}`}>
      <CardContent className="p-4">
        <div className="flex items-start gap-4">
          <div className={`p-3 rounded-xl ${isExpense ? 'bg-destructive/10' : 'bg-primary/10'}`}>
            <Repeat className={`w-6 h-6 ${isExpense ? 'text-destructive' : 'text-primary'}`} />
          </div>
          
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2">
              <p className="font-medium truncate">{recurring.description}</p>
              {!recurring.is_active && <span className="text-xs bg-muted px-2 py-0.5 rounded-full">Inactif</span>}
            </div>
            <div className="flex items-center gap-2 mt-1">
              {category && (<><span className="w-2 h-2 rounded-full" style={{ backgroundColor: category.color }} /><span className="text-xs text-muted-foreground">{category.name}</span></>)}
              <span className="text-xs text-muted-foreground">•</span>
              <span className="text-xs text-muted-foreground">{frequencyLabels[recurring.frequency]}</span>
            </div>
            <div className="flex items-center gap-4 mt-2">
              <div>
                <p className="text-xs text-muted-foreground">Prochaine</p>
                <p className="text-sm font-medium">{recurring.next_due_date ? format(parseISO(recurring.next_due_date), "d MMM", { locale: fr }) : "-"}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Montant</p>
                <p className={`text-sm font-semibold ${isExpense ? 'text-destructive' : 'text-primary'}`}>{isExpense ? '-' : '+'}{formatCurrency(recurring.amount)}</p>
              </div>
            </div>
          </div>
          
          <div className="flex flex-col items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
            <Button size="icon" variant="ghost" data-testid={`generate-recurring-${recurring.id}`} onClick={() => onGenerate(recurring.id)} className="h-8 w-8" title="Générer"><Play className="w-4 h-4" /></Button>
            <Button size="icon" variant="ghost" data-testid={`edit-recurring-${recurring.id}`} onClick={() => onEdit(recurring)} className="h-8 w-8"><Pencil className="w-4 h-4" /></Button>
            <Button size="icon" variant="ghost" data-testid={`delete-recurring-${recurring.id}`} onClick={() => onDelete(recurring.id)} className="h-8 w-8 text-destructive hover:text-destructive"><Trash2 className="w-4 h-4" /></Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
};

export default function Recurring() {
  const { recurring, categories, loading, fetchData, API } = useApp();
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingRecurring, setEditingRecurring] = useState(null);

  const categoryMap = useMemo(() => {
    const map = {};
    categories.forEach(c => map[c.id] = c);
    return map;
  }, [categories]);

  const activeRecurring = recurring.filter(r => r.is_active);
  const inactiveRecurring = recurring.filter(r => !r.is_active);

  const handleSave = async (data) => {
    if (editingRecurring) {
      await axios.put(`${API}/recurring/${editingRecurring.id}`, data);
      toast.success("Récurrence modifiée");
    } else {
      await axios.post(`${API}/recurring`, data);
      toast.success("Récurrence créée");
    }
    setEditingRecurring(null);
    fetchData();
  };

  const handleDelete = async (id) => {
    if (window.confirm("Supprimer cette récurrence ?")) {
      await axios.delete(`${API}/recurring/${id}`);
      toast.success("Récurrence supprimée");
      fetchData();
    }
  };

  const handleEdit = (rec) => { setEditingRecurring(rec); setIsFormOpen(true); };

  const handleGenerate = async (id) => {
    try {
      await axios.post(`${API}/recurring/${id}/generate`);
      toast.success("Transaction générée");
      fetchData();
    } catch (error) {
      toast.error("Erreur lors de la génération");
    }
  };

  if (loading) {
    return (
      <div className="space-y-6 animate-fade-in" data-testid="recurring-loading">
        <Skeleton className="h-8 w-48" />
        <div className="space-y-4"><Skeleton className="h-32" /><Skeleton className="h-32" /></div>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-in" data-testid="recurring-page">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl lg:text-3xl font-heading font-bold text-foreground">Récurrence</h1>
          <p className="text-muted-foreground mt-1">Transactions automatiques</p>
        </div>
        
        <Dialog open={isFormOpen} onOpenChange={(open) => { setIsFormOpen(open); if (!open) setEditingRecurring(null); }}>
          <DialogTrigger asChild>
            <Button data-testid="add-recurring-btn" className="gap-2"><Plus className="w-4 h-4" />Nouvelle récurrence</Button>
          </DialogTrigger>
          <DialogContent className="sm:max-w-md max-h-[90vh] overflow-y-auto">
            <DialogHeader><DialogTitle className="font-heading">{editingRecurring ? "Modifier" : "Nouvelle récurrence"}</DialogTitle></DialogHeader>
            <RecurringForm recurring={editingRecurring} categories={categories} onSave={handleSave} onClose={() => { setIsFormOpen(false); setEditingRecurring(null); }} />
          </DialogContent>
        </Dialog>
      </div>

      {/* Active */}
      <div>
        <div className="flex items-center gap-2 mb-4">
          <div className="p-2 bg-primary/10 rounded-lg"><Play className="w-5 h-5 text-primary" /></div>
          <h2 className="text-lg font-heading font-semibold">Actives</h2>
          <span className="text-sm text-muted-foreground">({activeRecurring.length})</span>
        </div>
        
        {activeRecurring.length === 0 ? (
          <Card className="bento-card">
            <CardContent className="p-8 text-center">
              <div className="w-16 h-16 mx-auto mb-4 bg-muted rounded-full flex items-center justify-center"><Repeat className="w-8 h-8 text-muted-foreground" /></div>
              <p className="text-muted-foreground">Aucune récurrence</p>
              <Button className="mt-4" onClick={() => setIsFormOpen(true)} data-testid="add-first-recurring-btn"><Plus className="w-4 h-4 mr-2" />Créer</Button>
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {activeRecurring.map((rec) => (
              <RecurringCard key={rec.id} recurring={rec} category={categoryMap[rec.category_id]} onEdit={handleEdit} onDelete={handleDelete} onGenerate={handleGenerate} />
            ))}
          </div>
        )}
      </div>

      {/* Inactive */}
      {inactiveRecurring.length > 0 && (
        <div>
          <div className="flex items-center gap-2 mb-4">
            <div className="p-2 bg-muted rounded-lg"><Pause className="w-5 h-5 text-muted-foreground" /></div>
            <h2 className="text-lg font-heading font-semibold">Inactives</h2>
            <span className="text-sm text-muted-foreground">({inactiveRecurring.length})</span>
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {inactiveRecurring.map((rec) => (
              <RecurringCard key={rec.id} recurring={rec} category={categoryMap[rec.category_id]} onEdit={handleEdit} onDelete={handleDelete} onGenerate={handleGenerate} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
