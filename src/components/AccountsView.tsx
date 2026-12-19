import { useMemo } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import {
  Account,
  ACCOUNT_TYPE_LABELS,
  AccountType,
} from '../types/finance';
import { useCurrency } from '../utils/currency';
import { formatDurationCompact, summarizeLiabilities } from '../utils/amortization';
import { getHealthTone } from '../utils/healthTone';

interface AccountsViewProps {
  accounts: Account[];
  onAdd: () => void;
  onEdit: (account: Account) => void;
  onDelete: (id: string) => void;
}

const GROUPS: { title: string; subtitle: string; types: AccountType[] }[] = [
  {
    title: 'Cash & Banking',
    subtitle: 'Checking and high-yield savings accounts',
    types: ['checking', 'savings'],
  },
  {
    title: 'Investments & Retirement',
    subtitle: 'Brokerage, Groww, 401(k), Roth IRA, EPF, and HSA balances',
    types: ['investment', 'retirement', 'hsa'],
  },
  {
    title: 'Credit Cards & Liabilities',
    subtitle: 'Revolving cards and installment loans',
    types: ['credit', 'loan'],
  },
];

export function AccountsView({
  accounts,
  onAdd,
  onEdit,
  onDelete,
}: AccountsViewProps) {
  const { formatMoney } = useCurrency();
  const summary = useMemo(() => {
    let assets = 0;
    let liabilities = 0;
    for (const a of accounts) {
      if (a.balance >= 0) assets += a.balance;
      else liabilities += Math.abs(a.balance);
    }
    const netWorth = assets - liabilities;
    const totalMag = assets + liabilities;
    const assetPct = totalMag > 0 ? Math.round((assets / totalMag) * 100) : 100;
    return { assets, liabilities, netWorth, assetPct };
  }, [accounts]);

  const debtSummary = useMemo(() => summarizeLiabilities(accounts), [accounts]);

  const depositYields = useMemo(() => {
    return accounts
      .filter((a) => (a.type === 'checking' || a.type === 'savings') && a.balance > 0)
      .map((a) => {
        const match = (a.rateLabel ?? '').match(/(\d+(?:\.\d+)?)\s*%/);
        const rate = match ? parseFloat(match[1]) : 0;
        const annualInterest = a.balance * (rate / 100);
        const dailyInterest = annualInterest / 365;
        return {
          id: a.id,
          name: a.name,
          institution: a.institution,
          balance: a.balance,
          rate,
          dailyInterest,
          annualInterest,
          availability: (a.rateLabel ?? '').toLowerCase().includes('fd') ? 'Locked / FD' : 'Available now',
        };
      })
      .filter((d) => d.rate > 0);
  }, [accounts]);

  const assetsTone = getHealthTone(
    summary.assets > summary.liabilities ? 'safe' : summary.assets > 0 ? 'good' : 'caution'
  );
  const liabilitiesTone = getHealthTone(
    summary.liabilities === 0
      ? 'safe'
      : summary.assets > 0 && summary.liabilities / summary.assets <= 0.35
        ? 'good'
        : summary.assets > 0 && summary.liabilities / summary.assets <= 0.75
          ? 'caution'
          : 'critical'
  );
  const netWorthTone = getHealthTone(
    summary.netWorth < 0
      ? 'critical'
      : summary.assets > 0 && summary.netWorth / summary.assets >= 0.5
        ? 'safe'
        : 'good'
  );

  return (
    <div className="space-y-6">
      {/* Summary Strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className={`border rounded-lg p-5 transition-colors ${assetsTone.card}`}>
          <div className="flex items-baseline justify-between gap-2">
            <p className={`text-xs font-medium ${assetsTone.label}`}>Total assets</p>
            <span className={`text-[11px] font-medium ${assetsTone.subtext}`}>
              {assetsTone.statusText}
            </span>
          </div>
          <p className={`text-lg font-semibold font-money mt-1.5 ${assetsTone.value}`}>
            {formatMoney(summary.assets)}
          </p>
          <p className={`text-xs mt-1.5 ${assetsTone.subtext}`}>
            {accounts.filter((a) => a.balance >= 0).length} positive accounts
          </p>
        </div>

        <div className={`border rounded-lg p-5 transition-colors ${liabilitiesTone.card}`}>
          <div className="flex items-baseline justify-between gap-2">
            <p className={`text-xs font-medium ${liabilitiesTone.label}`}>Total liabilities</p>
            <span className={`text-[11px] font-medium ${liabilitiesTone.subtext}`}>
              {summary.liabilities === 0 ? 'Debt free' : liabilitiesTone.statusText}
            </span>
          </div>
          <p className={`text-lg font-semibold font-money mt-1.5 ${liabilitiesTone.value}`}>
            {formatMoney(summary.liabilities)}
          </p>
          <p className={`text-xs mt-1.5 ${liabilitiesTone.subtext}`}>
            {accounts.filter((a) => a.balance < 0).length} debt accounts
            {debtSummary.totalMonthlyEmi > 0 ? ` · ${formatMoney(debtSummary.totalMonthlyEmi)}/mo EMI` : ''}
          </p>
        </div>

        <div className={`border rounded-lg p-5 transition-colors ${netWorthTone.card}`}>
          <div className="flex items-baseline justify-between gap-2">
            <p className={`text-xs font-medium ${netWorthTone.label}`}>Net worth</p>
            <span className={`text-[11px] font-medium ${netWorthTone.subtext}`}>
              {summary.netWorth < 0 ? 'Negative' : netWorthTone.statusText}
            </span>
          </div>
          <p className={`text-lg font-semibold font-money mt-1.5 ${netWorthTone.value}`}>
            {formatMoney(summary.netWorth)}
          </p>
          <div className="mt-2.5 flex items-center gap-2">
            <div className="h-1.5 flex-1 bg-white/70 rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full ${netWorthTone.bar}`}
                style={{ width: `${summary.assetPct}%` }}
              />
            </div>
            <span className={`text-[11px] font-money whitespace-nowrap ${netWorthTone.subtext}`}>
              {summary.assetPct}% assets
            </span>
          </div>
        </div>
      </div>

      {/* Grouped Account Tables */}
      {debtSummary.rows.length > 0 && (
        <div className="bg-white border border-[#E6E8EE] rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E6E8EE] flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[#0F172A]">
                Loan & EMI Payoff Schedule
              </h2>
              <p className="text-xs text-[#64748B] mt-0.5">
                Reducing-balance projection based on APR and monthly payment
              </p>
            </div>
            <span className="text-xs font-medium text-[#0F172A]">
              Debt-free: <span className="font-semibold text-[#0F5132]">{debtSummary.debtFreeLabel}</span>
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E6E8EE] bg-[#F8F9FB] text-[11px] font-medium text-[#64748B]">
                  <th className="py-2.5 px-5">Liability</th>
                  <th className="py-2.5 px-3 text-right">Principal</th>
                  <th className="py-2.5 px-3 text-right">APR</th>
                  <th className="py-2.5 px-3 text-right">Monthly EMI</th>
                  <th className="py-2.5 px-3 text-right">Rem. Interest</th>
                  <th className="py-2.5 px-3 text-right hidden md:table-cell">Future Payments</th>
                  <th className="py-2.5 px-3 text-right">Time Left</th>
                  <th className="py-2.5 px-5 text-right">Payoff Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6E8EE] text-xs">
                {debtSummary.rows.map((row) => (
                  <tr key={row.id} className="hover:bg-[#F8F9FB]">
                    <td className="py-3 px-5">
                      <p className="font-medium text-[#0F172A]">{row.name}</p>
                      <p className="text-[11px] text-[#64748B]">{row.institution}</p>
                    </td>
                    <td className="py-3 px-3 text-right font-money text-[#0F172A]">
                      {formatMoney(row.principal)}
                    </td>
                    <td className="py-3 px-3 text-right font-money text-[#475569]">
                      {row.apr.toFixed(2)}%
                    </td>
                    <td className="py-3 px-3 text-right font-money font-medium text-[#0F172A]">
                      {formatMoney(row.monthlyEmi)}
                    </td>
                    <td className="py-3 px-3 text-right font-money text-[#B91C1C]">
                      {formatMoney(row.totalInterestRemaining)}
                    </td>
                    <td className="py-3 px-3 text-right font-money text-[#475569] hidden md:table-cell">
                      {formatMoney(row.principal + row.totalInterestRemaining)}
                    </td>
                    <td className="py-3 px-3 text-right text-[#475569] whitespace-nowrap">
                      {formatDurationCompact(row.monthsRemaining)}
                    </td>
                    <td className={`py-3 px-5 text-right font-medium whitespace-nowrap ${row.rateTooLow ? 'text-[#B91C1C]' : 'text-[#0F5132]'}`}>
                      {row.payoffDateLabel}
                    </td>
                  </tr>
                ))}
                <tr className="bg-[#F8F9FB] font-semibold text-[#0F172A]">
                  <td className="py-3 px-5">Total</td>
                  <td className="py-3 px-3 text-right font-money">{formatMoney(debtSummary.totalPrincipal)}</td>
                  <td className="py-3 px-3 text-right text-[#64748B]">—</td>
                  <td className="py-3 px-3 text-right font-money">{formatMoney(debtSummary.totalMonthlyEmi)}</td>
                  <td className="py-3 px-3 text-right font-money text-[#B91C1C]">{formatMoney(debtSummary.totalInterest)}</td>
                  <td className="py-3 px-3 text-right font-money hidden md:table-cell">
                    {formatMoney(debtSummary.totalPrincipal + debtSummary.totalInterest)}
                  </td>
                  <td className="py-3 px-3 text-right whitespace-nowrap">{formatDurationCompact(debtSummary.maxMonthsLeft)}</td>
                  <td className="py-3 px-5 text-right text-[#0F5132] whitespace-nowrap">{debtSummary.debtFreeLabel}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}

      {depositYields.length > 0 && (
        <div className="bg-white border border-[#E6E8EE] rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E6E8EE] flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[#0F172A]">
                Cash & Fixed Deposit Earnings
              </h2>
              <p className="text-xs text-[#64748B] mt-0.5">
                Projected daily and annual interest from accounts with an APY or FD rate tag
              </p>
            </div>
            <span className="text-xs font-medium text-[#15803D] font-money">
              +{formatMoney(depositYields.reduce((s, d) => s + d.annualInterest, 0))}/yr
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#E6E8EE] bg-[#F8F9FB] text-[11px] font-medium text-[#64748B]">
                  <th className="py-2.5 px-5">Account</th>
                  <th className="py-2.5 px-3">Availability</th>
                  <th className="py-2.5 px-3 text-right">Balance</th>
                  <th className="py-2.5 px-3 text-right">Rate</th>
                  <th className="py-2.5 px-3 text-right">Interest / Day</th>
                  <th className="py-2.5 px-5 text-right">Est. Annual Yield</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6E8EE]">
                {depositYields.map((d) => (
                  <tr key={d.id} className="hover:bg-[#F8F9FB]">
                    <td className="py-3 px-5">
                      <p className="font-medium text-[#0F172A]">{d.name}</p>
                      <p className="text-[11px] text-[#64748B]">{d.institution}</p>
                    </td>
                    <td className="py-3 px-3 text-[#475569]">{d.availability}</td>
                    <td className="py-3 px-3 text-right font-money text-[#0F172A]">{formatMoney(d.balance)}</td>
                    <td className="py-3 px-3 text-right font-money text-[#475569]">{d.rate.toFixed(2)}%</td>
                    <td className="py-3 px-3 text-right font-money text-[#15803D]">+{formatMoney(d.dailyInterest)}</td>
                    <td className="py-3 px-5 text-right font-money font-semibold text-[#15803D]">+{formatMoney(d.annualInterest)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {accounts.length === 0 ? (
        <div className="bg-white border border-[#E6E8EE] rounded-lg py-12 px-6 text-center">
          <p className="text-sm font-medium text-[#0F172A]">No accounts added</p>
          <p className="text-xs text-[#64748B] mt-1">
            Add your checking, high-yield savings, 401(k), Roth IRA, or credit cards to track net worth.
          </p>
          <button
            type="button"
            onClick={onAdd}
            className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0F5132] hover:bg-[#0B3E26] rounded-md transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            Add account
          </button>
        </div>
      ) : (
        GROUPS.map((group) => {
          const items = accounts.filter((a) => group.types.includes(a.type));
          if (items.length === 0) return null;
          const groupSum = items.reduce((s, a) => s + a.balance, 0);

          return (
            <div
              key={group.title}
              className="bg-white border border-[#E6E8EE] rounded-lg overflow-hidden"
            >
              <div className="px-5 py-4 border-b border-[#E6E8EE] flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-[#0F172A]">
                    {group.title}
                  </h2>
                  <p className="text-xs text-[#64748B] mt-0.5">{group.subtitle}</p>
                </div>
                <span className="text-sm font-semibold text-[#0F172A] font-money">
                  {formatMoney(groupSum)}
                </span>
              </div>

              <div className="divide-y divide-[#E6E8EE]">
                {items.map((acc) => (
                  <div
                    key={acc.id}
                    className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-[#F8F9FB] transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#0F172A] truncate">
                        {acc.name}
                      </p>
                      <p className="text-xs text-[#64748B] mt-0.5">
                        {acc.institution} · {ACCOUNT_TYPE_LABELS[acc.type]}
                        {acc.mask ? ` · •••• ${acc.mask}` : ''}
                        {acc.rateLabel ? ` · ${acc.rateLabel}` : ''}
                      </p>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <span
                        className={`text-sm font-semibold font-money ${
                          acc.balance < 0 ? 'text-[#B91C1C]' : 'text-[#0F172A]'
                        }`}
                      >
                        {formatMoney(acc.balance)}
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onEdit(acc)}
                          aria-label={`Edit ${acc.name}`}
                          className="p-1.5 text-[#64748B] hover:text-[#0F172A] hover:bg-[#F2F4F7] rounded-md transition-colors"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDelete(acc.id)}
                          aria-label={`Delete ${acc.name}`}
                          className="p-1.5 text-[#64748B] hover:text-[#B91C1C] hover:bg-red-50 rounded-md transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          );
        })
      )}
    </div>
  );
}
