import { useState, useEffect, useRef } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Plus,
  ShoppingCart,
  FolderOpen,
  Camera,
  Upload,
  Trash2,
  Edit,
  ArrowLeft,
  Receipt,
  Loader2,
  Image,
  Package,
  ChevronRight,
  Store,
  Calendar,
  PieChart
} from "lucide-react";
import axios from "axios";
import { toast } from "sonner";
import { format, parseISO } from "date-fns";
import { fr } from "date-fns/locale";
import {
  PieChart as RechartsPie,
  Pie,
  Cell,
  ResponsiveContainer,
  Legend,
  Tooltip
} from "recharts";

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
const API = `${BACKEND_URL}/api`;

// Couleurs pour les catégories
const categoryColors = {
  "Alimentation": "#22C55E",
  "Boissons": "#3B82F6",
  "Hygiène": "#A855F7",
  "Ménage": "#F59E0B",
  "Vêtements": "#EC4899",
  "Électronique": "#6366F1",
  "Santé": "#EF4444",
  "Transport": "#14B8A6",
  "Autre": "#6B7280"
};

// Format currency
const formatCurrency = (amount) => {
  return new Intl.NumberFormat('fr-CA', { 
    minimumFractionDigits: 2,
    maximumFractionDigits: 2 
  }).format(amount) + ' $';
};

// Folder colors
const folderColors = [
  "#3B82F6", "#22C55E", "#F59E0B", "#EF4444", "#A855F7", 
  "#EC4899", "#14B8A6", "#6366F1", "#F97316", "#06B6D4"
];

// Formulaire de création de dossier
const FolderForm = ({ folder, onSave, onClose }) => {
  const [formData, setFormData] = useState({
    name: folder?.name || "",
    description: folder?.description || "",
    color: folder?.color || "#3B82F6"
  });
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.name.trim()) {
      toast.error("Le nom est requis");
      return;
    }

    setIsLoading(true);
    try {
      if (folder) {
        await axios.put(`${API}/shopping/folders/${folder.id}`, formData);
        toast.success("Dossier mis à jour");
      } else {
        await axios.post(`${API}/shopping/folders`, formData);
        toast.success("Dossier créé");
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
        <Label htmlFor="name">Nom du dossier *</Label>
        <Input
          id="name"
          value={formData.name}
          onChange={(e) => setFormData({ ...formData, name: e.target.value })}
          placeholder="Ex: Courses Janvier 2026"
          className="mt-1"
          data-testid="folder-name-input"
        />
      </div>

      <div>
        <Label htmlFor="description">Description (optionnel)</Label>
        <Input
          id="description"
          value={formData.description}
          onChange={(e) => setFormData({ ...formData, description: e.target.value })}
          placeholder="Description du dossier..."
          className="mt-1"
        />
      </div>

      <div>
        <Label>Couleur</Label>
        <div className="flex gap-2 mt-2 flex-wrap">
          {folderColors.map((color) => (
            <button
              key={color}
              type="button"
              onClick={() => setFormData({ ...formData, color })}
              className={`w-8 h-8 rounded-full border-2 transition-all ${
                formData.color === color ? 'border-foreground scale-110' : 'border-transparent'
              }`}
              style={{ backgroundColor: color }}
            />
          ))}
        </div>
      </div>

      <div className="flex gap-2 pt-2">
        <Button type="button" variant="outline" onClick={onClose} className="flex-1">
          Annuler
        </Button>
        <Button type="submit" disabled={isLoading} className="flex-1">
          {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : (folder ? "Modifier" : "Créer")}
        </Button>
      </div>
    </form>
  );
};

