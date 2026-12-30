const amount = new Intl.NumberFormat('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const centsPerUnit = 100;
export const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function money(cents: number | null, currency = 'CAD') {
  if (cents == null) return '—';
  const value = amount.format(Math.abs(cents) / centsPerUnit);
  const sign = cents < 0 ? '−' : '';
  if (currency === 'Unspecified $') return sign + '$' + value + ' (currency unknown)';
  return sign + (currency === 'CAD' ? 'CA$' : currency === 'USD' ? 'US$' : currency + ' ') + value;
}
