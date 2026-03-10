import { useApp } from "@/App";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { 
  ArrowDownLeft, 
  ArrowUpRight, 
  Wallet,
  TrendingUp,
  TrendingDown,
  Bell,
  CheckCircle2
} from "lucide-react";
import { 
  BarChart, 
  Bar, 
  XAxis, 
  YAxis, 
  Tooltip, 
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell
} from "recharts";
import { Checkbox } from "@/components/ui/checkbox";
import axios from "axios";
import { toast } from "sonner";
import { format, parseISO, isToday, isYesterday } from "date-fns";
import { fr } from "date-fns/locale";

// Format currency in FCFA
const formatCurrency = (amount) => {
  return new Intl.NumberFormat('fr-FR', {
    style: 'currency',
    currency: 'XOF',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0
  }).format(amount);
};

// Format date in French
const formatDateFr = (dateStr) => {
  const date = parseISO(dateStr);
  if (isToday(date)) return "Aujourd'hui";
  if (isYesterday(date)) return "Hier";
  return format(date, "d MMM", { locale: fr });
};

// Stat Card component
const StatCard = ({ title, value, icon: Icon, trend, trendValue, variant = "default" }) => {
  const variants = {
    default: "text-foreground",
    income: "text-primary",
    expense: "text-destructive",
    balance: "text-foreground"
  };
  
  const iconBg = {
    default: "bg-muted",
    income: "bg-primary/10",
    expense: "bg-destructive/10",
    balance: "bg-accent/20"
  };

  return (
    <Card className="bento-card card-hover" data-testid={`stat-${variant}`}>
      <CardContent className="p-6">
        <div className="flex items-start justify-between">
          <div>
            <p className="text-sm text-muted-foreground font-medium">{title}</p>
            <p className={`text-2xl font-heading font-bold mt-2 ${variants[variant]}`}>
              {formatCurrency(value)}
            </p>
            {trend && (
              <div className="flex items-center gap-1 mt-2 text-sm">
                {trend === 'up' ? (
                  <TrendingUp className="w-4 h-4 text-primary" />
                ) : (
                  <TrendingDown className="w-4 h-4 text-destructive" />
                )}
                <span className={trend === 'up' ? 'text-primary' : 'text-destructive'}>
                  {trendValue}
                </span>
              </div>
            )}
          </div>
          <div className={`p-3 rounded-xl ${iconBg[variant]}`}>
            <Icon className={`w-6 h-6 ${variants[variant]}`} strokeWidth={1.5} />
          </div>
        </div>
      </CardContent>
    </Card>
  );
};

// Transaction item with checkbox
const TransactionItem = ({ transaction, onToggle }) => {
  const isExpense = transaction.type === 'expense';
  
  return (
    <div 
      className="flex items-center gap-4 py-3 border-b border-border/50 last:border-0 transaction-row group"
      data-testid={`transaction-item-${transaction.id}`}
    >
      <div className="checkbox-wrapper">
        <Checkbox
          checked={transaction.is_paid}
          onCheckedChange={() => onToggle(transaction.id)}
          data-testid={`checkbox-${transaction.id}`}
          className={`hero-checkbox ${isExpense ? 'hero-checkbox-expense' : ''}`}
        />
      </div>
      
      <div className="flex-1 min-w-0">
        <p className={`font-medium truncate ${transaction.is_paid ? 'line-through text-muted-foreground' : ''}`}>
          {transaction.description}
        </p>
        <div className="flex items-center gap-2 mt-0.5">
          <span 
            className="w-2 h-2 rounded-full" 
            style={{ backgroundColor: transaction.category_color }}
          />
          <span className="text-xs text-muted-foreground">{transaction.category_name}</span>
        </div>
      </div>
      
      <div className="text-right">
        <p className={`font-semibold stat-number ${isExpense ? 'text-destructive' : 'text-primary'}`}>
          {isExpense ? '-' : '+'}{formatCurrency(transaction.amount)}
        </p>
        <p className="text-xs text-muted-foreground mt-0.5">
          {formatDateFr(transaction.date)}
        </p>
      </div>
      
      {transaction.is_paid && (
        <CheckCircle2 className={`w-4 h-4 flex-shrink-0 ${isExpense ? 'text-destructive' : 'text-primary'}`} />
      )}
    </div>
  );
};

// Alert item
const AlertItem = ({ alert }) => {
  const isExpense = alert.type === 'expense';
  
  return (
    <div 
      className="flex items-center gap-3 p-3 bg-muted/50 rounded-lg"
      data-testid={`dashboard-alert-${alert.id}`}
    >
      <div className={`p-2 rounded-lg ${isExpense ? 'bg-destructive/10' : 'bg-primary/10'}`}>
        {isExpense ? (
          <ArrowUpRight className="w-4 h-4 text-destructive" />
        ) : (
          <ArrowDownLeft className="w-4 h-4 text-primary" />
        )}
      </div>
      <div className="flex-1 min-w-0">
        <p className="font-medium text-sm truncate">{alert.description}</p>
        <p className="text-xs text-muted-foreground">
          {alert.days_until_due === 0 ? "Aujourd'hui" : 
           alert.days_until_due === 1 ? "Demain" : 
           `Dans ${alert.days_until_due} jours`}
        </p>
      </div>
      <p className={`font-semibold text-sm ${isExpense ? 'text-destructive' : 'text-primary'}`}>
        {formatCurrency(alert.amount)}
      </p>
    </div>
  );
};