// Carte de dossier
const FolderCard = ({ folder, onClick, onEdit, onDelete }) => {
  return (
    <Card 
      className="bento-card card-hover cursor-pointer group"
      onClick={onClick}
      data-testid={`folder-card-${folder.id}`}
    >
      <CardContent className="p-4">
        <div className="flex items-start gap-3">
          <div 
            className="w-12 h-12 rounded-xl flex items-center justify-center"
            style={{ backgroundColor: `${folder.color}20` }}
          >
            <FolderOpen className="w-6 h-6" style={{ color: folder.color }} />
          </div>
          
          <div className="flex-1 min-w-0">
            <h3 className="font-semibold text-foreground truncate">{folder.name}</h3>
            {folder.description && (
              <p className="text-xs text-muted-foreground truncate">{folder.description}</p>
            )}
            <div className="flex items-center gap-3 mt-2">
              <Badge variant="secondary" className="text-xs">
                <Receipt className="w-3 h-3 mr-1" />
                {folder.total_receipts || 0} reçus
              </Badge>
              <span className="text-sm font-semibold text-primary">
                {formatCurrency(folder.total_amount || 0)}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity"
            onClick={(e) => e.stopPropagation()}>
            <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => onEdit(folder)} data-testid={`edit-folder-${folder.id}`}>
              <Edit className="w-4 h-4" />
            </Button>
            <Button size="icon" variant="ghost" className="h-8 w-8 text-destructive" onClick={() => onDelete(folder.id)} data-testid={`delete-folder-${folder.id}`}>
              <Trash2 className="w-4 h-4" />
            </Button>
          </div>
          
          <ChevronRight className="w-5 h-5 text-muted-foreground" />
        </div>
      </CardContent>
    </Card>
  );
};

