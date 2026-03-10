import { useState } from "react";
import { useApp } from "@/App";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogClose } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";
import axios from "axios";
import { 
  Plus, 
  Pencil, 
  Trash2,
  ArrowDownLeft,
  ArrowUpRight,
  Tag,
  Wallet,
  Briefcase,
  TrendingUp,
  PlusCircle,
  Home,
  Zap,
  ShoppingCart,
  Car,
  Heart,
  Music,
  Repeat,
  MoreHorizontal,
  Shield
} from "lucide-react";

// Icon mapping
const iconMap = {
  wallet: Wallet,
  briefcase: Briefcase,
  "trending-up": TrendingUp,
  "plus-circle": PlusCircle,
  home: Home,
  zap: Zap,
  "shopping-cart": ShoppingCart,
  car: Car,
  heart: Heart,
  music: Music,
  repeat: Repeat,
  "more-horizontal": MoreHorizontal,
  tag: Tag,
  shield: Shield
};

const iconOptions = [
  { value: "wallet", label: "Portefeuille" },
  { value: "briefcase", label: "Travail" },
  { value: "trending-up", label: "Investissement" },
  { value: "plus-circle", label: "Autre" },
  { value: "home", label: "Maison" },
  { value: "zap", label: "Énergie" },
  { value: "shopping-cart", label: "Courses" },
  { value: "car", label: "Transport" },
  { value: "heart", label: "Santé" },
  { value: "music", label: "Loisirs" },
  { value: "repeat", label: "Abonnement" },
  { value: "more-horizontal", label: "Divers" },
  { value: "tag", label: "Tag" },
  { value: "shield", label: "Sécurité" }
];

const colorOptions = [
  "#2E5C44", "#4A8C6F", "#6BAF92", "#D4A373",
  "#BC4B51", "#D4774C", "#E09F3E", "#9B5DE5",
  "#F15BB5", "#00BBF9", "#00F5D4", "#686866"
];

// Category Form
const CategoryForm = ({ category, onSave, onClose }) => {
  const [formData, setFormData] = useState({
    name: category?.name || "",
    type: category?.type || "expense",
    color: category?.color || "#2E5C44",
    icon: category?.icon || "tag"
  });
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    
    if (!formData.name.trim()) {
      toast.error("Le nom est obligatoire");
      return;
    }

    setLoading(true);
    try {
      await onSave(formData);
      onClose();
    } catch (error) {
      toast.error("Erreur lors de l'enregistrement");
    } finally {
      setLoading(false);
    }
  };

  const IconComponent = iconMap[formData.icon] || Tag;

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {/* Type Toggle */}
      <div className="flex gap-2">
        <Button
          type="button"
          data-testid="category-type-income"
          variant={formData.type === "income" ? "default" : "outline"}
          className={`flex-1 ${formData.type === "income" ? "bg-primary" : ""}`}
          onClick={() => setFormData({ ...formData, type: "income" })}
        >
          <ArrowDownLeft className="w-4 h-4 mr-2" />
          Revenu
        </Button>
        <Button
          type="button"
          data-testid="category-type-expense"
          variant={formData.type === "expense" ? "default" : "outline"}
          className={`flex-1 ${formData.type === "expense" ? "bg-destructive hover:bg-destructive/90" : ""}`}
          onClick={() => setFormData({ ...formData, type: "expense" })}
        >
          <ArrowUpRight className="w-4 h-4 mr-2" />
          Dépense
        </Button>
      </div>

      {/* Name */}
      <div className="space-y-2">
        <Label htmlFor="name">Nom *</Label>
        <Input
          id="name"
          data-testid="category-name-input"
          value={formData.name}
          onChange={(e) => setFormData({ ...formData, name: e.target.value })}
          placeholder="Ex: Loyer, Salaire..."
        />
      </div>

      {/* Icon */}
      <div className="space-y-2">
        <Label>Icône</Label>
        <Select
          value={formData.icon}
          onValueChange={(value) => setFormData({ ...formData, icon: value })}
        >
          <SelectTrigger data-testid="category-icon-select">
            <div className="flex items-center gap-2">
              <IconComponent className="w-4 h-4" />
              <SelectValue />
            </div>
          </SelectTrigger>
          <SelectContent>
            {iconOptions.map((opt) => {
              const Icon = iconMap[opt.value];
              return (
                <SelectItem key={opt.value} value={opt.value}>
                  <div className="flex items-center gap-2">
                    <Icon className="w-4 h-4" />
                    {opt.label}
                  </div>
                </SelectItem>
              );
            })}
          </SelectContent>
        </Select>
      </div>

      {/* Color */}
      <div className="space-y-2">
        <Label>Couleur</Label>
        <div className="grid grid-cols-6 gap-2">
          {colorOptions.map((color) => (
            <button
              key={color}
              type="button"
              data-testid={`color-${color}`}
              onClick={() => setFormData({ ...formData, color })}
              className={`w-10 h-10 rounded-lg transition-all ${
                formData.color === color 
                  ? 'ring-2 ring-offset-2 ring-foreground scale-110' 
                  : 'hover:scale-105'
              }`}
              style={{ backgroundColor: color }}
            />
          ))}
        </div>
      </div>

      {/* Preview */}
      <div className="p-4 bg-muted rounded-lg">
        <Label className="text-xs text-muted-foreground mb-2 block">Aperçu</Label>
        <div className="flex items-center gap-3">
          <div 
            className="p-3 rounded-xl"
            style={{ backgroundColor: `${formData.color}20` }}
          >
            <IconComponent 
              className="w-6 h-6"
              style={{ color: formData.color }}
            />
          </div>
          <div>
            <p className="font-medium">{formData.name || "Nom de la catégorie"}</p>
            <p className="text-xs text-muted-foreground">
              {formData.type === "income" ? "Revenu" : "Dépense"}
            </p>
          </div>
        </div>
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
          data-testid="save-category-btn"
          className="flex-1"
          disabled={loading}
        >
          {loading ? "Enregistrement..." : category ? "Modifier" : "Créer"}
        </Button>
      </div>
    </form>
  );
};

