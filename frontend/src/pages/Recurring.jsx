import { useState, useMemo } from "react";
import { useApp } from "@/App";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
  Pause
} from "lucide-react";

// Format currency in FCFA
const formatCurrency = (amount) => {
  return new Intl.NumberFormat('fr-FR', {
    style: 'currency',
    currency: 'XOF',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0
  }).format(amount);
};

const frequencyLabels = {
  daily: "Quotidien",
  weekly: "Hebdomadaire",
  monthly: "Mensuel",
  yearly: "Annuel"
};

// Liste exhaustive des dépenses par catégorie
const expenseItems = {
  // Revenus
  "Salaire": ["Salaire mensuel", "Prime", "13ème mois", "Bonus performance"],
  "Freelance": ["Mission consulting", "Projet web", "Formation donnée", "Prestation service"],
  "Investissements": ["Dividendes", "Intérêts bancaires", "Plus-value", "Loyers perçus"],
  "Autres revenus": ["Remboursement", "Cadeau reçu", "Vente occasion", "Allocation"],
  
  // Dépenses maison
  "Loyer": ["Loyer mensuel", "Charges locatives", "Caution", "Frais agence"],
  "Électricité": ["Facture électricité", "Compteur prépayé", "Recharge électricité"],
  "Courses": ["Supermarché", "Marché", "Épicerie", "Boulangerie", "Boucherie", "Poissonnerie", "Fruits et légumes"],
  "Transport": ["Taxi", "Bus", "Carburant", "Péage", "Parking", "Entretien véhicule", "Lavage voiture"],
  "Santé": ["Consultation médecin", "Médicaments", "Analyses", "Radiologie", "Hospitalisation", "Lunettes", "Dentiste"],
  "Loisirs": ["Restaurant", "Cinéma", "Sortie", "Sport", "Voyage", "Hôtel", "Cadeau offert"],
  "Abonnements": ["Internet", "Téléphone", "Canal+", "Netflix", "Spotify", "Salle de sport", "Journal"],
  "Autres dépenses": ["Divers", "Imprévu", "Don", "Cotisation", "Amende"],
  
  // Catégories personnalisées
  "Salaires agents de maison": [
    "Cuisinière", 
    "Ménagère", 
    "Jardinier", 
    "Gardien", 
    "Nounou", 
    "Chauffeur personnel",
    "Blanchisseuse",
    "Boy/Domestique",
    "Prime agent maison",
    "Avance salaire agent"
  ],
  "Salaires restaurant": [
    "Chef cuisinier",
    "Commis de cuisine", 
    "Serveur/Serveuse",
    "Caissier/Caissière",
    "Plongeur",
    "Gérant restaurant",
    "Agent d'entretien resto",
    "Prime personnel resto",
    "Avance salaire resto"
  ],
  "Agents de sécurité": [
    "Vigile jour",
    "Vigile nuit",
    "Chef sécurité",
    "Agent de sécurité",
    "Gardien de nuit",
    "Prime sécurité",
    "Tenue sécurité",
    "Équipement sécurité"
  ],
  "Pharmacie": [
    "Médicaments",
    "Ordonnance",
    "Vitamines",
    "Paracétamol",
    "Antibiotiques",
    "Sirop",
    "Pommade",
    "Pansements",
    "Désinfectant",
    "Thermomètre",
    "Préservatifs",
    "Couches bébé",
    "Lait bébé"
  ],
  "Essence MAZDA": [
    "Plein essence MAZDA",
    "Demi-plein MAZDA",
    "Vidange MAZDA",
    "Pneus MAZDA",
    "Réparation MAZDA",
    "Assurance MAZDA",
    "Visite technique MAZDA",
    "Lavage MAZDA",
    "Batterie MAZDA"
  ],
  "Essence RAV4": [
    "Plein essence RAV4",
    "Demi-plein RAV4",
    "Vidange RAV4",
    "Pneus RAV4",
    "Réparation RAV4",
    "Assurance RAV4",
    "Visite technique RAV4",
    "Lavage RAV4",
    "Batterie RAV4"
  ],
  "Nikeland": [
    "Chaussures Nike",
    "Vêtements Nike",
    "Accessoires Nike",
    "Sac Nike",
    "Casquette Nike",
    "Chaussettes Nike",
    "Survêtement Nike",
    "Maillot Nike"
  ]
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
  const [endDateOpen, setEndDateOpen] = useState(false);
  const [loading, setLoading] = useState(false);

  const filteredCategories = categories.filter(c => c.type === formData.type);

  // Get expense items for selected category
  const selectedCategory = categories.find(c => c.id === formData.category_id);
  const availableItems = selectedCategory ? (expenseItems[selectedCategory.name] || [selectedCategory.name]) : [];

  // Auto-fill description when category is selected
  const handleCategoryChange = (categoryId) => {
    setFormData({ 
      ...formData, 
      category_id: categoryId,
      description: "" // Reset description when category changes
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    
    if (!formData.description || !formData.amount || !formData.category_id) {
      toast.error("Veuillez remplir tous les champs obligatoires");
      return;
    }

    setLoading(true);
    try {
      const data = {
        ...formData,
        amount: parseFloat(formData.amount),
        end_date: formData.end_date || null
      };
      await onSave(data);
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
        <Button
          type="button"
          data-testid="recurring-type-income"
          variant={formData.type === "income" ? "default" : "outline"}
          className={`flex-1 ${formData.type === "income" ? "bg-primary" : ""}`}
          onClick={() => setFormData({ ...formData, type: "income", category_id: "" })}
        >
          <ArrowDownLeft className="w-4 h-4 mr-2" />
          Revenu
        </Button>
        <Button
          type="button"
          data-testid="recurring-type-expense"
          variant={formData.type === "expense" ? "default" : "outline"}
          className={`flex-1 ${formData.type === "expense" ? "bg-destructive hover:bg-destructive/90" : ""}`}
          onClick={() => setFormData({ ...formData, type: "expense", category_id: "" })}
        >
          <ArrowUpRight className="w-4 h-4 mr-2" />
          Dépense
        </Button>
      </div>

      {/* Description - Now a Select dropdown */}
      <div className="space-y-2">
        <Label>Nom de la dépense *</Label>
        <Select
          value={formData.description}
          onValueChange={(value) => setFormData({ ...formData, description: value })}
          disabled={!formData.category_id}
        >
          <SelectTrigger data-testid="recurring-description-select">
            <SelectValue placeholder={formData.category_id ? "Sélectionner une dépense" : "Choisir d'abord une catégorie"} />
          </SelectTrigger>
          <SelectContent>
            {availableItems.map((item) => (
              <SelectItem key={item} value={item}>
                {item}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* Amount */}
      <div className="space-y-2">
        <Label htmlFor="amount">Montant (FCFA) *</Label>
        <Input
          id="amount"
          data-testid="recurring-amount"
          type="number"
          step="1"
          min="0"
          value={formData.amount}
          onChange={(e) => setFormData({ ...formData, amount: e.target.value })}
          placeholder="0"
        />
      </div>

      {/* Category */}
      <div className="space-y-2">
        <Label>Catégorie *</Label>
        <Select
          value={formData.category_id}
          onValueChange={handleCategoryChange}
        >
          <SelectTrigger data-testid="recurring-category-select">
            <SelectValue placeholder="Sélectionner une catégorie" />
          </SelectTrigger>
          <SelectContent>
            {filteredCategories.map((cat) => (
              <SelectItem key={cat.id} value={cat.id}>
                <div className="flex items-center gap-2">
                  <span 
                    className="w-3 h-3 rounded-full" 
                    style={{ backgroundColor: cat.color }}
                  />
                  {cat.name}
                </div>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* Frequency */}
      <div className="space-y-2">
        <Label>Fréquence</Label>
        <Select
          value={formData.frequency}
          onValueChange={(value) => setFormData({ ...formData, frequency: value })}
        >
          <SelectTrigger data-testid="recurring-frequency-select">
            <SelectValue />
          </SelectTrigger>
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
            <Button
              variant="outline"
              data-testid="recurring-start-date"
              className="w-full justify-start text-left font-normal"
            >
              <CalendarDays className="mr-2 h-4 w-4" />
              {format(parseISO(formData.start_date), "PPP", { locale: fr })}
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-auto p-0" align="start">
            <Calendar
              mode="single"
              selected={parseISO(formData.start_date)}
              onSelect={(date) => {
                if (date) {
                  setFormData({ ...formData, start_date: format(date, "yyyy-MM-dd") });
                  setStartDateOpen(false);
                }
              }}
              locale={fr}
              initialFocus
            />
          </PopoverContent>
        </Popover>
      </div>

      {/* End Date (optional) */}
      <div className="space-y-2">
        <Label>Date de fin (optionnel)</Label>
        <Popover open={endDateOpen} onOpenChange={setEndDateOpen}>
          <PopoverTrigger asChild>
            <Button
              variant="outline"
              data-testid="recurring-end-date"
              className="w-full justify-start text-left font-normal"
            >
              <CalendarDays className="mr-2 h-4 w-4" />
              {formData.end_date 
                ? format(parseISO(formData.end_date), "PPP", { locale: fr })
                : "Aucune date de fin"
              }
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-auto p-0" align="start">
            <Calendar
              mode="single"
              selected={formData.end_date ? parseISO(formData.end_date) : undefined}
              onSelect={(date) => {
                if (date) {
                  setFormData({ ...formData, end_date: format(date, "yyyy-MM-dd") });
                } else {
                  setFormData({ ...formData, end_date: "" });
                }
                setEndDateOpen(false);
              }}
              locale={fr}
              initialFocus
            />
            <div className="p-2 border-t">
              <Button 
                variant="ghost" 
                size="sm" 
                className="w-full"
                onClick={() => {
                  setFormData({ ...formData, end_date: "" });
                  setEndDateOpen(false);
                }}
              >
                Supprimer la date de fin
              </Button>
            </div>
          </PopoverContent>
        </Popover>
      </div>

      {/* Active Toggle */}
      <div className="flex items-center justify-between">
        <Label htmlFor="is_active">Actif</Label>
        <Switch
          id="is_active"
          data-testid="recurring-active-switch"
          checked={formData.is_active}
          onCheckedChange={(checked) => setFormData({ ...formData, is_active: checked })}
        />
      </div>

      {/* Submit */}
      <div className="flex gap-2 pt-4">
        <DialogClose asChild>
          <Button type="button" variant="outline" className="flex-1">
            Annuler
          </Button>
        </DialogClose>
        <Button 
          type="submit" 
          data-testid="save-recurring-btn"
          className="flex-1"
          disabled={loading}
        >
          {loading ? "Enregistrement..." : recurring ? "Modifier" : "Créer"}
        </Button>
      </div>
    </form>
  );
};

// Recurring Card
const RecurringCard = ({ recurring, category, onEdit, onDelete, onGenerate }) => {
  const isExpense = recurring.type === 'expense';
  
  return (
    <Card 
      className={`bento-card card-hover group ${!recurring.is_active ? 'opacity-60' : ''}`}
      data-testid={`recurring-card-${recurring.id}`}
    >
      <CardContent className="p-4">
        <div className="flex items-start gap-4">
          <div className={`p-3 rounded-xl ${isExpense ? 'bg-destructive/10' : 'bg-primary/10'}`}>
            <Repeat 
              className={`w-6 h-6 ${isExpense ? 'text-destructive' : 'text-primary'}`}
            />
          </div>
          
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2">
              <p className="font-medium truncate">{recurring.description}</p>
              {!recurring.is_active && (
                <span className="text-xs bg-muted px-2 py-0.5 rounded-full">Inactif</span>
              )}
            </div>
            
            <div className="flex items-center gap-2 mt-1">
              {category && (
                <>
                  <span 
                    className="w-2 h-2 rounded-full" 
                    style={{ backgroundColor: category.color }}
                  />
                  <span className="text-xs text-muted-foreground">{category.name}</span>
                </>
              )}
              <span className="text-xs text-muted-foreground">•</span>
              <span className="text-xs text-muted-foreground">
                {frequencyLabels[recurring.frequency]}
              </span>
            </div>
            
            <div className="flex items-center gap-4 mt-2">
              <div>
                <p className="text-xs text-muted-foreground">Prochaine échéance</p>
                <p className="text-sm font-medium">
                  {recurring.next_due_date 
                    ? format(parseISO(recurring.next_due_date), "d MMM yyyy", { locale: fr })
                    : "Non définie"
                  }
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Montant</p>
                <p className={`text-sm font-semibold ${isExpense ? 'text-destructive' : 'text-primary'}`}>
                  {isExpense ? '-' : '+'}{formatCurrency(recurring.amount)}
                </p>
              </div>
            </div>
          </div>
          
          <div className="flex flex-col items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
            <Button
              size="icon"
              variant="ghost"
              data-testid={`generate-recurring-${recurring.id}`}
              onClick={() => onGenerate(recurring.id)}
              className="h-8 w-8"
              title="Générer la transaction"
            >
              <Play className="w-4 h-4" />
            </Button>
            <Button
              size="icon"
              variant="ghost"
              data-testid={`edit-recurring-${recurring.id}`}
              onClick={() => onEdit(recurring)}
              className="h-8 w-8"
            >
              <Pencil className="w-4 h-4" />
            </Button>
            <Button
              size="icon"
              variant="ghost"
              data-testid={`delete-recurring-${recurring.id}`}
              onClick={() => onDelete(recurring.id)}
              className="h-8 w-8 text-destructive hover:text-destructive"
            >
              <Trash2 className="w-4 h-4" />
            </Button>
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

  // Get category map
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
      toast.success("Transaction récurrente modifiée");
    } else {
      await axios.post(`${API}/recurring`, data);
      toast.success("Transaction récurrente créée");
    }
    setEditingRecurring(null);
    fetchData();
  };

  const handleDelete = async (id) => {
    if (window.confirm("Supprimer cette transaction récurrente ?")) {
      await axios.delete(`${API}/recurring/${id}`);
      toast.success("Transaction récurrente supprimée");
      fetchData();
    }
  };

  const handleEdit = (rec) => {
    setEditingRecurring(rec);
    setIsFormOpen(true);
  };

  const handleGenerate = async (id) => {
    try {
      await axios.post(`${API}/recurring/${id}/generate`);
      toast.success("Transaction générée avec succès");
      fetchData();
    } catch (error) {
      toast.error("Erreur lors de la génération");
    }
  };

  if (loading) {
    return (
      <div className="space-y-6 animate-fade-in" data-testid="recurring-loading">
        <Skeleton className="h-8 w-48" />
        <div className="space-y-4">
          <Skeleton className="h-32" />
          <Skeleton className="h-32" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-in" data-testid="recurring-page">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl lg:text-3xl font-heading font-bold text-foreground">
            Récurrence
          </h1>
          <p className="text-muted-foreground mt-1">
            Gérez vos transactions récurrentes
          </p>
        </div>
        
        <Dialog open={isFormOpen} onOpenChange={(open) => {
          setIsFormOpen(open);
          if (!open) setEditingRecurring(null);
        }}>
          <DialogTrigger asChild>
            <Button data-testid="add-recurring-btn" className="gap-2">
              <Plus className="w-4 h-4" />
              Nouvelle récurrence
            </Button>
          </DialogTrigger>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle className="font-heading">
                {editingRecurring ? "Modifier la récurrence" : "Nouvelle récurrence"}
              </DialogTitle>
            </DialogHeader>
            <RecurringForm
              recurring={editingRecurring}
              categories={categories}
              onSave={handleSave}
              onClose={() => {
                setIsFormOpen(false);
                setEditingRecurring(null);
              }}
            />
          </DialogContent>
        </Dialog>
      </div>

      {/* Active Recurring */}
      <div>
        <div className="flex items-center gap-2 mb-4">
          <div className="p-2 bg-primary/10 rounded-lg">
            <Play className="w-5 h-5 text-primary" />
          </div>
          <h2 className="text-lg font-heading font-semibold">Actives</h2>
          <span className="text-sm text-muted-foreground">({activeRecurring.length})</span>
        </div>
        
        {activeRecurring.length === 0 ? (
          <Card className="bento-card">
            <CardContent className="p-8 text-center">
              <div className="w-16 h-16 mx-auto mb-4 bg-muted rounded-full flex items-center justify-center">
                <Repeat className="w-8 h-8 text-muted-foreground" />
              </div>
              <p className="text-muted-foreground">Aucune récurrence active</p>
              <Button 
                className="mt-4"
                onClick={() => setIsFormOpen(true)}
                data-testid="add-first-recurring-btn"
              >
                <Plus className="w-4 h-4 mr-2" />
                Créer une récurrence
              </Button>
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {activeRecurring.map((rec, index) => (
              <div 
                key={rec.id}
                style={{ animationDelay: `${index * 50}ms` }}
                className="list-item"
              >
                <RecurringCard
                  recurring={rec}
                  category={categoryMap[rec.category_id]}
                  onEdit={handleEdit}
                  onDelete={handleDelete}
                  onGenerate={handleGenerate}
                />
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Inactive Recurring */}
      {inactiveRecurring.length > 0 && (
        <div>
          <div className="flex items-center gap-2 mb-4">
            <div className="p-2 bg-muted rounded-lg">
              <Pause className="w-5 h-5 text-muted-foreground" />
            </div>
            <h2 className="text-lg font-heading font-semibold">Inactives</h2>
            <span className="text-sm text-muted-foreground">({inactiveRecurring.length})</span>
          </div>
          
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {inactiveRecurring.map((rec, index) => (
              <div 
                key={rec.id}
                style={{ animationDelay: `${index * 50}ms` }}
                className="list-item"
              >
                <RecurringCard
                  recurring={rec}
                  category={categoryMap[rec.category_id]}
                  onEdit={handleEdit}
                  onDelete={handleDelete}
                  onGenerate={handleGenerate}
                />
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
