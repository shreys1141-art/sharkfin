import { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight } from 'lucide-react';
import {
  Account,
  Goal,
  OverviewPeriod,
  Subscription,
  Transaction,
  WorkspaceSection,
} from '../types/finance';
import {
  daysUntilDate,
  formatMonthLabel,
  formatShortDateUS,
  formatShortMonthLabel,
  getMonthlyEquivalent,
  monthsUntilDate,
  shiftMonth,
} from '../utils/format';
import { useCurrency } from '../utils/currency';
import { formatDurationCompact, summarizeLiabilities } from '../utils/amortization';
import { getHealthTone, HealthLevel } from '../utils/healthTone';
import { QuoteBanner } from './QuoteBanner';

interface OverviewViewProps {
  selectedMonth: string;
  period: OverviewPeriod;
  onPeriodChange: (period: OverviewPeriod) => void;
  accounts: Account[];
  transactions: Transaction[];
  subscriptions: Subscription[];
  goals: Goal[];
  onNavigate: (section: WorkspaceSection) => void;
  onAddTransaction: () => void;
}

function getQuarterBounds(monthKey: string): { year: number; quarter: number; label: string; months: string[] } {
  const [yr, mo] = monthKey.split('-').map(Number);
  const q = Math.floor((mo - 1) / 3) + 1;
  const startMo = (q - 1) * 3 + 1;
  const months = [0, 1, 2].map(
    (offset) => `${yr}-${String(startMo + offset).padStart(2, '0')}`
  );
  return { year: yr, quarter: q, label: `Q${q} ${yr}`, months };
}

