import { NotificationSettings, useNotifications } from "@/components/PWANotifications";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { 
  Settings, 
  Smartphone, 
  Bell, 
  TestTube2, 
  CheckCircle2, 
  XCircle, 
  Loader2,
  User,
  Calendar,
  Save,
  Camera,
  Upload,
  Image,
  Moon,
  Sun,
  Palette
} from "lucide-react";
import { toast } from "sonner";
import { useState, useEffect, useRef } from "react";
import axios from "axios";
import { useTheme } from "@/hooks/useTheme";

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
const API = `${BACKEND_URL}/api`;

export default function SettingsPage() {
  const { permission, swReady, sendNotification, requestPermission, isSupported } = useNotifications();
  const { theme, toggleTheme } = useTheme();
  const [isTesting, setIsTesting] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const fileInputRef = useRef(null);
  const [settings, setSettings] = useState({
    profile: {
      name: "Utilisateur",
      photo_url: ""
    },
    reminders: {
      enabled: true,
      days_before: [10, 5, 3, 1]
    },
    currency: "CAD",
    language: "fr",
    theme: "light"
  });

  // Fetch settings on load
  useEffect(() => {
    const fetchSettings = async () => {
      try {
        // Seed settings first
        await axios.post(`${API}/settings/seed`);
        const response = await axios.get(`${API}/settings`);
        const data = response.data;
        
        // Transform relative photo URL to absolute
        if (data.profile?.photo_url && data.profile.photo_url.startsWith('/api/')) {
          data.profile.photo_url = `${BACKEND_URL}${data.profile.photo_url}`;
        }
        
        setSettings(data);
      } catch (error) {
        console.error("Error fetching settings:", error);
      }
    };
    fetchSettings();
  }, []);

  // Handle photo upload
  const handlePhotoUpload = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;

    // Validate file type
    if (!file.type.startsWith('image/')) {
      toast.error("Veuillez sélectionner une image");
      return;
    }

    // Validate file size (max 5MB)
    if (file.size > 5 * 1024 * 1024) {
      toast.error("L'image est trop volumineuse (max 5MB)");
      return;
    }

    setIsUploading(true);
    
    try {
      const formData = new FormData();
      formData.append('file', file);

      const response = await axios.post(`${API}/upload/profile-photo`, formData, {
        headers: {
          'Content-Type': 'multipart/form-data'
        }
      });

      // Update local state with new photo URL
      const newPhotoUrl = `${BACKEND_URL}${response.data.photo_url}`;
      setSettings(prev => ({
        ...prev,
        profile: { ...prev.profile, photo_url: newPhotoUrl }
      }));

      toast.success("Photo mise à jour !");
    } catch (error) {
      console.error("Upload error:", error);
      toast.error(error.response?.data?.detail || "Erreur lors de l'upload de la photo");
    } finally {
      setIsUploading(false);
      // Reset file input
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  // Handle notification activation
  const handleEnableNotifications = async () => {
    try {
      const result = await requestPermission();
      if (result) {
        toast.success("Notifications activées !");
      }
    } catch (error) {
      console.error("Notification error:", error);
      toast.error("Impossible d'activer les notifications. Vérifiez les paramètres de votre navigateur.");
    }
  };

  const handleTestNotification = async () => {
    if (permission !== 'granted') {
      toast.error("Veuillez d'abord activer les notifications");
      return;
    }
    
    setIsTesting(true);
    
    try {
      const sent = await sendNotification(
        "🔔 Test de notification",
        "Les notifications Fiscus fonctionnent correctement !",
        { tag: 'fiscus-test', url: '/settings' }
      );
      
      if (sent) {
        toast.success("Notification envoyée ! Vérifiez vos notifications.");
      } else {
        toast.error("La notification n'a pas pu être envoyée.");
      }
    } catch (error) {
      console.error('Test notification error:', error);
      toast.error("Erreur lors de l'envoi de la notification");
    } finally {
      setIsTesting(false);
    }
  };

  const handleSaveSettings = async () => {
    setIsSaving(true);
    try {
      await axios.put(`${API}/settings`, settings);
      toast.success("Paramètres enregistrés !");
    } catch (error) {
      console.error("Error saving settings:", error);
      toast.error("Erreur lors de l'enregistrement");
    } finally {
      setIsSaving(false);
    }
  };

  const toggleReminderDay = (day) => {
    const currentDays = settings.reminders.days_before;
    let newDays;
    
    if (currentDays.includes(day)) {
      newDays = currentDays.filter(d => d !== day);
    } else {
      newDays = [...currentDays, day].sort((a, b) => b - a);
    }
    
    setSettings({
      ...settings,
      reminders: {
        ...settings.reminders,
        days_before: newDays
      }
    });
  };

  const reminderOptions = [
    { days: 10, label: "10 jours avant" },
    { days: 5, label: "5 jours avant" },
    { days: 3, label: "3 jours avant" },
    { days: 1, label: "La veille" },
    { days: 0, label: "Le jour même" }
  ];
  
  return (
    <div className="space-y-6 animate-fade-in pb-20 lg:pb-6" data-testid="settings-page">
      {/* Header */}
      <div>
        <h1 className="text-2xl lg:text-3xl font-heading font-bold text-foreground">
          Paramètres
        </h1>
        <p className="text-muted-foreground mt-1">
          Configurez votre application
        </p>
      </div>

      {/* Profile Section */}
      <Card className="bento-card">
        <CardHeader className="pb-2">
          <CardTitle className="text-lg font-heading flex items-center gap-2">
            <User className="w-5 h-5 text-primary" />
            Mon Profil
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center gap-4">
            <div className="relative">
              <Avatar className="w-20 h-20 border-2 border-primary/20">
                <AvatarImage 
                  src={settings.profile.photo_url} 
                  alt={settings.profile.name}
                />
                <AvatarFallback className="bg-primary/10 text-primary text-xl font-bold">
                  {settings.profile.name?.charAt(0)?.toUpperCase() || "O"}
                </AvatarFallback>
              </Avatar>
              {/* Camera button overlay */}
              <button
                onClick={() => fileInputRef.current?.click()}
                disabled={isUploading}
                className="absolute bottom-0 right-0 w-8 h-8 bg-primary text-white rounded-full flex items-center justify-center shadow-lg hover:bg-primary/90 transition-colors disabled:opacity-50"
                data-testid="upload-photo-btn"
              >
                {isUploading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Camera className="w-4 h-4" />
                )}
              </button>
              {/* Hidden file input */}
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                capture="user"
                onChange={handlePhotoUpload}
                className="hidden"
                data-testid="photo-file-input"
              />
            </div>
            <div className="flex-1 space-y-2">
              <div>
                <Label htmlFor="name" className="text-sm text-muted-foreground">Prénom</Label>
                <Input
                  id="name"
                  value={settings.profile.name}
                  onChange={(e) => setSettings({
                    ...settings,
                    profile: { ...settings.profile, name: e.target.value }
                  })}
                  placeholder="Votre prénom"
                  className="mt-1"
                  data-testid="profile-name-input"
                />
              </div>
            </div>
          </div>
          
          {/* Photo upload buttons */}
          <div className="flex gap-2">
            <Button 
              variant="outline" 
              size="sm"
              onClick={() => fileInputRef.current?.click()}
              disabled={isUploading}
              className="flex-1"
            >
              {isUploading ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Upload...
                </>
              ) : (
                <>
                  <Upload className="w-4 h-4 mr-2" />
                  Choisir une photo
                </>
              )}
            </Button>
            <Button 
              variant="outline" 
              size="sm"
              onClick={() => {
                const defaultPhoto = "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=200&h=200&fit=crop&crop=face";
                setSettings({
                  ...settings,
                  profile: { ...settings.profile, photo_url: defaultPhoto }
                });
              }}
              className="flex-1"
            >
              <Image className="w-4 h-4 mr-2" />
              Photo par défaut
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Reminder Settings */}
      <Card className="bento-card">
        <CardHeader className="pb-2">
          <CardTitle className="text-lg font-heading flex items-center gap-2">
            <Calendar className="w-5 h-5 text-primary" />
            Rappels d'échéances
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Choisissez quand recevoir les rappels pour vos dépenses à venir
          </p>
          
          <div className="space-y-3">
            {reminderOptions.map((option) => (
              <div 
                key={option.days}
                className="flex items-center justify-between p-3 bg-muted/50 rounded-lg"
              >
                <span className="text-sm font-medium">{option.label}</span>
                <Switch
                  checked={settings.reminders.days_before.includes(option.days)}
                  onCheckedChange={() => toggleReminderDay(option.days)}
                  data-testid={`reminder-${option.days}-toggle`}
                />
              </div>
            ))}
          </div>
          
          <div className="pt-2 text-xs text-muted-foreground">
            <strong>Rappels actifs :</strong>{" "}
            {settings.reminders.days_before.length > 0 
              ? settings.reminders.days_before.map(d => d === 0 ? "Jour J" : d === 1 ? "Veille" : `J-${d}`).join(", ")
              : "Aucun"
            }
          </div>
        </CardContent>
      </Card>

      {/* Theme Settings */}
      <Card className="bento-card">
        <CardHeader className="pb-2">
          <CardTitle className="text-lg font-heading flex items-center gap-2">
            <Palette className="w-5 h-5 text-primary" />
            Apparence
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between p-4 bg-muted/50 rounded-lg">
            <div className="flex items-center gap-3">
              <div className={`w-10 h-10 rounded-full flex items-center justify-center ${
                theme === 'dark' ? 'bg-indigo-900' : 'bg-amber-100'
              }`}>
                {theme === 'dark' ? (
                  <Moon className="w-5 h-5 text-amber-400" />
                ) : (
                  <Sun className="w-5 h-5 text-amber-600" />
                )}
              </div>
              <div>
                <p className="font-medium text-sm">Mode sombre</p>
                <p className="text-xs text-muted-foreground">
                  {theme === 'dark' ? "Activé" : "Désactivé"}
                </p>
              </div>
            </div>
            <Switch
              checked={theme === 'dark'}
              onCheckedChange={toggleTheme}
              data-testid="dark-mode-toggle"
            />
          </div>
        </CardContent>
      </Card>

      {/* Save Button */}
      <Button 
        onClick={handleSaveSettings} 
        className="w-full"
        disabled={isSaving}
        data-testid="save-settings-btn"
      >
        {isSaving ? (
          <>
            <Loader2 className="w-4 h-4 mr-2 animate-spin" />
            Enregistrement...
          </>
        ) : (
          <>
            <Save className="w-4 h-4 mr-2" />
            Enregistrer les paramètres
          </>
        )}
      </Button>

      {/* Notifications Section - Simplified */}
      <Card className="bento-card">
        <CardHeader className="pb-2">
          <CardTitle className="text-lg font-heading flex items-center gap-2">
            <Bell className="w-5 h-5 text-primary" />
            Notifications
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Notification status */}
          <div className="flex items-center justify-between p-4 bg-muted/50 rounded-lg">
            <div className="flex items-center gap-3">
              <div className={`w-10 h-10 rounded-full flex items-center justify-center ${
                permission === 'granted' ? 'bg-green-100' : 'bg-amber-100'
              }`}>
                <Bell className={`w-5 h-5 ${
                  permission === 'granted' ? 'text-green-600' : 'text-amber-600'
                }`} />
              </div>
              <div>
                <p className="font-medium text-sm">
                  {permission === 'granted' 
                    ? "Notifications activées" 
                    : permission === 'denied'
                    ? "Notifications bloquées"
                    : "Notifications désactivées"}
                </p>
                <p className="text-xs text-muted-foreground">
                  {permission === 'granted' 
                    ? "Vous recevrez les alertes de rappel" 
                    : permission === 'denied'
                    ? "Allez dans les paramètres de votre navigateur pour les autoriser"
                    : "Activez-les pour recevoir les rappels"}
                </p>
              </div>
            </div>
          </div>

          {/* Activation button - only show if not granted */}
          {permission !== 'granted' && isSupported && (
            <Button 
              onClick={handleEnableNotifications}
              className="w-full"
              disabled={permission === 'denied'}
              data-testid="enable-notifications-btn"
            >
              <Bell className="w-4 h-4 mr-2" />
              {permission === 'denied' 
                ? "Bloquées par le navigateur" 
                : "Activer les notifications"}
            </Button>
          )}

          {/* Test notification - only if granted */}
          {permission === 'granted' && (
            <Button 
              variant="outline"
              onClick={handleTestNotification} 
              disabled={isTesting}
              className="w-full"
              data-testid="test-notification-btn"
            >
              {isTesting ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Envoi en cours...
                </>
              ) : (
                <>
                  <TestTube2 className="w-4 h-4 mr-2" />
                  Envoyer une notification test
                </>
              )}
            </Button>
          )}

          {/* Info for denied state */}
          {permission === 'denied' && (
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-sm">
              <p className="font-medium text-amber-800 mb-1">Comment réactiver ?</p>
              <ol className="text-xs text-amber-700 space-y-1 list-decimal list-inside">
                <li>Ouvrez les paramètres de votre navigateur</li>
                <li>Allez dans "Site settings" ou "Permissions"</li>
                <li>Recherchez cette application</li>
                <li>Autorisez les notifications</li>
              </ol>
            </div>
          )}
        </CardContent>
      </Card>
      
      {/* PWA Installation */}
      <NotificationSettings />

      {/* App Info */}
      <Card className="bento-card">
        <CardHeader className="pb-2">
          <CardTitle className="text-lg font-heading flex items-center gap-2">
            <Smartphone className="w-5 h-5" />
            À propos de Fiscus
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex justify-between text-sm">
            <span className="text-muted-foreground">Version</span>
            <span className="font-medium">1.1.0</span>
          </div>
          <div className="flex justify-between text-sm">
            <span className="text-muted-foreground">Devise</span>
            <span className="font-medium">{settings.currency}</span>
          </div>
          <div className="flex justify-between text-sm">
            <span className="text-muted-foreground">Langue</span>
            <span className="font-medium">Français</span>
          </div>
        </CardContent>
      </Card>

      {/* Instructions */}
      <Card className="bento-card bg-primary/5 border-primary/20">
        <CardContent className="p-6">
          <div className="flex items-start gap-4">
            <div className="p-3 bg-primary/10 rounded-xl">
              <Bell className="w-6 h-6 text-primary" />
            </div>
            <div>
              <h3 className="font-heading font-semibold mb-2">Comment fonctionnent les alertes ?</h3>
              <ul className="text-sm text-muted-foreground space-y-2 list-disc list-inside">
                <li><strong>Rappels configurables</strong> : Recevez des alertes selon vos préférences (10j, 5j, 3j, veille)</li>
                <li><strong>Alerte budget</strong> : À partir du 20 du mois si votre solde est bas</li>
                <li><strong>Créez des dépenses récurrentes</strong> dans "Récurrence" pour être alerté automatiquement</li>
              </ul>
              <p className="text-xs text-muted-foreground mt-3 italic">
                Note: Les notifications sont envoyées à l'ouverture de l'application.
              </p>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
