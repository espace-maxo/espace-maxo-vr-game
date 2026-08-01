import { useState, useEffect } from "react";
import { useApp } from "@/App";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Plus,
  StickyNote,
  ListTodo,
  Hash,
  FileText,
  Trash2,
  Edit,
  Calendar,
  AlertCircle,
  CheckCircle2,
  Circle,
  Loader2
} from "lucide-react";
import axios from "axios";
import { toast } from "sonner";
import { format, parseISO } from "date-fns";
import { fr } from "date-fns/locale";

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
const API = `${BACKEND_URL}/api`;

// Types et priorités
const todoTypes = {
  task: { label: "Tâche", icon: ListTodo, color: "bg-blue-100 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400" },
  note: { label: "Note", icon: StickyNote, color: "bg-yellow-100 dark:bg-yellow-900/30 text-yellow-600 dark:text-yellow-400" },
  memo: { label: "Mémo", icon: FileText, color: "bg-purple-100 dark:bg-purple-900/30 text-purple-600 dark:text-purple-400" },
  number: { label: "Chiffre", icon: Hash, color: "bg-green-100 dark:bg-green-900/30 text-green-600 dark:text-green-400" }
};

const priorities = {
  low: { label: "Basse", color: "bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300" },
  medium: { label: "Moyenne", color: "bg-orange-100 dark:bg-orange-900/30 text-orange-600 dark:text-orange-400" },
  high: { label: "Haute", color: "bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-400" }
};

