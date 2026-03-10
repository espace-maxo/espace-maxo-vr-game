import { useState, useEffect } from "react";
import { useApp } from "@/App";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { 
  Wallet,
  ArrowDownLeft, 
  ArrowUpRight,
  TrendingUp,
  Clock,
  CheckCircle2,
  Calendar
} from "lucide-react";
import { 
  AreaChart, 
  Area, 
  XAxis, 
  YAxis, 
  Tooltip, 
  ResponsiveContainer
} from "recharts";
import axios from "axios";
import { format, parseISO } from "date-fns";
import { fr } from "date-fns/locale";

// Format currency in FCFA
const formatCurrency = (amount, compact = false) => {
  if (amount === null || amount === undefined) return '0 FCFA';
  const absAmount = Math.abs(amount);
  
  if (compact && absAmount >= 1000000) {
    const millions = absAmount / 1000000;
    return `${millions.toFixed(1)}M FCFA`;
  }
  
  if (compact && absAmount >= 1000) {
    const thousands = absAmount / 1000;
    return `${Math.round(thousands)}k FCFA`;
  }
  
  const formatted = new Intl.NumberFormat('fr-FR', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0
  }).format(absAmount);
  return `${formatted} FCFA`;
};

// Big stat card
const BigStatCard = ({ title, value, subtitle, icon: Icon, variant = "default" }) => {
  const variants = {
    default: "text-foreground",
    positive: "text-primary",
    negative: "text-destructive",
    pending: "text-muted-foreground"
  };
  
  const iconBg = {
    default: "bg-muted",
    positive: "bg-primary/10",
    negative: "bg-destructive/10",
    pending: "bg-accent/20"
  };

  return (
    <Card className="bento-card" data-testid={`report-stat-${variant}`}>
      <CardContent className="p-3 sm:p-6">
        <div className="flex items-center gap-2 sm:gap-4">
          <div className={`p-2 sm:p-4 rounded-xl sm:rounded-2xl ${iconBg[variant]}`}>
            <Icon className={`w-5 h-5 sm:w-8 sm:h-8 ${variants[variant]}`} strokeWidth={1.5} />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[10px] sm:text-sm text-muted-foreground font-medium">{title}</p>
            <p className={`text-base sm:text-3xl font-heading font-bold mt-0.5 sm:mt-1 ${variants[variant]}`}>
              {formatCurrency(value)}
            </p>
            {subtitle && (
              <p className="text-[10px] sm:text-xs text-muted-foreground mt-0.5 sm:mt-1">{subtitle}</p>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
};

// Transaction item in report
const ReportTransaction = ({ transaction }) => {
  const isExpense = transaction.type === 'expense';
  
  return (
    <div className="flex items-center justify-between py-2 border-b border-border/50 last:border-0">
      <div className="flex items-center gap-2 min-w-0 flex-1">
        <CheckCircle2 className={`w-4 h-4 flex-shrink-0 ${isExpense ? 'text-destructive' : 'text-primary'}`} />
        <div className="min-w-0">
          <p className="text-sm font-medium truncate">{transaction.description}</p>
          <p className="text-xs text-muted-foreground">{transaction.category_name}</p>
        </div>
      </div>
      <p className={`text-sm font-semibold ml-2 ${isExpense ? 'text-destructive' : 'text-primary'}`}>
        {isExpense ? '-' : '+'}{formatCurrency(transaction.amount)}
      </p>
    </div>
  );
};

export default function Report() {
  const { API } = useApp();
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchReport = async () => {
      try {
        setLoading(true);
        const res = await axios.get(`${API}/report/daily`);
        setReport(res.data);
      } catch (error) {
        console.error("Error fetching report:", error);
      } finally {
        setLoading(false);
      }
    };
    
    fetchReport();
    // Refresh every 30 seconds
    const interval = setInterval(fetchReport, 30000);
    return () => clearInterval(interval);
  }, [API]);

  if (loading || !report) {
    return (
      <div className="space-y-6 animate-fade-in" data-testid="report-loading">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-32" />
        <div className="grid grid-cols-2 gap-4">
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
        </div>
        <Skeleton className="h-64" />
      </div>
    );
  }

  // Prepare chart data
  const chartData = report.daily_history.map(d => ({
    date: format(parseISO(d.date), "d MMM", { locale: fr }),
    solde: d.cumulative_balance
  }));

  return (
    <div className="space-y-6 animate-fade-in" data-testid="report-page">
      {/* Header */}
      <div>
        <div className="flex items-center gap-2">
          <h1 className="text-2xl lg:text-3xl font-heading font-bold text-foreground">
            Rapport Instantané
          </h1>
          <span className="px-2 py-1 bg-primary/10 text-primary text-xs font-medium rounded-full">
            EN DIRECT
          </span>
        </div>
        <p className="text-muted-foreground mt-1">
          Solde réel basé sur les transactions encaissées • {format(parseISO(report.today), "EEEE d MMMM yyyy", { locale: fr })}
        </p>
      </div>

      {/* Current Balance - Hero */}
      <Card className="bento-card bg-gradient-to-br from-primary/5 to-primary/10 border-primary/20" data-testid="current-balance-card">
        <CardContent className="p-6 sm:p-8">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 mb-2">
                <Wallet className="w-5 h-5 text-primary" />
                <p className="text-sm font-medium text-muted-foreground">SOLDE RÉEL ENCAISSÉ</p>
              </div>
              <p className={`text-4xl sm:text-5xl font-heading font-bold ${report.current_balance >= 0 ? 'text-primary' : 'text-destructive'}`}>
                {report.current_balance < 0 ? '-' : ''}{formatCurrency(report.current_balance)}
              </p>
              <p className="text-sm text-muted-foreground mt-2">
                Basé uniquement sur les transactions marquées comme reçues/payées
              </p>
            </div>
            <div className="flex flex-col gap-2 text-right">
              <div className="flex items-center justify-end gap-2">
                <CheckCircle2 className="w-4 h-4 text-primary" />
                <span className="text-sm">Total encaissé: <strong className="text-primary">{formatCurrency(report.total_income_paid)}</strong></span>
              </div>
              <div className="flex items-center justify-end gap-2">
                <CheckCircle2 className="w-4 h-4 text-destructive" />
                <span className="text-sm">Total payé: <strong className="text-destructive">{formatCurrency(report.total_expenses_paid)}</strong></span>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Today's Stats */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4">
        <BigStatCard
          title="Revenus aujourd'hui"
          value={report.today_income}
          subtitle="Encaissés"
          icon={ArrowDownLeft}
          variant="positive"
        />
        <BigStatCard
          title="Dépenses aujourd'hui"
          value={report.today_expenses}
          subtitle="Payées"
          icon={ArrowUpRight}
          variant="negative"
        />
      </div>

      {/* Pending */}
      {(report.pending_income > 0 || report.pending_expenses > 0) && (
        <Card className="bento-card border-dashed border-accent/50" data-testid="pending-card">
          <CardContent className="p-4">
            <div className="flex items-center gap-2 mb-3">
              <Clock className="w-4 h-4 text-accent" />
              <p className="text-sm font-medium">En attente (non encaissé)</p>
            </div>
            <div className="flex gap-4">
              {report.pending_income > 0 && (
                <div>
                  <p className="text-xs text-muted-foreground">Revenus attendus</p>
                  <p className="font-semibold text-muted-foreground">+{formatCurrency(report.pending_income)}</p>
                </div>
              )}
              {report.pending_expenses > 0 && (
                <div>
                  <p className="text-xs text-muted-foreground">Dépenses à payer</p>
                  <p className="font-semibold text-muted-foreground">-{formatCurrency(report.pending_expenses)}</p>
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Balance Evolution Chart */}
      {chartData.length > 1 && (
        <Card className="bento-card" data-testid="balance-chart">
          <CardHeader className="pb-2">
            <div className="flex items-center gap-2">
              <TrendingUp className="w-5 h-5 text-primary" />
              <CardTitle className="text-lg font-heading">Évolution du solde</CardTitle>
            </div>
          </CardHeader>
          <CardContent>
            <div className="h-48 sm:h-64">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData}>
                  <defs>
                    <linearGradient id="colorSolde" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="hsl(var(--primary))" stopOpacity={0.3}/>
                      <stop offset="95%" stopColor="hsl(var(--primary))" stopOpacity={0}/>
                    </linearGradient>
                  </defs>
                  <XAxis 
                    dataKey="date" 
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }}
                  />
                  <YAxis 
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }}
                    tickFormatter={(value) => formatCurrency(value, true)}
                    width={60}
                  />
                  <Tooltip 
                    formatter={(value) => [formatCurrency(value), "Solde"]}
                    contentStyle={{
                      backgroundColor: 'white',
                      border: '1px solid hsl(var(--border))',
                      borderRadius: '8px',
                      boxShadow: '0 4px 6px rgba(0,0,0,0.05)'
                    }}
                  />
                  <Area 
                    type="monotone" 
                    dataKey="solde" 
                    stroke="hsl(var(--primary))" 
                    strokeWidth={2}
                    fillOpacity={1} 
                    fill="url(#colorSolde)" 
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Today's Transactions */}
      <Card className="bento-card" data-testid="today-transactions">
        <CardHeader className="pb-2">
          <div className="flex items-center gap-2">
            <Calendar className="w-5 h-5 text-primary" />
            <CardTitle className="text-lg font-heading">Transactions du jour (encaissées)</CardTitle>
          </div>
        </CardHeader>
        <CardContent>
          {report.today_transactions.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-4">
              Aucune transaction encaissée aujourd'hui
            </p>
          ) : (
            <div className="space-y-1">
              {report.today_transactions.map((t) => (
                <ReportTransaction key={t.id} transaction={t} />
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
