import { useState, useEffect, useMemo } from "react";
import { useApp } from "@/App";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogClose } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { toast } from "sonner";
import axios from "axios";
import { format, parseISO } from "date-fns";
import { fr } from "date-fns/locale";
import {
  Plus,
  Wallet,
  Smartphone,
  Landmark,
  HandCoins,
  CalendarDays,
  Pencil,
  Trash2,
  ArrowDownLeft,
  ArrowUpRight,
  RefreshCw,
  History,
  User,
  Phone,
  CreditCard,
  CheckCircle,
  Clock,
  AlertCircle,
  Banknote,
  ArrowRightLeft,
  Settings2
} from "lucide-react";

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
const API = `${BACKEND_URL}/api`;

// Format currency in CAD
const formatCurrency = (amount, compact = false) => {
  if (amount === null || amount === undefined) return '0,00 $';
  const absAmount = Math.abs(amount);
  
  if (compact && absAmount >= 1000000) {
    return `${(absAmount / 1000000).toFixed(1)}M $`;
  }
  if (compact && absAmount >= 1000) {
    return `${(absAmount / 1000).toFixed(1)}k $`;
  }
  
  const formatted = new Intl.NumberFormat('fr-CA', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(absAmount);
  return `${formatted} $`;
};

// Format date in French
const formatDateFr = (dateStr) => {
  if (!dateStr) return '-';
  const date = parseISO(dateStr);
  return format(date, "d MMM yyyy", { locale: fr });
};

// =============== COMPTES (Banque & Carte de crédit) ===============

const AccountForm = ({ account, accountType, onSave, onClose }) => {
  const [formData, setFormData] = useState({
    name: account?.name || "",
    account_type: account?.account_type || accountType,
    account_number: account?.account_number || "",
    initial_balance: account?.initial_balance || 0
  });
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.name) {
      toast.error("Veuillez entrer un nom pour le compte");
      return;
    }
    setLoading(true);
    try {
      await onSave({
        ...formData,
        initial_balance: parseFloat(formData.initial_balance) || 0
      });
      onClose();
    } catch (error) {
      toast.error("Erreur lors de l'enregistrement");
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="space-y-2">
        <Label>Nom du compte *</Label>
        <Input
          data-testid="account-name"
          value={formData.name}
          onChange={(e) => setFormData({ ...formData, name: e.target.value })}
          placeholder={accountType === 'credit' ? "Ex: Visa TD" : accountType === 'banque' ? "Ex: Compte chèques TD" : "Ex: Comptant"}
        />
      </div>

      <div className="space-y-2">
        <Label>Numéro {accountType === 'credit' ? 'de carte' : 'de compte'}</Label>
        <Input
          data-testid="account-number"
          value={formData.account_number}
          onChange={(e) => setFormData({ ...formData, account_number: e.target.value })}
          placeholder={accountType === 'credit' ? "Ex: **** **** **** 1234" : "Ex: 12345-67890"}
        />
      </div>

      <div className="space-y-2">
        <Label>Solde initial ($)</Label>
        <Input
          data-testid="account-initial-balance"
          type="number"
          value={formData.initial_balance}
          onChange={(e) => setFormData({ ...formData, initial_balance: e.target.value })}
          placeholder="0"
        />
      </div>

      <div className="flex gap-2 pt-4">
        <DialogClose asChild>
          <Button type="button" variant="outline" className="flex-1">Annuler</Button>
        </DialogClose>
        <Button type="submit" data-testid="save-account-btn" className="flex-1" disabled={loading}>
          {loading ? "Enregistrement..." : account ? "Modifier" : "Créer"}
        </Button>
      </div>
    </form>
  );
};

const AccountCard = ({ account, onEdit, onDelete, linkedTransactions, transfers = [] }) => {
  const isCredit = account.account_type === 'credit';
  const isComptant = account.account_type === 'comptant';
  const Icon = isComptant ? Banknote : (isCredit ? CreditCard : Landmark);
  const iconBgColor = isComptant ? 'bg-green-100 dark:bg-green-900/30' : (isCredit ? 'bg-orange-100 dark:bg-orange-900/30' : 'bg-blue-100 dark:bg-blue-900/30');
  const iconTextColor = isComptant ? 'text-green-600' : (isCredit ? 'text-orange-600' : 'text-blue-600');
  
  // Calculate current balance from initial + linked transactions + transfers
  const linkedIncome = linkedTransactions
    .filter(t => t.type === 'income' && t.is_paid)
    .reduce((sum, t) => sum + t.amount, 0);
  const linkedExpenses = linkedTransactions
    .filter(t => t.type === 'expense' && t.is_paid)
    .reduce((sum, t) => sum + t.amount, 0);
  
  // Calculate transfers impact
  const transfersIn = transfers.filter(t => t.to_account_id === account.id).reduce((sum, t) => sum + t.amount, 0);
  const transfersOut = transfers.filter(t => t.from_account_id === account.id).reduce((sum, t) => sum + t.amount, 0);
  const transferBalance = transfersIn - transfersOut;
  
  const currentBalance = account.initial_balance + linkedIncome - linkedExpenses + transferBalance;

  return (
    <Card className="bento-card card-hover" data-testid={`account-card-${account.id}`}>
      <CardContent className="p-4">
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-3">
            <div className={`p-2 rounded-xl ${iconBgColor}`}>
              <Icon className={`w-5 h-5 ${iconTextColor}`} />
            </div>
            <div>
              <h3 className="font-semibold">{account.name}</h3>
              {account.account_number && (
                <p className="text-xs text-muted-foreground">{account.account_number}</p>
              )}
            </div>
          </div>
          <div className="flex gap-1">
            <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => onEdit(account)}>
              <Pencil className="w-4 h-4" />
            </Button>
            {!isEspeces && (
              <Button size="icon" variant="ghost" className="h-8 w-8 text-destructive" onClick={() => onDelete(account.id)}>
                <Trash2 className="w-4 h-4" />
              </Button>
            )}
          </div>
        </div>
        
        <div className="mt-4 space-y-2">
          <div className="flex justify-between text-sm">
            <span className="text-muted-foreground">Solde initial</span>
            <span>{formatCurrency(account.initial_balance)}</span>
          </div>
          <div className="flex justify-between text-sm">
            <span className="text-muted-foreground">Revenus liés</span>
            <span className="text-primary">+{formatCurrency(linkedIncome)}</span>
          </div>
          <div className="flex justify-between text-sm">
            <span className="text-muted-foreground">Dépenses liées</span>
            <span className="text-destructive">-{formatCurrency(linkedExpenses)}</span>
          </div>
          {transferBalance !== 0 && (
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Transferts</span>
              <span className={transferBalance >= 0 ? 'text-blue-600' : 'text-orange-600'}>
                {transferBalance >= 0 ? '+' : ''}{formatCurrency(transferBalance)}
              </span>
            </div>
          )}
          <div className="border-t pt-2 mt-2">
            <div className="flex justify-between font-semibold">
              <span>Solde actuel</span>
              <span className={currentBalance >= 0 ? 'text-primary' : 'text-destructive'}>
                {formatCurrency(currentBalance)}
              </span>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
};

