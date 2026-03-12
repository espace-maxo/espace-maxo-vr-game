import { useState, useEffect } from "react";
import { useApp } from "@/App";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { 
  Wallet,
  ArrowDownLeft, 
  ArrowUpRight,
  Clock,
  CheckCircle2,
  Calendar as CalendarIcon,
  Download,
  FileText
} from "lucide-react";
import axios from "axios";
import { format, parseISO, startOfMonth, endOfMonth } from "date-fns";
import { fr } from "date-fns/locale";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { toast } from "sonner";

// Format currency in FCFA
const formatCurrency = (amount) => {
  if (amount === null || amount === undefined) return '0 FCFA';
  const formatted = new Intl.NumberFormat('fr-FR', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0
  }).format(Math.abs(amount));
  return `${formatted} FCFA`;
};

// Generate PDF Report
const generatePDF = (report, startDate, endDate) => {
  const doc = new jsPDF();
  const startFormatted = format(parseISO(startDate), "d MMMM yyyy", { locale: fr });
  const endFormatted = format(parseISO(endDate), "d MMMM yyyy", { locale: fr });
  const now = format(new Date(), "d MMMM yyyy à HH:mm", { locale: fr });
  
  // Header
  doc.setFontSize(24);
  doc.setTextColor(34, 99, 235);
  doc.text("FISCUS", 20, 25);
  
  doc.setFontSize(14);
  doc.setTextColor(60, 60, 60);
  doc.text("Rapport Financier", 20, 35);
  
  doc.setFontSize(11);
  doc.setTextColor(100, 100, 100);
  doc.text(`Période: ${startFormatted} - ${endFormatted}`, 20, 45);
  doc.text(`Généré le: ${now}`, 20, 52);
  
  // Line separator
  doc.setDrawColor(200, 200, 200);
  doc.line(20, 58, 190, 58);
  
  // Solde Box
  doc.setFillColor(240, 249, 255);
  doc.roundedRect(20, 65, 170, 40, 3, 3, 'F');
  
  doc.setFontSize(11);
  doc.setTextColor(100, 100, 100);
  doc.text("SOLDE DE LA PÉRIODE (ENCAISSÉ)", 25, 78);
  
  doc.setFontSize(28);
  if (report.balance >= 0) {
    doc.setTextColor(34, 99, 235);
  } else {
    doc.setTextColor(220, 38, 38);
  }
  const balanceText = `${report.balance < 0 ? '-' : ''}${formatCurrency(report.balance)}`;
  doc.text(balanceText, 25, 97);
  
  // Summary boxes
  let yPos = 115;
  
  // Revenus encaissés
  doc.setFillColor(240, 253, 244);
  doc.roundedRect(20, yPos, 80, 28, 2, 2, 'F');
  doc.setFontSize(10);
  doc.setTextColor(100, 100, 100);
  doc.text("Revenus encaissés", 25, yPos + 12);
  doc.setFontSize(16);
  doc.setTextColor(34, 99, 235);
  doc.text(`+${formatCurrency(report.total_income)}`, 25, yPos + 23);
  
  // Dépenses payées
  doc.setFillColor(254, 242, 242);
  doc.roundedRect(110, yPos, 80, 28, 2, 2, 'F');
  doc.setFontSize(10);
  doc.setTextColor(100, 100, 100);
  doc.text("Dépenses payées", 115, yPos + 12);
  doc.setFontSize(16);
  doc.setTextColor(220, 38, 38);
  doc.text(`-${formatCurrency(report.total_expenses)}`, 115, yPos + 23);
  
  yPos += 40;
  
  // Pending
  if (report.pending_income > 0 || report.pending_expenses > 0) {
    doc.setFillColor(255, 251, 235);
    doc.roundedRect(20, yPos, 170, 20, 2, 2, 'F');
    doc.setFontSize(10);
    doc.setTextColor(146, 64, 14);
    let pendingText = "En attente: ";
    if (report.pending_income > 0) {
      pendingText += `Revenus +${formatCurrency(report.pending_income)}`;
    }
    if (report.pending_expenses > 0) {
      if (report.pending_income > 0) pendingText += " | ";
      pendingText += `Dépenses -${formatCurrency(report.pending_expenses)}`;
    }
    doc.text(pendingText, 25, yPos + 13);
    yPos += 30;
  }
  
  // Transactions table
  if (report.transactions && report.transactions.length > 0) {
    doc.setFontSize(14);
    doc.setTextColor(30, 30, 30);
    doc.text("Détail des transactions", 20, yPos);
    
    yPos += 5;
    
    const tableData = report.transactions.map(t => [
      t.date,
      t.description,
      t.category_name,
      t.type === 'expense' ? `-${formatCurrency(t.amount)}` : `+${formatCurrency(t.amount)}`
    ]);
    
    autoTable(doc, {
      startY: yPos,
      head: [['Date', 'Description', 'Catégorie', 'Montant']],
      body: tableData,
      theme: 'striped',
      headStyles: { 
        fillColor: [34, 99, 235],
        fontSize: 9
      },
      bodyStyles: {
        fontSize: 8
      },
      columnStyles: {
        0: { cellWidth: 25 },
        1: { cellWidth: 70 },
        2: { cellWidth: 45 },
        3: { cellWidth: 35, halign: 'right' }
      },
      margin: { left: 20, right: 20 }
    });
  } else {
    doc.setFontSize(11);
    doc.setTextColor(100, 100, 100);
    doc.text("Aucune transaction sur cette période", 20, yPos + 10);
  }
  
  // Footer
  const pageHeight = doc.internal.pageSize.height;
  doc.setFontSize(8);
  doc.setTextColor(150, 150, 150);
  doc.text("Rapport généré par Fiscus - Gestion de Finances Personnelles", 20, pageHeight - 10);
  
  // Save PDF
  const fileName = `Fiscus_Rapport_${startDate}_${endDate}.pdf`;
  doc.save(fileName);
  
  return fileName;
};

