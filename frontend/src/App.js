import { useEffect, useState, createContext, useContext } from "react";
import "@/App.css";
import { BrowserRouter, Routes, Route, NavLink, useLocation } from "react-router-dom";
import axios from "axios";
import { Toaster } from "@/components/ui/sonner";
import { toast } from "sonner";
import { 
  LayoutDashboard, 
  Receipt, 
  Tags, 
  Repeat, 
  Bell, 
  Menu, 
  X,
  ArrowDownLeft,
  ArrowUpRight,
  Settings,
  FileText,
  Wallet,
  FolderKanban,
  MoreHorizontal,
  Home,
  AlertTriangle,
  WifiOff,
  Wifi,
  CloudOff,
  ListTodo,
  ShoppingCart
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { useOfflineMode } from "@/hooks/useOfflineMode";
import { useTheme } from "@/hooks/useTheme";

// Pages
import Dashboard from "@/pages/Dashboard";
import Transactions from "@/pages/Transactions";
import Categories from "@/pages/Categories";
import Recurring from "@/pages/Recurring";
import SettingsPage from "@/pages/Settings";
import Report from "@/pages/Report";
import Portefeuille from "@/pages/Portefeuille";
import Projets from "@/pages/Projets";
import AFaire from "@/pages/AFaire";
import MesCourses from "@/pages/MesCourses";

// PWA Components
import PWAPrompt, { useNotifications } from "@/components/PWANotifications";

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
const API = `${BACKEND_URL}/api`;

// Register service worker
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js')
      .then((registration) => {
        console.log('SW registered:', registration);
        // Trigger cache refresh when online
        if (navigator.onLine) {
          registration.active?.postMessage({ type: 'REFRESH_CACHE' });
        }
      })
      .catch((error) => {
        console.log('SW registration failed:', error);
      });
  });
}

// Context for app data
export const AppContext = createContext();

export const useApp = () => useContext(AppContext);

// Navigation items for sidebar
const navItems = [
  { path: "/", label: "Tableau de bord", icon: LayoutDashboard },
  { path: "/report", label: "Rapport PDF", icon: FileText },
  { path: "/transactions", label: "Transactions", icon: Receipt },
  { path: "/portefeuille", label: "Mon Portefeuille", icon: Wallet },
  { path: "/projets", label: "Projets", icon: FolderKanban },
  { path: "/afaire", label: "À Faire", icon: ListTodo },
  { path: "/mes-courses", label: "Mes Courses", icon: ShoppingCart },
  { path: "/categories", label: "Catégories", icon: Tags },
  { path: "/recurring", label: "Récurrence", icon: Repeat },
  { path: "/settings", label: "Paramètres", icon: Settings },
];

// Bottom navigation items for mobile
const bottomNavItems = [
  { path: "/", label: "Accueil", icon: Home },
  { path: "/transactions", label: "Transactions", icon: Receipt },
  { path: "/portefeuille", label: "Portefeuille", icon: Wallet },
  { path: "/afaire", label: "À Faire", icon: ListTodo },
];

