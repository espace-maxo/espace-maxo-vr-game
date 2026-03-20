import { useState, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogClose } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "sonner";
import axios from "axios";
import { format, parseISO } from "date-fns";
import { fr } from "date-fns/locale";
import {
  Plus,
  FolderKanban,
  CalendarDays,
  Pencil,
  Trash2,
  ShoppingCart,
  Building2,
  Hammer,
  Plane,
  GraduationCap,
  Heart,
  Stethoscope,
  Car,
  MoreHorizontal,
  CheckCircle,
  Clock,
  PlayCircle,
  XCircle,
  ChevronRight,
  ArrowLeft,
  Receipt
} from "lucide-react";

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
const API = `${BACKEND_URL}/api`;

// Format currency in FCFA
const formatCurrency = (amount, compact = false) => {
  if (amount === null || amount === undefined) return '0 FCFA';
  const absAmount = Math.abs(amount);
  
  if (compact && absAmount >= 1000000) {
    return `${(absAmount / 1000000).toFixed(1)}M FCFA`;
  }
  if (compact && absAmount >= 1000) {
    return `${Math.round(absAmount / 1000)}k FCFA`;
  }
  
  const formatted = new Intl.NumberFormat('fr-FR', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0
  }).format(absAmount);
  return `${formatted} FCFA`;
};

// Format date in French
const formatDateFr = (dateStr) => {
  if (!dateStr) return '-';
  const date = parseISO(dateStr);
  return format(date, "d MMM yyyy", { locale: fr });
};

// Project categories with icons and colors
const projectCategories = {
  achat: { label: "Achat", icon: ShoppingCart, color: "bg-blue-100 text-blue-600" },
  construction: { label: "Construction", icon: Building2, color: "bg-amber-100 text-amber-600" },
  renovation: { label: "Rénovation", icon: Hammer, color: "bg-orange-100 text-orange-600" },
  voyage: { label: "Voyage", icon: Plane, color: "bg-cyan-100 dark:bg-cyan-900/30 text-cyan-600 dark:text-cyan-400" },
  education: { label: "Éducation", icon: GraduationCap, color: "bg-purple-100 dark:bg-purple-900/30 text-purple-600 dark:text-purple-400" },
  mariage: { label: "Mariage", icon: Heart, color: "bg-pink-100 dark:bg-pink-900/30 text-pink-600 dark:text-pink-400" },
  sante: { label: "Santé", icon: Stethoscope, color: "bg-green-100 dark:bg-green-900/30 text-green-600 dark:text-green-400" },
  vehicule: { label: "Véhicule", icon: Car, color: "bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-400" },
  autre: { label: "Autre", icon: MoreHorizontal, color: "bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300" }
};

// Project statuses
const projectStatuses = {
  planifie: { label: "Planifié", icon: Clock, color: "bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300" },
  en_cours: { label: "En cours", icon: PlayCircle, color: "bg-blue-100 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400" },
  termine: { label: "Terminé", icon: CheckCircle, color: "bg-green-100 dark:bg-green-900/30 text-green-600 dark:text-green-400" },
  annule: { label: "Annulé", icon: XCircle, color: "bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-400" }
};