export default function Report() {
  const { API } = useApp();
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(false);
  const [downloading, setDownloading] = useState(false);
  
  // Date selection
  const [startDate, setStartDate] = useState(startOfMonth(new Date()));
  const [endDate, setEndDate] = useState(new Date());
  const [startOpen, setStartOpen] = useState(false);
  const [endOpen, setEndOpen] = useState(false);

  // Fetch report when dates change
  const fetchReport = async () => {
    try {
      setLoading(true);
      const start = format(startDate, "yyyy-MM-dd");
      const end = format(endDate, "yyyy-MM-dd");
      const res = await axios.get(`${API}/report/custom?start_date=${start}&end_date=${end}`);
      setReport(res.data);
    } catch (error) {
      console.error("Error fetching report:", error);
      toast.error("Erreur lors du chargement du rapport");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchReport();
  }, [startDate, endDate]);

  const handleDownloadPDF = () => {
    if (!report) return;
    
    setDownloading(true);
    try {
      const start = format(startDate, "yyyy-MM-dd");
      const end = format(endDate, "yyyy-MM-dd");
      const fileName = generatePDF(report, start, end);
      toast.success(`PDF téléchargé: ${fileName}`);
    } catch (error) {
      console.error("Error generating PDF:", error);
      toast.error("Erreur lors de la génération du PDF");
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="space-y-4 sm:space-y-6 animate-fade-in" data-testid="report-page">
      {/* Header */}
      <div>
        <h1 className="text-xl sm:text-2xl lg:text-3xl font-heading font-bold text-foreground">
          Rapport PDF
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Sélectionnez une période et téléchargez le rapport
        </p>
      </div>

      {/* Date Selection */}
      <Card className="bento-card">
        <CardContent className="p-4">
          <div className="flex flex-col sm:flex-row gap-3 sm:items-center">
            {/* Start Date */}
            <div className="flex-1">
              <label className="text-xs text-muted-foreground mb-1 block">Date début</label>
              <Popover open={startOpen} onOpenChange={setStartOpen}>
                <PopoverTrigger asChild>
                  <Button variant="outline" className="w-full justify-start text-left" data-testid="start-date-btn">
                    <CalendarIcon className="mr-2 h-4 w-4" />
                    {format(startDate, "d MMM yyyy", { locale: fr })}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                  <Calendar
                    mode="single"
                    selected={startDate}
                    onSelect={(date) => {
                      if (date) {
                        setStartDate(date);
                        setStartOpen(false);
                      }
                    }}
                    locale={fr}
                    initialFocus
                  />
                </PopoverContent>
              </Popover>
            </div>
            
            {/* End Date */}
            <div className="flex-1">
              <label className="text-xs text-muted-foreground mb-1 block">Date fin</label>
              <Popover open={endOpen} onOpenChange={setEndOpen}>
                <PopoverTrigger asChild>
                  <Button variant="outline" className="w-full justify-start text-left" data-testid="end-date-btn">
                    <CalendarIcon className="mr-2 h-4 w-4" />
                    {format(endDate, "d MMM yyyy", { locale: fr })}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                  <Calendar
                    mode="single"
                    selected={endDate}
                    onSelect={(date) => {
                      if (date) {
                        setEndDate(date);
                        setEndOpen(false);
                      }
                    }}
                    locale={fr}
                    initialFocus
                  />
                </PopoverContent>
              </Popover>
            </div>
            
            {/* Download Button */}
            <div className="sm:self-end">
              <Button 
                onClick={handleDownloadPDF}
                disabled={downloading || loading || !report}
                className="w-full sm:w-auto gap-2"
                data-testid="download-pdf-btn"
              >
                <Download className="w-4 h-4" />
                {downloading ? "Génération..." : "Télécharger PDF"}
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Loading */}
      {loading && (
        <div className="space-y-4">
          <Skeleton className="h-32" />
          <div className="grid grid-cols-2 gap-4">
            <Skeleton className="h-24" />
            <Skeleton className="h-24" />
          </div>
        </div>
      )}

      {/* Report Preview */}
      {!loading && report && (
        <>
          {/* Balance Card */}
          <Card className="bento-card bg-gradient-to-br from-primary/5 to-primary/10 border-primary/20">
            <CardContent className="p-4 sm:p-6">
              <div className="flex items-center gap-2 mb-2">
                <Wallet className="w-5 h-5 text-primary" />
                <p className="text-xs sm:text-sm font-medium text-muted-foreground">
                  SOLDE DE LA PÉRIODE (ENCAISSÉ)
                </p>
              </div>
              <p className={`text-3xl sm:text-4xl font-heading font-bold ${report.balance >= 0 ? 'text-primary' : 'text-destructive'}`}>
                {report.balance < 0 ? '-' : ''}{formatCurrency(report.balance)}
              </p>
            </CardContent>
          </Card>

          {/* Income / Expenses */}
          <div className="grid grid-cols-2 gap-3">
            <Card className="bento-card">
              <CardContent className="p-3 sm:p-4">
                <div className="flex items-center gap-2 mb-2">
                  <div className="p-2 bg-primary/10 rounded-lg">
                    <ArrowDownLeft className="w-4 h-4 sm:w-5 sm:h-5 text-primary" />
                  </div>
                  <span className="text-xs sm:text-sm text-muted-foreground">Revenus</span>
                </div>
                <p className="text-lg sm:text-2xl font-heading font-bold text-primary">
                  +{formatCurrency(report.total_income)}
                </p>
              </CardContent>
            </Card>
            
            <Card className="bento-card">
              <CardContent className="p-3 sm:p-4">
                <div className="flex items-center gap-2 mb-2">
                  <div className="p-2 bg-destructive/10 rounded-lg">
                    <ArrowUpRight className="w-4 h-4 sm:w-5 sm:h-5 text-destructive" />
                  </div>
                  <span className="text-xs sm:text-sm text-muted-foreground">Dépenses</span>
                </div>
                <p className="text-lg sm:text-2xl font-heading font-bold text-destructive">
                  -{formatCurrency(report.total_expenses)}
                </p>
              </CardContent>
            </Card>
          </div>

          {/* Pending */}
          {(report.pending_income > 0 || report.pending_expenses > 0) && (
            <Card className="bento-card border-dashed border-accent/50">
              <CardContent className="p-3 sm:p-4">
                <div className="flex items-center gap-2 mb-2">
                  <Clock className="w-4 h-4 text-accent" />
                  <span className="text-sm font-medium">En attente (non encaissé)</span>
                </div>
                <div className="flex gap-4 flex-wrap text-sm">
                  {report.pending_income > 0 && (
                    <span className="text-muted-foreground">
                      Revenus: <strong>+{formatCurrency(report.pending_income)}</strong>
                    </span>
                  )}
                  {report.pending_expenses > 0 && (
                    <span className="text-muted-foreground">
                      Dépenses: <strong>-{formatCurrency(report.pending_expenses)}</strong>
                    </span>
                  )}
                </div>
              </CardContent>
            </Card>
          )}

          {/* Transactions List */}
          <Card className="bento-card">
            <CardHeader className="pb-2">
              <CardTitle className="text-base sm:text-lg font-heading flex items-center gap-2">
                <FileText className="w-5 h-5 text-primary" />
                Transactions ({report.transactions?.length || 0})
              </CardTitle>
            </CardHeader>
            <CardContent>
              {(!report.transactions || report.transactions.length === 0) ? (
                <p className="text-sm text-muted-foreground text-center py-4">
                  Aucune transaction encaissée sur cette période
                </p>
              ) : (
                <div className="space-y-2 max-h-64 overflow-y-auto">
                  {report.transactions.map((t, index) => (
                    <div key={index} className="flex items-center justify-between py-2 border-b border-border/50 last:border-0">
                      <div className="flex items-center gap-2 min-w-0 flex-1">
                        <CheckCircle2 className={`w-4 h-4 flex-shrink-0 ${t.type === 'expense' ? 'text-destructive' : 'text-primary'}`} />
                        <div className="min-w-0">
                          <p className="text-sm font-medium truncate">{t.description}</p>
                          <p className="text-xs text-muted-foreground">{t.date} • {t.category_name}</p>
                        </div>
                      </div>
                      <p className={`text-sm font-semibold ml-2 ${t.type === 'expense' ? 'text-destructive' : 'text-primary'}`}>
                        {t.type === 'expense' ? '-' : '+'}{formatCurrency(t.amount)}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
