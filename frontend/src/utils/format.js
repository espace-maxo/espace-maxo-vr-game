// Format currency in CAD (Canadian Dollar - Canadian French format)
export const formatCurrency = (amount, compact = false) => {
  if (amount === null || amount === undefined) return '0,00 $';
  
  const absAmount = Math.abs(amount);
  
  if (compact && absAmount >= 1000000) {
    const millions = absAmount / 1000000;
    return `${millions.toFixed(1)}M $`;
  }
  
  if (compact && absAmount >= 1000) {
    const thousands = absAmount / 1000;
    return `${thousands.toFixed(1)}k $`;
  }
  
  // Format with spaces as thousand separator (Canadian French style)
  const formatted = new Intl.NumberFormat('fr-CA', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(absAmount);
  
  return `${formatted} $`;
};

// Format with sign
export const formatCurrencyWithSign = (amount, compact = false) => {
  if (amount === null || amount === undefined) return '0,00 $';
  
  const sign = amount >= 0 ? '+' : '-';
  return `${sign}${formatCurrency(Math.abs(amount), compact)}`;
};

// Format date in French Canadian
export const formatDateFr = (dateStr) => {
  if (!dateStr) return '';
  const date = new Date(dateStr);
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  
  if (date.toDateString() === today.toDateString()) return "Aujourd'hui";
  if (date.toDateString() === yesterday.toDateString()) return "Hier";
  
  return date.toLocaleDateString('fr-CA', { 
    weekday: 'long', 
    day: 'numeric', 
    month: 'long',
    year: 'numeric'
  });
};
