import { NotificationSettings, useNotifications } from "@/components/PWANotifications";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Settings, Smartphone, Bell, Palette, TestTube2, CheckCircle2, XCircle, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useState } from "react";

export default function SettingsPage() {
  const { permission, swReady, sendNotification } = useNotifications();
  const [isTesting, setIsTesting] = useState(false);
  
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
        toast.error("La notification n'a pas pu être envoyée. Vérifiez les paramètres de votre navigateur.");
      }
    } catch (error) {
      console.error('Test notification error:', error);
      toast.error("Erreur lors de l'envoi de la notification");
    } finally {
      setIsTesting(false);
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