// Vue détaillée d'un dossier
const FolderDetail = ({ folder, onBack, onRefresh }) => {
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const fileInputRef = useRef(null);

  // Auto-refresh when there are unprocessed receipts
  useEffect(() => {
    const hasUnprocessed = folder.receipts?.some(r => !r.is_processed);
    if (!hasUnprocessed) return;
    
    const interval = setInterval(() => {
      onRefresh();
    }, 5000);
    
    return () => clearInterval(interval);
  }, [folder.receipts, onRefresh]);

  const handleFileUpload = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      toast.error("Veuillez sélectionner une image");
      return;
    }

    setIsUploading(true);
    setUploadProgress(10);

    try {
      const formData = new FormData();
      formData.append('file', file);

      setUploadProgress(30);

      const response = await axios.post(
        `${API}/shopping/folders/${folder.id}/receipts`,
        formData,
        {
          headers: { 'Content-Type': 'multipart/form-data' },
          onUploadProgress: (progressEvent) => {
            const progress = Math.round((progressEvent.loaded * 50) / progressEvent.total) + 30;
            setUploadProgress(progress);
          }
        }
      );

      setUploadProgress(100);
      toast.success("Reçu analysé avec succès !");
      onRefresh();
    } catch (error) {
      console.error("Upload error:", error);
      toast.error(error.response?.data?.detail || "Erreur lors de l'upload");
    } finally {
      setIsUploading(false);
      setUploadProgress(0);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleDeleteReceipt = async (receiptId) => {
    if (!window.confirm("Supprimer ce reçu ?")) return;
    try {
      await axios.delete(`${API}/shopping/receipts/${receiptId}`);
      toast.success("Reçu supprimé");
      onRefresh();
    } catch (error) {
      toast.error("Erreur lors de la suppression");
    }
  };

  // Prepare chart data
  const chartData = Object.entries(folder.categories || {}).map(([name, value]) => ({
    name,
    value,
    color: categoryColors[name] || categoryColors["Autre"]
  }));

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header */}
      <div className="flex items-center gap-4">
        <Button variant="ghost" size="icon" onClick={onBack}>
          <ArrowLeft className="w-5 h-5" />
        </Button>
        <div className="flex-1">
          <h1 className="text-xl font-heading font-bold text-foreground">{folder.name}</h1>
          {folder.description && (
            <p className="text-sm text-muted-foreground">{folder.description}</p>
          )}
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 gap-4">
        <Card className="bento-card">
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-xl bg-primary/10">
                <Receipt className="w-5 h-5 text-primary" />
              </div>
              <div>
                <p className="text-2xl font-bold text-foreground">{folder.receipts?.length || 0}</p>
                <p className="text-xs text-muted-foreground">Reçus</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card className="bento-card">
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-xl bg-green-500/10">
                <ShoppingCart className="w-5 h-5 text-green-500" />
              </div>
              <div>
                <p className="text-lg font-bold text-foreground">{formatCurrency(folder.total_amount || 0)}</p>
                <p className="text-xs text-muted-foreground">Total</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Category breakdown chart */}
      {chartData.length > 0 && (
        <Card className="bento-card">
          <CardHeader className="pb-2">
            <CardTitle className="text-base font-heading flex items-center gap-2">
              <PieChart className="w-4 h-4 text-primary" />
              Répartition par catégorie
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-[200px]">
              <ResponsiveContainer width="100%" height="100%">
                <RechartsPie>
                  <Pie
                    data={chartData}
                    cx="50%"
                    cy="50%"
                    innerRadius={40}
                    outerRadius={70}
                    paddingAngle={2}
                    dataKey="value"
                  >
                    {chartData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(value) => formatCurrency(value)} />
                  <Legend 
                    formatter={(value) => <span className="text-xs text-foreground">{value}</span>}
                  />
                </RechartsPie>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Upload button */}
      <Card className="bento-card border-dashed border-2 border-primary/30 bg-primary/5">
        <CardContent className="p-6">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handleFileUpload}
            className="hidden"
            data-testid="receipt-file-input"
          />
          
          {isUploading ? (
            <div className="space-y-4">
              <div className="flex items-center justify-center gap-3">
                <Loader2 className="w-6 h-6 animate-spin text-primary" />
                <span className="font-medium text-foreground">Analyse du reçu en cours...</span>
              </div>
              <Progress value={uploadProgress} className="h-2" />
            </div>
          ) : (
            <div className="flex flex-col items-center gap-4">
              <div className="flex gap-3">
                <Button onClick={() => fileInputRef.current?.click()} className="gap-2">
                  <Camera className="w-4 h-4" />
                  Scanner un reçu
                </Button>
                <Button variant="outline" onClick={() => fileInputRef.current?.click()} className="gap-2">
                  <Upload className="w-4 h-4" />
                  Importer
                </Button>
              </div>
              <p className="text-xs text-muted-foreground text-center">
                Prenez une photo du ticket de caisse ou importez une image
              </p>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Receipts list */}
      <div className="space-y-3">
        <h2 className="font-heading font-semibold text-foreground">Reçus</h2>
        
        {(!folder.receipts || folder.receipts.length === 0) ? (
          <Card className="bento-card">
            <CardContent className="p-8 text-center">
              <Receipt className="w-12 h-12 mx-auto text-muted-foreground mb-4" />
              <p className="text-muted-foreground">Aucun reçu dans ce dossier</p>
            </CardContent>
          </Card>
        ) : (
          folder.receipts.map((receipt) => (
            <Card key={receipt.id} className="bento-card group" data-testid={`receipt-card-${receipt.id}`}>
              <CardContent className="p-4">
                <div className="flex gap-4">
                  {/* Receipt image thumbnail */}
                  <div className="w-16 h-16 rounded-lg bg-muted overflow-hidden flex-shrink-0">
                    {receipt.image_url && (
                      <img 
                        src={`${BACKEND_URL}${receipt.image_url}`}
                        alt="Reçu"
                        className="w-full h-full object-cover"
                      />
                    )}
                  </div>
                  
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      {receipt.store_name ? (
                        <>
                          <Store className="w-4 h-4 text-muted-foreground" />
                          <span className="font-medium text-foreground">{receipt.store_name}</span>
                        </>
                      ) : (
                        <span className="text-muted-foreground italic">Magasin non identifié</span>
                      )}
                    </div>
                    
                    <div className="flex items-center gap-2 text-xs text-muted-foreground mb-2">
                      <Calendar className="w-3 h-3" />
                      {receipt.date ? format(parseISO(receipt.date), "d MMMM yyyy", { locale: fr }) : "Date inconnue"}
                      <span>•</span>
                      <span>{receipt.items?.length || 0} articles</span>
                    </div>

                    {/* Items preview */}
                    {receipt.items && receipt.items.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {receipt.items.slice(0, 3).map((item, idx) => (
                          <Badge key={idx} variant="outline" className="text-[10px]">
                            {item.name}
                          </Badge>
                        ))}
                        {receipt.items.length > 3 && (
                          <Badge variant="outline" className="text-[10px]">
                            +{receipt.items.length - 3}
                          </Badge>
                        )}
                      </div>
                    )}
                  </div>
                  
                  <div className="text-right flex flex-col justify-between">
                    <p className="font-bold text-primary">{formatCurrency(receipt.total || 0)}</p>
                    <Button 
                      size="icon" 
                      variant="ghost" 
                      className="h-8 w-8 text-destructive opacity-0 group-hover:opacity-100 transition-opacity"
                      onClick={() => handleDeleteReceipt(receipt.id)}
                    >
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </div>
                </div>
                
                {!receipt.is_processed && (
                  <Badge variant="secondary" className="mt-2 text-xs bg-amber-100 dark:bg-amber-900/30 text-amber-600 dark:text-amber-400">
                    <Loader2 className="w-3 h-3 mr-1 animate-spin" />
                    En cours d'analyse
                  </Badge>
                )}
              </CardContent>
            </Card>
          ))
        )}
      </div>
    </div>
  );
};