export function OverviewView({
  selectedMonth,
  period,
  onPeriodChange,
  accounts,
  transactions,
  subscriptions,
  goals,
  onNavigate,
  onAddTransaction,
}: OverviewViewProps) {
  const { currency, formatMoney, formatMoneyWhole, formatCompactMoney } = useCurrency();
  const selectedYear = selectedMonth.slice(0, 4);
  const quarterInfo = useMemo(() => getQuarterBounds(selectedMonth), [selectedMonth]);

  const { totalAssets, totalLiabilities, netWorth, cashLiquid } = useMemo(() => {
    let assets = 0;
    let liabilities = 0;
    let liquid = 0;
    for (const acc of accounts) {
      if (acc.balance >= 0) assets += acc.balance;
      else liabilities += Math.abs(acc.balance);
      if (acc.type === 'checking' || acc.type === 'savings') liquid += acc.balance;
    }
    return {
      totalAssets: assets,
      totalLiabilities: liabilities,
      netWorth: assets - liabilities,
      cashLiquid: liquid,
    };
  }, [accounts]);

  const debtSummary = useMemo(() => summarizeLiabilities(accounts), [accounts]);

  // Period-filtered transactions
  const periodTransactions = useMemo(() => {
    if (period === 'monthly') {
      return transactions.filter((t) => t.date.startsWith(selectedMonth));
    }
    if (period === 'quarterly') {
      return transactions.filter((t) =>
        quarterInfo.months.some((mk) => t.date.startsWith(mk))
      );
    }
    return transactions.filter((t) => t.date.startsWith(selectedYear));
  }, [transactions, period, selectedMonth, quarterInfo, selectedYear]);

  const periodLabel =
    period === 'monthly'
      ? formatMonthLabel(selectedMonth)
      : period === 'quarterly'
        ? quarterInfo.label
        : selectedYear;

  const periodShortLabel =
    period === 'monthly'
      ? formatShortMonthLabel(selectedMonth)
      : period === 'quarterly'
        ? `Q${quarterInfo.quarter}`
        : selectedYear;

  const periodStats = useMemo(() => {
    const income = periodTransactions
      .filter((t) => t.type === 'income')
      .reduce((s, t) => s + t.amount, 0);
    const expenses = periodTransactions
      .filter((t) => t.type === 'expense')
      .reduce((s, t) => s + t.amount, 0);
    const net = income - expenses;
    const savingsRate = income > 0 ? Math.round((net / income) * 100) : 0;

    const catMap: Record<string, number> = {};
    for (const t of periodTransactions) {
      if (t.type !== 'expense') continue;
      catMap[t.category] = (catMap[t.category] ?? 0) + t.amount;
    }
    const categories = Object.entries(catMap)
      .map(([name, total]) => ({
        name,
        total,
        pct: expenses > 0 ? Math.round((total / expenses) * 100) : 0,
      }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 6);

    return { income, expenses, net, savingsRate, categories, count: periodTransactions.length };
  }, [periodTransactions]);

  // Safe monthly discretionary spend calculator
  const spendingCapacity = useMemo(() => {
    // Use selected month income if present, otherwise average of recent 3 active months
    const currentMonthInc = transactions
      .filter((t) => t.type === 'income' && t.date.startsWith(selectedMonth))
      .reduce((s, t) => s + t.amount, 0);

    let baselineMonthlyIncome = currentMonthInc;
    if (baselineMonthlyIncome <= 0) {
      const recent = [-1, -2, -3]
        .map((offset) => shiftMonth(selectedMonth, offset))
        .map((mk) =>
          transactions
            .filter((t) => t.type === 'income' && t.date.startsWith(mk))
            .reduce((s, t) => s + t.amount, 0)
        )
        .filter((v) => v > 0);
      baselineMonthlyIncome = recent.length > 0 ? recent.reduce((a, b) => a + b, 0) / recent.length : 0;
    }

    const monthlyFixedBills = subscriptions
      .filter((s) => s.active)
      .reduce((sum, s) => sum + getMonthlyEquivalent(s.amount, s.cycle), 0);

    // Count monthly loan EMIs (exclude autopay credit cards from double-counting against spending budget if 0% APR)
    const monthlyLoanEmi = debtSummary.rows
      .filter((r) => r.type === 'loan' || r.apr > 0)
      .reduce((sum, r) => sum + r.monthlyEmi, 0);

    // Planned savings target (sum of required pace capped conservatively at 25% of income)
    const rawGoalPace = goals.reduce((sum, g) => {
      const rem = Math.max(0, g.targetAmount - g.currentAmount);
      return rem > 0 ? sum + rem / monthsUntilDate(g.targetDate) : sum;
    }, 0);
    const goalReserve =
      baselineMonthlyIncome > 0
        ? Math.min(rawGoalPace, baselineMonthlyIncome * 0.25)
        : rawGoalPace;

    const safeMonthlySpend =
      baselineMonthlyIncome - monthlyLoanEmi - monthlyFixedBills - goalReserve;

    const monthlyCoreBurn = monthlyLoanEmi + monthlyFixedBills;
    const runwayMonths =
      monthlyCoreBurn > 0
        ? Math.min(999, cashLiquid / monthlyCoreBurn)
        : cashLiquid > 0
          ? 999
          : 0;

    return {
      baselineMonthlyIncome,
      monthlyLoanEmi,
      monthlyFixedBills,
      goalReserve,
      safeMonthlySpend,
      runwayMonths,
    };
  }, [transactions, selectedMonth, subscriptions, debtSummary.rows, goals, cashLiquid]);

  // Dynamic Cash Flow Chart Series (Monthly / Quarterly / Yearly)
  const cashFlowSeries = useMemo(() => {
    if (period === 'monthly') {
      const months = [-5, -4, -3, -2, -1, 0].map((offset) => shiftMonth(selectedMonth, offset));
      return months.map((mk) => {
        const slice = transactions.filter((t) => t.date.startsWith(mk));
        return {
          label: formatShortMonthLabel(mk),
          Income: Math.round(slice.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0)),
          Expenses: Math.round(slice.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0)),
        };
      });
    }

    if (period === 'quarterly') {
      const quarters: { label: string; months: string[] }[] = [];
      let yr = quarterInfo.year;
      let q = quarterInfo.quarter;
      for (let i = 0; i < 4; i++) {
        const startMo = (q - 1) * 3 + 1;
        quarters.unshift({
          label: `Q${q} '${String(yr).slice(2)}`,
          months: [0, 1, 2].map((o) => `${yr}-${String(startMo + o).padStart(2, '0')}`),
        });
        q -= 1;
        if (q === 0) {
          q = 4;
          yr -= 1;
        }
      }
      return quarters.map((item) => {
        const slice = transactions.filter((t) => item.months.some((mk) => t.date.startsWith(mk)));
        return {
          label: item.label,
          Income: Math.round(slice.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0)),
          Expenses: Math.round(slice.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0)),
        };
      });
    }

    // Yearly view: compare years present in transactions
    const yearsSet = new Set<string>(['2025', selectedYear]);
    for (const t of transactions) yearsSet.add(t.date.slice(0, 4));
    return Array.from(yearsSet)
      .sort()
      .map((yr) => {
        const slice = transactions.filter((t) => t.date.startsWith(yr));
        return {
          label: yr,
          Income: Math.round(slice.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0)),
          Expenses: Math.round(slice.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0)),
        };
      });
  }, [period, selectedMonth, quarterInfo, selectedYear, transactions]);

  const recentTransactions = useMemo(
    () => [...periodTransactions].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 7),
    [periodTransactions]
  );

  const accountNameById = useMemo(() => {
    const map: Record<string, string> = {};
    for (const a of accounts) map[a.id] = a.name;
    return map;
  }, [accounts]);

  const upcomingBills = useMemo(
    () =>
      subscriptions
        .filter((s) => s.active)
        .sort((a, b) => a.nextBillingDate.localeCompare(b.nextBillingDate))
        .slice(0, 5),
    [subscriptions]
  );

  // Emergency-level health tones (shades of green and red)
  const tones = useMemo(() => {
    const netWorthLevel: HealthLevel =
      netWorth < 0 ? 'critical' : netWorth >= totalLiabilities && netWorth > 0 ? 'safe' : 'good';

    const runwayLevel: HealthLevel =
      spendingCapacity.runwayMonths >= 6
        ? 'safe'
        : spendingCapacity.runwayMonths >= 3
          ? 'good'
          : spendingCapacity.runwayMonths >= 1.5
            ? 'caution'
            : 'critical';

    const spendRatio = periodStats.income > 0 ? periodStats.expenses / periodStats.income : 0;
    const spendingLevel: HealthLevel =
      periodStats.income <= 0
        ? 'neutral'
        : spendRatio > 1
          ? 'critical'
          : spendRatio > 0.85
            ? 'caution'
            : spendRatio <= 0.7
              ? 'good'
              : 'neutral';

    const savingsLevel: HealthLevel =
      periodStats.savingsRate >= 20
        ? 'safe'
        : periodStats.savingsRate >= 10
          ? 'good'
          : periodStats.savingsRate >= 0
            ? 'caution'
            : 'critical';

    const debtToAssets = totalAssets > 0 ? debtSummary.totalPrincipal / totalAssets : debtSummary.totalPrincipal > 0 ? 2 : 0;
    const liabilitiesLevel: HealthLevel =
      debtSummary.totalPrincipal === 0
        ? 'safe'
        : debtToAssets <= 0.35
          ? 'good'
          : debtToAssets <= 0.75
            ? 'caution'
            : 'critical';

    const interestRatio =
      debtSummary.totalPrincipal > 0 ? debtSummary.totalInterest / debtSummary.totalPrincipal : 0;
    const interestLevel: HealthLevel =
      debtSummary.totalInterest === 0 ? 'safe' : interestRatio < 0.15 ? 'caution' : 'critical';

    const emiRatio =
      spendingCapacity.baselineMonthlyIncome > 0
        ? debtSummary.totalMonthlyEmi / spendingCapacity.baselineMonthlyIncome
        : debtSummary.totalMonthlyEmi > 0
          ? 1
          : 0;
    const emiLevel: HealthLevel =
      debtSummary.totalMonthlyEmi === 0
        ? 'safe'
        : emiRatio <= 0.2
          ? 'good'
          : emiRatio <= 0.35
            ? 'caution'
            : 'critical';

    const hasRateTooLow = debtSummary.rows.some((r) => r.rateTooLow);
    const payoffLevel: HealthLevel =
      debtSummary.rows.length === 0
        ? 'safe'
        : hasRateTooLow || debtSummary.maxMonthsLeft > 60
          ? 'critical'
          : debtSummary.maxMonthsLeft > 24
            ? 'caution'
            : 'good';

    const safeSpendRatio =
      spendingCapacity.baselineMonthlyIncome > 0
        ? spendingCapacity.safeMonthlySpend / spendingCapacity.baselineMonthlyIncome
        : spendingCapacity.safeMonthlySpend < 0
          ? -1
          : 0;
    const safeSpendLevel: HealthLevel =
      spendingCapacity.safeMonthlySpend < 0
        ? 'critical'
        : safeSpendRatio >= 0.25
          ? 'safe'
          : safeSpendRatio >= 0.1
            ? 'good'
            : 'caution';

    return {
      netWorth: getHealthTone(netWorthLevel),
      runway: getHealthTone(runwayLevel),
      spending: getHealthTone(spendingLevel),
      savings: getHealthTone(savingsLevel),
      liabilities: getHealthTone(liabilitiesLevel),
      interest: getHealthTone(interestLevel),
      emi: getHealthTone(emiLevel),
      payoff: getHealthTone(payoffLevel),
      safeSpend: getHealthTone(safeSpendLevel),
    };
  }, [
    netWorth,
    totalLiabilities,
    totalAssets,
    spendingCapacity.runwayMonths,
    spendingCapacity.baselineMonthlyIncome,
    spendingCapacity.safeMonthlySpend,
    periodStats.income,
    periodStats.expenses,
    periodStats.savingsRate,
    debtSummary,
  ]);

  return (
    <div className="space-y-6">
      {/* Minimal editorial quote & geometric wave design */}
      <QuoteBanner />

      {/* Period Switcher Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center p-1 bg-[#E9ECEF] rounded-md">
          {(['monthly', 'quarterly', 'yearly'] as const).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => onPeriodChange(p)}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-[4px] capitalize transition-colors whitespace-nowrap ${
                period === p
                  ? 'bg-white text-[#0F172A] shadow-xs'
                  : 'text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              {p}
            </button>
          ))}
        </div>

        <p className="text-xs text-[#64748B]">
          Showing <span className="font-medium text-[#0F172A]">{periodLabel}</span> · {currency.code}
        </p>
      </div>

      {/* Primary KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className={`border rounded-lg p-5 transition-colors ${tones.netWorth.card}`}>
          <div className="flex items-baseline justify-between gap-2">
            <p className={`text-xs font-medium ${tones.netWorth.label}`}>Net worth</p>
            <span className={`text-[11px] font-medium ${tones.netWorth.subtext}`}>
              {netWorth < 0 ? 'Deficit' : tones.netWorth.statusText}
            </span>
          </div>
          <p className={`text-lg font-semibold font-money mt-1.5 tracking-tight ${tones.netWorth.value}`}>
            {formatMoney(netWorth)}
          </p>
          <p className={`text-xs mt-2 font-money ${tones.netWorth.subtext}`}>
            Assets {formatCompactMoney(totalAssets)} · Debt {formatCompactMoney(totalLiabilities)}
          </p>
        </div>

        <div className={`border rounded-lg p-5 transition-colors ${tones.runway.card}`}>
          <div className="flex items-baseline justify-between gap-2">
            <p className={`text-xs font-medium ${tones.runway.label}`}>
              Income · {periodShortLabel}
            </p>
            <span className={`text-[11px] font-medium ${tones.runway.subtext}`}>
              {spendingCapacity.runwayMonths >= 6
                ? 'Safe buffer'
                : spendingCapacity.runwayMonths >= 3
                  ? 'Adequate'
                  : spendingCapacity.runwayMonths >= 1.5
                    ? 'Tight'
                    : 'Low runway'}
            </span>
          </div>
          <p className={`text-lg font-semibold font-money mt-1.5 tracking-tight ${tones.runway.value}`}>
            {formatMoney(periodStats.income)}
          </p>
          <p className={`text-xs mt-2 font-money ${tones.runway.subtext}`}>
            Cash {formatCompactMoney(cashLiquid)} · Runway{' '}
            {spendingCapacity.runwayMonths >= 999
              ? '99+ mo'
              : `${spendingCapacity.runwayMonths.toFixed(1)} mo`}
          </p>
        </div>

        <div className={`border rounded-lg p-5 transition-colors ${tones.spending.card}`}>
          <div className="flex items-baseline justify-between gap-2">
            <p className={`text-xs font-medium ${tones.spending.label}`}>
              Spending · {periodShortLabel}
            </p>
            <span className={`text-[11px] font-medium ${tones.spending.subtext}`}>
              {periodStats.income <= 0
                ? 'No inflow'
                : periodStats.expenses > periodStats.income
                  ? 'Overspent'
                  : periodStats.expenses / periodStats.income > 0.85
                    ? 'High spend'
                    : 'Controlled'}
            </span>
          </div>
          <p className={`text-lg font-semibold font-money mt-1.5 tracking-tight ${tones.spending.value}`}>
            {formatMoney(periodStats.expenses)}
          </p>
          <p className={`text-xs mt-2 ${tones.spending.subtext}`}>
            {periodStats.count} entries in {periodLabel}
          </p>
        </div>

        <div className={`border rounded-lg p-5 transition-colors ${tones.savings.card}`}>
          <div className="flex items-baseline justify-between gap-2">
            <p className={`text-xs font-medium ${tones.savings.label}`}>
              Savings rate · {periodShortLabel}
            </p>
            <span className={`text-[11px] font-medium ${tones.savings.subtext}`}>
              {periodStats.savingsRate >= 20
                ? 'Strong'
                : periodStats.savingsRate >= 10
                  ? 'On track'
                  : periodStats.savingsRate >= 0
                    ? 'Low'
                    : 'Negative'}
            </span>
          </div>
          <p className={`text-lg font-semibold font-money mt-1.5 tracking-tight ${tones.savings.value}`}>
            {periodStats.savingsRate}%
          </p>
          <p className={`text-xs mt-2 font-money ${tones.savings.subtext}`}>
            Net {formatMoney(periodStats.net, true)}
          </p>
        </div>
      </div>

      {/* Liabilities, Interest, EMI, Payoff Date & Safe Monthly Spend */}
      <div className="bg-white border border-[#E6E8EE] rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E6E8EE] flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-[#0F172A]">
              Liabilities, EMI payoff & monthly spend capacity
            </h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              Calculated from active loan balances, APR interest rates, monthly EMIs, bills, and savings pace
            </p>
          </div>
          <div className="flex items-center gap-4 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('salary')}
              className="text-xs font-medium text-[#0F5132] hover:underline whitespace-nowrap"
            >
              Salary plan
            </button>
            <button
              type="button"
              onClick={() => onNavigate('accounts')}
              className="text-xs font-medium text-[#0F5132] hover:underline whitespace-nowrap"
            >
              Edit loans & APR
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-[#E6E8EE]">
          <div className={`p-5 ${tones.liabilities.cell}`}>
            <p className={`text-xs font-medium ${tones.liabilities.label}`}>Total liabilities</p>
            <p className={`text-base font-semibold font-money mt-1 ${tones.liabilities.value}`}>
              {formatMoneyWhole(debtSummary.totalPrincipal)}
            </p>
            <p className={`text-[11px] mt-1 ${tones.liabilities.subtext}`}>
              {debtSummary.rows.length} active {debtSummary.rows.length === 1 ? 'account' : 'accounts'} · {tones.liabilities.statusText}
            </p>
          </div>

          <div className={`p-5 ${tones.interest.cell}`}>
            <p className={`text-xs font-medium ${tones.interest.label}`}>Remaining interest</p>
            <p className={`text-base font-semibold font-money mt-1 ${tones.interest.value}`}>
              {formatMoneyWhole(debtSummary.totalInterest)}
            </p>
            <p className={`text-[11px] mt-1 font-money ${tones.interest.subtext}`}>
              Payoff {formatCompactMoney(debtSummary.totalPrincipal + debtSummary.totalInterest)}
            </p>
          </div>

          <div className={`p-5 ${tones.emi.cell}`}>
            <p className={`text-xs font-medium ${tones.emi.label}`}>Total monthly EMI</p>
            <p className={`text-base font-semibold font-money mt-1 ${tones.emi.value}`}>
              {formatMoneyWhole(debtSummary.totalMonthlyEmi)}
            </p>
            <p className={`text-[11px] mt-1 ${tones.emi.subtext}`}>
              {spendingCapacity.baselineMonthlyIncome > 0
                ? `${Math.round((debtSummary.totalMonthlyEmi / spendingCapacity.baselineMonthlyIncome) * 100)}% of income`
                : 'Loans + card payoff plans'}
            </p>
          </div>

          <div className={`p-5 ${tones.payoff.cell}`}>
            <p className={`text-xs font-medium ${tones.payoff.label}`}>Debt-free date</p>
            <p className={`text-base font-semibold font-money mt-1 ${tones.payoff.value}`}>
              {debtSummary.debtFreeLabel}
            </p>
            <p className={`text-[11px] mt-1 ${tones.payoff.subtext}`}>
              {formatDurationCompact(debtSummary.maxMonthsLeft)} remaining
            </p>
          </div>

          <div className={`p-5 ${tones.safeSpend.cell}`}>
            <p className={`text-xs font-medium ${tones.safeSpend.label}`}>Safe monthly spend</p>
            <p className={`text-base font-semibold font-money mt-1 ${tones.safeSpend.value}`}>
              {formatMoneyWhole(spendingCapacity.safeMonthlySpend)}
            </p>
            <p className={`text-[11px] mt-1 ${tones.safeSpend.subtext}`}>
              {spendingCapacity.safeMonthlySpend < 0 ? 'Overcommitted' : 'Available for living & wants'}
            </p>
          </div>
        </div>

        {/* Formula Transparency Row */}
        <div className="px-5 py-3 bg-[#F8F9FB] border-t border-[#E6E8EE] flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#475569] font-money">
          <span>Monthly income {formatMoneyWhole(spendingCapacity.baselineMonthlyIncome)}</span>
          <span aria-hidden="true">−</span>
          <span>EMI {formatMoneyWhole(spendingCapacity.monthlyLoanEmi)}</span>
          <span aria-hidden="true">−</span>
          <span>Bills {formatMoneyWhole(spendingCapacity.monthlyFixedBills)}</span>
          <span aria-hidden="true">−</span>
          <span>Goal savings {formatMoneyWhole(spendingCapacity.goalReserve)}</span>
          <span aria-hidden="true">=</span>
          <span className={`font-semibold ${tones.safeSpend.label}`}>
            {formatMoneyWhole(spendingCapacity.safeMonthlySpend)}/mo
          </span>
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
        <div className="xl:col-span-7 bg-white border border-[#E6E8EE] rounded-lg p-5 flex flex-col">
          <div className="flex items-center justify-between gap-4 mb-4">
            <div>
              <h2 className="text-sm font-semibold text-[#0F172A]">
                {period === 'monthly'
                  ? 'Cash flow (6 months)'
                  : period === 'quarterly'
                    ? 'Cash flow (4 quarters)'
                    : 'Cash flow (Yearly)'}
              </h2>
              <p className="text-xs text-[#64748B] mt-0.5">
                Income compared with spending in {currency.code}
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs text-[#475569] shrink-0">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-[2px] bg-[#0F5132]" />
                Income
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-[2px] bg-[#CBD5E1]" />
                Expenses
              </span>
            </div>
          </div>

          <div className="h-[250px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={cashFlowSeries}
                margin={{ top: 8, right: 4, left: -4, bottom: 0 }}
                barGap={4}
              >
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E6E8EE" />
                <XAxis
                  dataKey="label"
                  tick={{ fill: '#64748B', fontSize: 12 }}
                  axisLine={{ stroke: '#E6E8EE' }}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={(v) => formatCompactMoney(Number(v))}
                  tick={{ fill: '#64748B', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  formatter={(value) => formatMoneyWhole(Number(value))}
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    border: '1px solid #E6E8EE',
                    borderRadius: '6px',
                    fontSize: '12px',
                    fontFamily: 'IBM Plex Mono, monospace',
                  }}
                />
                <Bar dataKey="Income" fill="#0F5132" radius={[3, 3, 0, 0]} maxBarSize={36} />
                <Bar dataKey="Expenses" fill="#CBD5E1" radius={[3, 3, 0, 0]} maxBarSize={36} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="xl:col-span-5 bg-white border border-[#E6E8EE] rounded-lg p-5 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-sm font-semibold text-[#0F172A]">
                Top spending categories
              </h2>
              <p className="text-xs text-[#64748B] mt-0.5">{periodLabel}</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('budgets')}
              className="text-xs font-medium text-[#0F5132] hover:underline whitespace-nowrap"
            >
              Budgets
            </button>
          </div>

          {periodStats.categories.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center py-8 text-center">
              <p className="text-sm text-[#475569]">No expenses logged for {periodLabel}.</p>
              <button
                type="button"
                onClick={onAddTransaction}
                className="mt-3 text-xs font-medium text-[#0F5132] hover:underline"
              >
                Log first entry
              </button>
            </div>
          ) : (
            <div className="space-y-3.5 flex-1">
              {periodStats.categories.map((cat) => (
                <div key={cat.name} className="space-y-1.5">
                  <div className="flex items-baseline justify-between gap-2 text-xs">
                    <span className="font-medium text-[#0F172A] truncate">{cat.name}</span>
                    <span className="text-[#475569] font-money whitespace-nowrap">
                      {formatMoney(cat.total)} · {cat.pct}%
                    </span>
                  </div>
                  <div className="h-2 w-full bg-[#F2F4F7] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#0F5132] rounded-full"
                      style={{ width: `${Math.min(100, Math.max(4, cat.pct))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Split Row */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
        <div className="xl:col-span-7 bg-white border border-[#E6E8EE] rounded-lg overflow-hidden flex flex-col">
          <div className="px-5 py-4 border-b border-[#E6E8EE] flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-[#0F172A]">
              Recent transactions · {periodShortLabel}
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('transactions')}
              className="flex items-center gap-1 text-xs font-medium text-[#0F5132] hover:underline whitespace-nowrap"
            >
              View ledger
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {recentTransactions.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm text-[#475569]">
                No transactions recorded for {periodLabel}.
              </p>
              <button
                type="button"
                onClick={onAddTransaction}
                className="mt-3 px-3.5 py-2 text-xs font-medium text-white bg-[#0F5132] hover:bg-[#0B3E26] rounded-md transition-colors"
              >
                Add transaction
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <tbody className="divide-y divide-[#E6E8EE]">
                  {recentTransactions.map((tx) => (
                    <tr key={tx.id} className="hover:bg-[#F8F9FB] transition-colors">
                      <td className="px-5 py-3">
                        <p className="font-medium text-[#0F172A] text-[13px] truncate max-w-[240px]">
                          {tx.description}
                        </p>
                        <p className="text-xs text-[#64748B] mt-0.5">
                          {tx.category} · {accountNameById[tx.accountId] ?? 'Account'}
                          {tx.status === 'pending' ? ' · Pending' : ''}
                        </p>
                      </td>
                      <td className="px-3 py-3 text-xs text-[#64748B] font-money whitespace-nowrap text-right hidden sm:table-cell">
                        {formatShortDateUS(tx.date)}
                      </td>
                      <td
                        className={`px-5 py-3 text-[13px] font-medium font-money whitespace-nowrap text-right ${
                          tx.type === 'income'
                            ? 'text-[#15803D]'
                            : tx.type === 'transfer'
                              ? 'text-[#64748B]'
                              : 'text-[#0F172A]'
                        }`}
                      >
                        {tx.type === 'income'
                          ? `+${formatMoney(tx.amount)}`
                          : tx.type === 'expense'
                            ? `−${formatMoney(tx.amount)}`
                            : formatMoney(tx.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="xl:col-span-5 flex flex-col gap-4">
          <div className="bg-white border border-[#E6E8EE] rounded-lg p-5">
            <div className="flex items-center justify-between gap-2 mb-3.5">
              <h2 className="text-sm font-semibold text-[#0F172A]">Upcoming bills</h2>
              <button
                type="button"
                onClick={() => onNavigate('subscriptions')}
                className="text-xs font-medium text-[#0F5132] hover:underline whitespace-nowrap"
              >
                Manage
              </button>
            </div>
            {upcomingBills.length === 0 ? (
              <p className="text-xs text-[#64748B] py-2">No active recurring bills.</p>
            ) : (
              <div className="divide-y divide-[#E6E8EE]">
                {upcomingBills.map((sub) => {
                  const days = daysUntilDate(sub.nextBillingDate);
                  return (
                    <div
                      key={sub.id}
                      className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-[13px] font-medium text-[#0F172A] truncate">
                          {sub.name}
                        </p>
                        <p className="text-xs text-[#64748B]">
                          {formatShortDateUS(sub.nextBillingDate)}
                          {days >= 0 && days <= 14 ? ` · in ${days}d` : ''} · {sub.cycle}
                        </p>
                      </div>
                      <span className="text-[13px] font-medium text-[#0F172A] font-money whitespace-nowrap">
                        {formatMoney(sub.amount)}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="bg-white border border-[#E6E8EE] rounded-lg p-5 flex-1">
            <div className="flex items-center justify-between gap-2 mb-3.5">
              <h2 className="text-sm font-semibold text-[#0F172A]">Savings goals</h2>
              <button
                type="button"
                onClick={() => onNavigate('goals')}
                className="text-xs font-medium text-[#0F5132] hover:underline whitespace-nowrap"
              >
                View all
              </button>
            </div>
            {goals.length === 0 ? (
              <p className="text-xs text-[#64748B] py-2">No savings goals yet.</p>
            ) : (
              <div className="space-y-3.5">
                {goals.slice(0, 3).map((g) => {
                  const pct = Math.min(100, Math.round((g.currentAmount / g.targetAmount) * 100));
                  return (
                    <div key={g.id} className="space-y-1.5">
                      <div className="flex items-baseline justify-between gap-2 text-xs">
                        <span className="font-medium text-[#0F172A] truncate">{g.name}</span>
                        <span className="text-[#475569] font-money whitespace-nowrap">
                          {formatCompactMoney(g.currentAmount)} / {formatCompactMoney(g.targetAmount)}
                        </span>
                      </div>
                      <div className="h-1.5 w-full bg-[#F2F4F7] rounded-full overflow-hidden">
                        <div
                          className="h-full bg-[#0F5132] rounded-full"
                          style={{ width: `${Math.max(3, pct)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
