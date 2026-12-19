import { Account } from '../types/finance';

export interface LiabilityPayoffRow {
  id: string;
  name: string;
  institution: string;
  type: Account['type'];
  principal: number; // positive base USD
  apr: number;
  monthlyEmi: number; // positive base USD
  monthsRemaining: number;
  totalInterestRemaining: number; // base USD
  payoffDateLabel: string;
  payoffIso: string;
  rateTooLow: boolean;
}

export interface LiabilitySummary {
  totalPrincipal: number;
  totalInterest: number;
  totalMonthlyEmi: number;
  maxMonthsLeft: number;
  debtFreeLabel: string;
  rows: LiabilityPayoffRow[];
}

function addMonthsLabel(monthsAhead: number, baseIso = '2026-12-19'): { label: string; iso: string } {
  const [y, m] = baseIso.split('-').map(Number);
  const target = new Date(y, m - 1 + Math.max(1, monthsAhead), 1);
  return {
    label: target.toLocaleDateString('en-US', { month: 'short', year: 'numeric' }),
    iso: `${target.getFullYear()}-${String(target.getMonth() + 1).padStart(2, '0')}-01`,
  };
}

export function calculateLiabilityPayoff(account: Account): LiabilityPayoffRow {
  const principal = Math.abs(Math.min(0, account.balance));
  const apr = Math.max(0, account.apr ?? (account.type === 'credit' ? 19.99 : 0));
  const monthlyRate = apr / 100 / 12;

  // Fallback EMI assumption when user hasn't entered one explicitly
  const defaultEmi =
    account.type === 'credit'
      ? Math.max(principal, 0) // assume paid in full monthly unless overridden
      : principal > 0
        ? Math.max(principal / 36, principal * monthlyRate * 1.25)
        : 0;
  const monthlyEmi = account.monthlyEmi && account.monthlyEmi > 0 ? account.monthlyEmi : defaultEmi;

  if (principal <= 0.01) {
    return {
      id: account.id,
      name: account.name,
      institution: account.institution,
      type: account.type,
      principal: 0,
      apr,
      monthlyEmi: 0,
      monthsRemaining: 0,
      totalInterestRemaining: 0,
      payoffDateLabel: 'Paid off',
      payoffIso: '2026-12-19',
      rateTooLow: false,
    };
  }

  // If 0% APR or EMI pays off in month 1 (e.g. autopay card)
  if (monthlyEmi >= principal) {
    const interest = monthlyRate > 0 && account.monthlyEmi ? principal * monthlyRate : 0;
    const { label, iso } = addMonthsLabel(1);
    return {
      id: account.id,
      name: account.name,
      institution: account.institution,
      type: account.type,
      principal,
      apr,
      monthlyEmi: principal,
      monthsRemaining: 1,
      totalInterestRemaining: interest,
      payoffDateLabel: label,
      payoffIso: iso,
      rateTooLow: false,
    };
  }

  // Check if EMI fails to cover monthly interest
  if (monthlyRate > 0 && monthlyEmi <= principal * monthlyRate) {
    return {
      id: account.id,
      name: account.name,
      institution: account.institution,
      type: account.type,
      principal,
      apr,
      monthlyEmi,
      monthsRemaining: 360,
      totalInterestRemaining: principal * monthlyRate * 120,
      payoffDateLabel: 'EMI < interest',
      payoffIso: '2056-12-01',
      rateTooLow: true,
    };
  }

  // Exact reducing-balance amortization simulation (capped at 480 months / 40 yrs)
  let remaining = principal;
  let totalInterest = 0;
  let months = 0;

  while (remaining > 0.01 && months < 480) {
    const interestThisMonth = remaining * monthlyRate;
    const payment = Math.min(remaining + interestThisMonth, monthlyEmi);
    const principalPaid = payment - interestThisMonth;
    totalInterest += interestThisMonth;
    remaining -= principalPaid;
    months += 1;
  }

  const { label, iso } = addMonthsLabel(months);
  return {
    id: account.id,
    name: account.name,
    institution: account.institution,
    type: account.type,
    principal,
    apr,
    monthlyEmi,
    monthsRemaining: months,
    totalInterestRemaining: Math.max(0, totalInterest),
    payoffDateLabel: label,
    payoffIso: iso,
    rateTooLow: false,
  };
}

export function summarizeLiabilities(accounts: Account[]): LiabilitySummary {
  const liabilities = accounts.filter((a) => a.balance < 0 || a.type === 'credit' || a.type === 'loan');
  const rows = liabilities
    .map(calculateLiabilityPayoff)
    .filter((r) => r.principal > 0.01)
    .sort((a, b) => b.principal - a.principal);

  const totalPrincipal = rows.reduce((s, r) => s + r.principal, 0);
  const totalInterest = rows.reduce((s, r) => s + r.totalInterestRemaining, 0);
  const totalMonthlyEmi = rows.reduce((s, r) => s + r.monthlyEmi, 0);

  let maxMonthsLeft = 0;
  let debtFreeLabel = 'Debt free';
  for (const r of rows) {
    if (r.rateTooLow) {
      debtFreeLabel = 'Increase EMI';
      maxMonthsLeft = Math.max(maxMonthsLeft, r.monthsRemaining);
      break;
    }
    if (r.monthsRemaining > maxMonthsLeft) {
      maxMonthsLeft = r.monthsRemaining;
      debtFreeLabel = r.payoffDateLabel;
    }
  }

  return {
    totalPrincipal,
    totalInterest,
    totalMonthlyEmi,
    maxMonthsLeft,
    debtFreeLabel,
    rows,
  };
}

export function formatDurationCompact(months: number): string {
  if (months <= 0) return 'Paid off';
  if (months < 12) return `${months} mo`;
  const yrs = Math.floor(months / 12);
  const rem = months % 12;
  return rem === 0 ? `${yrs} yr` : `${yrs} yr ${rem} mo`;
}
