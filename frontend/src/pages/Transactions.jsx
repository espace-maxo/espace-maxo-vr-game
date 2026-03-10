import { useState, useMemo } from "react";
import { useApp } from "@/App";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogClose } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";
import axios from "axios";
import { format, parseISO, isToday, isYesterday, startOfDay } from "date-fns";
import { fr } from "date-fns/locale";
import { 
  Plus, 
  CalendarDays, 
  ArrowDownLeft, 
  ArrowUpRight,
  Pencil,
  Trash2,
  CheckCircle2,
  Filter,
  X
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

// Format date in French
const formatDateFr = (dateStr) => {
  const date = parseISO(dateStr);
  if (isToday(date)) return "Aujourd'hui";
  if (isYesterday(date)) return "Hier";
  return format(date, "EEEE d MMMM yyyy", { locale: fr });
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

// Transaction Form
const TransactionForm = ({ transaction, categories, onSave, onClose }) => {
  const [formData, setFormData] = useState({
    description: transaction?.description || "",
    amount: transaction?.amount || "",
    type: transaction?.type || "expense",
    category_id: transaction?.category_id || "",
    date: transaction?.date || format(new Date(), "yyyy-MM-dd"),
    is_paid: transaction?.is_paid || false,
    notes: transaction?.notes || ""
  });
  const [dateOpen, setDateOpen] = useState(false);
  const [loading, setLoading] = useState(false);

  const filteredCategories = categories.filter(c => c.type === formData.type);
  
  // Get expense items for selected category
  const selectedCategory = categories.find(c => c.id === formData.category_id);
  const availableItems = selectedCategory ? (expenseItems[selectedCategory.name] || [selectedCategory.name]) : [];

  // Auto-fill description when category is selected
  const handleCategoryChange = (categoryId) => {
    const category = categories.find(c => c.id === categoryId);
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
      await onSave({
        ...formData,
        amount: parseFloat(formData.amount)
      });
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
          data-testid="type-income-btn"
          variant={formData.type === "income" ? "default" : "outline"}
          className={`flex-1 ${formData.type === "income" ? "bg-primary" : ""}`}
          onClick={() => setFormData({ ...formData, type: "income", category_id: "" })}
        >
          <ArrowDownLeft className="w-4 h-4 mr-2" />
          Revenu
        </Button>
        <Button
          type="button"
          data-testid="type-expense-btn"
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
          <SelectTrigger data-testid="transaction-description-select">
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
          data-testid="transaction-amount"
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
          <SelectTrigger data-testid="category-select">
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

      {/* Date */}
      <div className="space-y-2">
        <Label>Date</Label>
        <Popover open={dateOpen} onOpenChange={setDateOpen}>
          <PopoverTrigger asChild>
            <Button
              variant="outline"
              data-testid="date-picker-btn"
              className="w-full justify-start text-left font-normal"
            >
              <CalendarDays className="mr-2 h-4 w-4" />
              {format(parseISO(formData.date), "PPP", { locale: fr })}
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-auto p-0" align="start">
            <Calendar
              mode="single"
              selected={parseISO(formData.date)}
              onSelect={(date) => {
                if (date) {
                  setFormData({ ...formData, date: format(date, "yyyy-MM-dd") });
                  setDateOpen(false);
                }
              }}
              locale={fr}
              initialFocus
            />
          </PopoverContent>
        </Popover>
      </div>

      {/* Is Paid */}
      <div className="flex items-center gap-3">
        <Checkbox
          id="is_paid"
          data-testid="is-paid-checkbox"
          checked={formData.is_paid}
          onCheckedChange={(checked) => setFormData({ ...formData, is_paid: checked })}
        />
        <Label htmlFor="is_paid" className="cursor-pointer">
          {formData.type === "income" ? "Reçu" : "Payé"}
        </Label>
      </div>

      {/* Notes */}
      <div className="space-y-2">
        <Label htmlFor="notes">Notes (optionnel)</Label>
        <Input
          id="notes"
          data-testid="transaction-notes"
          value={formData.notes}
          onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
          placeholder="Ajouter des notes..."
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
          data-testid="save-transaction-btn"
          className="flex-1"
          disabled={loading}
        >
          {loading ? "Enregistrement..." : transaction ? "Modifier" : "Ajouter"}
        </Button>
      </div>
    </form>
  );
};

// Transaction Row
const TransactionRow = ({ transaction, category, onToggle, onEdit, onDelete }) => {
  const isExpense = transaction.type === 'expense';
  
  return (
    <div 
      className="flex items-center gap-4 p-4 bg-white rounded-xl border border-border hover:shadow-card-hover transition-all group"
      data-testid={`transaction-row-${transaction.id}`}
    >
      <div className="checkbox-wrapper">
        <Checkbox
          checked={transaction.is_paid}
          onCheckedChange={() => onToggle(transaction.id)}
          data-testid={`toggle-paid-${transaction.id}`}
          className={`hero-checkbox ${isExpense ? 'hero-checkbox-expense' : ''}`}
        />
      </div>
      
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <p className={`font-medium ${transaction.is_paid ? 'line-through text-muted-foreground' : ''}`}>
            {transaction.description}
          </p>
          {transaction.is_paid && (
            <CheckCircle2 className={`w-4 h-4 ${isExpense ? 'text-destructive' : 'text-primary'}`} />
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
          {transaction.notes && (
            <span className="text-xs text-muted-foreground/70">• {transaction.notes}</span>
          )}
        </div>
      </div>
      
      <div className="text-right">
        <p className={`font-semibold stat-number ${isExpense ? 'text-destructive' : 'text-primary'}`}>
          {isExpense ? '-' : '+'}{formatCurrency(transaction.amount)}
        </p>
      </div>
      
      <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
        <Button
          size="icon"
          variant="ghost"
          data-testid={`edit-transaction-${transaction.id}`}
          onClick={() => onEdit(transaction)}
          className="h-8 w-8"
        >
          <Pencil className="w-4 h-4" />
        </Button>
        <Button
          size="icon"
          variant="ghost"
          data-testid={`delete-transaction-${transaction.id}`}
          onClick={() => onDelete(transaction.id)}
          className="h-8 w-8 text-destructive hover:text-destructive"
        >
          <Trash2 className="w-4 h-4" />
        </Button>
      </div>
    </div>
  );
};

export default function Transactions() {
  const { transactions, categories, loading, fetchData, API, selectedDate, setSelectedDate } = useApp();
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingTransaction, setEditingTransaction] = useState(null);
  const [filterType, setFilterType] = useState("all");
  const [filterPaid, setFilterPaid] = useState("all");
  const [calendarOpen, setCalendarOpen] = useState(false);

  // Get category map
  const categoryMap = useMemo(() => {
    const map = {};
    categories.forEach(c => map[c.id] = c);
    return map;
  }, [categories]);

  // Filter transactions by selected date
  const filteredTransactions = useMemo(() => {
    const dateStr = format(selectedDate, "yyyy-MM-dd");
    return transactions.filter(t => {
      if (t.date !== dateStr) return false;
      if (filterType !== "all" && t.type !== filterType) return false;
      if (filterPaid === "paid" && !t.is_paid) return false;
      if (filterPaid === "unpaid" && t.is_paid) return false;
      return true;
    });
  }, [transactions, selectedDate, filterType, filterPaid]);

  // Calculate daily totals
  const dailyTotals = useMemo(() => {
    const income = filteredTransactions
      .filter(t => t.type === "income")
      .reduce((sum, t) => sum + t.amount, 0);
    const expenses = filteredTransactions
      .filter(t => t.type === "expense")
      .reduce((sum, t) => sum + t.amount, 0);
    return { income, expenses, balance: income - expenses };
  }, [filteredTransactions]);

  const handleSave = async (data) => {
    if (editingTransaction) {
      await axios.put(`${API}/transactions/${editingTransaction.id}`, data);
      toast.success("Transaction modifiée");
    } else {
      await axios.post(`${API}/transactions`, data);
      toast.success("Transaction ajoutée");
    }
    setEditingTransaction(null);
    fetchData();
  };

  const handleTogglePaid = async (id) => {
    await axios.patch(`${API}/transactions/${id}/toggle-paid`);
    toast.success("Statut mis à jour");
    fetchData();
  };

  const handleDelete = async (id) => {
    if (window.confirm("Supprimer cette transaction ?")) {
      await axios.delete(`${API}/transactions/${id}`);
      toast.success("Transaction supprimée");
      fetchData();
    }
  };

  const handleEdit = (transaction) => {
    setEditingTransaction(transaction);
    setIsFormOpen(true);
  };

  if (loading) {
    return (
      <div className="space-y-6 animate-fade-in" data-testid="transactions-loading">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-40" />
        <div className="space-y-3">
          <Skeleton className="h-20" />
          <Skeleton className="h-20" />
          <Skeleton className="h-20" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-in" data-testid="transactions-page">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl lg:text-3xl font-heading font-bold text-foreground">
            Transactions
          </h1>
          <p className="text-muted-foreground mt-1">
            Gérez vos revenus et dépenses
          </p>
        </div>
        
        <Dialog open={isFormOpen} onOpenChange={(open) => {
          setIsFormOpen(open);
          if (!open) setEditingTransaction(null);
        }}>
          <DialogTrigger asChild>
            <Button data-testid="add-transaction-btn" className="gap-2">
              <Plus className="w-4 h-4" />
              Nouvelle transaction
            </Button>
          </DialogTrigger>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle className="font-heading">
                {editingTransaction ? "Modifier la transaction" : "Nouvelle transaction"}
              </DialogTitle>
            </DialogHeader>
            <TransactionForm
              transaction={editingTransaction}
              categories={categories}
              onSave={handleSave}
              onClose={() => {
                setIsFormOpen(false);
                setEditingTransaction(null);
              }}
            />
          </DialogContent>
        </Dialog>
      </div>

      {/* Date Picker & Filters */}
      <Card className="bento-card">
        <CardContent className="p-4">
          <div className="flex flex-col sm:flex-row gap-4">
            {/* Date Picker */}
            <Popover open={calendarOpen} onOpenChange={setCalendarOpen}>
              <PopoverTrigger asChild>
                <Button 
                  variant="outline" 
                  data-testid="main-date-picker"
                  className="justify-start text-left font-normal w-full sm:w-auto"
                >
                  <CalendarDays className="mr-2 h-4 w-4" />
                  {formatDateFr(format(selectedDate, "yyyy-MM-dd"))}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="start">
                <Calendar
                  mode="single"
                  selected={selectedDate}
                  onSelect={(date) => {
                    if (date) {
                      setSelectedDate(startOfDay(date));
                      setCalendarOpen(false);
                    }
                  }}
                  locale={fr}
                  initialFocus
                />
              </PopoverContent>
            </Popover>

            {/* Type Filter */}
            <Select value={filterType} onValueChange={setFilterType}>
              <SelectTrigger data-testid="filter-type" className="w-full sm:w-40">
                <Filter className="w-4 h-4 mr-2" />
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tous</SelectItem>
                <SelectItem value="income">Revenus</SelectItem>
                <SelectItem value="expense">Dépenses</SelectItem>
              </SelectContent>
            </Select>

            {/* Paid Filter */}
            <Select value={filterPaid} onValueChange={setFilterPaid}>
              <SelectTrigger data-testid="filter-paid" className="w-full sm:w-40">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tous statuts</SelectItem>
                <SelectItem value="paid">Payé/Reçu</SelectItem>
                <SelectItem value="unpaid">Non payé</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      {/* Daily Summary */}
      <div className="grid grid-cols-3 gap-4">
        <Card className="bento-card">
          <CardContent className="p-4 text-center">
            <p className="text-sm text-muted-foreground">Revenus</p>
            <p className="text-xl font-heading font-bold text-primary mt-1">
              {formatCurrency(dailyTotals.income)}
            </p>
          </CardContent>
        </Card>
        <Card className="bento-card">
          <CardContent className="p-4 text-center">
            <p className="text-sm text-muted-foreground">Dépenses</p>
            <p className="text-xl font-heading font-bold text-destructive mt-1">
              {formatCurrency(dailyTotals.expenses)}
            </p>
          </CardContent>
        </Card>
        <Card className="bento-card">
          <CardContent className="p-4 text-center">
            <p className="text-sm text-muted-foreground">Solde du jour</p>
            <p className={`text-xl font-heading font-bold mt-1 ${dailyTotals.balance >= 0 ? 'text-primary' : 'text-destructive'}`}>
              {formatCurrency(dailyTotals.balance)}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Transactions List */}
      <div className="space-y-3" data-testid="transactions-list">
        {filteredTransactions.length === 0 ? (
          <Card className="bento-card">
            <CardContent className="p-8 text-center">
              <div className="w-16 h-16 mx-auto mb-4 bg-muted rounded-full flex items-center justify-center">
                <CalendarDays className="w-8 h-8 text-muted-foreground" />
              </div>
              <p className="text-muted-foreground">
                Aucune transaction pour cette date
              </p>
              <Button 
                className="mt-4"
                onClick={() => setIsFormOpen(true)}
                data-testid="add-first-transaction-btn"
              >
                <Plus className="w-4 h-4 mr-2" />
                Ajouter une transaction
              </Button>
            </CardContent>
          </Card>
        ) : (
          filteredTransactions.map((transaction, index) => (
            <div 
              key={transaction.id}
              style={{ animationDelay: `${index * 50}ms` }}
              className="list-item"
            >
              <TransactionRow
                transaction={transaction}
                category={categoryMap[transaction.category_id]}
                onToggle={handleTogglePaid}
                onEdit={handleEdit}
                onDelete={handleDelete}
              />
            </div>
          ))
        )}
      </div>
    </div>
  );
}
