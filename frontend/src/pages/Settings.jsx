import { NotificationSettings } from "@/components/PWANotifications";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Settings, Smartphone, Bell, Palette } from "lucide-react";

export default function SettingsPage() {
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
            <span className="font-medium">FCFA (XOF)</span>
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
              <h3 className="font-heading font-semibold mb-2">Comment recevoir les alertes ?</h3>
              <ol className="text-sm text-muted-foreground space-y-2 list-decimal list-inside">
                <li><strong>Installez l'application</strong> sur votre téléphone (bouton ci-dessus)</li>
                <li><strong>Activez les notifications</strong> quand demandé</li>
                <li><strong>Créez des transactions</strong> avec des dates futures</li>
                <li><strong>Recevez des alertes</strong> automatiquement pour vos échéances</li>
              </ol>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