// =============== TRANSFERT ENTRE COMPTES ===============

const TransferForm = ({ accounts, onSave, onClose }) => {
  const [formData, setFormData] = useState({
    from_account_id: "",
    to_account_id: "",
    amount: "",
    date: format(new Date(), "yyyy-MM-dd"),
    description: ""
  });
  const [dateOpen, setDateOpen] = useState(false);
  const [loading, setLoading] = useState(false);

  // Get account icon
  const getAccountIcon = (accountType) => {
    if (accountType === 'comptant') return Banknote;
    if (accountType === 'credit') return CreditCard;
    return Landmark;
  };

  const getAccountColor = (accountType) => {
    if (accountType === 'comptant') return 'text-green-600';
    if (accountType === 'credit') return 'text-orange-500';
    return 'text-blue-500';
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.from_account_id || !formData.to_account_id || !formData.amount) {
      toast.error("Veuillez remplir tous les champs obligatoires");
      return;
    }
    if (formData.from_account_id === formData.to_account_id) {
      toast.error("Les comptes source et destination doivent être différents");
      return;
    }
    setLoading(true);
    try {
      await onSave({
        ...formData,
        amount: parseFloat(formData.amount)
      });
      onClose();
    } catch (error) {
      toast.error("Erreur lors du transfert");
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {/* From Account */}
      <div className="space-y-2">
        <Label>De (source) *</Label>
        <Select value={formData.from_account_id} onValueChange={(val) => setFormData({ ...formData, from_account_id: val })}>
          <SelectTrigger data-testid="transfer-from">
            <SelectValue placeholder="Sélectionner le compte source" />
          </SelectTrigger>
          <SelectContent>
            {accounts.map(acc => {
              const Icon = getAccountIcon(acc.account_type);
              return (
                <SelectItem key={acc.id} value={acc.id}>
                  <div className="flex items-center gap-2">
                    <Icon className={`w-4 h-4 ${getAccountColor(acc.account_type)}`} />
                    {acc.name}
                  </div>
                </SelectItem>
              );
            })}
          </SelectContent>
        </Select>
      </div>

      {/* To Account */}
      <div className="space-y-2">
        <Label>Vers (destination) *</Label>
        <Select value={formData.to_account_id} onValueChange={(val) => setFormData({ ...formData, to_account_id: val })}>
          <SelectTrigger data-testid="transfer-to">
            <SelectValue placeholder="Sélectionner le compte destination" />
          </SelectTrigger>
          <SelectContent>
            {accounts.filter(a => a.id !== formData.from_account_id).map(acc => {
              const Icon = getAccountIcon(acc.account_type);
              return (
                <SelectItem key={acc.id} value={acc.id}>
                  <div className="flex items-center gap-2">
                    <Icon className={`w-4 h-4 ${getAccountColor(acc.account_type)}`} />
                    {acc.name}
                  </div>
                </SelectItem>
              );
            })}
          </SelectContent>
        </Select>
      </div>

      {/* Amount */}
      <div className="space-y-2">
        <Label>Montant ($) *</Label>
        <Input
          data-testid="transfer-amount"
          type="number"
          value={formData.amount}
          onChange={(e) => setFormData({ ...formData, amount: e.target.value })}
          placeholder="0"
        />
      </div>

      {/* Date */}
      <div className="space-y-2">
        <Label>Date</Label>
        <Popover open={dateOpen} onOpenChange={setDateOpen}>
          <PopoverTrigger asChild>
            <Button variant="outline" className="w-full justify-start text-left font-normal">
              <CalendarDays className="mr-2 h-4 w-4" />
              {formatDateFr(formData.date)}
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-auto p-0" align="start">
            <Calendar
              mode="single"
              selected={parseISO(formData.date)}
              onSelect={(date) => {
                if (date) {
                  setFormData({ ...formData, date: format(date, "yyyy-MM-dd") });
                  setDateOpen(false);
                }
              }}
              locale={fr}
            />
          </PopoverContent>
        </Popover>
      </div>

      {/* Description */}
      <div className="space-y-2">
        <Label>Description (optionnel)</Label>
        <Input
          data-testid="transfer-description"
          value={formData.description}
          onChange={(e) => setFormData({ ...formData, description: e.target.value })}
          placeholder="Ex: Retrait pour dépenses"
        />
      </div>

      <div className="flex gap-2 pt-4">
        <DialogClose asChild>
          <Button type="button" variant="outline" className="flex-1">Annuler</Button>
        </DialogClose>
        <Button type="submit" data-testid="save-transfer-btn" className="flex-1" disabled={loading}>
          {loading ? "Transfert..." : "Transférer"}
        </Button>
      </div>
    </form>
  );
};

