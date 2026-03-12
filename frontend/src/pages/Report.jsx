import { useState, useEffect } from "react";
import { useApp } from "@/App";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { 
  Wallet,
  ArrowDownLeft, 
  ArrowUpRight,
  TrendingUp,
  Clock,
  CheckCircle2,
  Calendar,
  Download,
  FileText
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
import jsPDF from "jspdf";
import "jspdf-autotable";
import { toast } from "sonner";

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

// Generate PDF Report
const generatePDF = (report) => {
  const doc = new jsPDF();
  const today = format(parseISO(report.today), "EEEE d MMMM yyyy", { locale: fr });
  const now = format(new Date(), "HH:mm", { locale: fr });
  
  // Header
  doc.setFontSize(24);
  doc.setTextColor(34, 99, 235); // Primary blue
  doc.text("FISCUS", 20, 25);
  
  doc.setFontSize(12);
  doc.setTextColor(100, 100, 100);
  doc.text("Rapport Financier Instantané", 20, 33);
  
  doc.setFontSize(10);
  doc.text(`Généré le ${today} à ${now}`, 20, 40);
  
  // Line separator
  doc.setDrawColor(200, 200, 200);
  doc.line(20, 45, 190, 45);
  
  // Solde réel encaissé - Big Box
  doc.setFillColor(240, 249, 255);
  doc.roundedRect(20, 50, 170, 35, 3, 3, 'F');
  
  doc.setFontSize(11);
  doc.setTextColor(100, 100, 100);
  doc.text("SOLDE RÉEL ENCAISSÉ", 25, 60);
  
  doc.setFontSize(28);
  if (report.current_balance >= 0) {
    doc.setTextColor(34, 99, 235); // Blue
  } else {
    doc.setTextColor(220, 38, 38); // Red
  }
  const balanceText = `${report.current_balance < 0 ? '-' : ''}${formatCurrency(report.current_balance)}`;
  doc.text(balanceText, 25, 77);
  
  // Summary boxes
  let yPos = 95;
  
  // Total encaissé
  doc.setFillColor(240, 253, 244);
  doc.roundedRect(20, yPos, 80, 25, 2, 2, 'F');
  doc.setFontSize(9);
  doc.setTextColor(100, 100, 100);
  doc.text("Total Revenus Encaissés", 25, yPos + 10);
  doc.setFontSize(14);
  doc.setTextColor(34, 99, 235);
  doc.text(formatCurrency(report.total_income_paid), 25, yPos + 20);
  
  // Total payé
  doc.setFillColor(254, 242, 242);
  doc.roundedRect(110, yPos, 80, 25, 2, 2, 'F');
  doc.setFontSize(9);
  doc.setTextColor(100, 100, 100);
  doc.text("Total Dépenses Payées", 115, yPos + 10);
  doc.setFontSize(14);
  doc.setTextColor(220, 38, 38);
  doc.text(formatCurrency(report.total_expenses_paid), 115, yPos + 20);
  
  yPos += 35;
  
  // Today's summary
  doc.setFontSize(14);
  doc.setTextColor(30, 30, 30);
  doc.text("Mouvements du jour", 20, yPos);
  
  yPos += 10;
  
  // Today income/expense boxes
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(20, yPos, 80, 20, 2, 2, 'F');
  doc.setFontSize(9);
  doc.setTextColor(100, 100, 100);
  doc.text("Revenus aujourd'hui", 25, yPos + 8);
  doc.setFontSize(12);
  doc.setTextColor(34, 99, 235);
  doc.text(formatCurrency(report.today_income), 25, yPos + 16);
  
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(110, yPos, 80, 20, 2, 2, 'F');
  doc.setFontSize(9);
  doc.setTextColor(100, 100, 100);
  doc.text("Dépenses aujourd'hui", 115, yPos + 8);
  doc.setFontSize(12);
  doc.setTextColor(220, 38, 38);
  doc.text(formatCurrency(report.today_expenses), 115, yPos + 16);
  
  yPos += 30;
  
  // Pending
  if (report.pending_income > 0 || report.pending_expenses > 0) {
    doc.setFontSize(14);
    doc.setTextColor(30, 30, 30);
    doc.text("En attente (non encaissé)", 20, yPos);
    
    yPos += 10;
    
    doc.setFillColor(255, 251, 235);
    doc.roundedRect(20, yPos, 170, 15, 2, 2, 'F');
    doc.setFontSize(10);
    doc.setTextColor(146, 64, 14);
    let pendingText = "";
    if (report.pending_income > 0) {
      pendingText += `Revenus attendus: +${formatCurrency(report.pending_income)}`;
    }
    if (report.pending_expenses > 0) {
      if (pendingText) pendingText += "  |  ";
      pendingText += `Dépenses à payer: -${formatCurrency(report.pending_expenses)}`;
    }
    doc.text(pendingText, 25, yPos + 10);
    
    yPos += 25;
  }
  
  // Transactions table
  if (report.today_transactions && report.today_transactions.length > 0) {
    doc.setFontSize(14);
    doc.setTextColor(30, 30, 30);
    doc.text("Transactions du jour (encaissées)", 20, yPos);
    
    yPos += 5;
    
    const tableData = report.today_transactions.map(t => [
      t.description,
      t.category_name,
      t.type === 'expense' ? `-${formatCurrency(t.amount)}` : `+${formatCurrency(t.amount)}`
    ]);
    
    doc.autoTable({
      startY: yPos,
      head: [['Description', 'Catégorie', 'Montant']],
      body: tableData,
      theme: 'striped',
      headStyles: { 
        fillColor: [34, 99, 235],
        fontSize: 10
      },
      bodyStyles: {
        fontSize: 9
      },
      columnStyles: {
        0: { cellWidth: 80 },
        1: { cellWidth: 50 },
        2: { cellWidth: 40, halign: 'right' }
      },
      margin: { left: 20, right: 20 }
    });
  }
  
  // Footer
  const pageHeight = doc.internal.pageSize.height;
  doc.setFontSize(8);
  doc.setTextColor(150, 150, 150);
  doc.text("Rapport généré par Fiscus - Gestion de Finances Personnelles", 20, pageHeight - 10);
  doc.text(`Page 1`, 180, pageHeight - 10);
  
  // Save PDF
  const fileName = `Fiscus_Rapport_${format(new Date(), "yyyy-MM-dd_HHmm")}.pdf`;
  doc.save(fileName);
  
  return fileName;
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
  const [downloading, setDownloading] = useState(false);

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
    const interval = setInterval(fetchReport, 30000);
    return () => clearInterval(interval);
  }, [API]);

  const handleDownloadPDF = () => {
    if (!report) return;
    
    setDownloading(true);
    try {
      const fileName = generatePDF(report);
      toast.success(`Rapport téléchargé: ${fileName}`);
    } catch (error) {
      console.error("Error generating PDF:", error);
      toast.error("Erreur lors de la génération du PDF");
    } finally {
      setDownloading(false);
    }
  };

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
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl lg:text-3xl font-heading font-bold text-foreground">
              Rapport Instantané
            </h1>
            <span className="px-2 py-1 bg-primary/10 text-primary text-xs font-medium rounded-full">
              EN DIRECT
            </span>
          </div>
          <p className="text-muted-foreground mt-1 text-sm">
            {format(parseISO(report.today), "EEEE d MMMM yyyy", { locale: fr })}
          </p>
        </div>
        
        <Button 
          onClick={handleDownloadPDF}
          disabled={downloading}
          className="gap-2"
          data-testid="download-pdf-btn"
        >
          <Download className="w-4 h-4" />
          {downloading ? "Génération..." : "Télécharger PDF"}
        </Button>
      </div>

      {/* Current Balance - Hero */}
      <Card className="bento-card bg-gradient-to-br from-primary/5 to-primary/10 border-primary/20" data-testid="current-balance-card">
        <CardContent className="p-4 sm:p-8">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 mb-2">
                <Wallet className="w-5 h-5 text-primary" />
                <p className="text-xs sm:text-sm font-medium text-muted-foreground">SOLDE RÉEL ENCAISSÉ</p>
              </div>
              <p className={`text-3xl sm:text-5xl font-heading font-bold ${report.current_balance >= 0 ? 'text-primary' : 'text-destructive'}`}>
                {report.current_balance < 0 ? '-' : ''}{formatCurrency(report.current_balance)}
              </p>
              <p className="text-xs sm:text-sm text-muted-foreground mt-2">
                Transactions marquées comme reçues/payées uniquement
              </p>
            </div>
            <div className="flex flex-col gap-1 sm:gap-2 text-left sm:text-right">
              <div className="flex items-center sm:justify-end gap-2">
                <CheckCircle2 className="w-3 h-3 sm:w-4 sm:h-4 text-primary" />
                <span className="text-xs sm:text-sm">Encaissé: <strong className="text-primary">{formatCurrency(report.total_income_paid)}</strong></span>
              </div>
              <div className="flex items-center sm:justify-end gap-2">
                <CheckCircle2 className="w-3 h-3 sm:w-4 sm:h-4 text-destructive" />
                <span className="text-xs sm:text-sm">Payé: <strong className="text-destructive">{formatCurrency(report.total_expenses_paid)}</strong></span>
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
            <div className="flex gap-4 flex-wrap">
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
                    width={70}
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
            <CardTitle className="text-lg font-heading">Transactions du jour</CardTitle>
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
