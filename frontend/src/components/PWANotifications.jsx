import { useState, useEffect, useCallback } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Bell, BellRing, Download, X, Smartphone, CheckCircle2, AlertCircle } from 'lucide-react';
import { toast } from 'sonner';

// Helper to wait for service worker to be ready
const waitForServiceWorker = async (timeout = 5000) => {
  if (!('serviceWorker' in navigator)) return null;
  
  const start = Date.now();
  
  while (Date.now() - start < timeout) {
    const registration = await navigator.serviceWorker.getRegistration();
    if (registration?.active) {
      return registration;
    }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  
  return null;
};

// Helper to send notification via SW with fallback
const sendNotificationViaSW = async (title, body, options = {}) => {
  try {
    const registration = await waitForServiceWorker();
    
    if (registration?.active) {
      // Send via service worker
      registration.active.postMessage({
        type: 'SHOW_NOTIFICATION',
        title,
        body,
        tag: options.tag || `fiscus-${Date.now()}`,
        url: options.url || '/',
        ...options
      });
      console.log('[Notifications] Sent via SW:', title);
      return true;
    }
    
    // Fallback to direct notification
    if ('Notification' in window && Notification.permission === 'granted') {
      new Notification(title, {
        body,
        icon: '/icon-192.png',
        badge: '/icon-192.png',
        tag: options.tag,
        ...options
      });
      console.log('[Notifications] Sent directly:', title);
      return true;
    }
    
    return false;
  } catch (error) {
    console.error('[Notifications] Error:', error);
    return false;
  }
};

export const useNotifications = () => {
  const [permission, setPermission] = useState('default');
  const [isSupported, setIsSupported] = useState(false);
  const [swReady, setSwReady] = useState(false);

  useEffect(() => {
    const checkSupport = async () => {
      const supported = 'Notification' in window && 'serviceWorker' in navigator;
      setIsSupported(supported);
      
      if ('Notification' in window) {
        setPermission(Notification.permission);
      }
      
      // Check SW status
      if (supported) {
        const registration = await waitForServiceWorker(2000);
        setSwReady(!!registration?.active);
      }
    };
    
    checkSupport();
    
    // Listen for SW state changes
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.ready.then((registration) => {
        setSwReady(true);
        console.log('[Notifications] SW ready');
      });
    }
  }, []);

  const requestPermission = useCallback(async () => {
    if (!isSupported) {
      toast.error("Les notifications ne sont pas supportées sur ce navigateur");
      return false;
    }

    try {
      const result = await Notification.requestPermission();
      setPermission(result);
      
      if (result === 'granted') {
        toast.success("Notifications activées !");
        // Wait a bit for SW to be ready, then send test
        setTimeout(async () => {
          const sent = await sendNotificationViaSW(
            "✅ Fiscus", 
            "Les notifications sont maintenant activées !",
            { tag: 'fiscus-welcome' }
          );
          if (!sent) {
            console.warn('[Notifications] Could not send welcome notification');
          }
        }, 500);
        return true;
      } else {
        toast.error("Permission refusée pour les notifications");
        return false;
      }
    } catch (error) {
      console.error('Error requesting notification permission:', error);
      toast.error("Erreur lors de l'activation des notifications");
      return false;
    }
  }, [isSupported]);

  const sendNotification = useCallback(async (title, body, options = {}) => {
    if (permission !== 'granted') {
      console.warn('[Notifications] Permission not granted');
      return false;
    }
    return sendNotificationViaSW(title, body, options);
  }, [permission]);

  return { permission, isSupported, swReady, requestPermission, sendNotification };
};

export const usePWAInstall = () => {
  const [installPrompt, setInstallPrompt] = useState(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    // Check if already installed
    if (window.matchMedia('(display-mode: standalone)').matches) {
      setIsInstalled(true);
    }

    // Check if iOS
    const isIOSDevice = /iPad|iPhone|iPod/.test(navigator.userAgent);
    setIsIOS(isIOSDevice);

    // Listen for install prompt
    const handleBeforeInstall = (e) => {
      e.preventDefault();
      setInstallPrompt(e);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    
    // Listen for successful install
    window.addEventListener('appinstalled', () => {
      setIsInstalled(true);
      setInstallPrompt(null);
      toast.success("Application installée avec succès !");
    });

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
    };
  }, []);

  const install = async () => {
    if (!installPrompt) {
      if (isIOS) {
        toast.info("Sur iOS: Appuyez sur le bouton Partager puis 'Sur l'écran d'accueil'");
      }
      return;
    }

    installPrompt.prompt();
    const result = await installPrompt.userChoice;
    
    if (result.outcome === 'accepted') {
      setInstallPrompt(null);
    }
  };

  return { canInstall: !!installPrompt || isIOS, isInstalled, install, isIOS };
};