// Quick Balance Adjustment Form
const QuickBalanceForm = ({ account, onSave, onClose }) => {
  const [amount, setAmount] = useState(account?.initial_balance?.toString() || "0");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      await onSave({
        ...account,
        initial_balance: parseFloat(amount) || 0
      });
      toast.success("Solde initial mis à jour");
      onClose();
    } catch (error) {
      toast.error("Erreur lors de la mise à jour");
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="p-4 bg-muted rounded-lg">
        <p className="text-sm text-muted-foreground mb-1">Compte</p>
        <p className="font-semibold">{account?.name}</p>
      </div>
      
      <div className="space-y-2">
        <Label>Nouveau solde initial ($)</Label>
        <Input
          data-testid="quick-balance-input"
          type="number"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder="0"
          autoFocus
        />
        <p className="text-xs text-muted-foreground">
          Entrez le montant actuellement disponible dans ce compte
        </p>
      </div>

      <div className="flex gap-2 pt-4">
        <DialogClose asChild>
          <Button type="button" variant="outline" className="flex-1">Annuler</Button>
        </DialogClose>
        <Button type="submit" data-testid="save-balance-btn" className="flex-1" disabled={loading}>
          {loading ? "Enregistrement..." : "Enregistrer"}
        </Button>
      </div>
    </form>
  );
};

// =============== EMPRUNTS & DETTES ===============

const DebtForm = ({ debt, onSave, onClose }) => {
  const [formData, setFormData] = useState({
    person_name: debt?.person_name || "",
    description: debt?.description || "",
    amount: debt?.amount || "",
    debt_type: debt?.debt_type || "emprunt",
    date: debt?.date || format(new Date(), "yyyy-MM-dd"),
    due_date: debt?.due_date || "",
    notes: debt?.notes || ""
  });
  const [dateOpen, setDateOpen] = useState(false);
  const [dueDateOpen, setDueDateOpen] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.person_name || !formData.amount) {
      toast.error("Veuillez remplir tous les champs obligatoires");
      return;
    }
    setLoading(true);
    try {
      await onSave({
        ...formData,
        amount: parseFloat(formData.amount)
      });
      onClose();
    } catch (error) {
      toast.error("Erreur lors de l'enregistrement");
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {/* Type Toggle */}
      <div className="flex gap-2">
        <Button
          type="button"
          variant={formData.debt_type === "emprunt" ? "default" : "outline"}
          onClick={() => setFormData({ ...formData, debt_type: "emprunt" })}
          className={`flex-1 ${formData.debt_type === "emprunt" ? "bg-destructive hover:bg-destructive/90" : ""}`}
          data-testid="debt-type-emprunt"
        >
          <ArrowDownLeft className="w-4 h-4 mr-2" />
          J'ai emprunté
        </Button>
        <Button
          type="button"
          variant={formData.debt_type === "pret" ? "default" : "outline"}
          onClick={() => setFormData({ ...formData, debt_type: "pret" })}
          className="flex-1"
          data-testid="debt-type-pret"
        >
          <ArrowUpRight className="w-4 h-4 mr-2" />
          J'ai prêté
        </Button>
      </div>

      <div className="space-y-2">
        <Label>Nom de la personne *</Label>
        <Input
          data-testid="debt-person"
          value={formData.person_name}
          onChange={(e) => setFormData({ ...formData, person_name: e.target.value })}
          placeholder="Ex: Jean Dupont"
        />
      </div>

      <div className="space-y-2">
        <Label>Description</Label>
        <Input
          data-testid="debt-description"
          value={formData.description}
          onChange={(e) => setFormData({ ...formData, description: e.target.value })}
          placeholder="Ex: Prêt pour achat moto"
        />
      </div>

      <div className="space-y-2">
        <Label>Montant ($) *</Label>
        <Input
          data-testid="debt-amount"
          type="number"
          value={formData.amount}
          onChange={(e) => setFormData({ ...formData, amount: e.target.value })}
          placeholder="0"
        />
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label>Date</Label>
          <Popover open={dateOpen} onOpenChange={setDateOpen}>
            <PopoverTrigger asChild>
              <Button variant="outline" className="w-full justify-start text-left font-normal">
                <CalendarDays className="mr-2 h-4 w-4" />
                {formatDateFr(formData.date)}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0" align="start">
              <Calendar
                mode="single"
                selected={formData.date ? parseISO(formData.date) : undefined}
                onSelect={(date) => {
                  if (date) {
                    setFormData({ ...formData, date: format(date, "yyyy-MM-dd") });
                    setDateOpen(false);
                  }
                }}
                locale={fr}
              />
            </PopoverContent>
          </Popover>
        </div>

        <div className="space-y-2">
          <Label>Échéance (optionnel)</Label>
          <Popover open={dueDateOpen} onOpenChange={setDueDateOpen}>
            <PopoverTrigger asChild>
              <Button variant="outline" className="w-full justify-start text-left font-normal">
                <CalendarDays className="mr-2 h-4 w-4" />
                {formData.due_date ? formatDateFr(formData.due_date) : "Non définie"}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0" align="start">
              <Calendar
                mode="single"
                selected={formData.due_date ? parseISO(formData.due_date) : undefined}
                onSelect={(date) => {
                  if (date) {
                    setFormData({ ...formData, due_date: format(date, "yyyy-MM-dd") });
                    setDueDateOpen(false);
                  }
                }}
                locale={fr}
              />
            </PopoverContent>
          </Popover>
        </div>
      </div>

      <div className="space-y-2">
        <Label>Notes (optionnel)</Label>
        <Input
          data-testid="debt-notes"
          value={formData.notes}
          onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
          placeholder="Ajouter des notes..."
        />
      </div>

      <div className="flex gap-2 pt-4">
        <DialogClose asChild>
          <Button type="button" variant="outline" className="flex-1">Annuler</Button>
        </DialogClose>
        <Button type="submit" data-testid="save-debt-btn" className="flex-1" disabled={loading}>
          {loading ? "Enregistrement..." : debt ? "Modifier" : "Ajouter"}
        </Button>
      </div>
    </form>
  );
};

