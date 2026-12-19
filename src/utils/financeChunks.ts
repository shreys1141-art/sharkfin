import {
  Account,
  ACCOUNT_TYPE_LABELS,
  Budget,
  Goal,
  Holding,
  IncomeSource,
  SalaryPlanConfig,
  Subscription,
  Transaction,
} from '../types/finance';
import { formatDurationCompact, summarizeLiabilities } from './amortization';
import { formatMonthLabel, getMonthlyEquivalent, monthsUntilDate, shiftMonth } from './format';

export interface KnowledgeChunk {
  id: string;
  source: string;
  title: string;
  text: string;
}

export interface ChunkBuildInput {
  profileLabel: string;
  currencyCode: string;
  selectedMonth: string;
  accounts: Account[];
  holdings: Holding[];
  transactions: Transaction[];
  budgets: Budget[];
  subscriptions: Subscription[];
  goals: Goal[];
  salaryPlan: SalaryPlanConfig;
  incomeSources: IncomeSource[];
  formatMoney: (usd: number) => string;
  formatMoneyWhole: (usd: number) => string;
}

export function buildFinanceKnowledgeChunks(input: ChunkBuildInput): KnowledgeChunk[] {
  const {
    profileLabel,
    currencyCode,
    selectedMonth,
    accounts,
    holdings,
    transactions,
    budgets,
    subscriptions,
    goals,
    salaryPlan,
    incomeSources,
    formatMoney,
    formatMoneyWhole,
  } = input;

  const chunks: KnowledgeChunk[] = [];
  const debtSummary = summarizeLiabilities(accounts);

  // Core overview snapshot
  let totalAssets = 0;
  let totalLiabilities = 0;
  let liquidCash = 0;
  for (const a of accounts) {
    if (a.balance >= 0) totalAssets += a.balance;
    else totalLiabilities += Math.abs(a.balance);
    if (a.type === 'checking' || a.type === 'savings') liquidCash += a.balance;
  }
  const netWorth = totalAssets - totalLiabilities;

  const monthTx = transactions.filter((t) => t.date.startsWith(selectedMonth));
  const monthIncome = monthTx.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0);
  const monthExpenses = monthTx.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0);
  let baselineIncome = monthIncome;
  if (baselineIncome <= 0) {
    const recent = [-1, -2, -3]
      .map((o) =>
        transactions
          .filter((t) => t.type === 'income' && t.date.startsWith(shiftMonth(selectedMonth, o)))
          .reduce((s, t) => s + t.amount, 0)
      )
      .filter((v) => v > 0);
    baselineIncome = recent.length > 0 ? recent.reduce((a, b) => a + b, 0) / recent.length : 0;
  }

  const monthlyLoanEmi = debtSummary.rows
    .filter((r) => r.type === 'loan' || r.apr > 0)
    .reduce((s, r) => s + r.monthlyEmi, 0);
  const monthlyBills = subscriptions
    .filter((s) => s.active)
    .reduce((s, x) => s + getMonthlyEquivalent(x.amount, x.cycle), 0);
  const goalPace = Math.min(
    goals.reduce((s, g) => s + Math.max(0, g.targetAmount - g.currentAmount) / monthsUntilDate(g.targetDate), 0),
    baselineIncome > 0 ? baselineIncome * 0.25 : Infinity
  );
  const safeMonthlySpend = baselineIncome - monthlyLoanEmi - monthlyBills - (Number.isFinite(goalPace) ? goalPace : 0);
  const monthlyBurn = monthlyLoanEmi + monthlyBills;
  const runwayMonths = monthlyBurn > 0 ? liquidCash / monthlyBurn : liquidCash > 0 ? 999 : 0;

  chunks.push({
    id: 'overview_snapshot',
    source: 'Overview',
    title: `Financial Snapshot (${formatMonthLabel(selectedMonth)})`,
    text: [
      `Profile: ${profileLabel}. Display currency: ${currencyCode}.`,
      `Net worth: ${formatMoney(netWorth)} (Assets: ${formatMoney(totalAssets)}, Liabilities: ${formatMoney(totalLiabilities)}).`,
      `Liquid cash (checking + savings/FD): ${formatMoney(liquidCash)}. Estimated cash runway covering EMIs and fixed bills: ${runwayMonths >= 999 ? '99+ months' : `${runwayMonths.toFixed(1)} months`}.`,
      `${formatMonthLabel(selectedMonth)} income: ${formatMoney(monthIncome)}, spending: ${formatMoney(monthExpenses)}, net cash flow: ${formatMoney(monthIncome - monthExpenses)}.`,
      `Safe monthly discretionary spend: ${formatMoneyWhole(safeMonthlySpend)} (Baseline income ${formatMoneyWhole(baselineIncome)} minus loan EMI ${formatMoneyWhole(monthlyLoanEmi)}, active bills ${formatMoneyWhole(monthlyBills)}, goal pace ${formatMoneyWhole(Number.isFinite(goalPace) ? goalPace : 0)}).`,
      `Total debt principal: ${formatMoneyWhole(debtSummary.totalPrincipal)}, remaining interest: ${formatMoneyWhole(debtSummary.totalInterest)}, total monthly EMI (all debt accounts): ${formatMoneyWhole(debtSummary.totalMonthlyEmi)}, estimated debt-free date: ${debtSummary.debtFreeLabel} (${formatDurationCompact(debtSummary.maxMonthsLeft)}).`,
    ].join(' '),
  });

  // Salary plan & income sources
  const activeIncome = incomeSources
    .filter((i) => i.status === 'Active')
    .reduce((s, i) => s + (i.frequency === 'Weekly' ? i.monthlyAmount * 4.33 : i.frequency === 'One-time' ? i.monthlyAmount / 12 : i.monthlyAmount), 0);
  const survivalSalary = monthlyLoanEmi + salaryPlan.essentialExpenses;
  const comfortableSalary =
    survivalSalary + salaryPlan.personalExpenses + salaryPlan.savingsAllocation + salaryPlan.emergencyBuffer;

  chunks.push({
    id: 'salary_plan',
    source: 'Salary Plan',
    title: 'Comfortable Living Salary & Income Streams',
    text: [
      `Minimum survival salary: ${formatMoneyWhole(survivalSalary)}/mo (loan EMI ${formatMoneyWhole(monthlyLoanEmi)} + essentials ${formatMoneyWhole(salaryPlan.essentialExpenses)}).`,
      `Comfortable living salary: ${formatMoneyWhole(comfortableSalary)}/mo (adds personal ${formatMoneyWhole(salaryPlan.personalExpenses)}, savings ${formatMoneyWhole(salaryPlan.savingsAllocation)}, emergency buffer ${formatMoneyWhole(salaryPlan.emergencyBuffer)}).`,
      `Target salary: ${formatMoneyWhole(salaryPlan.targetSalary)}/mo. Active monthly income from income sources: ${formatMoneyWhole(activeIncome)}/mo.`,
      `Gap to comfortable living: ${formatMoneyWhole(comfortableSalary - activeIncome)}/mo.`,
      `Income streams: ${incomeSources.map((s) => `${s.source} (${s.type}, ${s.frequency}, ${s.status}, ${formatMoneyWhole(s.monthlyAmount)})`).join('; ') || 'none'}.`,
    ].join(' '),
  });

  // Accounts & debt payoff rows
  for (const a of accounts) {
    const rateMatch = (a.rateLabel ?? '').match(/(\d+(?:\.\d+)?)\s*%/);
    const rate = rateMatch ? parseFloat(rateMatch[1]) : 0;
    const annualYield = a.balance > 0 && rate > 0 ? a.balance * (rate / 100) : 0;
    const payoff = debtSummary.rows.find((r) => r.id === a.id);

    chunks.push({
      id: `acc_${a.id}`,
      source: 'Accounts',
      title: `${a.name} (${a.institution})`,
      text: [
        `Type: ${ACCOUNT_TYPE_LABELS[a.type]}. Balance: ${formatMoney(a.balance)}. Tag: ${a.rateLabel || 'none'}.`,
        annualYield > 0 ? `Projected interest earned: ${formatMoney(annualYield / 365)}/day (${formatMoney(annualYield)}/year).` : '',
        payoff
          ? `Loan/Debt payoff: APR ${payoff.apr.toFixed(2)}%, monthly EMI ${formatMoney(payoff.monthlyEmi)}, remaining interest ${formatMoney(payoff.totalInterestRemaining)}, total future payments ${formatMoney(payoff.principal + payoff.totalInterestRemaining)}, time remaining ${formatDurationCompact(payoff.monthsRemaining)}, payoff date ${payoff.payoffDateLabel}.`
          : '',
      ]
        .filter(Boolean)
        .join(' '),
    });
  }

  // Investments & holdings (summary + per-holding chunks for precise RAG)
  if (holdings.length > 0) {
    const totalInvested = holdings.reduce((s, h) => s + h.quantity * h.avgCost, 0);
    const totalValue = holdings.reduce((s, h) => s + h.quantity * h.currentPrice, 0);
    chunks.push({
      id: 'holdings_summary',
      source: 'Investments',
      title: 'Portfolio Summary (Stocks, Gold, Funds)',
      text: [
        `Total invested: ${formatMoney(totalInvested)}.`,
        `Current portfolio value: ${formatMoney(totalValue)}.`,
        `Unrealized P&L: ${formatMoney(totalValue - totalInvested)} (${totalInvested > 0 ? (((totalValue - totalInvested) / totalInvested) * 100).toFixed(1) : '0.0'}%).`,
        `Total holdings count: ${holdings.length}.`,
      ].join(' '),
    });
    for (const h of holdings) {
      const cost = h.quantity * h.avgCost;
      const val = h.quantity * h.currentPrice;
      const pnl = val - cost;
      const pct = cost > 0 ? ((pnl / cost) * 100).toFixed(1) : '0.0';
      chunks.push({
        id: `holding_${h.id}`,
        source: 'Investments',
        title: `${h.name} (${h.symbol} · ${h.platform})`,
        text: `Instrument: ${h.name} (${h.symbol}), asset class ${h.assetClass}, broker ${h.platform}, market ${h.market}. Quantity: ${h.quantity}, avg cost ${formatMoney(h.avgCost)}, current price ${formatMoney(h.currentPrice)}. Value: ${formatMoney(val)}, unrealized P&L: ${formatMoney(pnl)} (${pct}%).`,
      });
    }
  }

  // Budgets vs actual spending (summary + per-category chunks)
  if (budgets.length > 0) {
    const spendByCat: Record<string, number> = {};
    for (const t of monthTx) {
      if (t.type === 'expense') spendByCat[t.category] = (spendByCat[t.category] ?? 0) + t.amount;
    }
    const totalLimit = budgets.reduce((s, b) => s + b.monthlyLimit, 0);
    const totalSpent = budgets.reduce((s, b) => s + (spendByCat[b.category] ?? 0), 0);
    chunks.push({
      id: 'budgets_summary',
      source: 'Budgets',
      title: `Monthly Budget Totals (${formatMonthLabel(selectedMonth)})`,
      text: `Total monthly budget: ${formatMoney(totalLimit)}. Actual spent: ${formatMoney(totalSpent)}. Remaining budget: ${formatMoney(totalLimit - totalSpent)}.`,
    });
    for (const b of budgets) {
      const spent = spendByCat[b.category] ?? 0;
      const rem = b.monthlyLimit - spent;
      const pct = b.monthlyLimit > 0 ? Math.round((spent / b.monthlyLimit) * 100) : 0;
      chunks.push({
        id: `budget_${b.id}`,
        source: 'Budgets',
        title: `Budget · ${b.category}`,
        text: `${b.category} budget for ${formatMonthLabel(selectedMonth)}: spent ${formatMoney(spent)} of ${formatMoney(b.monthlyLimit)} limit (${pct}% used). ${rem >= 0 ? `${formatMoney(rem)} remaining.` : `${formatMoney(Math.abs(rem))} over budget.`}`,
      });
    }
  }

  // Subscriptions (summary + individual recurring bills)
  if (subscriptions.length > 0) {
    chunks.push({
      id: 'subscriptions_summary',
      source: 'Subscriptions',
      title: 'Recurring Bills & Subscriptions Summary',
      text: `Active monthly run rate: ${formatMoney(monthlyBills)}/mo (${formatMoney(monthlyBills * 12)}/yr). Active bills count: ${subscriptions.filter((s) => s.active).length}.`,
    });
    for (const s of subscriptions) {
      chunks.push({
        id: `sub_${s.id}`,
        source: 'Subscriptions',
        title: `${s.name} (${s.cycle})`,
        text: `Recurring bill: ${s.name}, category ${s.category}. Amount: ${formatMoney(s.amount)}/${s.cycle}. Status: ${s.active ? 'active' : 'paused'}. Next due date: ${s.nextBillingDate}.`,
      });
    }
  }

  // Goals (summary + individual goal chunks)
  if (goals.length > 0) {
    const totalTarget = goals.reduce((s, g) => s + g.targetAmount, 0);
    const totalSaved = goals.reduce((s, g) => s + g.currentAmount, 0);
    chunks.push({
      id: 'goals_summary',
      source: 'Goals',
      title: 'Financial Goals Summary',
      text: `Combined goal progress: ${formatMoneyWhole(totalSaved)} saved of ${formatMoneyWhole(totalTarget)} target (${totalTarget > 0 ? Math.round((totalSaved / totalTarget) * 100) : 0}% funded).`,
    });
    for (const g of goals) {
      const pct = g.targetAmount > 0 ? Math.round((g.currentAmount / g.targetAmount) * 100) : 0;
      const monthsLeft = monthsUntilDate(g.targetDate);
      const needPerMo = Math.max(0, g.targetAmount - g.currentAmount) / monthsLeft;
      chunks.push({
        id: `goal_${g.id}`,
        source: 'Goals',
        title: `Goal · ${g.name}`,
        text: `${g.name} (${g.category}): ${formatMoneyWhole(g.currentAmount)} / ${formatMoneyWhole(g.targetAmount)} (${pct}% funded). Target date: ${g.targetDate}. Monthly pace needed: ${formatMoneyWhole(needPerMo)}/mo.`,
      });
    }
  }

  // Recent transactions grouped compactly
  const sortedTx = [...transactions].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 20);
  if (sortedTx.length > 0) {
    chunks.push({
      id: 'recent_transactions',
      source: 'Transactions',
      title: `Recent Transactions (${sortedTx.length} entries)`,
      text: sortedTx
        .map((t) => `${t.date} | ${t.type.toUpperCase()} | ${t.description} (${t.category}) | ${formatMoney(t.amount)}`)
        .join('; '),
    });
  }

  return chunks;
}
