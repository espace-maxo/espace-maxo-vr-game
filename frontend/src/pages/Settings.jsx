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
  Camera
} from "lucide-react";
import { toast } from "sonner";
import { useState, useEffect } from "react";
import axios from "axios";

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
const API = `${BACKEND_URL}/api`;

export default function SettingsPage() {
  const { permission, swReady, sendNotification } = useNotifications();
  const [isTesting, setIsTesting] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [settings, setSettings] = useState({
    profile: {
      name: "Omolade",
      photo_url: ""
    },
    reminders: {
      enabled: true,
      days_before: [10, 5, 3, 1]
    },
    currency: "FCFA",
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
        setSettings(response.data);
      } catch (error) {
        console.error("Error fetching settings:", error);
      }
    };
    fetchSettings();
  }, []);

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
            <Avatar className="w-20 h-20 border-2 border-primary/20">
              <AvatarImage 
                src={settings.profile.photo_url} 
                alt={settings.profile.name}
              />
              <AvatarFallback className="bg-primary/10 text-primary text-xl font-bold">
                {settings.profile.name?.charAt(0)?.toUpperCase() || "O"}
              </AvatarFallback>
            </Avatar>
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
          
          <div>
            <Label htmlFor="photo" className="text-sm text-muted-foreground">URL de la photo (optionnel)</Label>
            <div className="flex gap-2 mt-1">
              <Input
                id="photo"
                value={settings.profile.photo_url || ""}
                onChange={(e) => setSettings({
                  ...settings,
                  profile: { ...settings.profile, photo_url: e.target.value }
                })}
                placeholder="https://..."
                className="flex-1"
                data-testid="profile-photo-input"
              />
              <Button 
                variant="outline" 
                size="icon"
                onClick={() => {
                  const defaultPhoto = "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=200&h=200&fit=crop&crop=face";
                  setSettings({
                    ...settings,
                    profile: { ...settings.profile, photo_url: defaultPhoto }
                  });
                }}
              >
                <Camera className="w-4 h-4" />
              </Button>
            </div>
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

      {/* Notifications & PWA */}
      <NotificationSettings />
      
      {/* Test Notification */}
      {permission === 'granted' && (
        <Card className="bento-card">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <TestTube2 className="w-5 h-5 text-primary" />
                <div>
                  <p className="font-medium text-sm">Tester les notifications</p>
                  <p className="text-xs text-muted-foreground">Envoyez une notification de test</p>
                </div>
              </div>
              <Button 
                size="sm" 
                onClick={handleTestNotification} 
                disabled={isTesting}
                data-testid="test-notification-btn"
              >
                {isTesting ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-1 animate-spin" />
                    Envoi...
                  </>
                ) : (
                  "Tester"
                )}
              </Button>
            </div>
            
            {/* Status indicators */}
            <div className="mt-3 pt-3 border-t border-border">
              <div className="flex items-center gap-4 text-xs">
                <div className="flex items-center gap-1">
                  {permission === 'granted' ? (
                    <CheckCircle2 className="w-3 h-3 text-green-500" />
                  ) : (
                    <XCircle className="w-3 h-3 text-red-500" />
                  )}
                  <span className="text-muted-foreground">Permission</span>
                </div>
                <div className="flex items-center gap-1">
                  {swReady ? (
                    <CheckCircle2 className="w-3 h-3 text-green-500" />
                  ) : (
                    <XCircle className="w-3 h-3 text-amber-500" />
                  )}
                  <span className="text-muted-foreground">Service Worker</span>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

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