// Component to show install/notification prompts
export const PWAPrompt = () => {
  const [showPrompt, setShowPrompt] = useState(false);
  const { permission, isSupported, requestPermission } = useNotifications();
  const { canInstall, isInstalled, install, isIOS } = usePWAInstall();

  useEffect(() => {
    // Show prompt after 3 seconds if not installed and notifications not enabled
    const timer = setTimeout(() => {
      if (!isInstalled && (canInstall || (isSupported && permission !== 'granted'))) {
        setShowPrompt(true);
      }
    }, 3000);

    return () => clearTimeout(timer);
  }, [isInstalled, canInstall, isSupported, permission]);

  if (!showPrompt) return null;

  return (
    <div className="fixed bottom-4 left-4 right-4 sm:left-auto sm:right-4 sm:bottom-6 z-50 animate-slide-up">
      <Card className="w-full sm:w-72 shadow-lg border-primary/20">
        <CardContent className="p-3 sm:p-4">
          <button 
            onClick={() => setShowPrompt(false)}
            className="absolute top-2 right-2 p-1 hover:bg-muted rounded"
          >
            <X className="w-4 h-4" />
          </button>
          
          <div className="flex items-center gap-3 mb-3">
            <div className="p-2 bg-primary/10 rounded-lg">
              <Smartphone className="w-5 h-5 sm:w-6 sm:h-6 text-primary" />
            </div>
            <div>
              <h3 className="font-heading font-semibold text-sm sm:text-base">Installer Fiscus</h3>
              <p className="text-xs text-muted-foreground">Accès rapide sur téléphone</p>
            </div>
          </div>

          <div className="flex gap-2">
            {canInstall && !isInstalled && (
              <Button 
                onClick={install} 
                size="sm"
                className="flex-1 gap-1 text-xs sm:text-sm"
                data-testid="install-pwa-btn"
              >
                <Download className="w-3 h-3 sm:w-4 sm:h-4" />
                {isIOS ? "Installer" : "Installer"}
              </Button>
            )}
            
            {isSupported && permission !== 'granted' && (
              <Button 
                onClick={requestPermission}
                variant="outline"
                size="sm"
                className="flex-1 gap-1 text-xs sm:text-sm"
                data-testid="enable-notifications-btn"
              >
                <BellRing className="w-3 h-3 sm:w-4 sm:h-4" />
                Notifications
              </Button>
            )}
          </div>

          {isIOS && canInstall && (
            <p className="text-xs text-muted-foreground mt-2 text-center">
              Partager → "Sur l'écran d'accueil"
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
};

// Notification settings component for the app
export const NotificationSettings = () => {
  const { permission, isSupported, swReady, requestPermission } = useNotifications();
  const { canInstall, isInstalled, install, isIOS } = usePWAInstall();

  return (
    <Card className="bento-card">
      <CardContent className="p-6 space-y-4">
        <h3 className="font-heading font-semibold text-lg">Notifications & Installation</h3>
        
        {/* Install status */}
        <div className="flex items-center justify-between p-3 bg-muted/50 rounded-lg">
          <div className="flex items-center gap-3">
            <Smartphone className="w-5 h-5 text-primary" />
            <div>
              <p className="font-medium text-sm">Application installée</p>
              <p className="text-xs text-muted-foreground">
                {isInstalled ? "Oui - Accès rapide disponible" : "Non - Installer pour un accès rapide"}
              </p>
            </div>
          </div>
          {!isInstalled && canInstall && (
            <Button size="sm" onClick={install} data-testid="settings-install-btn">
              <Download className="w-4 h-4 mr-1" />
              Installer
            </Button>
          )}
          {isInstalled && (
            <span className="text-xs text-primary font-medium px-2 py-1 bg-primary/10 rounded">
              Installée ✓
            </span>
          )}
        </div>

        {/* Notification status */}
        <div className="flex items-center justify-between p-3 bg-muted/50 rounded-lg">
          <div className="flex items-center gap-3">
            <Bell className="w-5 h-5 text-primary" />
            <div>
              <p className="font-medium text-sm">Notifications</p>
              <p className="text-xs text-muted-foreground">
                {permission === 'granted' 
                  ? "Activées - Vous recevrez les alertes" 
                  : permission === 'denied'
                  ? "Bloquées - Autoriser dans les paramètres"
                  : "Désactivées - Activer pour recevoir les alertes"}
              </p>
            </div>
          </div>
          {permission !== 'granted' && isSupported && (
            <Button 
              size="sm" 
              onClick={requestPermission}
              disabled={permission === 'denied'}
              data-testid="settings-notifications-btn"
            >
              <BellRing className="w-4 h-4 mr-1" />
              Activer
            </Button>
          )}
          {permission === 'granted' && (
            <span className="text-xs text-primary font-medium px-2 py-1 bg-primary/10 rounded">
              Activées ✓
            </span>
          )}
        </div>

        {isIOS && !isInstalled && (
          <div className="p-3 bg-accent/10 rounded-lg text-sm">
            <p className="font-medium mb-1">Installation sur iPhone/iPad:</p>
            <ol className="text-xs text-muted-foreground space-y-1 list-decimal list-inside">
              <li>Ouvrez cette page dans Safari</li>
              <li>Appuyez sur le bouton Partager</li>
              <li>Sélectionnez "Sur l'écran d'accueil"</li>
            </ol>
          </div>
        )}
      </CardContent>
    </Card>
  );
};

export default PWAPrompt;