// Repayment form for debts
const RepaymentForm = ({ debt, onSave, onClose }) => {
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(format(new Date(), "yyyy-MM-dd"));
  const [notes, setNotes] = useState("");
  const [dateOpen, setDateOpen] = useState(false);
  const [loading, setLoading] = useState(false);

  const remainingAmount = debt.amount - (debt.amount_paid || 0);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const repayAmount = parseFloat(amount);
    if (!repayAmount || repayAmount <= 0) {
      toast.error("Veuillez entrer un montant valide");
      return;
    }
    if (repayAmount > remainingAmount) {
      toast.error(`Le montant ne peut pas dépasser ${formatCurrency(remainingAmount)}`);
      return;
    }
    setLoading(true);
    try {
      await onSave({
        amount: repayAmount,
        date,
        notes
      });
      onClose();
    } catch (error) {
      toast.error("Erreur lors de l'enregistrement");
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="p-4 bg-muted rounded-lg">
        <div className="flex justify-between text-sm">
          <span>Montant total</span>
          <span className="font-semibold">{formatCurrency(debt.amount)}</span>
        </div>
        <div className="flex justify-between text-sm mt-1">
          <span>Déjà remboursé</span>
          <span className="text-primary">{formatCurrency(debt.amount_paid || 0)}</span>
        </div>
        <div className="flex justify-between text-sm mt-1 pt-2 border-t">
          <span className="font-medium">Reste à payer</span>
          <span className="font-semibold text-destructive">{formatCurrency(remainingAmount)}</span>
        </div>
      </div>

      <div className="space-y-2">
        <Label>Montant du remboursement *</Label>
        <Input
          data-testid="repayment-amount"
          type="number"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder="0"
          max={remainingAmount}
        />
      </div>

      <div className="space-y-2">
        <Label>Date</Label>
        <Popover open={dateOpen} onOpenChange={setDateOpen}>
          <PopoverTrigger asChild>
            <Button variant="outline" className="w-full justify-start text-left font-normal">
              <CalendarDays className="mr-2 h-4 w-4" />
              {formatDateFr(date)}
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-auto p-0" align="start">
            <Calendar
              mode="single"
              selected={parseISO(date)}
              onSelect={(d) => {
                if (d) {
                  setDate(format(d, "yyyy-MM-dd"));
                  setDateOpen(false);
                }
              }}
              locale={fr}
            />
          </PopoverContent>
        </Popover>
      </div>

      <div className="space-y-2">
        <Label>Notes (optionnel)</Label>
        <Input
          data-testid="repayment-notes"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Notes sur ce remboursement..."
        />
      </div>

      <div className="flex gap-2 pt-4">
        <DialogClose asChild>
          <Button type="button" variant="outline" className="flex-1">Annuler</Button>
        </DialogClose>
        <Button type="submit" data-testid="save-repayment-btn" className="flex-1" disabled={loading}>
          {loading ? "Enregistrement..." : "Enregistrer"}
        </Button>
      </div>
    </form>
  );
};

