import { NotificationSettings, useNotifications } from "@/components/PWANotifications";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Settings, Smartphone, Bell, Palette, TestTube2 } from "lucide-react";
import { toast } from "sonner";

export default function SettingsPage() {
  const { permission, sendNotification } = useNotifications();
  
  const handleTestNotification = () => {
    if (permission !== 'granted') {
      toast.error("Veuillez d'abord activer les notifications");
      return;
    }
    
    // Send test notification via service worker
    if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
      navigator.serviceWorker.controller.postMessage({
        type: 'SHOW_NOTIFICATION',
        title: "🔔 Test de notification",
        body: "Les notifications fonctionnent correctement !",
        url: '/settings'
      });
      toast.success("Notification de test envoyée !");
    } else {
      // Fallback
      sendNotification("🔔 Test de notification", "Les notifications fonctionnent !");
      toast.success("Notification envoyée !");
    }
  };
  
  return (
    <div className="space-y-6 animate-fade-in" data-testid="settings-page">
      {/* Header */}
      <div>
        <h1 className="text-2xl lg:text-3xl font-heading font-bold text-foreground">
          Paramètres
        </h1>
        <p className="text-muted-foreground mt-1">
          Configurez votre application
        </p>
      </div>

      {/* Notifications & PWA */}
      <NotificationSettings />
      
      {/* Test Notification */}
      {permission === 'granted' && (
        <Card className="bento-card">
          <CardContent className="p-4 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <TestTube2 className="w-5 h-5 text-primary" />
              <div>
                <p className="font-medium text-sm">Tester les notifications</p>
                <p className="text-xs text-muted-foreground">Envoyez une notification de test</p>
              </div>
            </div>
            <Button size="sm" onClick={handleTestNotification} data-testid="test-notification-btn">
              Tester
            </Button>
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
            <span className="font-medium">1.0.0</span>
          </div>
          <div className="flex justify-between text-sm">
            <span className="text-muted-foreground">Devise</span>
            <span className="font-medium">FCFA</span>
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
                <li><strong>Rappel quotidien</strong> : Notifications pour les dépenses du lendemain</li>
                <li><strong>Alerte jour J</strong> : Notification le jour même des dépenses prévues</li>
                <li><strong>Alerte budget</strong> : À partir du 20 du mois si votre solde est bas</li>
                <li><strong>Créez des dépenses récurrentes</strong> dans "Récurrence" pour être alerté automatiquement</li>
              </ul>
              <p className="text-xs text-muted-foreground mt-3 italic">
                Note: Les notifications sont envoyées une fois par jour à l'ouverture de l'application.
              </p>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
