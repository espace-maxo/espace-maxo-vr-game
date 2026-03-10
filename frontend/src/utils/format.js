// Format currency in FCFA
export const formatCurrency = (amount, compact = false) => {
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
  
  // Format with spaces as thousand separator (French style)
  const formatted = new Intl.NumberFormat('fr-FR', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0
  }).format(absAmount);
  
  return `${formatted} FCFA`;
};

// Format with sign
export const formatCurrencyWithSign = (amount, compact = false) => {
  if (amount === null || amount === undefined) return '0 FCFA';
  
  const sign = amount >= 0 ? '+' : '-';
  return `${sign}${formatCurrency(Math.abs(amount), compact)}`;
};

// Format date in French
export const formatDateFr = (dateStr) => {
  if (!dateStr) return '';
  const date = new Date(dateStr);
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  
  if (date.toDateString() === today.toDateString()) return "Aujourd'hui";
  if (date.toDateString() === yesterday.toDateString()) return "Hier";
  
  return date.toLocaleDateString('fr-FR', { 
    weekday: 'long', 
    day: 'numeric', 
    month: 'long',
    year: 'numeric'
  });
};