// Category Card
const CategoryCard = ({ category, onEdit, onDelete }) => {
  const IconComponent = iconMap[category.icon] || Tag;
  const isIncome = category.type === "income";

  return (
    <Card 
      className="bento-card card-hover group"
      data-testid={`category-card-${category.id}`}
    >
      <CardContent className="p-4">
        <div className="flex items-center gap-4">
          <div 
            className="p-3 rounded-xl transition-transform group-hover:scale-110"
            style={{ backgroundColor: `${category.color}20` }}
          >
            <IconComponent 
              className="w-6 h-6"
              style={{ color: category.color }}
            />
          </div>
          
          <div className="flex-1 min-w-0">
            <p className="font-medium truncate">{category.name}</p>
            <div className="flex items-center gap-2 mt-1">
              {isIncome ? (
                <ArrowDownLeft className="w-3 h-3 text-primary" />
              ) : (
                <ArrowUpRight className="w-3 h-3 text-destructive" />
              )}
              <span className="text-xs text-muted-foreground">
                {isIncome ? "Revenu" : "Dépense"}
              </span>
            </div>
          </div>
          
          <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
            <Button
              size="icon"
              variant="ghost"
              data-testid={`edit-category-${category.id}`}
              onClick={() => onEdit(category)}
              className="h-8 w-8"
            >
              <Pencil className="w-4 h-4" />
            </Button>
            <Button
              size="icon"
              variant="ghost"
              data-testid={`delete-category-${category.id}`}
              onClick={() => onDelete(category.id)}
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

export default function Categories() {
  const { categories, loading, fetchData, API } = useApp();
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState(null);

  const incomeCategories = categories.filter(c => c.type === "income");
  const expenseCategories = categories.filter(c => c.type === "expense");

  const handleSave = async (data) => {
    if (editingCategory) {
      await axios.put(`${API}/categories/${editingCategory.id}`, data);
      toast.success("Catégorie modifiée");
    } else {
      await axios.post(`${API}/categories`, data);
      toast.success("Catégorie créée");
    }
    setEditingCategory(null);
    fetchData();
  };

  const handleDelete = async (id) => {
    if (window.confirm("Supprimer cette catégorie ?")) {
      await axios.delete(`${API}/categories/${id}`);
      toast.success("Catégorie supprimée");
      fetchData();
    }
  };

  const handleEdit = (category) => {
    setEditingCategory(category);
    setIsFormOpen(true);
  };

  if (loading) {
    return (
      <div className="space-y-6 animate-fade-in" data-testid="categories-loading">
        <Skeleton className="h-8 w-48" />
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-in" data-testid="categories-page">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl lg:text-3xl font-heading font-bold text-foreground">
            Catégories
          </h1>
          <p className="text-muted-foreground mt-1">
            Organisez vos revenus et dépenses
          </p>
        </div>
        
        <Dialog open={isFormOpen} onOpenChange={(open) => {
          setIsFormOpen(open);
          if (!open) setEditingCategory(null);
        }}>
          <DialogTrigger asChild>
            <Button data-testid="add-category-btn" className="gap-2">
              <Plus className="w-4 h-4" />
              Nouvelle catégorie
            </Button>
          </DialogTrigger>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle className="font-heading">
                {editingCategory ? "Modifier la catégorie" : "Nouvelle catégorie"}
              </DialogTitle>
            </DialogHeader>
            <CategoryForm
              category={editingCategory}
              onSave={handleSave}
              onClose={() => {
                setIsFormOpen(false);
                setEditingCategory(null);
              }}
            />
          </DialogContent>
        </Dialog>
      </div>

      {/* Income Categories */}
      <div>
        <div className="flex items-center gap-2 mb-4">
          <div className="p-2 bg-primary/10 rounded-lg">
            <ArrowDownLeft className="w-5 h-5 text-primary" />
          </div>
          <h2 className="text-lg font-heading font-semibold">Revenus</h2>
          <span className="text-sm text-muted-foreground">({incomeCategories.length})</span>
        </div>
        
        {incomeCategories.length === 0 ? (
          <Card className="bento-card">
            <CardContent className="p-8 text-center">
              <p className="text-muted-foreground">Aucune catégorie de revenus</p>
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {incomeCategories.map((category, index) => (
              <div 
                key={category.id}
                style={{ animationDelay: `${index * 50}ms` }}
                className="list-item"
              >
                <CategoryCard
                  category={category}
                  onEdit={handleEdit}
                  onDelete={handleDelete}
                />
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Expense Categories */}
      <div>
        <div className="flex items-center gap-2 mb-4">
          <div className="p-2 bg-destructive/10 rounded-lg">
            <ArrowUpRight className="w-5 h-5 text-destructive" />
          </div>
          <h2 className="text-lg font-heading font-semibold">Dépenses</h2>
          <span className="text-sm text-muted-foreground">({expenseCategories.length})</span>
        </div>
        
        {expenseCategories.length === 0 ? (
          <Card className="bento-card">
            <CardContent className="p-8 text-center">
              <p className="text-muted-foreground">Aucune catégorie de dépenses</p>
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {expenseCategories.map((category, index) => (
              <div 
                key={category.id}
                style={{ animationDelay: `${index * 50}ms` }}
                className="list-item"
              >
                <CategoryCard
                  category={category}
                  onEdit={handleEdit}
                  onDelete={handleDelete}
                />
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
