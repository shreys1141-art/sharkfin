import { FormEvent, useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import {
  Account,
  generateRecordId,
  IncomeFrequency,
  IncomeSource,
  IncomeSourceType,
  IncomeStatus,
  SalaryPlanConfig,
} from '../types/finance';
import { useCurrency } from '../utils/currency';
import { summarizeLiabilities } from '../utils/amortization';
import { getHealthTone } from '../utils/healthTone';

interface SalaryPlanViewProps {
  accounts: Account[];
  plan: SalaryPlanConfig;
  onUpdatePlan: (next: SalaryPlanConfig) => void;
  incomeSources: IncomeSource[];
  onAddIncomeSource: (item: IncomeSource) => void;
  onToggleIncomeStatus: (id: string) => void;
  onDeleteIncomeSource: (id: string) => void;
}

const SOURCE_TYPES: IncomeSourceType[] = ['Full Time', 'Freelance', 'Active', 'Expected', 'Other'];
const FREQUENCIES: IncomeFrequency[] = ['Monthly', 'Weekly', 'Irregular', 'One-time'];
const STATUSES: IncomeStatus[] = ['Active', 'Expected', 'Paused', 'No current income', 'Ended'];

function monthlyEquivalent(item: IncomeSource): number {
  if (item.status !== 'Active') return 0;
  if (item.frequency === 'Weekly') return item.monthlyAmount * 4.33;
  if (item.frequency === 'One-time') return item.monthlyAmount / 12;
  return item.monthlyAmount;
}

export function SalaryPlanView({
  accounts,
  plan,
  onUpdatePlan,
  incomeSources,
  onAddIncomeSource,
  onToggleIncomeStatus,
  onDeleteIncomeSource,
}: SalaryPlanViewProps) {
  const { currency, formatMoneyWhole, convertFromUSD, convertToUSD } = useCurrency();

  const [sourceName, setSourceName] = useState('');
  const [sourceType, setSourceType] = useState<IncomeSourceType>('Full Time');
  const [frequency, setFrequency] = useState<IncomeFrequency>('Monthly');
  const [status, setStatus] = useState<IncomeStatus>('Active');
  const [amountInput, setAmountInput] = useState('');
  const [adding, setAdding] = useState(false);

  const debtSummary = useMemo(() => summarizeLiabilities(accounts), [accounts]);

  const metrics = useMemo(() => {
    const loanEmi = debtSummary.rows
      .filter((r) => r.type === 'loan' || r.apr > 0)
      .reduce((s, r) => s + r.monthlyEmi, 0);
    const survivalSalary = loanEmi + plan.essentialExpenses;
    const comfortableSalary =
      survivalSalary + plan.personalExpenses + plan.savingsAllocation + plan.emergencyBuffer;
    const activeMonthlyIncome = incomeSources.reduce((s, item) => s + monthlyEquivalent(item), 0);
    const gapToComfortable = comfortableSalary - activeMonthlyIncome;
    const gapToTarget = Math.max(0, plan.targetSalary - activeMonthlyIncome);
    return {
      loanEmi,
      survivalSalary,
      comfortableSalary,
      activeMonthlyIncome,
      gapToComfortable,
      gapToTarget,
    };
  }, [debtSummary.rows, plan, incomeSources]);

  const handlePlanField = (key: keyof SalaryPlanConfig, rawValue: string) => {
    const parsed = parseFloat(rawValue);
    const usdVal = Number.isNaN(parsed) || parsed < 0 ? 0 : Math.round(convertToUSD(parsed) * 100) / 100;
    onUpdatePlan({ ...plan, [key]: usdVal });
  };

  const handleAddSource = (e: FormEvent) => {
    e.preventDefault();
    const numeric = parseFloat(amountInput);
    if (!sourceName.trim() || Number.isNaN(numeric) || numeric < 0) return;
    onAddIncomeSource({
      id: generateRecordId('inc'),
      source: sourceName.trim().slice(0, 60),
      type: sourceType,
      frequency,
      status,
      monthlyAmount: Math.round(convertToUSD(numeric) * 100) / 100,
    });
    setSourceName('');
    setAmountInput('');
    setAdding(false);
  };

  const planFields: {
    key: keyof SalaryPlanConfig;
    label: string;
    helper: string;
  }[] = [
    {
      key: 'essentialExpenses',
      label: 'Essential Monthly Expenses',
      helper: 'Rent, groceries, utilities, transit',
    },
    {
      key: 'personalExpenses',
      label: 'Personal Expenses',
      helper: 'Dining, shopping, hobbies, subscriptions',
    },
    {
      key: 'savingsAllocation',
      label: 'Savings & Investment Allocation',
      helper: 'SIPs, 401(k)/PPF, wealth building',
    },
    {
      key: 'emergencyBuffer',
      label: 'Emergency Buffer',
      helper: 'Monthly safety cushion contribution',
    },
    {
      key: 'targetSalary',
      label: 'Target Monthly Salary',
      helper: 'Goal take-home pay to aim for',
    },
  ];

  const comfortablePct =
    metrics.comfortableSalary > 0
      ? Math.min(100, Math.round((metrics.activeMonthlyIncome / metrics.comfortableSalary) * 100))
      : 0;

  const survivalTone = getHealthTone(
    metrics.activeMonthlyIncome >= metrics.survivalSalary * 1.2
      ? 'good'
      : metrics.activeMonthlyIncome >= metrics.survivalSalary
        ? 'caution'
        : 'critical'
  );
  const comfortableTone = getHealthTone(
    metrics.activeMonthlyIncome >= metrics.comfortableSalary
      ? 'safe'
      : metrics.activeMonthlyIncome >= metrics.survivalSalary
        ? 'caution'
        : 'critical'
  );
  const incomeTone = getHealthTone(
    metrics.activeMonthlyIncome >= metrics.comfortableSalary
      ? 'safe'
      : metrics.activeMonthlyIncome >= metrics.survivalSalary
        ? 'good'
        : metrics.activeMonthlyIncome > 0
          ? 'caution'
          : 'critical'
  );
  const gapTone = getHealthTone(
    metrics.gapToComfortable <= 0
      ? 'safe'
      : metrics.comfortableSalary > 0 && metrics.gapToComfortable / metrics.comfortableSalary <= 0.2
        ? 'caution'
        : 'critical'
  );

  return (
    <div className="space-y-6">
      {/* Header Summary Strip matching Notion Salary Card */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className={`border rounded-lg p-5 transition-colors ${survivalTone.card}`}>
          <div className="flex items-baseline justify-between gap-2">
            <p className={`text-xs font-medium ${survivalTone.label}`}>Minimum survival salary</p>
            <span className={`text-[11px] font-medium ${survivalTone.subtext}`}>
              {metrics.activeMonthlyIncome >= metrics.survivalSalary ? 'Covered' : 'Shortfall'}
            </span>
          </div>
          <p className={`text-lg font-semibold font-money mt-1.5 ${survivalTone.value}`}>
            {formatMoneyWhole(metrics.survivalSalary)}
          </p>
          <p className={`text-xs mt-1.5 font-money ${survivalTone.subtext}`}>
            EMI {formatMoneyWhole(metrics.loanEmi)} + essentials
          </p>
        </div>

        <div className={`border rounded-lg p-5 transition-colors ${comfortableTone.card}`}>
          <div className="flex items-baseline justify-between gap-2">
            <p className={`text-xs font-medium ${comfortableTone.label}`}>Comfortable living salary</p>
            <span className={`text-[11px] font-medium ${comfortableTone.subtext}`}>
              {metrics.activeMonthlyIncome >= metrics.comfortableSalary ? 'Met' : 'Gap'}
            </span>
          </div>
          <p className={`text-lg font-semibold font-money mt-1.5 ${comfortableTone.value}`}>
            {formatMoneyWhole(metrics.comfortableSalary)}
          </p>
          <p className={`text-xs mt-1.5 ${comfortableTone.subtext}`}>
            Includes personal, savings & buffer
          </p>
        </div>

        <div className={`border rounded-lg p-5 transition-colors ${incomeTone.card}`}>
          <div className="flex items-baseline justify-between gap-2">
            <p className={`text-xs font-medium ${incomeTone.label}`}>Active monthly income</p>
            <span className={`text-[11px] font-medium ${incomeTone.subtext}`}>
              {incomeTone.statusText}
            </span>
          </div>
          <p className={`text-lg font-semibold font-money mt-1.5 ${incomeTone.value}`}>
            {formatMoneyWhole(metrics.activeMonthlyIncome)}
          </p>
          <p className={`text-xs mt-1.5 ${incomeTone.subtext}`}>
            {incomeSources.filter((s) => s.status === 'Active').length} active income streams
          </p>
        </div>

        <div className={`border rounded-lg p-5 transition-colors ${gapTone.card}`}>
          <div className="flex items-baseline justify-between gap-2">
            <p className={`text-xs font-medium ${gapTone.label}`}>
              {metrics.gapToComfortable > 0 ? 'Still needed (comfortable)' : 'Monthly surplus'}
            </p>
            <span className={`text-[11px] font-medium ${gapTone.subtext}`}>
              {metrics.gapToComfortable > 0 ? 'Short' : 'Surplus'}
            </span>
          </div>
          <p className={`text-lg font-semibold font-money mt-1.5 ${gapTone.value}`}>
            {formatMoneyWhole(Math.abs(metrics.gapToComfortable))}
          </p>
          <div className="mt-2 flex items-center gap-2">
            <div className="h-1.5 flex-1 bg-white/70 rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full ${gapTone.bar}`}
                style={{ width: `${comfortablePct}%` }}
              />
            </div>
            <span className={`text-[11px] font-money whitespace-nowrap ${gapTone.subtext}`}>
              {comfortablePct}% covered
            </span>
          </div>
        </div>
      </div>

      {/* Editable Salary Plan Inputs */}
      <div className="bg-white border border-[#E6E8EE] rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E6E8EE] flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-[#0F172A]">Comfortable Living Salary Plan</h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              Survival covers live Loan EMIs ({formatMoneyWhole(metrics.loanEmi)}/mo) and essentials. Comfortable adds personal spending, savings, and an emergency buffer.
            </p>
          </div>
          <span className="text-xs font-medium text-[#475569] font-money">
            Target gap: {metrics.gapToTarget > 0 ? formatMoneyWhole(metrics.gapToTarget) : 'Reached'}
          </span>
        </div>

        <div className="p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {planFields.map((field) => (
            <div key={field.key}>
              <label
                htmlFor={`sp-${field.key}`}
                className="block text-xs font-medium text-[#0F172A] mb-1"
              >
                {field.label} ({currency.code})
              </label>
              <input
                id={`sp-${field.key}`}
                type="number"
                min="0"
                step="10"
                value={Math.round(convertFromUSD(plan[field.key]))}
                onChange={(e) => handlePlanField(field.key, e.target.value)}
                className="w-full h-10 px-3 text-sm font-money bg-white border border-[#D0D5DD] rounded-md text-[#0F172A]"
              />
              <p className="text-[11px] text-[#64748B] mt-1">{field.helper}</p>
            </div>
          ))}

          <div className="p-4 bg-[#F8F9FB] border border-[#E6E8EE] rounded-md flex flex-col justify-center">
            <p className="text-[11px] font-medium text-[#64748B] uppercase tracking-wider">
              Live Loan EMI Rollup
            </p>
            <p className="text-lg font-semibold text-[#0F172A] font-money mt-1">
              {formatMoneyWhole(metrics.loanEmi)} / mo
            </p>
            <p className="text-[11px] text-[#64748B] mt-0.5">
              Synced automatically from Accounts & Loans
            </p>
          </div>
        </div>
      </div>

      {/* Income Sources Table (matching Notion Income Sources DB) */}
      <div className="bg-white border border-[#E6E8EE] rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E6E8EE] flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-[#0F172A]">Income Sources</h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              Track salary, freelance retainers, dividends, and expected inflows
            </p>
          </div>
          <button
            type="button"
            onClick={() => setAdding((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#0F5132] hover:bg-[#0B3E26] rounded-md whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            {adding ? 'Close form' : 'Add source'}
          </button>
        </div>

        {adding && (
          <form
            onSubmit={handleAddSource}
            className="p-5 bg-[#F8F9FB] border-b border-[#E6E8EE] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end"
          >
            <div className="lg:col-span-2">
              <label htmlFor="inc-src" className="block text-[11px] font-medium text-[#475569] mb-1">
                Source name
              </label>
              <input
                id="inc-src"
                type="text"
                required
                value={sourceName}
                onChange={(e) => setSourceName(e.target.value)}
                placeholder="e.g., Full-time Salary, Design Retainer"
                className="w-full h-9 px-3 text-xs bg-white border border-[#D0D5DD] rounded-md"
              />
            </div>
            <div>
              <label htmlFor="inc-type" className="block text-[11px] font-medium text-[#475569] mb-1">
                Type
              </label>
              <select
                id="inc-type"
                value={sourceType}
                onChange={(e) => setSourceType(e.target.value as IncomeSourceType)}
                className="w-full h-9 px-2 text-xs bg-white border border-[#D0D5DD] rounded-md"
              >
                {SOURCE_TYPES.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="inc-freq" className="block text-[11px] font-medium text-[#475569] mb-1">
                Frequency
              </label>
              <select
                id="inc-freq"
                value={frequency}
                onChange={(e) => setFrequency(e.target.value as IncomeFrequency)}
                className="w-full h-9 px-2 text-xs bg-white border border-[#D0D5DD] rounded-md"
              >
                {FREQUENCIES.map((f) => (
                  <option key={f} value={f}>{f}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="inc-amt" className="block text-[11px] font-medium text-[#475569] mb-1">
                Amount ({currency.code})
              </label>
              <input
                id="inc-amt"
                type="number"
                required
                min="0"
                step="1"
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                placeholder="0"
                className="w-full h-9 px-3 text-xs font-money bg-white border border-[#D0D5DD] rounded-md"
              />
            </div>
            <div className="flex gap-2">
              <select
                aria-label="Income status"
                value={status}
                onChange={(e) => setStatus(e.target.value as IncomeStatus)}
                className="flex-1 h-9 px-2 text-xs bg-white border border-[#D0D5DD] rounded-md"
              >
                {STATUSES.map((st) => (
                  <option key={st} value={st}>{st}</option>
                ))}
              </select>
              <button
                type="submit"
                className="h-9 px-3 text-xs font-medium text-white bg-[#0F5132] hover:bg-[#0B3E26] rounded-md whitespace-nowrap"
              >
                Save
              </button>
            </div>
          </form>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#E6E8EE] bg-[#F8F9FB] text-[11px] font-medium text-[#64748B]">
                <th className="py-2.5 px-5">Source</th>
                <th className="py-2.5 px-3">Type</th>
                <th className="py-2.5 px-3">Frequency</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3 text-right">Amount</th>
                <th className="py-2.5 px-3 text-right">Received Monthly</th>
                <th className="py-2.5 px-5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6E8EE]">
              {incomeSources.map((item) => {
                const eff = monthlyEquivalent(item);
                return (
                  <tr key={item.id} className="hover:bg-[#F8F9FB]">
                    <td className="py-3 px-5 font-medium text-[#0F172A]">{item.source}</td>
                    <td className="py-3 px-3 text-[#475569]">{item.type}</td>
                    <td className="py-3 px-3 text-[#475569]">{item.frequency}</td>
                    <td className="py-3 px-3">
                      <button
                        type="button"
                        onClick={() => onToggleIncomeStatus(item.id)}
                        className={`text-xs font-medium hover:underline ${
                          item.status === 'Active' ? 'text-[#15803D]' : 'text-[#64748B]'
                        }`}
                      >
                        {item.status}
                      </button>
                    </td>
                    <td className="py-3 px-3 text-right font-money text-[#475569]">
                      {formatMoneyWhole(item.monthlyAmount)}
                    </td>
                    <td className="py-3 px-3 text-right font-money font-semibold text-[#0F172A]">
                      {formatMoneyWhole(eff)}
                    </td>
                    <td className="py-3 px-5 text-right">
                      <button
                        type="button"
                        onClick={() => onDeleteIncomeSource(item.id)}
                        aria-label={`Remove ${item.source}`}
                        className="p-1.5 text-[#64748B] hover:text-[#B91C1C] hover:bg-red-50 rounded-md"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
              {incomeSources.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-[#64748B]">
                    No income sources added yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