const DebtCard = ({ debt, onEdit, onDelete, onRepay, onViewHistory }) => {
  const isEmprunt = debt.debt_type === 'emprunt';
  const progress = debt.amount > 0 ? ((debt.amount_paid || 0) / debt.amount) * 100 : 0;
  const remainingAmount = debt.amount - (debt.amount_paid || 0);
  const isSettled = debt.is_settled || remainingAmount <= 0;

  return (
    <Card className={`bento-card card-hover ${isSettled ? 'opacity-70' : ''}`} data-testid={`debt-card-${debt.id}`}>
      <CardContent className="p-4">
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-3">
            <div className={`p-2 rounded-xl ${isEmprunt ? 'bg-destructive/10' : 'bg-primary/10'}`}>
              <User className={`w-5 h-5 ${isEmprunt ? 'text-destructive' : 'text-primary'}`} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-semibold">{debt.person_name}</h3>
                {isSettled && (
                  <Badge variant="outline" className="text-xs bg-primary/10 text-primary border-primary/20">
                    <CheckCircle className="w-3 h-3 mr-1" />
                    Soldé
                  </Badge>
                )}
              </div>
              <p className="text-xs text-muted-foreground">{debt.description || (isEmprunt ? "J'ai emprunté" : "J'ai prêté")}</p>
            </div>
          </div>
          <Badge variant={isEmprunt ? "destructive" : "default"} className="text-xs">
            {isEmprunt ? "Je dois" : "On me doit"}
          </Badge>
        </div>

        <div className="mt-4 space-y-3">
          <div className="flex justify-between items-center">
            <span className="text-2xl font-bold">{formatCurrency(debt.amount)}</span>
            {debt.due_date && (
              <span className="text-xs text-muted-foreground flex items-center gap-1">
                <Clock className="w-3 h-3" />
                Échéance: {formatDateFr(debt.due_date)}
              </span>
            )}
          </div>

          {/* Progress bar */}
          <div className="space-y-1">
            <Progress value={progress} className="h-2" />
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>Remboursé: {formatCurrency(debt.amount_paid || 0)}</span>
              <span>Reste: {formatCurrency(remainingAmount)}</span>
            </div>
          </div>

          {/* Actions */}
          <div className="flex gap-2 pt-2">
            {!isSettled && (
              <Button size="sm" variant="outline" className="flex-1" onClick={() => onRepay(debt)} data-testid={`repay-btn-${debt.id}`}>
                <RefreshCw className="w-4 h-4 mr-1" />
                Remboursement
              </Button>
            )}
            <Button size="sm" variant="ghost" onClick={() => onViewHistory(debt)} data-testid={`history-btn-${debt.id}`}>
              <History className="w-4 h-4" />
            </Button>
            <Button size="sm" variant="ghost" onClick={() => onEdit(debt)}>
              <Pencil className="w-4 h-4" />
            </Button>
            <Button size="sm" variant="ghost" className="text-destructive" onClick={() => onDelete(debt.id)}>
              <Trash2 className="w-4 h-4" />
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
};

// Repayment History Dialog
const RepaymentHistoryDialog = ({ debt, repayments, open, onClose }) => {
  if (!debt) return null;
  
  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-heading">Historique - {debt.person_name}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div className="p-4 bg-muted rounded-lg">
            <div className="flex justify-between">
              <span>Montant initial</span>
              <span className="font-semibold">{formatCurrency(debt.amount)}</span>
            </div>
          </div>
          
          {repayments.length === 0 ? (
            <p className="text-center text-muted-foreground py-4">Aucun remboursement enregistré</p>
          ) : (
            <div className="space-y-2 max-h-60 overflow-y-auto">
              {repayments.map((rep, index) => (
                <div key={rep.id || index} className="flex items-center justify-between p-3 bg-primary/5 rounded-lg">
                  <div>
                    <p className="font-medium text-primary">+{formatCurrency(rep.amount)}</p>
                    <p className="text-xs text-muted-foreground">{formatDateFr(rep.date)}</p>
                    {rep.notes && <p className="text-xs text-muted-foreground mt-1">{rep.notes}</p>}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};

// =============== MAIN COMPONENT ===============

export default function Portefeuille() {
  const { transactions } = useApp();
  const [activeTab, setActiveTab] = useState("overview");
  const [accounts, setAccounts] = useState([]);
  const [debts, setDebts] = useState([]);
  const [transfers, setTransfers] = useState([]);
  const [repayments, setRepayments] = useState({});
  const [loading, setLoading] = useState(true);
  
  // Dialogs
  const [isAccountFormOpen, setIsAccountFormOpen] = useState(false);
  const [isDebtFormOpen, setIsDebtFormOpen] = useState(false);
  const [isRepaymentFormOpen, setIsRepaymentFormOpen] = useState(false);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [isTransferFormOpen, setIsTransferFormOpen] = useState(false);
  const [isQuickBalanceOpen, setIsQuickBalanceOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState(null);
  const [editingDebt, setEditingDebt] = useState(null);
  const [selectedDebt, setSelectedDebt] = useState(null);
  const [selectedAccountForBalance, setSelectedAccountForBalance] = useState(null);
  const [accountTypeToCreate, setAccountTypeToCreate] = useState('credit');

  // Fetch data
  const fetchData = async () => {
    try {
      setLoading(true);
      // Seed default accounts first (Comptant)
      await axios.post(`${API}/seed-accounts`);
      const [accountsRes, debtsRes, transfersRes] = await Promise.all([
        axios.get(`${API}/accounts`),
        axios.get(`${API}/debts`),
        axios.get(`${API}/transfers`)
      ]);
      setAccounts(accountsRes.data);
      setDebts(debtsRes.data);
      setTransfers(transfersRes.data);
      
      // Fetch repayments for each debt
      const repaymentPromises = debtsRes.data.map(debt => 
        axios.get(`${API}/debts/${debt.id}/repayments`).then(res => ({ id: debt.id, data: res.data }))
      );
      const repaymentResults = await Promise.all(repaymentPromises);
      const repaymentMap = {};
      repaymentResults.forEach(r => { repaymentMap[r.id] = r.data; });
      setRepayments(repaymentMap);
    } catch (error) {
      console.error("Error fetching wallet data:", error);
      toast.error("Erreur lors du chargement des données");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  // Filter data
  const comptantAccounts = accounts.filter(a => a.account_type === 'comptant');
  const creditAccounts = accounts.filter(a => a.account_type === 'credit');
  const bankAccounts = accounts.filter(a => a.account_type === 'banque');
  const activeDebts = debts.filter(d => !d.is_settled && (d.amount - (d.amount_paid || 0)) > 0);
  const settledDebts = debts.filter(d => d.is_settled || (d.amount - (d.amount_paid || 0)) <= 0);

  // Get transactions linked to accounts + transfers
  const getLinkedTransactions = (accountId) => {
    return transactions.filter(t => t.wallet_source === accountId);
  };

  // Calculate transfers impact for an account
  const getTransferBalance = (accountId) => {
    const incoming = transfers.filter(t => t.to_account_id === accountId).reduce((sum, t) => sum + t.amount, 0);
    const outgoing = transfers.filter(t => t.from_account_id === accountId).reduce((sum, t) => sum + t.amount, 0);
    return incoming - outgoing;
  };

  // Calculate totals including transfers
  const totalComptantBalance = comptantAccounts.reduce((sum, acc) => {
    const linked = getLinkedTransactions(acc.id);
    const income = linked.filter(t => t.type === 'income' && t.is_paid).reduce((s, t) => s + t.amount, 0);
    const expense = linked.filter(t => t.type === 'expense' && t.is_paid).reduce((s, t) => s + t.amount, 0);
    const transferBalance = getTransferBalance(acc.id);
    return sum + acc.initial_balance + income - expense + transferBalance;
  }, 0);

  const totalCreditBalance = creditAccounts.reduce((sum, acc) => {
    const linked = getLinkedTransactions(acc.id);
    const income = linked.filter(t => t.type === 'income' && t.is_paid).reduce((s, t) => s + t.amount, 0);
    const expense = linked.filter(t => t.type === 'expense' && t.is_paid).reduce((s, t) => s + t.amount, 0);
    const transferBalance = getTransferBalance(acc.id);
    return sum + acc.initial_balance + income - expense + transferBalance;
  }, 0);

  const totalBankBalance = bankAccounts.reduce((sum, acc) => {
    const linked = getLinkedTransactions(acc.id);
    const income = linked.filter(t => t.type === 'income' && t.is_paid).reduce((s, t) => s + t.amount, 0);
    const expense = linked.filter(t => t.type === 'expense' && t.is_paid).reduce((s, t) => s + t.amount, 0);
    const transferBalance = getTransferBalance(acc.id);
    return sum + acc.initial_balance + income - expense + transferBalance;
  }, 0);

  const totalOwed = debts.filter(d => d.debt_type === 'pret' && !d.is_settled)
    .reduce((sum, d) => sum + (d.amount - (d.amount_paid || 0)), 0);
  const totalOwe = debts.filter(d => d.debt_type === 'emprunt' && !d.is_settled)
    .reduce((sum, d) => sum + (d.amount - (d.amount_paid || 0)), 0);

  // Handlers
  const handleSaveAccount = async (data) => {
    if (editingAccount) {
      await axios.put(`${API}/accounts/${editingAccount.id}`, data);
      toast.success("Compte modifié");
    } else {
      await axios.post(`${API}/accounts`, data);
      toast.success("Compte créé");
    }
    setEditingAccount(null);
    fetchData();
  };

  const handleDeleteAccount = async (id) => {
    if (window.confirm("Supprimer ce compte ?")) {
      await axios.delete(`${API}/accounts/${id}`);
      toast.success("Compte supprimé");
      fetchData();
    }
  };

  const handleSaveDebt = async (data) => {
    if (editingDebt) {
      await axios.put(`${API}/debts/${editingDebt.id}`, data);
      toast.success("Emprunt/dette modifié");
    } else {
      await axios.post(`${API}/debts`, data);
      toast.success("Emprunt/dette ajouté");
    }
    setEditingDebt(null);
    fetchData();
  };

  const handleDeleteDebt = async (id) => {
    if (window.confirm("Supprimer cet emprunt/dette ?")) {
      await axios.delete(`${API}/debts/${id}`);
      toast.success("Emprunt/dette supprimé");
      fetchData();
    }
  };

  const handleSaveRepayment = async (data) => {
    if (!selectedDebt) return;
    await axios.post(`${API}/debts/${selectedDebt.id}/repayments`, data);
    toast.success("Remboursement enregistré");
    setSelectedDebt(null);
    fetchData();
  };

  // Transfer handler
  const handleSaveTransfer = async (data) => {
    await axios.post(`${API}/transfers`, data);
    toast.success("Transfert effectué");
    fetchData();
  };

  // Quick balance handler
  const handleSaveQuickBalance = async (data) => {
    await axios.put(`${API}/accounts/${data.id}`, data);
    fetchData();
  };

  const openAccountForm = (type) => {
    setAccountTypeToCreate(type);
    setEditingAccount(null);
    setIsAccountFormOpen(true);
  };

  const openEditAccount = (account) => {
    setEditingAccount(account);
    setAccountTypeToCreate(account.account_type);
    setIsAccountFormOpen(true);
  };

  const openQuickBalance = (account) => {
    setSelectedAccountForBalance(account);
    setIsQuickBalanceOpen(true);
  };

  const openRepaymentForm = (debt) => {
    setSelectedDebt(debt);
    setIsRepaymentFormOpen(true);
  };

  const openHistoryDialog = (debt) => {
    setSelectedDebt(debt);
    setIsHistoryOpen(true);
  };

  if (loading) {
    return (
      <div className="space-y-6 animate-fade-in" data-testid="portefeuille-loading">
        <Skeleton className="h-8 w-48" />
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <Skeleton className="h-32" />
          <Skeleton className="h-32" />
          <Skeleton className="h-32" />
          <Skeleton className="h-32" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-in" data-testid="portefeuille-page">
      {/* Header */}
      <div>
        <h1 className="text-2xl lg:text-3xl font-heading font-bold text-foreground flex items-center gap-3">
          <Wallet className="w-8 h-8" />
          Mon Portefeuille
        </h1>
        <p className="text-muted-foreground mt-1">Gérez vos comptes et vos emprunts/dettes</p>
      </div>

      {/* Disponibilité Card - Total Balance */}
      <Card className="bento-card bg-gradient-to-br from-primary/10 to-primary/5 dark:from-primary/20 dark:to-primary/10 dark:bg-card border-primary/20" data-testid="disponibilite-card">
        <CardContent className="p-4 sm:p-6">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <div className="p-2 rounded-xl bg-primary/20 dark:bg-primary/30">
                <Wallet className="w-5 h-5 text-primary" />
              </div>
              <span className="text-sm font-semibold text-foreground">Disponibilité totale</span>
            </div>
            <Button 
              variant="outline" 
              size="sm" 
              onClick={() => setIsTransferFormOpen(true)}
              data-testid="transfer-btn"
              className="gap-2"
            >
              <ArrowRightLeft className="w-4 h-4" />
              <span className="hidden sm:inline">Transfert</span>
            </Button>
          </div>
          <p className="text-3xl sm:text-4xl font-bold text-primary mb-4">
            {formatCurrency(totalComptantBalance + totalCreditBalance + totalBankBalance)}
          </p>
          
          {/* Breakdown - clickable to adjust balance */}
          <div className="grid grid-cols-3 gap-2 sm:gap-4 pt-3 border-t border-border">
            <button 
              className="text-center hover:bg-primary/10 rounded-lg p-2 transition-colors"
              onClick={() => comptantAccounts[0] && openQuickBalance(comptantAccounts[0])}
              data-testid="adjust-comptant"
            >
              <div className="flex items-center justify-center gap-1 mb-1">
                <Banknote className="w-3 h-3 text-green-500 dark:text-green-400" />
                <span className="text-xs font-medium text-foreground">Comptant</span>
              </div>
              <p className="text-sm font-bold text-foreground">{formatCurrency(totalComptantBalance, true)}</p>
              <p className="text-[10px] text-muted-foreground mt-1">Cliquer pour ajuster</p>
            </button>
            <div className="text-center border-x border-border p-2">
              <div className="flex items-center justify-center gap-1 mb-1">
                <CreditCard className="w-3 h-3 text-orange-500 dark:text-orange-400" />
                <span className="text-xs font-medium text-foreground">Crédit</span>
              </div>
              <p className="text-sm font-bold text-foreground">{formatCurrency(totalCreditBalance, true)}</p>
            </div>
            <div className="text-center p-2">
              <div className="flex items-center justify-center gap-1 mb-1">
                <Landmark className="w-3 h-3 text-blue-500 dark:text-blue-400" />
                <span className="text-xs font-medium text-foreground">Banque</span>
              </div>
              <p className="text-sm font-bold text-foreground">{formatCurrency(totalBankBalance, true)}</p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Debts Summary */}
      <div className="grid grid-cols-2 gap-3">
        <Card className="bento-card" data-testid="owed-total">
          <CardContent className="p-4">
            <div className="flex items-center gap-2 mb-2">
              <ArrowDownLeft className="w-4 h-4 text-primary" />
              <span className="text-sm text-muted-foreground">On me doit</span>
            </div>
            <p className="text-xl font-bold text-primary">{formatCurrency(totalOwed, true)}</p>
          </CardContent>
        </Card>
        
        <Card className="bento-card" data-testid="owe-total">
          <CardContent className="p-4">
            <div className="flex items-center gap-2 mb-2">
              <ArrowUpRight className="w-4 h-4 text-destructive" />
              <span className="text-sm text-muted-foreground">Je dois</span>
            </div>
            <p className="text-xl font-bold text-destructive">{formatCurrency(totalOwe, true)}</p>
          </CardContent>
        </Card>
      </div>

      {/* Tabs */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
        <TabsList className="grid w-full grid-cols-4">
          <TabsTrigger value="comptant" className="gap-1 sm:gap-2 text-xs sm:text-sm" data-testid="tab-comptant">
            <Banknote className="w-4 h-4" />
            <span className="hidden sm:inline">Comptant</span>
          </TabsTrigger>
          <TabsTrigger value="credit" className="gap-1 sm:gap-2 text-xs sm:text-sm" data-testid="tab-credit">
            <CreditCard className="w-4 h-4" />
            <span className="hidden sm:inline">Crédit</span>
          </TabsTrigger>
          <TabsTrigger value="banque" className="gap-1 sm:gap-2 text-xs sm:text-sm" data-testid="tab-banque">
            <Landmark className="w-4 h-4" />
            <span className="hidden sm:inline">Banque</span>
          </TabsTrigger>
          <TabsTrigger value="emprunts" className="gap-1 sm:gap-2 text-xs sm:text-sm" data-testid="tab-emprunts">
            <HandCoins className="w-4 h-4" />
            <span className="hidden sm:inline">Emprunts</span>
          </TabsTrigger>
        </TabsList>

        {/* Comptant Tab */}
        <TabsContent value="comptant" className="space-y-4">
          <div className="flex justify-between items-center">
            <h2 className="text-lg font-semibold">Argent comptant</h2>
          </div>
          
          {comptantAccounts.length === 0 ? (
            <Card className="bento-card">
              <CardContent className="p-8 text-center">
                <Banknote className="w-12 h-12 mx-auto mb-4 text-muted-foreground/30" />
                <p className="text-muted-foreground">Chargement...</p>
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {comptantAccounts.map(account => (
                <AccountCard
                  key={account.id}
                  account={account}
                  onEdit={openEditAccount}
                  onDelete={handleDeleteAccount}
                  linkedTransactions={getLinkedTransactions(account.id)}
                  transfers={transfers}
                />
              ))}
            </div>
          )}
        </TabsContent>

        {/* Carte de crédit Tab */}
        <TabsContent value="credit" className="space-y-4">
          <div className="flex justify-between items-center">
            <h2 className="text-lg font-semibold">Cartes de crédit</h2>
            <Button onClick={() => openAccountForm('credit')} data-testid="add-credit-btn">
              <Plus className="w-4 h-4 mr-2" />
              Ajouter carte
            </Button>
          </div>
          
          {creditAccounts.length === 0 ? (
            <Card className="bento-card">
              <CardContent className="p-8 text-center">
                <CreditCard className="w-12 h-12 mx-auto mb-4 text-muted-foreground/30" />
                <p className="text-muted-foreground">Aucune carte de crédit</p>
                <Button className="mt-4" onClick={() => openAccountForm('credit')}>
                  <Plus className="w-4 h-4 mr-2" />
                  Ajouter une carte de crédit
                </Button>
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {creditAccounts.map(account => (
                <AccountCard
                  key={account.id}
                  account={account}
                  onEdit={openEditAccount}
                  onDelete={handleDeleteAccount}
                  linkedTransactions={getLinkedTransactions(account.id)}
                  transfers={transfers}
                />
              ))}
            </div>
          )}
        </TabsContent>

        {/* Banque Tab */}
        <TabsContent value="banque" className="space-y-4">
          <div className="flex justify-between items-center">
            <h2 className="text-lg font-semibold">Comptes Bancaires</h2>
            <Button onClick={() => openAccountForm('banque')} data-testid="add-bank-btn">
              <Plus className="w-4 h-4 mr-2" />
              Ajouter Banque
            </Button>
          </div>
          
          {bankAccounts.length === 0 ? (
            <Card className="bento-card">
              <CardContent className="p-8 text-center">
                <Landmark className="w-12 h-12 mx-auto mb-4 text-muted-foreground/30" />
                <p className="text-muted-foreground">Aucun compte bancaire</p>
                <Button className="mt-4" onClick={() => openAccountForm('banque')}>
                  <Plus className="w-4 h-4 mr-2" />
                  Ajouter un compte bancaire
                </Button>
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {bankAccounts.map(account => (
                <AccountCard
                  key={account.id}
                  account={account}
                  onEdit={openEditAccount}
                  onDelete={handleDeleteAccount}
                  linkedTransactions={getLinkedTransactions(account.id)}
                  transfers={transfers}
                />
              ))}
            </div>
          )}
        </TabsContent>

        {/* Emprunts Tab */}
        <TabsContent value="emprunts" className="space-y-4">
          <div className="flex justify-between items-center">
            <h2 className="text-lg font-semibold">Emprunts & Dettes</h2>
            <Button onClick={() => { setEditingDebt(null); setIsDebtFormOpen(true); }} data-testid="add-debt-btn">
              <Plus className="w-4 h-4 mr-2" />
              Ajouter
            </Button>
          </div>

          {/* Active Debts */}
          {activeDebts.length > 0 && (
            <div className="space-y-3">
              <h3 className="text-sm font-medium text-muted-foreground flex items-center gap-2">
                <AlertCircle className="w-4 h-4" />
                En cours ({activeDebts.length})
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {activeDebts.map(debt => (
                  <DebtCard
                    key={debt.id}
                    debt={debt}
                    onEdit={(d) => { setEditingDebt(d); setIsDebtFormOpen(true); }}
                    onDelete={handleDeleteDebt}
                    onRepay={openRepaymentForm}
                    onViewHistory={openHistoryDialog}
                  />
                ))}
              </div>
            </div>
          )}

          {/* Settled Debts */}
          {settledDebts.length > 0 && (
            <div className="space-y-3">
              <h3 className="text-sm font-medium text-muted-foreground flex items-center gap-2">
                <CheckCircle className="w-4 h-4" />
                Soldés ({settledDebts.length})
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {settledDebts.map(debt => (
                  <DebtCard
                    key={debt.id}
                    debt={debt}
                    onEdit={(d) => { setEditingDebt(d); setIsDebtFormOpen(true); }}
                    onDelete={handleDeleteDebt}
                    onRepay={openRepaymentForm}
                    onViewHistory={openHistoryDialog}
                  />
                ))}
              </div>
            </div>
          )}

          {debts.length === 0 && (
            <Card className="bento-card">
              <CardContent className="p-8 text-center">
                <HandCoins className="w-12 h-12 mx-auto mb-4 text-muted-foreground/30" />
                <p className="text-muted-foreground">Aucun emprunt ou dette</p>
                <Button className="mt-4" onClick={() => { setEditingDebt(null); setIsDebtFormOpen(true); }}>
                  <Plus className="w-4 h-4 mr-2" />
                  Ajouter un emprunt ou une dette
                </Button>
              </CardContent>
            </Card>
          )}
        </TabsContent>
      </Tabs>

      {/* Account Form Dialog */}
      <Dialog open={isAccountFormOpen} onOpenChange={(open) => { setIsAccountFormOpen(open); if (!open) setEditingAccount(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-heading flex items-center gap-2">
              {accountTypeToCreate === 'credit' ? <CreditCard className="w-5 h-5" /> : <Landmark className="w-5 h-5" />}
              {editingAccount ? "Modifier le compte" : `Nouveau compte ${accountTypeToCreate === 'credit' ? 'carte de crédit' : 'bancaire'}`}
            </DialogTitle>
          </DialogHeader>
          <AccountForm
            account={editingAccount}
            accountType={accountTypeToCreate}
            onSave={handleSaveAccount}
            onClose={() => { setIsAccountFormOpen(false); setEditingAccount(null); }}
          />
        </DialogContent>
      </Dialog>

      {/* Debt Form Dialog */}
      <Dialog open={isDebtFormOpen} onOpenChange={(open) => { setIsDebtFormOpen(open); if (!open) setEditingDebt(null); }}>
        <DialogContent className="sm:max-w-md max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="font-heading flex items-center gap-2">
              <HandCoins className="w-5 h-5" />
              {editingDebt ? "Modifier" : "Nouvel emprunt / dette"}
            </DialogTitle>
          </DialogHeader>
          <DebtForm
            debt={editingDebt}
            onSave={handleSaveDebt}
            onClose={() => { setIsDebtFormOpen(false); setEditingDebt(null); }}
          />
        </DialogContent>
      </Dialog>

      {/* Repayment Form Dialog */}
      <Dialog open={isRepaymentFormOpen} onOpenChange={(open) => { setIsRepaymentFormOpen(open); if (!open) setSelectedDebt(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-heading flex items-center gap-2">
              <RefreshCw className="w-5 h-5" />
              Enregistrer un remboursement
            </DialogTitle>
          </DialogHeader>
          {selectedDebt && (
            <RepaymentForm
              debt={selectedDebt}
              onSave={handleSaveRepayment}
              onClose={() => { setIsRepaymentFormOpen(false); setSelectedDebt(null); }}
            />
          )}
        </DialogContent>
      </Dialog>

      {/* History Dialog */}
      <RepaymentHistoryDialog
        debt={selectedDebt}
        repayments={selectedDebt ? (repayments[selectedDebt.id] || []) : []}
        open={isHistoryOpen}
        onClose={() => { setIsHistoryOpen(false); setSelectedDebt(null); }}
      />

      {/* Transfer Form Dialog */}
      <Dialog open={isTransferFormOpen} onOpenChange={setIsTransferFormOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-heading flex items-center gap-2">
              <ArrowRightLeft className="w-5 h-5" />
              Transfert entre comptes
            </DialogTitle>
          </DialogHeader>
          <TransferForm
            accounts={accounts}
            onSave={handleSaveTransfer}
            onClose={() => setIsTransferFormOpen(false)}
          />
        </DialogContent>
      </Dialog>

      {/* Quick Balance Adjustment Dialog */}
      <Dialog open={isQuickBalanceOpen} onOpenChange={(open) => { setIsQuickBalanceOpen(open); if (!open) setSelectedAccountForBalance(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-heading flex items-center gap-2">
              <Settings2 className="w-5 h-5" />
              Ajuster le solde initial
            </DialogTitle>
          </DialogHeader>
          {selectedAccountForBalance && (
            <QuickBalanceForm
              account={selectedAccountForBalance}
              onSave={handleSaveQuickBalance}
              onClose={() => { setIsQuickBalanceOpen(false); setSelectedAccountForBalance(null); }}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