// Page principale Mes Courses
export default function MesCourses() {
  const [folders, setFolders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingFolder, setEditingFolder] = useState(null);
  const [selectedFolder, setSelectedFolder] = useState(null);
  const [folderDetail, setFolderDetail] = useState(null);

  const fetchFolders = async () => {
    try {
      setLoading(true);
      const response = await axios.get(`${API}/shopping/folders`);
      setFolders(response.data);
    } catch (error) {
      toast.error("Erreur lors du chargement");
    } finally {
      setLoading(false);
    }
  };

  const fetchFolderDetail = async (folderId) => {
    try {
      const response = await axios.get(`${API}/shopping/folders/${folderId}`);
      setFolderDetail(response.data);
    } catch (error) {
      toast.error("Erreur lors du chargement du dossier");
    }
  };

  useEffect(() => {
    fetchFolders();
  }, []);

  const handleFolderClick = (folder) => {
    setSelectedFolder(folder.id);
    fetchFolderDetail(folder.id);
  };

  const handleBack = () => {
    setSelectedFolder(null);
    setFolderDetail(null);
    fetchFolders();
  };

  const handleEditFolder = (folder) => {
    setEditingFolder(folder);
    setIsFormOpen(true);
  };

  const handleDeleteFolder = async (folderId) => {
    if (!window.confirm("Supprimer ce dossier et tous ses reçus ?")) return;
    try {
      await axios.delete(`${API}/shopping/folders/${folderId}`);
      toast.success("Dossier supprimé");
      fetchFolders();
    } catch (error) {
      toast.error("Erreur lors de la suppression");
    }
  };

  const closeForm = () => {
    setIsFormOpen(false);
    setEditingFolder(null);
  };

  // Total all folders
  const totalAmount = folders.reduce((sum, f) => sum + (f.total_amount || 0), 0);

  // Show folder detail if selected
  if (selectedFolder && folderDetail) {
    return (
      <div className="pb-20 lg:pb-6">
        <FolderDetail 
          folder={folderDetail}
          onBack={handleBack}
          onRefresh={() => fetchFolderDetail(selectedFolder)}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-in pb-20 lg:pb-6" data-testid="mes-courses-page">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl lg:text-3xl font-heading font-bold text-foreground">
            Mes Courses
          </h1>
          <p className="text-muted-foreground mt-1">
            Scannez vos reçus et suivez vos dépenses
          </p>
        </div>
        
        <Dialog open={isFormOpen} onOpenChange={setIsFormOpen}>
          <DialogTrigger asChild>
            <Button className="gap-2" data-testid="add-folder-btn">
              <Plus className="w-4 h-4" />
              Nouveau dossier
            </Button>
          </DialogTrigger>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>
                {editingFolder ? "Modifier le dossier" : "Nouveau dossier"}
              </DialogTitle>
            </DialogHeader>
            <FolderForm 
              folder={editingFolder}
              onSave={fetchFolders}
              onClose={closeForm}
            />
          </DialogContent>
        </Dialog>
      </div>

      {/* Total stat */}
      <Card className="bento-card bg-gradient-to-br from-primary/10 to-primary/5 dark:from-primary/20 dark:to-primary/10 border-primary/20">
        <CardContent className="p-4 sm:p-6">
          <div className="flex items-center gap-4">
            <div className="p-3 rounded-xl bg-primary/20">
              <ShoppingCart className="w-6 h-6 text-primary" />
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Total des courses</p>
              <p className="text-2xl sm:text-3xl font-bold text-primary">{formatCurrency(totalAmount)}</p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Folders list */}
      {loading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
        </div>
      ) : folders.length === 0 ? (
        <Card className="bento-card">
          <CardContent className="p-8 text-center">
            <FolderOpen className="w-12 h-12 mx-auto text-muted-foreground mb-4" />
            <p className="text-muted-foreground mb-4">Aucun dossier de courses</p>
            <Button onClick={() => setIsFormOpen(true)}>
              <Plus className="w-4 h-4 mr-2" />
              Créer un dossier
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {folders.map((folder) => (
            <FolderCard
              key={folder.id}
              folder={folder}
              onClick={() => handleFolderClick(folder)}
              onEdit={handleEditFolder}
              onDelete={handleDeleteFolder}
            />
          ))}
        </div>
      )}
    </div>
  );
}
