import { useState, useMemo, useEffect } from "react";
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
  Save,
  CreditCard,
  Landmark,
  Wallet,
  Banknote
} from "lucide-react";

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
const ACCOUNTS_API = `${BACKEND_URL}/api/accounts`;

// Format currency in CAD
const formatCurrency = (amount, compact = false) => {
  if (amount === null || amount === undefined) return '0,00 $';
  const absAmount = Math.abs(amount);
  
  if (compact && absAmount >= 1000) {
    const thousands = absAmount / 1000;
    return `${thousands.toFixed(1)}k $`;
  }
  
  const formatted = new Intl.NumberFormat('fr-CA', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(absAmount);
  return `${formatted} $`;
};

// Format date in French
const formatDateFr = (dateStr) => {
  const date = parseISO(dateStr);
  if (isToday(date)) return "Aujourd'hui";
  if (isYesterday(date)) return "Hier";
  return format(date, "EEEE d MMMM yyyy", { locale: fr });
};

// Suggestions par défaut
const defaultSuggestions = {
  "Salaire": ["Salaire mensuel", "Prime", "13ème mois", "Bonus"],
  "Freelance": ["Mission", "Projet", "Prestation"],
  "Investissements": ["Dividendes", "Intérêts", "Loyers perçus"],
  "Autres revenus": ["Remboursement", "Vente", "Cadeau reçu"],
  "Loyer": ["Loyer mensuel", "Charges"],
  "Électricité": ["Facture électricité", "Recharge"],
  "Courses": ["Supermarché", "Marché", "Épicerie"],
  "Transport": ["Taxi", "Bus", "Carburant"],
  "Santé": ["Consultation", "Médicaments", "Analyses"],
  "Loisirs": ["Restaurant", "Sortie", "Cinéma"],
  "Abonnements": ["Internet", "Téléphone", "Netflix"],
  "Autres dépenses": ["Divers", "Imprévu"],
  "Salaires agents de maison": ["Cuisinière", "Ménagère", "Jardinier", "Gardien", "Nounou", "Chauffeur"],
  "Salaires restaurant": ["Chef", "Serveur", "Caissier", "Plongeur"],
  "Agents de sécurité": ["Vigile jour", "Vigile nuit", "Chef sécurité"],
  "Pharmacie": ["Médicaments", "Ordonnance", "Vitamines"],
  "Essence MAZDA": ["Plein MAZDA", "Vidange MAZDA", "Réparation MAZDA"],
  "Essence RAV4": ["Plein RAV4", "Vidange RAV4", "Réparation RAV4"],
  "Nikeland": ["Chaussures", "Vêtements", "Accessoires"]
};

// Storage key for saved expense names
const SAVED_NAMES_KEY = 'fiscus_saved_expense_names';

// Get saved names from localStorage
const getSavedNames = () => {
  try {
    const saved = localStorage.getItem(SAVED_NAMES_KEY);
    return saved ? JSON.parse(saved) : {};
  } catch {
    return {};
  }
};

// Save a name to localStorage
const saveNameToStorage = (categoryName, expenseName) => {
  const saved = getSavedNames();
  if (!saved[categoryName]) {
    saved[categoryName] = [];
  }
  if (!saved[categoryName].includes(expenseName)) {
    saved[categoryName].push(expenseName);
    localStorage.setItem(SAVED_NAMES_KEY, JSON.stringify(saved));
    return true;
  }
  return false;
};

// Transaction Form
const TransactionForm = ({ transaction, categories, accounts, onSave, onClose }) => {
  const [formData, setFormData] = useState({
    description: transaction?.description || "",
    amount: transaction?.amount || "",
    type: transaction?.type || "expense",
    category_id: transaction?.category_id || "",
    date: transaction?.date || format(new Date(), "yyyy-MM-dd"),
    is_paid: transaction?.is_paid || false,
    notes: transaction?.notes || "",
    wallet_source: transaction?.wallet_source || ""
  });
  const [dateOpen, setDateOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [savedNames, setSavedNames] = useState(getSavedNames());

  const filteredCategories = categories.filter(c => c.type === formData.type);
  
  // Get selected category
  const selectedCategory = categories.find(c => c.id === formData.category_id);
  
  // Get all suggestions (default + saved)
  const categoryName = selectedCategory?.name || "";
  const defaultItems = defaultSuggestions[categoryName] || [];
  const savedItems = savedNames[categoryName] || [];
  const allSuggestions = [...new Set([...defaultItems, ...savedItems])];
  
  // Filter suggestions based on input
  const filteredSuggestions = formData.description 
    ? allSuggestions.filter(item => 
        item.toLowerCase().includes(formData.description.toLowerCase())
      )
    : allSuggestions;

  // Check if current description is new
  const isNewName = formData.description.trim() && 
    !allSuggestions.some(s => s.toLowerCase() === formData.description.toLowerCase().trim());

  const handleCategoryChange = (categoryId) => {
    setFormData({ 
      ...formData, 
      category_id: categoryId,
      description: ""
    });
  };

  const handleSaveName = () => {
    if (selectedCategory && formData.description.trim()) {
      const saved = saveNameToStorage(selectedCategory.name, formData.description.trim());
      if (saved) {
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
          onClick={() => setFormData({ ...formData, type: "income", category_id: "", description: "" })}
          className="flex-1"
        >
          <ArrowDownLeft className="w-4 h-4 mr-2" />
          Revenu
        </Button>
        <Button
          type="button"
          data-testid="type-expense-btn"
          variant={formData.type === "expense" ? "default" : "outline"}
          className={`flex-1 ${formData.type === "expense" ? "bg-destructive hover:bg-destructive/90" : ""}`}
          onClick={() => setFormData({ ...formData, type: "expense", category_id: "", description: "" })}
        >
          <ArrowUpRight className="w-4 h-4 mr-2" />
          Dépense
        </Button>
      </div>

      {/* Category */}
      <div className="space-y-2">
        <Label>Catégorie *</Label>
        <Select value={formData.category_id} onValueChange={handleCategoryChange}>
          <SelectTrigger data-testid="category-select">
            <SelectValue placeholder="Sélectionner une catégorie" />
          </SelectTrigger>
          <SelectContent>
            {filteredCategories.map((cat) => (
              <SelectItem key={cat.id} value={cat.id}>
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded-full" style={{ backgroundColor: cat.color }} />
                  {cat.name}
                </div>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* Description - Free text with suggestions */}
      <div className="space-y-2">
        <Label>Nom de la dépense *</Label>
        <div className="relative">
          <Input
            data-testid="transaction-description"
            value={formData.description}
            onChange={(e) => {
              setFormData({ ...formData, description: e.target.value });
              setShowSuggestions(true);
            }}
            onFocus={() => setShowSuggestions(true)}
            onBlur={() => setTimeout(() => setShowSuggestions(false), 200)}
            placeholder={formData.category_id ? "Tapez le nom..." : "Choisir d'abord une catégorie"}
            disabled={!formData.category_id}
            autoComplete="off"
          />
          
          {/* Suggestions dropdown */}
          {showSuggestions && formData.category_id && filteredSuggestions.length > 0 && (
            <div className="absolute z-50 top-full left-0 right-0 mt-1 bg-card border border-border rounded-lg shadow-lg max-h-40 overflow-y-auto">
              {filteredSuggestions.slice(0, 8).map((item, index) => (
                <button
                  key={index}
                  type="button"
                  className="w-full px-3 py-2 text-left text-sm hover:bg-muted transition-colors"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    setFormData({ ...formData, description: item });
                    setShowSuggestions(false);
                  }}
                >
                  {item}
                </button>
              ))}
            </div>
          )}
        </div>
        
        {/* Save name button */}
        {isNewName && selectedCategory && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="mt-2 text-xs gap-1 border-dashed"
            onClick={handleSaveName}
            data-testid="save-name-btn"
          >
            <Save className="w-3 h-3" />
            Enregistrer "{formData.description}" pour plus tard
          </Button>
        )}
      </div>

      {/* Amount */}
      <div className="space-y-2">
        <Label htmlFor="amount">Montant ($) *</Label>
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

      {/* Date */}
      <div className="space-y-2">
        <Label>Date</Label>
        <Popover open={dateOpen} onOpenChange={setDateOpen}>
          <PopoverTrigger asChild>
            <Button variant="outline" data-testid="date-picker-btn" className="w-full justify-start text-left font-normal">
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

      {/* Wallet Source (Optional) */}
      <div className="space-y-2">
        <Label className="flex items-center gap-2">
          <Wallet className="w-4 h-4" />
          Source / Destination (optionnel)
        </Label>
        <Select 
          value={formData.wallet_source || "none"} 
          onValueChange={(val) => setFormData({ ...formData, wallet_source: val === "none" ? "" : val })}
        >
          <SelectTrigger data-testid="wallet-source-select">
            <SelectValue placeholder="Lier à un compte..." />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">
              <span className="text-muted-foreground">Aucune liaison</span>
            </SelectItem>
            {accounts && accounts.filter(a => a.account_type === 'comptant').length > 0 && (
              <>
                <div className="px-2 py-1 text-xs font-semibold text-muted-foreground bg-muted">Comptant</div>
                {accounts.filter(a => a.account_type === 'comptant').map(acc => (
                  <SelectItem key={acc.id} value={acc.id}>
                    <div className="flex items-center gap-2">
                      <Banknote className="w-4 h-4 text-green-600" />
                      {acc.name}
                    </div>
                  </SelectItem>
                ))}
              </>
            )}
            {accounts && accounts.filter(a => a.account_type === 'credit').length > 0 && (
              <>
                <div className="px-2 py-1 text-xs font-semibold text-muted-foreground bg-muted">Carte de crédit</div>
                {accounts.filter(a => a.account_type === 'credit').map(acc => (
                  <SelectItem key={acc.id} value={acc.id}>
                    <div className="flex items-center gap-2">
                      <CreditCard className="w-4 h-4 text-orange-500" />
                      {acc.name}
                    </div>
                  </SelectItem>
                ))}
              </>
            )}
            {accounts && accounts.filter(a => a.account_type === 'banque').length > 0 && (
              <>
                <div className="px-2 py-1 text-xs font-semibold text-muted-foreground bg-muted">Banque</div>
                {accounts.filter(a => a.account_type === 'banque').map(acc => (
                  <SelectItem key={acc.id} value={acc.id}>
                    <div className="flex items-center gap-2">
                      <Landmark className="w-4 h-4 text-blue-500" />
                      {acc.name}
                    </div>
                  </SelectItem>
                ))}
              </>
            )}
          </SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground">
          Associez cette transaction à un compte pour le suivi dans "Mon Portefeuille"
        </p>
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
        <Button type="submit" data-testid="save-transaction-btn" className="flex-1" disabled={loading}>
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
      className="flex items-center gap-4 p-4 bg-card rounded-xl border border-border hover:shadow-md transition-all group"
      data-testid={`transaction-row-${transaction.id}`}
    >
      <div className="checkbox-wrapper">
        <Checkbox
          checked={transaction.is_paid}
          onCheckedChange={() => onToggle(transaction.id)}
          data-testid={`toggle-paid-${transaction.id}`}
          className={`h-6 w-6 ${isExpense ? 'data-[state=checked]:bg-destructive data-[state=checked]:border-destructive' : ''}`}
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
              <span className="w-2 h-2 rounded-full" style={{ backgroundColor: category.color }} />
              <span className="text-xs text-muted-foreground">{category.name}</span>
            </>
          )}
          {transaction.notes && (
            <span className="text-xs text-muted-foreground/70">• {transaction.notes}</span>
          )}
        </div>
      </div>
      
      <div className="text-right">
        <p className={`font-semibold ${isExpense ? 'text-destructive' : 'text-primary'}`}>
          {isExpense ? '-' : '+'}{formatCurrency(transaction.amount)}
        </p>
      </div>
      
      <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
        <Button size="icon" variant="ghost" data-testid={`edit-transaction-${transaction.id}`} onClick={() => onEdit(transaction)} className="h-8 w-8">
          <Pencil className="w-4 h-4" />
        </Button>
        <Button size="icon" variant="ghost" data-testid={`delete-transaction-${transaction.id}`} onClick={() => onDelete(transaction.id)} className="h-8 w-8 text-destructive hover:text-destructive">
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
  const [accounts, setAccounts] = useState([]);

  // Fetch accounts for wallet source selection
  useEffect(() => {
    const fetchAccounts = async () => {
      try {
        // First seed default accounts (Comptant)
        await axios.post(`${BACKEND_URL}/api/seed-accounts`);
        // Then fetch all accounts
        const res = await axios.get(ACCOUNTS_API);
        setAccounts(res.data);
      } catch (error) {
        console.error("Error fetching accounts:", error);
      }
    };
    fetchAccounts();
  }, []);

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
    const income = filteredTransactions.filter(t => t.type === "income").reduce((sum, t) => sum + t.amount, 0);
    const expenses = filteredTransactions.filter(t => t.type === "expense").reduce((sum, t) => sum + t.amount, 0);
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
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-in" data-testid="transactions-page">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl lg:text-3xl font-heading font-bold text-foreground">Transactions</h1>
          <p className="text-muted-foreground mt-1">Gérez vos revenus et dépenses</p>
        </div>
        
        <Dialog open={isFormOpen} onOpenChange={(open) => { setIsFormOpen(open); if (!open) setEditingTransaction(null); }}>
          <DialogTrigger asChild>
            <Button data-testid="add-transaction-btn" className="gap-2">
              <Plus className="w-4 h-4" />
              Nouvelle transaction
            </Button>
          </DialogTrigger>
          <DialogContent className="sm:max-w-md max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="font-heading">
                {editingTransaction ? "Modifier la transaction" : "Nouvelle transaction"}
              </DialogTitle>
            </DialogHeader>
            <TransactionForm
              transaction={editingTransaction}
              categories={categories}
              accounts={accounts}
              onSave={handleSave}
              onClose={() => { setIsFormOpen(false); setEditingTransaction(null); }}
            />
          </DialogContent>
        </Dialog>
      </div>

      {/* Date Picker & Filters */}
      <Card className="bento-card">
        <CardContent className="p-4">
          <div className="flex flex-col sm:flex-row gap-4">
            <Popover open={calendarOpen} onOpenChange={setCalendarOpen}>
              <PopoverTrigger asChild>
                <Button variant="outline" data-testid="main-date-picker" className="justify-start text-left font-normal w-full sm:w-auto">
                  <CalendarDays className="mr-2 h-4 w-4" />
                  {formatDateFr(format(selectedDate, "yyyy-MM-dd"))}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="start">
                <Calendar
                  mode="single"
                  selected={selectedDate}
                  onSelect={(date) => { if (date) { setSelectedDate(startOfDay(date)); setCalendarOpen(false); } }}
                  locale={fr}
                  initialFocus
                />
              </PopoverContent>
            </Popover>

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
      <div className="grid grid-cols-3 gap-2">
        <Card className="bento-card">
          <CardContent className="p-2 sm:p-4 text-center">
            <p className="text-[10px] sm:text-sm text-muted-foreground">Revenus</p>
            <p className="text-xs sm:text-xl font-heading font-bold text-primary mt-0.5 sm:mt-1">
              <span className="sm:hidden">{formatCurrency(dailyTotals.income, true)}</span>
              <span className="hidden sm:inline">{formatCurrency(dailyTotals.income)}</span>
            </p>
          </CardContent>
        </Card>
        <Card className="bento-card">
          <CardContent className="p-2 sm:p-4 text-center">
            <p className="text-[10px] sm:text-sm text-muted-foreground">Dépenses</p>
            <p className="text-xs sm:text-xl font-heading font-bold text-destructive mt-0.5 sm:mt-1">
              <span className="sm:hidden">{formatCurrency(dailyTotals.expenses, true)}</span>
              <span className="hidden sm:inline">{formatCurrency(dailyTotals.expenses)}</span>
            </p>
          </CardContent>
        </Card>
        <Card className="bento-card">
          <CardContent className="p-2 sm:p-4 text-center">
            <p className="text-[10px] sm:text-sm text-muted-foreground">Solde</p>
            <p className={`text-xs sm:text-xl font-heading font-bold mt-0.5 sm:mt-1 ${dailyTotals.balance >= 0 ? 'text-primary' : 'text-destructive'}`}>
              <span className="sm:hidden">{formatCurrency(dailyTotals.balance, true)}</span>
              <span className="hidden sm:inline">{formatCurrency(dailyTotals.balance)}</span>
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
              <p className="text-muted-foreground">Aucune transaction pour cette date</p>
              <Button className="mt-4" onClick={() => setIsFormOpen(true)} data-testid="add-first-transaction-btn">
                <Plus className="w-4 h-4 mr-2" />
                Ajouter une transaction
              </Button>
            </CardContent>
          </Card>
        ) : (
          filteredTransactions.map((transaction, index) => (
            <div key={transaction.id} style={{ animationDelay: `${index * 50}ms` }} className="animate-fade-in">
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