export default function Dashboard() {
  const { stats, alerts, loading, fetchData, API } = useApp();

  // Séparer les alertes par type
  const upcomingExpenses = alerts.filter(a => a.type === 'expense');
  const upcomingIncome = alerts.filter(a => a.type === 'income');

  // Calculer totaux à venir
  const totalUpcomingExpenses = upcomingExpenses.reduce((sum, a) => sum + a.amount, 0);
  const totalUpcomingIncome = upcomingIncome.reduce((sum, a) => sum + a.amount, 0);

  const handleTogglePaid = async (transactionId) => {
    try {
      await axios.patch(`${API}/transactions/${transactionId}/toggle-paid`);
      toast.success("Statut mis à jour");
      fetchData();
    } catch (error) {
      toast.error("Erreur lors de la mise à jour");
    }
  };

  if (loading || !stats) {
    return (
      <div className="space-y-6 animate-fade-in" data-testid="dashboard-loading">
        <div>
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-4 w-32 mt-2" />
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Skeleton className="h-32" />
          <Skeleton className="h-32" />
          <Skeleton className="h-32" />
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Skeleton className="h-80" />
          <Skeleton className="h-80" />
        </div>
      </div>
    );
  }

  const dailyChartData = stats.daily_summary.map(d => ({
    date: format(parseISO(d.date), "d MMM", { locale: fr }),
    Revenus: d.income,
    Dépenses: d.expenses
  }));

  return (
    <div className="space-y-6 animate-fade-in" data-testid="dashboard">
      {/* Header */}
      <div>
        <h1 className="text-2xl lg:text-3xl font-heading font-bold text-foreground">
          Tableau de bord
        </h1>
        <p className="text-muted-foreground mt-1">
          Vue d'ensemble de vos finances
        </p>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <StatCard
          title="Revenus totaux"
          value={stats.total_income}
          icon={ArrowDownLeft}
          variant="income"
        />
        <StatCard
          title="Dépenses totales"
          value={stats.total_expenses}
          icon={ArrowUpRight}
          variant="expense"
        />
        <StatCard
          title="Solde"
          value={stats.balance}
          icon={Wallet}
          variant="balance"
        />
      </div>

      {/* Upcoming Section - Dépenses et Revenus à venir */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Dépenses à venir */}
        <Card className="bento-card" data-testid="upcoming-expenses">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="p-2 bg-destructive/10 rounded-lg">
                  <ArrowUpRight className="w-5 h-5 text-destructive" />
                </div>
                <CardTitle className="text-lg font-heading">Dépenses à venir</CardTitle>
              </div>
              <span className="text-lg font-bold text-destructive">
                {formatCurrency(totalUpcomingExpenses)}
              </span>
            </div>
          </CardHeader>
          <CardContent className="max-h-48 overflow-y-auto">
            {upcomingExpenses.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-4">
                Aucune dépense prévue
              </p>
            ) : (
              <div className="space-y-2">
                {upcomingExpenses.map((alert, index) => (
                  <div 
                    key={alert.id}
                    className="flex items-center justify-between p-2 bg-destructive/5 rounded-lg"
                    data-testid={`upcoming-expense-${alert.id}`}
                  >
                    <div className="flex-1 min-w-0">
                      <p className="font-medium text-sm truncate">{alert.description}</p>
                      <p className="text-xs text-muted-foreground">
                        {alert.days_until_due === 0 ? "Aujourd'hui" : 
                         alert.days_until_due === 1 ? "Demain" : 
                         `Dans ${alert.days_until_due} jours`}
                        {alert.is_recurring && " • Récurrent"}
                      </p>
                    </div>
                    <p className="font-semibold text-sm text-destructive ml-2">
                      -{formatCurrency(alert.amount)}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Revenus à venir */}
        <Card className="bento-card" data-testid="upcoming-income">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="p-2 bg-primary/10 rounded-lg">
                  <ArrowDownLeft className="w-5 h-5 text-primary" />
                </div>
                <CardTitle className="text-lg font-heading">Revenus à venir</CardTitle>
              </div>
              <span className="text-lg font-bold text-primary">
                {formatCurrency(totalUpcomingIncome)}
              </span>
            </div>
          </CardHeader>
          <CardContent className="max-h-48 overflow-y-auto">
            {upcomingIncome.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-4">
                Aucun revenu prévu
              </p>
            ) : (
              <div className="space-y-2">
                {upcomingIncome.map((alert, index) => (
                  <div 
                    key={alert.id}
                    className="flex items-center justify-between p-2 bg-primary/5 rounded-lg"
                    data-testid={`upcoming-income-${alert.id}`}
                  >
                    <div className="flex-1 min-w-0">
                      <p className="font-medium text-sm truncate">{alert.description}</p>
                      <p className="text-xs text-muted-foreground">
                        {alert.days_until_due === 0 ? "Aujourd'hui" : 
                         alert.days_until_due === 1 ? "Demain" : 
                         `Dans ${alert.days_until_due} jours`}
                        {alert.is_recurring && " • Récurrent"}
                      </p>
                    </div>
                    <p className="font-semibold text-sm text-primary ml-2">
                      +{formatCurrency(alert.amount)}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Main Content Grid - Bento Style */}
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
        {/* Daily Chart - spans 2 columns */}
        <Card className="bento-card lg:col-span-2" data-testid="daily-chart">
          <CardHeader className="pb-2">
            <CardTitle className="text-lg font-heading">Évolution journalière</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={dailyChartData} barGap={4}>
                  <XAxis 
                    dataKey="date" 
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 12, fill: 'hsl(var(--muted-foreground))' }}
                  />
                  <YAxis 
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 12, fill: 'hsl(var(--muted-foreground))' }}
                    tickFormatter={(value) => `${value}€`}
                  />
                  <Tooltip 
                    formatter={(value) => formatCurrency(value)}
                    contentStyle={{
                      backgroundColor: 'white',
                      border: '1px solid hsl(var(--border))',
                      borderRadius: '8px',
                      boxShadow: '0 4px 6px rgba(0,0,0,0.05)'
                    }}
                  />
                  <Bar dataKey="Revenus" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="Dépenses" fill="hsl(var(--destructive))" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        {/* Recent Transactions - spans 2 columns */}
        <Card className="bento-card lg:col-span-2 lg:row-span-2" data-testid="recent-transactions">
          <CardHeader className="pb-2">
            <CardTitle className="text-lg font-heading">Transactions récentes</CardTitle>
          </CardHeader>
          <CardContent className="max-h-[400px] overflow-y-auto">
            {stats.recent_transactions.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">
                <Receipt className="w-12 h-12 mx-auto mb-3 opacity-30" />
                <p>Aucune transaction</p>
              </div>
            ) : (
              <div>
                {stats.recent_transactions.map((transaction, index) => (
                  <div 
                    key={transaction.id} 
                    style={{ animationDelay: `${index * 50}ms` }}
                    className="list-item"
                  >
                    <TransactionItem 
                      transaction={transaction}
                      onToggle={handleTogglePaid}
                    />
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Expenses by Category Pie Chart */}
        <Card className="bento-card lg:col-span-2" data-testid="expenses-chart">
          <CardHeader className="pb-2">
            <CardTitle className="text-lg font-heading">Dépenses par catégorie</CardTitle>
          </CardHeader>
          <CardContent>
            {stats.expenses_by_category.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">
                <p>Aucune dépense ce mois</p>
              </div>
            ) : (
              <div className="flex items-center gap-4">
                <div className="w-32 h-32">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={stats.expenses_by_category}
                        dataKey="amount"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={30}
                        outerRadius={50}
                        paddingAngle={2}
                      >
                        {stats.expenses_by_category.map((entry, index) => (
                          <Cell key={`cell-${index}`} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip formatter={(value) => formatCurrency(value)} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="flex-1 space-y-2">
                  {stats.expenses_by_category.slice(0, 4).map((cat, index) => (
                    <div key={index} className="flex items-center gap-2 text-sm">
                      <span 
                        className="w-3 h-3 rounded-full flex-shrink-0" 
                        style={{ backgroundColor: cat.color }}
                      />
                      <span className="truncate flex-1">{cat.name}</span>
                      <span className="font-medium">{formatCurrency(cat.amount)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Alerts */}
        {alerts.length > 0 && (
          <Card className="bento-card lg:col-span-2" data-testid="alerts-card">
            <CardHeader className="pb-2">
              <div className="flex items-center gap-2">
                <Bell className="w-5 h-5 text-accent" />
                <CardTitle className="text-lg font-heading">Échéances à venir</CardTitle>
                <span className="ml-auto bg-accent/20 text-accent-foreground text-xs font-medium px-2 py-0.5 rounded-full">
                  {alerts.length}
                </span>
              </div>
            </CardHeader>
            <CardContent className="space-y-2">
              {alerts.slice(0, 4).map((alert, index) => (
                <div 
                  key={alert.id}
                  style={{ animationDelay: `${index * 50}ms` }}
                  className="list-item"
                >
                  <AlertItem alert={alert} />
                </div>
              ))}
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}

// Add missing import
const Receipt = ({ className }) => (
  <svg className={className} xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1-2-1Z"/>
    <path d="M16 8h-6"/>
    <path d="M16 12h-6"/>
    <path d="M12 16H8"/>
  </svg>
);