// Formulaire Todo
const TodoForm = ({ todo, onSave, onClose }) => {
  const [formData, setFormData] = useState({
    title: todo?.title || "",
    content: todo?.content || "",
    todo_type: todo?.todo_type || "task",
    priority: todo?.priority || "medium",
    due_date: todo?.due_date || "",
    number_value: todo?.number_value || ""
  });
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.title.trim()) {
      toast.error("Le titre est requis");
      return;
    }

    setIsLoading(true);
    try {
      const data = {
        ...formData,
        number_value: formData.number_value ? parseFloat(formData.number_value) : null,
        due_date: formData.due_date || null
      };

      if (todo) {
        await axios.put(`${API}/todos/${todo.id}`, data);
        toast.success("Élément mis à jour");
      } else {
        await axios.post(`${API}/todos`, data);
        toast.success("Élément créé");
      }
      onSave();
      onClose();
    } catch (error) {
      toast.error("Erreur lors de l'enregistrement");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <Label htmlFor="title">Titre *</Label>
        <Input
          id="title"
          value={formData.title}
          onChange={(e) => setFormData({ ...formData, title: e.target.value })}
          placeholder="Ex: Appeler le médecin"
          className="mt-1"
          data-testid="todo-title-input"
        />
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <Label>Type</Label>
          <Select
            value={formData.todo_type}
            onValueChange={(value) => setFormData({ ...formData, todo_type: value })}
          >
            <SelectTrigger className="mt-1" data-testid="todo-type-select">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Object.entries(todoTypes).map(([key, { label, icon: Icon }]) => (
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

        <div>
          <Label>Priorité</Label>
          <Select
            value={formData.priority}
            onValueChange={(value) => setFormData({ ...formData, priority: value })}
          >
            <SelectTrigger className="mt-1" data-testid="todo-priority-select">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Object.entries(priorities).map(([key, { label }]) => (
                <SelectItem key={key} value={key}>{label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {formData.todo_type === "number" && (
        <div>
          <Label htmlFor="number_value">Valeur numérique</Label>
          <Input
            id="number_value"
            type="number"
            value={formData.number_value}
            onChange={(e) => setFormData({ ...formData, number_value: e.target.value })}
            placeholder="Ex: 150000"
            className="mt-1"
            data-testid="todo-number-input"
          />
        </div>
      )}

      <div>
        <Label htmlFor="due_date">Date d'échéance (optionnel)</Label>
        <Input
          id="due_date"
          type="date"
          value={formData.due_date}
          onChange={(e) => setFormData({ ...formData, due_date: e.target.value })}
          className="mt-1"
          data-testid="todo-date-input"
        />
      </div>

      <div>
        <Label htmlFor="content">Description / Contenu</Label>
        <Textarea
          id="content"
          value={formData.content}
          onChange={(e) => setFormData({ ...formData, content: e.target.value })}
          placeholder="Détails supplémentaires..."
          className="mt-1 min-h-[100px]"
          data-testid="todo-content-input"
        />
      </div>

      <div className="flex gap-2 pt-2">
        <Button type="button" variant="outline" onClick={onClose} className="flex-1">
          Annuler
        </Button>
        <Button type="submit" disabled={isLoading} className="flex-1" data-testid="save-todo-btn">
          {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : (todo ? "Modifier" : "Créer")}
        </Button>
      </div>
    </form>
  );
};

// Carte Todo
const TodoCard = ({ todo, onToggle, onEdit, onDelete }) => {
  const typeInfo = todoTypes[todo.todo_type] || todoTypes.task;
  const priorityInfo = priorities[todo.priority] || priorities.medium;
  const TypeIcon = typeInfo.icon;

  const formatDate = (dateStr) => {
    if (!dateStr) return null;
    try {
      return format(parseISO(dateStr), "d MMM", { locale: fr });
    } catch {
      return dateStr;
    }
  };

  return (
    <div 
      className={`p-4 bg-card rounded-xl border border-border hover:shadow-md transition-all group ${
        todo.is_completed ? 'opacity-60' : ''
      }`}
      data-testid={`todo-card-${todo.id}`}
    >
      <div className="flex items-start gap-3">
        <Checkbox
          checked={todo.is_completed}
          onCheckedChange={() => onToggle(todo.id)}
          className="mt-1"
          data-testid={`todo-checkbox-${todo.id}`}
        />
        
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <span className={`p-1 rounded ${typeInfo.color}`}>
              <TypeIcon className="w-3 h-3" />
            </span>
            <h3 className={`font-medium truncate ${todo.is_completed ? 'line-through text-muted-foreground' : 'text-foreground'}`}>
              {todo.title}
            </h3>
          </div>
          
          {todo.content && (
            <p className="text-sm text-muted-foreground line-clamp-2 mb-2">
              {todo.content}
            </p>
          )}
          
          {todo.todo_type === "number" && todo.number_value && (
            <p className="text-lg font-bold text-primary mb-2">
              {todo.number_value.toLocaleString('fr-CA', { minimumFractionDigits: 2 })} $
            </p>
          )}
          
          <div className="flex items-center gap-2 flex-wrap">
            <Badge variant="secondary" className={priorityInfo.color}>
              {priorityInfo.label}
            </Badge>
            {todo.due_date && (
              <Badge variant="outline" className="text-xs">
                <Calendar className="w-3 h-3 mr-1" />
                {formatDate(todo.due_date)}
              </Badge>
            )}
          </div>
        </div>
        
        <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
          <Button
            size="icon"
            variant="ghost"
            className="h-8 w-8"
            onClick={() => onEdit(todo)}
            data-testid={`edit-todo-${todo.id}`}
          >
            <Edit className="w-4 h-4" />
          </Button>
          <Button
            size="icon"
            variant="ghost"
            className="h-8 w-8 text-destructive"
            onClick={() => onDelete(todo.id)}
            data-testid={`delete-todo-${todo.id}`}
          >
            <Trash2 className="w-4 h-4" />
          </Button>
        </div>
      </div>
    </div>
  );
};

export default function AFaire() {
  const [todos, setTodos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingTodo, setEditingTodo] = useState(null);
  const [activeTab, setActiveTab] = useState("all");

  const fetchTodos = async () => {
    try {
      setLoading(true);
      const response = await axios.get(`${API}/todos`);
      setTodos(response.data);
    } catch (error) {
      toast.error("Erreur lors du chargement");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTodos();
  }, []);

  const handleToggle = async (id) => {
    try {
      await axios.patch(`${API}/todos/${id}/toggle`);
      fetchTodos();
    } catch (error) {
      toast.error("Erreur lors de la mise à jour");
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm("Supprimer cet élément ?")) return;
    try {
      await axios.delete(`${API}/todos/${id}`);
      toast.success("Élément supprimé");
      fetchTodos();
    } catch (error) {
      toast.error("Erreur lors de la suppression");
    }
  };

  const openEditForm = (todo) => {
    setEditingTodo(todo);
    setIsFormOpen(true);
  };

  const closeForm = () => {
    setIsFormOpen(false);
    setEditingTodo(null);
  };

  // Filtrer les todos
  const filteredTodos = todos.filter(todo => {
    if (activeTab === "all") return true;
    if (activeTab === "active") return !todo.is_completed;
    if (activeTab === "completed") return todo.is_completed;
    return todo.todo_type === activeTab;
  });

  const pendingCount = todos.filter(t => !t.is_completed).length;
  const completedCount = todos.filter(t => t.is_completed).length;

  return (
    <div className="space-y-6 animate-fade-in pb-20 lg:pb-6" data-testid="afaire-page">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl lg:text-3xl font-heading font-bold text-foreground">
            À Faire
          </h1>
          <p className="text-muted-foreground mt-1">
            Notes, tâches et mémos
          </p>
        </div>
        
        <Dialog open={isFormOpen} onOpenChange={setIsFormOpen}>
          <DialogTrigger asChild>
            <Button className="gap-2" data-testid="add-todo-btn">
              <Plus className="w-4 h-4" />
              Ajouter
            </Button>
          </DialogTrigger>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>
                {editingTodo ? "Modifier" : "Nouveau"}
              </DialogTitle>
            </DialogHeader>
            <TodoForm 
              todo={editingTodo}
              onSave={fetchTodos}
              onClose={closeForm}
            />
          </DialogContent>
        </Dialog>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 gap-4">
        <Card className="bento-card">
          <CardContent className="p-4 flex items-center gap-3">
            <div className="p-2 rounded-xl bg-orange-100 dark:bg-orange-900/30">
              <Circle className="w-5 h-5 text-orange-600 dark:text-orange-400" />
            </div>
            <div>
              <p className="text-2xl font-bold text-foreground">{pendingCount}</p>
              <p className="text-xs text-muted-foreground">En attente</p>
            </div>
          </CardContent>
        </Card>
        <Card className="bento-card">
          <CardContent className="p-4 flex items-center gap-3">
            <div className="p-2 rounded-xl bg-green-100 dark:bg-green-900/30">
              <CheckCircle2 className="w-5 h-5 text-green-600 dark:text-green-400" />
            </div>
            <div>
              <p className="text-2xl font-bold text-foreground">{completedCount}</p>
              <p className="text-xs text-muted-foreground">Terminés</p>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Tabs */}
      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="w-full justify-start overflow-x-auto">
          <TabsTrigger value="all">Tout</TabsTrigger>
          <TabsTrigger value="active">En cours</TabsTrigger>
          <TabsTrigger value="task">Tâches</TabsTrigger>
          <TabsTrigger value="note">Notes</TabsTrigger>
          <TabsTrigger value="memo">Mémos</TabsTrigger>
          <TabsTrigger value="number">Chiffres</TabsTrigger>
          <TabsTrigger value="completed">Terminés</TabsTrigger>
        </TabsList>

        <TabsContent value={activeTab} className="mt-4">
          {loading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="w-8 h-8 animate-spin text-primary" />
            </div>
          ) : filteredTodos.length === 0 ? (
            <Card className="bento-card">
              <CardContent className="p-8 text-center">
                <StickyNote className="w-12 h-12 mx-auto text-muted-foreground mb-4" />
                <p className="text-muted-foreground">Aucun élément</p>
                <Button 
                  variant="outline" 
                  className="mt-4"
                  onClick={() => setIsFormOpen(true)}
                >
                  <Plus className="w-4 h-4 mr-2" />
                  Créer un élément
                </Button>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-3">
              {filteredTodos.map((todo) => (
                <TodoCard
                  key={todo.id}
                  todo={todo}
                  onToggle={handleToggle}
                  onEdit={openEditForm}
                  onDelete={handleDelete}
                />
              ))}
            </div>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
