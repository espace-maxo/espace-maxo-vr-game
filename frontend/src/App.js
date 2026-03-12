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
  FolderKanban
} from "lucide-react";

// Pages
import Dashboard from "@/pages/Dashboard";
import Transactions from "@/pages/Transactions";
import Categories from "@/pages/Categories";
import Recurring from "@/pages/Recurring";
import SettingsPage from "@/pages/Settings";
import Report from "@/pages/Report";
import Portefeuille from "@/pages/Portefeuille";
import Projets from "@/pages/Projets";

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
      })
      .catch((error) => {
        console.log('SW registration failed:', error);
      });
  });
}

// Context for app data
export const AppContext = createContext();

export const useApp = () => useContext(AppContext);

// Navigation items
const navItems = [
  { path: "/", label: "Tableau de bord", icon: LayoutDashboard },
  { path: "/report", label: "Rapport PDF", icon: FileText },
  { path: "/transactions", label: "Transactions", icon: Receipt },
  { path: "/portefeuille", label: "Mon Portefeuille", icon: Wallet },
  { path: "/projets", label: "Projets", icon: FolderKanban },
  { path: "/categories", label: "Catégories", icon: Tags },
  { path: "/recurring", label: "Récurrence", icon: Repeat },
  { path: "/settings", label: "Paramètres", icon: Settings },
];

// Sidebar component
const Sidebar = ({ isOpen, setIsOpen, alerts }) => {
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
      
      {/* Sidebar */}
      <aside className={`
        fixed top-0 left-0 h-full w-64 bg-white border-r border-border z-50
        transform transition-transform duration-300 ease-in-out
        ${isOpen ? 'translate-x-0' : '-translate-x-full'}
        lg:translate-x-0 lg:static
      `}>
        <div className="flex flex-col h-full">
          {/* Logo */}
          <div className="p-6 border-b border-border">
            <h1 className="font-heading text-2xl font-bold text-primary tracking-tight">
              Fiscus
            </h1>
            <p className="text-sm text-muted-foreground mt-1">
              Gestion de finances
            </p>
          </div>
          
          {/* Navigation */}
          <nav className="flex-1 p-4 space-y-1">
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

// Header component
const Header = ({ setIsSidebarOpen }) => {
  return (
    <header className="sticky top-0 z-30 bg-white/80 backdrop-blur-xl border-b border-border lg:hidden">
      <div className="flex items-center justify-between px-4 h-16">
        <button
          onClick={() => setIsSidebarOpen(true)}
          data-testid="mobile-menu-btn"
          className="p-2 -ml-2 hover:bg-muted rounded-lg transition-colors"
        >
          <Menu className="w-6 h-6" />
        </button>
        <h1 className="font-heading text-xl font-bold text-primary">Fiscus</h1>
        <div className="w-10" /> {/* Spacer for centering */}
      </div>
    </header>
  );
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
  
  const location = useLocation(); // Track location changes

  // Fetch all data
  const fetchData = async () => {
    try {
      setLoading(true);
      
      // Seed categories first if needed
      await axios.post(`${API}/seed-categories`);
      
      const [catRes, transRes, recurRes, alertRes, statsRes] = await Promise.all([
        axios.get(`${API}/categories`),
        axios.get(`${API}/transactions`),
        axios.get(`${API}/recurring`),
        axios.get(`${API}/alerts`),
        axios.get(`${API}/dashboard/stats`)
      ]);
      
      setCategories(catRes.data);
      setTransactions(transRes.data);
      setRecurring(recurRes.data);
      setAlerts(alertRes.data);
      setStats(statsRes.data);
    } catch (error) {
      console.error("Error fetching data:", error);
      toast.error("Erreur lors du chargement des données");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  // Control Emergent badge visibility - show only on home page
  useEffect(() => {
    const badge = document.getElementById('emergent-badge');
    if (badge) {
      const isHomePage = location.pathname === '/' || location.pathname === '';
      badge.style.display = isHomePage ? 'inline-flex' : 'none';
    }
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
    API
  };

  return (
    <AppContext.Provider value={contextValue}>
      <div className="flex min-h-screen bg-background">
        <Sidebar 
          isOpen={isSidebarOpen} 
          setIsOpen={setIsSidebarOpen}
          alerts={alerts}
        />
        
        <div className="flex-1 flex flex-col min-w-0">
          <Header setIsSidebarOpen={setIsSidebarOpen} />
          
          <main className="flex-1 p-4 lg:p-8">
            <div className="max-w-7xl mx-auto">
              <Routes>
                <Route path="/" element={<Dashboard />} />
                <Route path="/report" element={<Report />} />
                <Route path="/transactions" element={<Transactions />} />
                <Route path="/portefeuille" element={<Portefeuille />} />
                <Route path="/projets" element={<Projets />} />
                <Route path="/categories" element={<Categories />} />
                <Route path="/recurring" element={<Recurring />} />
                <Route path="/settings" element={<SettingsPage />} />
              </Routes>
            </div>
          </main>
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
