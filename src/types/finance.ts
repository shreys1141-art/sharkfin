export type AccountType =
  | 'checking'
  | 'savings'
  | 'investment'
  | 'retirement'
  | 'hsa'
  | 'credit'
  | 'loan';

export type TransactionType = 'income' | 'expense' | 'transfer';
export type TransactionStatus = 'cleared' | 'pending';
export type BillingCycle = 'monthly' | 'annual' | 'quarterly';
export type OverviewPeriod = 'monthly' | 'quarterly' | 'yearly';
export type DemoProfileId = 'us' | 'india';

export type WorkspaceSection =
  | 'overview'
  | 'ask'
  | 'salary'
  | 'transactions'
  | 'accounts'
  | 'investments'
  | 'budgets'
  | 'subscriptions'
  | 'goals'
  | 'integrations';

export type IncomeSourceType = 'Full Time' | 'Freelance' | 'Active' | 'Expected' | 'Other';
export type IncomeFrequency = 'Monthly' | 'Weekly' | 'Irregular' | 'One-time';
export type IncomeStatus = 'Active' | 'Expected' | 'No current income' | 'Paused' | 'Ended';

export interface IncomeSource {
  id: string;
  source: string;
  type: IncomeSourceType;
  frequency: IncomeFrequency;
  status: IncomeStatus;
  monthlyAmount: number; // base USD
}

export interface SalaryPlanConfig {
  essentialExpenses: number; // base USD
  personalExpenses: number; // base USD
  savingsAllocation: number; // base USD
  emergencyBuffer: number; // base USD
  targetSalary: number; // base USD
}

export interface Account {
  id: string;
  name: string;
  institution: string;
  type: AccountType;
  balance: number; // negative for liabilities (credit cards / loans), stored in base USD
  rateLabel?: string;
  mask?: string;
  apr?: number; // annual interest rate percentage (e.g., 8.5 for 8.5% p.a.)
  monthlyEmi?: number; // positive monthly EMI / payoff commitment in base USD
}

export interface Holding {
  id: string;
  symbol: string;
  name: string;
  platform:
    | 'Groww'
    | 'Zerodha'
    | 'Upstox'
    | 'Angel One'
    | 'Fidelity'
    | 'Vanguard'
    | 'Schwab'
    | 'Robinhood'
    | 'Other';
  market: 'US' | 'IN';
  assetClass: 'Stock' | 'ETF' | 'Mutual Fund' | 'Gold';
  quantity: number;
  avgCost: number; // per unit in base USD
  currentPrice: number; // per unit in base USD
}

export interface Transaction {
  id: string;
  date: string; // YYYY-MM-DD
  description: string;
  merchant?: string;
  category: string;
  type: TransactionType;
  amount: number; // always positive value in base USD
  accountId: string;
  status: TransactionStatus;
  notes?: string;
}

export interface Budget {
  id: string;
  category: string;
  monthlyLimit: number; // base USD
  notes?: string;
}

export interface Subscription {
  id: string;
  name: string;
  category: string;
  amount: number; // base USD
  cycle: BillingCycle;
  nextBillingDate: string; // YYYY-MM-DD
  accountId: string;
  active: boolean;
}

export interface Goal {
  id: string;
  name: string;
  targetAmount: number; // base USD
  currentAmount: number; // base USD
  targetDate: string; // YYYY-MM-DD
  category: string;
  linkedAccountId?: string;
}

export interface UserProfile {
  ownerId: string;
  displayName: string;
  email?: string;
  currency: 'USD';
  seededSampleData: boolean;
}

export interface FinanceDataset {
  accounts: Account[];
  holdings?: Holding[];
  transactions: Transaction[];
  budgets: Budget[];
  subscriptions: Subscription[];
  goals: Goal[];
}

export const FIELD_LIMITS = {
  idMax: 128,
  idPattern: /^[a-zA-Z0-9_-]+$/,
  datePattern: /^\d{4}-\d{2}-\d{2}$/,
  accountNameMax: 80,
  institutionMax: 80,
  rateLabelMax: 40,
  maskMax: 12,
  descriptionMax: 120,
  merchantMax: 80,
  categoryMax: 50,
  notesMax: 280,
  budgetNotesMax: 160,
  subscriptionNameMax: 80,
  goalNameMax: 80,
  goalCategoryMax: 40,
} as const;

export const EXPENSE_CATEGORIES = [
  'Housing & Utilities',
  'Groceries',
  'Dining & Coffee',
  'Transportation',
  'Shopping & Home',
  'Subscriptions',
  'Health & Fitness',
  'Personal & Travel',
  'Loan EMI & Interest',
  'Taxes & Insurance',
] as const;

export const INCOME_CATEGORIES = [
  'Salary',
  'Freelance / Consulting',
  'Dividends',
  'Interest',
  'Reimbursement',
] as const;

export const TRANSFER_CATEGORIES = [
  'Savings Transfer',
  'Investment / SIP',
  'Credit Card Payment',
  'Retirement Contribution',
] as const;

export const GOAL_CATEGORIES = [
  'Safety Net',
  'Retirement',
  'Real Estate',
  'Travel',
  'Vehicle',
  'Education',
] as const;

export const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  checking: 'Checking / Savings',
  savings: 'High-Yield / FD',
  investment: 'Brokerage / Groww',
  retirement: '401(k) / IRA / EPF',
  hsa: 'HSA / PPF',
  credit: 'Credit Card',
  loan: 'Loan / Mortgage',
};

export function isLiabilityAccount(type: AccountType): boolean {
  return type === 'credit' || type === 'loan';
}

export function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, FIELD_LIMITS.idMax);
  return cleaned || `id_${Date.now().toString(36)}`;
}

export function generateRecordId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return sanitizeId(`${prefix}_${Date.now().toString(36)}_${rand}`);
}