// Sidebar component (for desktop)
const Sidebar = ({ isOpen, setIsOpen, alerts, userProfile }) => {
  const location = useLocation();
  
  return (
    <>
      {/* Mobile overlay */}
      {isOpen && (
        <div 
          className="fixed inset-0 bg-black/20 backdrop-blur-sm z-40 lg:hidden"
          onClick={() => setIsOpen(false)}
        />
      )}
      
      {/* Sidebar - hidden on mobile, shown on desktop */}
      <aside className={`
        fixed top-0 left-0 h-full w-64 bg-card border-r border-border z-50
        transform transition-transform duration-300 ease-in-out
        ${isOpen ? 'translate-x-0' : '-translate-x-full'}
        lg:translate-x-0 lg:static
      `}>
        <div className="flex flex-col h-full">
          {/* Profile Header */}
          <div className="p-6 border-b border-border">
            <div className="flex items-center gap-3 mb-3">
              <div className="w-10 h-10 rounded-full bg-primary/10 border-2 border-primary/20 overflow-hidden flex items-center justify-center">
                {userProfile?.photo_url ? (
                  <img 
                    src={userProfile.photo_url} 
                    alt={userProfile.name}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <span className="text-primary font-bold text-lg">
                    {userProfile?.name?.charAt(0)?.toUpperCase() || "O"}
                  </span>
                )}
              </div>
              <div>
                <p className="font-medium text-sm">Bonjour,</p>
                <p className="font-heading font-bold text-primary">
                  {userProfile?.name || "Utilisateur"}
                </p>
              </div>
            </div>
            <h1 className="font-heading text-xl font-bold text-foreground tracking-tight">
              Fiscus
            </h1>
            <p className="text-xs text-muted-foreground">
              Gestion de finances
            </p>
          </div>
          
          {/* Navigation */}
          <nav className="flex-1 p-4 space-y-1 overflow-y-auto">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = location.pathname === item.path;
              
              return (
                <NavLink
                  key={item.path}
                  to={item.path}
                  onClick={() => setIsOpen(false)}
                  data-testid={`nav-${item.path.replace('/', '') || 'dashboard'}`}
                  className={`
                    flex items-center gap-3 px-4 py-3 rounded-lg font-medium text-sm
                    transition-all duration-200
                    ${isActive 
                      ? 'bg-primary text-primary-foreground shadow-sm' 
                      : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                    }
                  `}
                >
                  <Icon className="w-5 h-5" strokeWidth={isActive ? 2 : 1.5} />
                  {item.label}
                </NavLink>
              );
            })}
          </nav>
          
          {/* Alerts section */}
          {alerts.length > 0 && (
            <div className="p-4 border-t border-border">
              <div className="flex items-center gap-2 mb-3">
                <Bell className="w-4 h-4 text-accent" />
                <span className="text-sm font-medium">Alertes</span>
                <span className="ml-auto bg-accent/20 text-accent-foreground text-xs font-medium px-2 py-0.5 rounded-full">
                  {alerts.length}
                </span>
              </div>
              <div className="space-y-2 max-h-40 overflow-y-auto">
                {alerts.slice(0, 3).map((alert) => (
                  <div 
                    key={alert.id}
                    data-testid={`alert-${alert.id}`}
                    className="p-2 bg-muted rounded-lg text-xs"
                  >
                    <div className="flex items-center gap-2">
                      {alert.type === 'income' ? (
                        <ArrowDownLeft className="w-3 h-3 text-primary" />
                      ) : (
                        <ArrowUpRight className="w-3 h-3 text-destructive" />
                      )}
                      <span className="truncate font-medium">{alert.description}</span>
                    </div>
                    <div className="text-muted-foreground mt-1">
                      {alert.days_until_due === 0 ? "Aujourd'hui" : 
                       alert.days_until_due === 1 ? "Demain" : 
                       `Dans ${alert.days_until_due} jours`}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </aside>
    </>
  );
};

// Header component (for mobile)
const Header = ({ setIsSidebarOpen, tomorrowAlerts, budgetAlert, userProfile, isOnline }) => {
  return (
    <header className="sticky top-0 z-30 bg-card/80 backdrop-blur-xl border-b border-border lg:hidden">
      {/* Offline banner */}
      {!isOnline && (
        <div className="bg-amber-500 text-white text-xs py-1 px-4 flex items-center justify-center gap-2">
          <WifiOff className="w-3 h-3" />
          <span>Mode hors ligne - Les données seront synchronisées</span>
        </div>
      )}
      <div className="flex items-center justify-between px-4 h-14">
        <button
          onClick={() => setIsSidebarOpen(true)}
          data-testid="mobile-menu-btn"
          className="p-2 -ml-2 hover:bg-muted rounded-lg transition-colors relative"
        >
          <Menu className="w-5 h-5" />
        </button>
        <div className="flex items-center gap-2">
          <h1 className="font-heading text-lg font-bold text-primary">Fiscus</h1>
          {!isOnline && <CloudOff className="w-4 h-4 text-amber-500" />}
        </div>
        <div className="flex items-center gap-2">
          {/* Tomorrow alerts badge */}
          {tomorrowAlerts > 0 && (
            <div className="relative">
              <Bell className="w-5 h-5 text-muted-foreground" />
              <span className="absolute -top-1 -right-1 bg-destructive text-destructive-foreground text-[10px] font-bold rounded-full w-4 h-4 flex items-center justify-center">
                {tomorrowAlerts}
              </span>
            </div>
          )}
          {/* Budget alert */}
          {budgetAlert && (
            <AlertTriangle className="w-5 h-5 text-amber-500" />
          )}
          {/* Profile avatar */}
          <div className="w-8 h-8 rounded-full bg-primary/10 border border-primary/20 overflow-hidden flex items-center justify-center">
            {userProfile?.photo_url ? (
              <img 
                src={userProfile.photo_url} 
                alt={userProfile.name}
                className="w-full h-full object-cover"
              />
            ) : (
              <span className="text-primary font-bold text-sm">
                {userProfile?.name?.charAt(0)?.toUpperCase() || "O"}
              </span>
            )}
          </div>
        </div>
      </div>
    </header>
  );
};

// Bottom Navigation for mobile
const BottomNav = ({ tomorrowAlerts }) => {
  const location = useLocation();
  
  return (
    <nav className="fixed bottom-0 left-0 right-0 bg-card border-t border-border z-40 lg:hidden safe-area-bottom">
      <div className="flex items-center justify-around h-16 px-2">
        {bottomNavItems.map((item) => {
          const Icon = item.icon;
          const isActive = location.pathname === item.path;
          const showBadge = item.path === "/" && tomorrowAlerts > 0;
          
          return (
            <NavLink
              key={item.path}
              to={item.path}
              data-testid={`bottom-nav-${item.path.replace('/', '') || 'home'}`}
              className={`
                flex flex-col items-center justify-center gap-1 flex-1 py-2 rounded-lg
                transition-all duration-200 relative
                ${isActive 
                  ? 'text-primary' 
                  : 'text-foreground/70 hover:text-foreground'
                }
              `}
            >
              <div className="relative">
                <Icon className="w-5 h-5" strokeWidth={isActive ? 2 : 1.5} />
                {showBadge && (
                  <span className="absolute -top-1 -right-2 bg-destructive text-destructive-foreground text-[9px] font-bold rounded-full w-4 h-4 flex items-center justify-center">
                    {tomorrowAlerts}
                  </span>
                )}
              </div>
              <span className={`text-[10px] font-medium ${isActive ? 'font-semibold' : ''}`}>
                {item.label}
              </span>
            </NavLink>
          );
        })}
        
        {/* More menu */}
        <NavLink
          to="/settings"
          data-testid="bottom-nav-more"
          className={`
            flex flex-col items-center justify-center gap-1 flex-1 py-2 rounded-lg
            transition-all duration-200
            ${['/settings', '/categories', '/recurring', '/report', '/projets', '/mes-courses'].includes(location.pathname)
              ? 'text-primary' 
              : 'text-foreground/70 hover:text-foreground'
            }
          `}
        >
          <MoreHorizontal className="w-5 h-5" />
          <span className="text-[10px] font-medium">Plus</span>
        </NavLink>
      </div>
    </nav>
  );
};

// Budget Alert Banner
const BudgetAlertBanner = ({ totalBalance, recurringTotal, show }) => {
  if (!show) return null;
  
  const deficit = recurringTotal - totalBalance;
  
  return (
    <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 mb-4 lg:hidden" data-testid="budget-alert-banner">
      <div className="flex items-start gap-3">
        <AlertTriangle className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
        <div className="flex-1">
          <p className="text-sm font-medium text-amber-800">Alerte budget - Fin de mois</p>
          <p className="text-xs text-amber-700 mt-1">
            {totalBalance >= recurringTotal 
              ? `Votre solde (${formatCompact(totalBalance)}) couvre vos dépenses récurrentes (${formatCompact(recurringTotal)})`
              : `Attention ! Votre solde (${formatCompact(totalBalance)}) est inférieur aux dépenses récurrentes restantes (${formatCompact(recurringTotal)}). Déficit: ${formatCompact(deficit)}`
            }
          </p>
        </div>
      </div>
    </div>
  );
};

// Helper to format currency compact
const formatCompact = (amount) => {
  if (amount >= 1000000) return `${(amount / 1000000).toFixed(1)}M $`;
  if (amount >= 1000) return `${(amount / 1000).toFixed(1)}k $`;
  return `${amount.toFixed(2)} $`;
};

function AppContent() {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [categories, setCategories] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [recurring, setRecurring] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [selectedDate, setSelectedDate] = useState(new Date());
  const [accounts, setAccounts] = useState([]);
  const [budgetAlertData, setBudgetAlertData] = useState({ show: false, totalBalance: 0, recurringTotal: 0 });
  const [userProfile, setUserProfile] = useState({ name: "Utilisateur", photo_url: "" });
  
  const location = useLocation();
  const { isOnline, saveCache, getCache, pendingCount } = useOfflineMode();
  
  // Initialize theme at app level
  useTheme();

  // Calculate tomorrow's alerts
  const tomorrowAlerts = alerts.filter(a => a.days_until_due === 1).length;

  // Show online/offline toast
  useEffect(() => {
    if (isOnline) {
      toast.success("Connexion rétablie", { duration: 2000 });
    } else {
      toast.warning("Mode hors ligne activé", { duration: 3000 });
    }
  }, [isOnline]);

  // Fetch user settings
  const fetchUserSettings = async () => {
    try {
      await axios.post(`${API}/settings/seed`);
      const res = await axios.get(`${API}/settings`);
      if (res.data?.profile) {
        const profile = res.data.profile;
        // Transform relative photo URL to absolute
        if (profile.photo_url && profile.photo_url.startsWith('/api/')) {
          profile.photo_url = `${BACKEND_URL}${profile.photo_url}`;
        }
        setUserProfile(profile);
        // Save to cache for offline
        saveCache('userProfile', profile);
      }
    } catch (error) {
      console.error("Error fetching user settings:", error);
      // Try to get from cache
      const cached = await getCache('userProfile');
      if (cached) setUserProfile(cached);
    }
  };

  // Fetch all data
  const fetchData = async () => {
    try {
      setLoading(true);
      
      // Seed categories and accounts first if needed (skip if offline)
      if (isOnline) {
        await Promise.all([
          axios.post(`${API}/seed-categories`).catch(() => {}),
          axios.post(`${API}/seed-accounts`).catch(() => {}),
          fetchUserSettings()
        ]);
      } else {
        await fetchUserSettings();
      }
      
      const [catRes, transRes, recurRes, alertRes, statsRes, accountsRes] = await Promise.all([
        axios.get(`${API}/categories`),
        axios.get(`${API}/transactions`),
        axios.get(`${API}/recurring`),
        axios.get(`${API}/alerts?days_ahead=15`),
        axios.get(`${API}/dashboard/stats`),
        axios.get(`${API}/accounts`)
      ]);
      
      setCategories(catRes.data);
      setTransactions(transRes.data);
      setRecurring(recurRes.data);
      setAlerts(alertRes.data);
      setStats(statsRes.data);
      setAccounts(accountsRes.data);
      
      // Save to cache for offline access
      if (isOnline) {
        saveCache('categories', catRes.data);
        saveCache('transactions', transRes.data);
        saveCache('recurring', recurRes.data);
        saveCache('alerts', alertRes.data);
        saveCache('stats', statsRes.data);
        saveCache('accounts', accountsRes.data);
      }
      
      // Calculate budget alert (show from 20th of month)
      const today = new Date();
      const dayOfMonth = today.getDate();
      
      if (dayOfMonth >= 20) {
        // Calculate total balance from all accounts
        const totalBalance = accountsRes.data.reduce((sum, acc) => {
          const linkedTrans = transRes.data.filter(t => t.wallet_source === acc.id);
          const income = linkedTrans.filter(t => t.type === 'income' && t.is_paid).reduce((s, t) => s + t.amount, 0);
          const expense = linkedTrans.filter(t => t.type === 'expense' && t.is_paid).reduce((s, t) => s + t.amount, 0);
          return sum + acc.initial_balance + income - expense;
        }, 0);
        
        // Calculate remaining recurring expenses for this month
        const endOfMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0);
        const recurringTotal = recurRes.data
          .filter(r => r.type === 'expense')
          .reduce((sum, r) => {
            // Check if this recurring expense is due before end of month
            const nextDate = new Date(r.next_date);
            if (nextDate <= endOfMonth && nextDate >= today) {
              return sum + r.amount;
            }
            return sum;
          }, 0);
        
        setBudgetAlertData({
          show: true,
          totalBalance,
          recurringTotal
        });
      } else {
        setBudgetAlertData({ show: false, totalBalance: 0, recurringTotal: 0 });
      }
    } catch (error) {
      console.error("Error fetching data:", error);
      
      // Try to load from cache if offline
      if (!navigator.onLine) {
        console.log('[Offline] Loading from cache...');
        const [cachedCat, cachedTrans, cachedRecur, cachedAlerts, cachedStats, cachedAccounts] = await Promise.all([
          getCache('categories'),
          getCache('transactions'),
          getCache('recurring'),
          getCache('alerts'),
          getCache('stats'),
          getCache('accounts')
        ]);
        
        if (cachedCat) setCategories(cachedCat);
        if (cachedTrans) setTransactions(cachedTrans);
        if (cachedRecur) setRecurring(cachedRecur);
        if (cachedAlerts) setAlerts(cachedAlerts);
        if (cachedStats) setStats(cachedStats);
        if (cachedAccounts) setAccounts(cachedAccounts);
        
        toast.info("Données chargées depuis le cache", { duration: 2000 });
      } else {
        toast.error("Erreur lors du chargement des données");
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  // Send notifications for alerts based on configured reminder days
  useEffect(() => {
    const sendReminderNotifications = async () => {
      // Check if Notification API is available
      if (!('Notification' in window)) {
        console.log('[Notifications] API not available');
        return;
      }
      
      // Only send if notifications are enabled and we have alerts
      if (Notification.permission !== 'granted' || alerts.length === 0) return;
      
      // Check if we already sent notification today (use localStorage)
      const today = new Date().toDateString();
      const lastNotificationDate = localStorage.getItem('lastAlertNotificationDate');
      
      if (lastNotificationDate === today) return;
      
      try {
        // Get reminder settings
        const settingsRes = await axios.get(`${API}/settings`);
        const reminderDays = settingsRes.data?.reminders?.days_before || [10, 5, 3, 1];
        
        // Filter alerts that match our reminder days
        const alertsToNotify = alerts.filter(a => reminderDays.includes(a.days_until_due));
        
        // Group by days until due
        const groupedAlerts = {};
        alertsToNotify.forEach(a => {
          if (!groupedAlerts[a.days_until_due]) {
            groupedAlerts[a.days_until_due] = [];
          }
          groupedAlerts[a.days_until_due].push(a);
        });
        
        // Send notifications for each group
        for (const [days, alertGroup] of Object.entries(groupedAlerts)) {
          const total = alertGroup.reduce((sum, a) => sum + a.amount, 0);
          const daysNum = parseInt(days);
          
          let title, body;
          if (daysNum === 0) {
            title = "⚠️ Dépenses du jour";
            body = `${alertGroup.length} dépense(s) à payer aujourd'hui: ${formatCompact(total)}`;
          } else if (daysNum === 1) {
            title = "📅 Rappel - Demain";
            body = `${alertGroup.length} dépense(s) prévue(s) demain: ${formatCompact(total)}`;
          } else {
            title = `📅 Rappel - Dans ${daysNum} jours`;
            body = `${alertGroup.length} dépense(s) dans ${daysNum} jours: ${formatCompact(total)}`;
          }
          
          await sendAppNotification(title, body, '/transactions');
        }
        
        // Send budget alert notification if applicable
        if (budgetAlertData.show && budgetAlertData.totalBalance < budgetAlertData.recurringTotal) {
          await sendAppNotification(
            "🔴 Alerte budget fin de mois",
            `Votre solde (${formatCompact(budgetAlertData.totalBalance)}) est inférieur aux dépenses récurrentes (${formatCompact(budgetAlertData.recurringTotal)})`,
            '/portefeuille'
          );
        }
        
        localStorage.setItem('lastAlertNotificationDate', today);
      } catch (error) {
        console.error('[Notifications] Error sending reminders:', error);
      }
    };
    
    sendReminderNotifications();
  }, [alerts, budgetAlertData]);

  // Helper function to send notification via service worker
  const sendAppNotification = async (title, body, url = '/') => {
    try {
      // Wait for service worker to be ready
      if ('serviceWorker' in navigator) {
        const registration = await navigator.serviceWorker.getRegistration();
        
        if (registration?.active) {
          registration.active.postMessage({
            type: 'SHOW_NOTIFICATION',
            title,
            body,
            url,
            tag: `fiscus-alert-${Date.now()}`
          });
          console.log('[App] Notification sent via SW:', title);
          return;
        }
      }
      
      // Fallback to direct notification
      if ('Notification' in window && Notification.permission === 'granted') {
        new Notification(title, {
          body,
          icon: '/icon-192.png',
          badge: '/icon-192.png'
        });
        console.log('[App] Notification sent directly:', title);
      }
    } catch (error) {
      console.error('[App] Notification error:', error);
    }
  };

  // Control Emergent badge visibility - hide on mobile, show only on home on desktop
  useEffect(() => {
    const badge = document.getElementById('emergent-badge');
    if (badge) {
      // Check if mobile
      const isMobile = window.innerWidth < 1024;
      if (isMobile) {
        badge.style.display = 'none';
      } else {
        const isHomePage = location.pathname === '/' || location.pathname === '';
        badge.style.display = isHomePage ? 'inline-flex' : 'none';
      }
    }
    
    // Also handle resize
    const handleResize = () => {
      const badge = document.getElementById('emergent-badge');
      if (badge) {
        const isMobile = window.innerWidth < 1024;
        if (isMobile) {
          badge.style.display = 'none';
        } else {
          const isHomePage = location.pathname === '/' || location.pathname === '';
          badge.style.display = isHomePage ? 'inline-flex' : 'none';
        }
      }
    };
    
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [location.pathname]);

  const contextValue = {
    categories,
    setCategories,
    transactions,
    setTransactions,
    recurring,
    setRecurring,
    alerts,
    setAlerts,
    stats,
    setStats,
    loading,
    fetchData,
    selectedDate,
    setSelectedDate,
    accounts,
    setAccounts,
    API
  };

  return (
    <AppContext.Provider value={contextValue}>
      <div className="flex min-h-screen bg-background">
        <Sidebar 
          isOpen={isSidebarOpen} 
          setIsOpen={setIsSidebarOpen}
          alerts={alerts}
          userProfile={userProfile}
        />
        
        <div className="flex-1 flex flex-col min-w-0">
          <Header 
            setIsSidebarOpen={setIsSidebarOpen} 
            tomorrowAlerts={tomorrowAlerts}
            budgetAlert={budgetAlertData.show}
            userProfile={userProfile}
            isOnline={isOnline}
          />
          
          <main className="flex-1 p-4 lg:p-8 pb-20 lg:pb-8">
            <div className="max-w-7xl mx-auto">
              {/* Budget Alert Banner - only on home */}
              {location.pathname === '/' && (
                <BudgetAlertBanner 
                  totalBalance={budgetAlertData.totalBalance}
                  recurringTotal={budgetAlertData.recurringTotal}
                  show={budgetAlertData.show}
                />
              )}
              
              <Routes>
                <Route path="/" element={<Dashboard />} />
                <Route path="/report" element={<Report />} />
                <Route path="/transactions" element={<Transactions />} />
                <Route path="/portefeuille" element={<Portefeuille />} />
                <Route path="/projets" element={<Projets />} />
                <Route path="/afaire" element={<AFaire />} />
                <Route path="/mes-courses" element={<MesCourses />} />
                <Route path="/categories" element={<Categories />} />
                <Route path="/recurring" element={<Recurring />} />
                <Route path="/settings" element={<SettingsPage />} />
              </Routes>
            </div>
          </main>
          
          {/* Bottom Navigation for mobile */}
          <BottomNav tomorrowAlerts={tomorrowAlerts} />
        </div>
      </div>
      <PWAPrompt />
      <Toaster richColors position="top-right" />
    </AppContext.Provider>
  );
}

function App() {
  return (
    <BrowserRouter>
      <AppContent />
    </BrowserRouter>
  );
}

export default App;