// Project Form
const ProjectForm = ({ project, onSave, onClose }) => {
  const [formData, setFormData] = useState({
    name: project?.name || "",
    description: project?.description || "",
    category: project?.category || "achat",
    budget: project?.budget || "",
    start_date: project?.start_date || "",
    end_date: project?.end_date || "",
    status: project?.status || "planifie",
    notes: project?.notes || ""
  });
  const [startDateOpen, setStartDateOpen] = useState(false);
  const [endDateOpen, setEndDateOpen] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.name) {
      toast.error("Veuillez entrer un nom pour le projet");
      return;
    }
    setLoading(true);
    try {
      await onSave({
        ...formData,
        budget: parseFloat(formData.budget) || 0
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
      <div className="space-y-2">
        <Label>Nom du projet *</Label>
        <Input
          data-testid="project-name"
          value={formData.name}
          onChange={(e) => setFormData({ ...formData, name: e.target.value })}
          placeholder="Ex: Construction maison Abidjan"
        />
      </div>

      <div className="space-y-2">
        <Label>Catégorie</Label>
        <Select value={formData.category} onValueChange={(val) => setFormData({ ...formData, category: val })}>
          <SelectTrigger data-testid="project-category">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {Object.entries(projectCategories).map(([key, { label, icon: Icon }]) => (
              <SelectItem key={key} value={key}>
                <div className="flex items-center gap-2">
                  <Icon className="w-4 h-4" />
                  {label}
                </div>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="space-y-2">
        <Label>Description</Label>
        <Textarea
          data-testid="project-description"
          value={formData.description}
          onChange={(e) => setFormData({ ...formData, description: e.target.value })}
          placeholder="Description du projet..."
          rows={2}
        />
      </div>

      <div className="space-y-2">
        <Label>Budget prévisionnel (FCFA)</Label>
        <Input
          data-testid="project-budget"
          type="number"
          value={formData.budget}
          onChange={(e) => setFormData({ ...formData, budget: e.target.value })}
          placeholder="0"
        />
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label>Date de début</Label>
          <Popover open={startDateOpen} onOpenChange={setStartDateOpen}>
            <PopoverTrigger asChild>
              <Button variant="outline" className="w-full justify-start text-left font-normal">
                <CalendarDays className="mr-2 h-4 w-4" />
                {formData.start_date ? formatDateFr(formData.start_date) : "Non définie"}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0" align="start">
              <Calendar
                mode="single"
                selected={formData.start_date ? parseISO(formData.start_date) : undefined}
                onSelect={(date) => {
                  if (date) {
                    setFormData({ ...formData, start_date: format(date, "yyyy-MM-dd") });
                    setStartDateOpen(false);
                  }
                }}
                locale={fr}
              />
            </PopoverContent>
          </Popover>
        </div>

        <div className="space-y-2">
          <Label>Date de fin prévue</Label>
          <Popover open={endDateOpen} onOpenChange={setEndDateOpen}>
            <PopoverTrigger asChild>
              <Button variant="outline" className="w-full justify-start text-left font-normal">
                <CalendarDays className="mr-2 h-4 w-4" />
                {formData.end_date ? formatDateFr(formData.end_date) : "Non définie"}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0" align="start">
              <Calendar
                mode="single"
                selected={formData.end_date ? parseISO(formData.end_date) : undefined}
                onSelect={(date) => {
                  if (date) {
                    setFormData({ ...formData, end_date: format(date, "yyyy-MM-dd") });
                    setEndDateOpen(false);
                  }
                }}
                locale={fr}
              />
            </PopoverContent>
          </Popover>
        </div>
      </div>

      <div className="space-y-2">
        <Label>Statut</Label>
        <Select value={formData.status} onValueChange={(val) => setFormData({ ...formData, status: val })}>
          <SelectTrigger data-testid="project-status">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {Object.entries(projectStatuses).map(([key, { label, icon: Icon }]) => (
              <SelectItem key={key} value={key}>
                <div className="flex items-center gap-2">
                  <Icon className="w-4 h-4" />
                  {label}
                </div>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="space-y-2">
        <Label>Notes (optionnel)</Label>
        <Textarea
          data-testid="project-notes"
          value={formData.notes}
          onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
          placeholder="Notes additionnelles..."
          rows={2}
        />
      </div>

      <div className="flex gap-2 pt-4">
        <DialogClose asChild>
          <Button type="button" variant="outline" className="flex-1">Annuler</Button>
        </DialogClose>
        <Button type="submit" data-testid="save-project-btn" className="flex-1" disabled={loading}>
          {loading ? "Enregistrement..." : project ? "Modifier" : "Créer"}
        </Button>
      </div>
    </form>
  );
};

// Expense Form
const ExpenseForm = ({ expense, onSave, onClose }) => {
  const [formData, setFormData] = useState({
    description: expense?.description || "",
    amount: expense?.amount || "",
    date: expense?.date || format(new Date(), "yyyy-MM-dd"),
    is_paid: expense?.is_paid || false,
    notes: expense?.notes || ""
  });
  const [dateOpen, setDateOpen] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.description || !formData.amount) {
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
      <div className="space-y-2">
        <Label>Description *</Label>
        <Input
          data-testid="expense-description"
          value={formData.description}
          onChange={(e) => setFormData({ ...formData, description: e.target.value })}
          placeholder="Ex: Achat ciment"
        />
      </div>

      <div className="space-y-2">
        <Label>Montant (FCFA) *</Label>
        <Input
          data-testid="expense-amount"
          type="number"
          value={formData.amount}
          onChange={(e) => setFormData({ ...formData, amount: e.target.value })}
          placeholder="0"
        />
      </div>

      <div className="space-y-2">
        <Label>Date</Label>
        <Popover open={dateOpen} onOpenChange={setDateOpen}>
          <PopoverTrigger asChild>
            <Button variant="outline" className="w-full justify-start text-left font-normal">
              <CalendarDays className="mr-2 h-4 w-4" />
              {formatDateFr(formData.date)}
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
            />
          </PopoverContent>
        </Popover>
      </div>

      <div className="flex items-center gap-3">
        <Checkbox
          id="is_paid"
          data-testid="expense-paid-checkbox"
          checked={formData.is_paid}
          onCheckedChange={(checked) => setFormData({ ...formData, is_paid: checked })}
        />
        <Label htmlFor="is_paid" className="cursor-pointer">Payé</Label>
      </div>

      <div className="space-y-2">
        <Label>Notes (optionnel)</Label>
        <Input
          data-testid="expense-notes"
          value={formData.notes}
          onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
          placeholder="Notes..."
        />
      </div>

      <div className="flex gap-2 pt-4">
        <DialogClose asChild>
          <Button type="button" variant="outline" className="flex-1">Annuler</Button>
        </DialogClose>
        <Button type="submit" data-testid="save-expense-btn" className="flex-1" disabled={loading}>
          {loading ? "Enregistrement..." : expense ? "Modifier" : "Ajouter"}
        </Button>
      </div>
    </form>
  );
};

// Project Card
const ProjectCard = ({ project, onClick }) => {
  const category = projectCategories[project.category] || projectCategories.autre;
  const status = projectStatuses[project.status] || projectStatuses.planifie;
  const CategoryIcon = category.icon;
  const StatusIcon = status.icon;
  
  const progress = project.budget > 0 ? Math.min(100, (project.total_spent / project.budget) * 100) : 0;
  const remaining = project.budget - project.total_spent;

  return (
    <Card 
      className="bento-card card-hover cursor-pointer" 
      data-testid={`project-card-${project.id}`}
      onClick={onClick}
    >
      <CardContent className="p-4">
        <div className="flex items-start justify-between mb-3">
          <div className="flex items-center gap-3">
            <div className={`p-2 rounded-xl ${category.color.split(' ')[0]}`}>
              <CategoryIcon className={`w-5 h-5 ${category.color.split(' ')[1]}`} />
            </div>
            <div>
              <h3 className="font-semibold line-clamp-1">{project.name}</h3>
              <p className="text-xs text-muted-foreground">{category.label}</p>
            </div>
          </div>
          <Badge className={`text-xs ${status.color}`}>
            <StatusIcon className="w-3 h-3 mr-1" />
            {status.label}
          </Badge>
        </div>

        {project.description && (
          <p className="text-sm text-muted-foreground mb-3 line-clamp-2">{project.description}</p>
        )}

        <div className="space-y-2">
          <div className="flex justify-between text-sm">
            <span className="text-muted-foreground">Budget</span>
            <span className="font-medium">{formatCurrency(project.budget)}</span>
          </div>
          <Progress value={progress} className="h-2" />
          <div className="flex justify-between text-xs text-muted-foreground">
            <span>Dépensé: {formatCurrency(project.total_spent)}</span>
            <span className={remaining >= 0 ? 'text-primary' : 'text-destructive'}>
              Reste: {formatCurrency(remaining)}
            </span>
          </div>
        </div>

        <div className="flex items-center justify-between mt-4 pt-3 border-t">
          <span className="text-xs text-muted-foreground">
            {project.start_date ? formatDateFr(project.start_date) : 'Non commencé'}
          </span>
          <ChevronRight className="w-4 h-4 text-muted-foreground" />
        </div>
      </CardContent>
    </Card>
  );
};

// Project Detail View
const ProjectDetail = ({ project, onBack, onUpdate, onDelete, expenses, onAddExpense, onUpdateExpense, onDeleteExpense, onToggleExpensePaid }) => {
  const category = projectCategories[project.category] || projectCategories.autre;
  const status = projectStatuses[project.status] || projectStatuses.planifie;
  const CategoryIcon = category.icon;
  
  const progress = project.budget > 0 ? Math.min(100, (project.total_spent / project.budget) * 100) : 0;
  const remaining = project.budget - project.total_spent;
  const paidExpenses = expenses.filter(e => e.is_paid);
  const unpaidExpenses = expenses.filter(e => !e.is_paid);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center gap-4">
        <Button variant="ghost" size="icon" onClick={onBack} data-testid="back-btn">
          <ArrowLeft className="w-5 h-5" />
        </Button>
        <div className="flex-1">
          <div className="flex items-center gap-3">
            <div className={`p-2 rounded-xl ${category.color.split(' ')[0]}`}>
              <CategoryIcon className={`w-5 h-5 ${category.color.split(' ')[1]}`} />
            </div>
            <div>
              <h1 className="text-xl font-bold">{project.name}</h1>
              <p className="text-sm text-muted-foreground">{category.label}</p>
            </div>
          </div>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={onUpdate}>
            <Pencil className="w-4 h-4 mr-1" />
            Modifier
          </Button>
          <Button variant="outline" size="sm" className="text-destructive" onClick={onDelete}>
            <Trash2 className="w-4 h-4" />
          </Button>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="bento-card">
          <CardContent className="p-4">
            <p className="text-sm text-muted-foreground">Budget</p>
            <p className="text-xl font-bold">{formatCurrency(project.budget, true)}</p>
          </CardContent>
        </Card>
        <Card className="bento-card">
          <CardContent className="p-4">
            <p className="text-sm text-muted-foreground">Dépensé</p>
            <p className="text-xl font-bold text-destructive">{formatCurrency(project.total_spent, true)}</p>
          </CardContent>
        </Card>
        <Card className="bento-card">
          <CardContent className="p-4">
            <p className="text-sm text-muted-foreground">Reste</p>
            <p className={`text-xl font-bold ${remaining >= 0 ? 'text-primary' : 'text-destructive'}`}>
              {formatCurrency(remaining, true)}
            </p>
          </CardContent>
        </Card>
        <Card className="bento-card">
          <CardContent className="p-4">
            <p className="text-sm text-muted-foreground">Progression</p>
            <p className="text-xl font-bold">{Math.round(progress)}%</p>
          </CardContent>
        </Card>
      </div>

      {/* Progress bar */}
      <Card className="bento-card">
        <CardContent className="p-4">
          <Progress value={progress} className="h-3" />
        </CardContent>
      </Card>

      {/* Description & Details */}
      {(project.description || project.notes) && (
        <Card className="bento-card">
          <CardContent className="p-4 space-y-2">
            {project.description && (
              <div>
                <p className="text-sm font-medium">Description</p>
                <p className="text-sm text-muted-foreground">{project.description}</p>
              </div>
            )}
            {project.notes && (
              <div>
                <p className="text-sm font-medium">Notes</p>
                <p className="text-sm text-muted-foreground">{project.notes}</p>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Expenses */}
      <div className="space-y-4">
        <div className="flex justify-between items-center">
          <h2 className="text-lg font-semibold flex items-center gap-2">
            <Receipt className="w-5 h-5" />
            Dépenses du projet
          </h2>
          <Button onClick={onAddExpense} data-testid="add-expense-btn">
            <Plus className="w-4 h-4 mr-2" />
            Ajouter
          </Button>
        </div>

        {expenses.length === 0 ? (
          <Card className="bento-card">
            <CardContent className="p-8 text-center">
              <Receipt className="w-12 h-12 mx-auto mb-4 text-muted-foreground/30" />
              <p className="text-muted-foreground">Aucune dépense enregistrée</p>
              <Button className="mt-4" onClick={onAddExpense}>
                <Plus className="w-4 h-4 mr-2" />
                Ajouter une dépense
              </Button>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-4">
            {/* Unpaid expenses */}
            {unpaidExpenses.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-sm font-medium text-muted-foreground flex items-center gap-2">
                  <Clock className="w-4 h-4" />
                  À payer ({unpaidExpenses.length})
                </h3>
                {unpaidExpenses.map(expense => (
                  <Card key={expense.id} className="bento-card" data-testid={`expense-card-${expense.id}`}>
                    <CardContent className="p-3 flex items-center gap-3">
                      <Checkbox
                        checked={expense.is_paid}
                        onCheckedChange={() => onToggleExpensePaid(expense.id)}
                        data-testid={`toggle-expense-${expense.id}`}
                      />
                      <div className="flex-1">
                        <p className="font-medium">{expense.description}</p>
                        <p className="text-xs text-muted-foreground">{formatDateFr(expense.date)}</p>
                      </div>
                      <span className="font-semibold text-destructive">-{formatCurrency(expense.amount)}</span>
                      <div className="flex gap-1">
                        <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => onUpdateExpense(expense)}>
                          <Pencil className="w-4 h-4" />
                        </Button>
                        <Button size="icon" variant="ghost" className="h-8 w-8 text-destructive" onClick={() => onDeleteExpense(expense.id)}>
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}

            {/* Paid expenses */}
            {paidExpenses.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-sm font-medium text-muted-foreground flex items-center gap-2">
                  <CheckCircle className="w-4 h-4" />
                  Payées ({paidExpenses.length})
                </h3>
                {paidExpenses.map(expense => (
                  <Card key={expense.id} className="bento-card opacity-70" data-testid={`expense-card-${expense.id}`}>
                    <CardContent className="p-3 flex items-center gap-3">
                      <Checkbox
                        checked={expense.is_paid}
                        onCheckedChange={() => onToggleExpensePaid(expense.id)}
                        data-testid={`toggle-expense-${expense.id}`}
                      />
                      <div className="flex-1">
                        <p className="font-medium line-through">{expense.description}</p>
                        <p className="text-xs text-muted-foreground">{formatDateFr(expense.date)}</p>
                      </div>
                      <span className="font-semibold text-muted-foreground">-{formatCurrency(expense.amount)}</span>
                      <div className="flex gap-1">
                        <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => onUpdateExpense(expense)}>
                          <Pencil className="w-4 h-4" />
                        </Button>
                        <Button size="icon" variant="ghost" className="h-8 w-8 text-destructive" onClick={() => onDeleteExpense(expense.id)}>
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

// Main Component
export default function Projets() {
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState("all");
  
  // Selected project for detail view
  const [selectedProject, setSelectedProject] = useState(null);
  const [projectExpenses, setProjectExpenses] = useState([]);
  
  // Dialogs
  const [isProjectFormOpen, setIsProjectFormOpen] = useState(false);
  const [isExpenseFormOpen, setIsExpenseFormOpen] = useState(false);
  const [editingProject, setEditingProject] = useState(null);
  const [editingExpense, setEditingExpense] = useState(null);

  // Fetch projects
  const fetchProjects = async () => {
    try {
      setLoading(true);
      const res = await axios.get(`${API}/projects`);
      setProjects(res.data);
    } catch (error) {
      console.error("Error fetching projects:", error);
      toast.error("Erreur lors du chargement des projets");
    } finally {
      setLoading(false);
    }
  };

  // Fetch project expenses
  const fetchProjectExpenses = async (projectId) => {
    try {
      const res = await axios.get(`${API}/projects/${projectId}/expenses`);
      setProjectExpenses(res.data);
    } catch (error) {
      console.error("Error fetching expenses:", error);
    }
  };

  useEffect(() => {
    fetchProjects();
  }, []);

  // Open project detail
  const openProjectDetail = async (project) => {
    setSelectedProject(project);
    await fetchProjectExpenses(project.id);
  };

  // Close project detail
  const closeProjectDetail = () => {
    setSelectedProject(null);
    setProjectExpenses([]);
    fetchProjects(); // Refresh list
  };

  // Handlers
  const handleSaveProject = async (data) => {
    if (editingProject) {
      await axios.put(`${API}/projects/${editingProject.id}`, data);
      toast.success("Projet modifié");
      if (selectedProject) {
        const updated = await axios.get(`${API}/projects/${editingProject.id}`);
        setSelectedProject(updated.data);
      }
    } else {
      await axios.post(`${API}/projects`, data);
      toast.success("Projet créé");
    }
    setEditingProject(null);
    fetchProjects();
  };

  const handleDeleteProject = async () => {
    if (!selectedProject) return;
    if (window.confirm("Supprimer ce projet et toutes ses dépenses ?")) {
      await axios.delete(`${API}/projects/${selectedProject.id}`);
      toast.success("Projet supprimé");
      closeProjectDetail();
    }
  };

  const handleSaveExpense = async (data) => {
    if (!selectedProject) return;
    
    if (editingExpense) {
      await axios.put(`${API}/projects/${selectedProject.id}/expenses/${editingExpense.id}`, data);
      toast.success("Dépense modifiée");
    } else {
      await axios.post(`${API}/projects/${selectedProject.id}/expenses`, data);
      toast.success("Dépense ajoutée");
    }
    setEditingExpense(null);
    
    // Refresh
    await fetchProjectExpenses(selectedProject.id);
    const updated = await axios.get(`${API}/projects/${selectedProject.id}`);
    setSelectedProject(updated.data);
    fetchProjects();
  };

  const handleDeleteExpense = async (expenseId) => {
    if (!selectedProject) return;
    if (window.confirm("Supprimer cette dépense ?")) {
      await axios.delete(`${API}/projects/${selectedProject.id}/expenses/${expenseId}`);
      toast.success("Dépense supprimée");
      
      await fetchProjectExpenses(selectedProject.id);
      const updated = await axios.get(`${API}/projects/${selectedProject.id}`);
      setSelectedProject(updated.data);
      fetchProjects();
    }
  };

  const handleToggleExpensePaid = async (expenseId) => {
    if (!selectedProject) return;
    await axios.patch(`${API}/projects/${selectedProject.id}/expenses/${expenseId}/toggle-paid`);
    
    await fetchProjectExpenses(selectedProject.id);
    const updated = await axios.get(`${API}/projects/${selectedProject.id}`);
    setSelectedProject(updated.data);
    fetchProjects();
  };

  // Filter projects
  const filteredProjects = projects.filter(p => {
    if (activeTab === "all") return true;
    return p.status === activeTab;
  });

  // Stats
  const totalBudget = projects.reduce((sum, p) => sum + p.budget, 0);
  const totalSpent = projects.reduce((sum, p) => sum + p.total_spent, 0);
  const activeProjects = projects.filter(p => p.status === 'en_cours').length;

  if (loading) {
    return (
      <div className="space-y-6 animate-fade-in" data-testid="projets-loading">
        <Skeleton className="h-8 w-48" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Skeleton className="h-32" />
          <Skeleton className="h-32" />
          <Skeleton className="h-32" />
        </div>
      </div>
    );
  }

  // Show detail view if a project is selected
  if (selectedProject) {
    return (
      <div className="animate-fade-in" data-testid="project-detail">
        <ProjectDetail
          project={selectedProject}
          onBack={closeProjectDetail}
          onUpdate={() => { setEditingProject(selectedProject); setIsProjectFormOpen(true); }}
          onDelete={handleDeleteProject}
          expenses={projectExpenses}
          onAddExpense={() => { setEditingExpense(null); setIsExpenseFormOpen(true); }}
          onUpdateExpense={(exp) => { setEditingExpense(exp); setIsExpenseFormOpen(true); }}
          onDeleteExpense={handleDeleteExpense}
          onToggleExpensePaid={handleToggleExpensePaid}
        />

        {/* Expense Form Dialog */}
        <Dialog open={isExpenseFormOpen} onOpenChange={(open) => { setIsExpenseFormOpen(open); if (!open) setEditingExpense(null); }}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle className="font-heading">
                {editingExpense ? "Modifier la dépense" : "Nouvelle dépense"}
              </DialogTitle>
            </DialogHeader>
            <ExpenseForm
              expense={editingExpense}
              onSave={handleSaveExpense}
              onClose={() => { setIsExpenseFormOpen(false); setEditingExpense(null); }}
            />
          </DialogContent>
        </Dialog>

        {/* Project Form Dialog (for editing) */}
        <Dialog open={isProjectFormOpen} onOpenChange={(open) => { setIsProjectFormOpen(open); if (!open) setEditingProject(null); }}>
          <DialogContent className="sm:max-w-md max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="font-heading flex items-center gap-2">
                <FolderKanban className="w-5 h-5" />
                Modifier le projet
              </DialogTitle>
            </DialogHeader>
            <ProjectForm
              project={editingProject}
              onSave={handleSaveProject}
              onClose={() => { setIsProjectFormOpen(false); setEditingProject(null); }}
            />
          </DialogContent>
        </Dialog>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-in" data-testid="projets-page">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl lg:text-3xl font-heading font-bold text-foreground flex items-center gap-3">
            <FolderKanban className="w-8 h-8" />
            Mes Projets
          </h1>
          <p className="text-muted-foreground mt-1">Gérez vos projets personnels (achats, construction, etc.)</p>
        </div>
        <Button onClick={() => { setEditingProject(null); setIsProjectFormOpen(true); }} data-testid="add-project-btn">
          <Plus className="w-4 h-4 mr-2" />
          Nouveau projet
        </Button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="bento-card">
          <CardContent className="p-4">
            <p className="text-sm text-muted-foreground">Projets</p>
            <p className="text-2xl font-bold">{projects.length}</p>
          </CardContent>
        </Card>
        <Card className="bento-card">
          <CardContent className="p-4">
            <p className="text-sm text-muted-foreground">En cours</p>
            <p className="text-2xl font-bold text-blue-600">{activeProjects}</p>
          </CardContent>
        </Card>
        <Card className="bento-card">
          <CardContent className="p-4">
            <p className="text-sm text-muted-foreground">Budget total</p>
            <p className="text-2xl font-bold">{formatCurrency(totalBudget, true)}</p>
          </CardContent>
        </Card>
        <Card className="bento-card">
          <CardContent className="p-4">
            <p className="text-sm text-muted-foreground">Dépensé</p>
            <p className="text-2xl font-bold text-destructive">{formatCurrency(totalSpent, true)}</p>
          </CardContent>
        </Card>
      </div>

      {/* Tabs */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
        <TabsList className="grid w-full grid-cols-5">
          <TabsTrigger value="all" data-testid="tab-all">Tous</TabsTrigger>
          <TabsTrigger value="planifie" data-testid="tab-planifie">Planifiés</TabsTrigger>
          <TabsTrigger value="en_cours" data-testid="tab-en_cours">En cours</TabsTrigger>
          <TabsTrigger value="termine" data-testid="tab-termine">Terminés</TabsTrigger>
          <TabsTrigger value="annule" data-testid="tab-annule">Annulés</TabsTrigger>
        </TabsList>

        <TabsContent value={activeTab} className="space-y-4">
          {filteredProjects.length === 0 ? (
            <Card className="bento-card">
              <CardContent className="p-8 text-center">
                <FolderKanban className="w-12 h-12 mx-auto mb-4 text-muted-foreground/30" />
                <p className="text-muted-foreground">
                  {activeTab === "all" ? "Aucun projet" : `Aucun projet ${projectStatuses[activeTab]?.label.toLowerCase()}`}
                </p>
                <Button className="mt-4" onClick={() => { setEditingProject(null); setIsProjectFormOpen(true); }}>
                  <Plus className="w-4 h-4 mr-2" />
                  Créer un projet
                </Button>
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredProjects.map(project => (
                <ProjectCard
                  key={project.id}
                  project={project}
                  onClick={() => openProjectDetail(project)}
                />
              ))}
            </div>
          )}
        </TabsContent>
      </Tabs>

      {/* Project Form Dialog */}
      <Dialog open={isProjectFormOpen} onOpenChange={(open) => { setIsProjectFormOpen(open); if (!open) setEditingProject(null); }}>
        <DialogContent className="sm:max-w-md max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="font-heading flex items-center gap-2">
              <FolderKanban className="w-5 h-5" />
              {editingProject ? "Modifier le projet" : "Nouveau projet"}
            </DialogTitle>
          </DialogHeader>
          <ProjectForm
            project={editingProject}
            onSave={handleSaveProject}
            onClose={() => { setIsProjectFormOpen(false); setEditingProject(null); }}
          />
        </DialogContent>
      </Dialog>
    </div>
  );
}
