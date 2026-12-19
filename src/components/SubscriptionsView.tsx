import { useMemo } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { Account, Subscription } from '../types/finance';
import {
  daysUntilDate,
  formatDateUS,
  getMonthlyEquivalent,
} from '../utils/format';
import { useCurrency } from '../utils/currency';
import { getHealthTone } from '../utils/healthTone';

interface SubscriptionsViewProps {
  accounts: Account[];
  subscriptions: Subscription[];
  onAdd: () => void;
  onEdit: (sub: Subscription) => void;
  onToggleActive: (sub: Subscription) => void;
  onDelete: (id: string) => void;
}

export function SubscriptionsView({
  accounts,
  subscriptions,
  onAdd,
  onEdit,
  onToggleActive,
  onDelete,
}: SubscriptionsViewProps) {
  const { formatMoney } = useCurrency();
  const accountNameById = useMemo(() => {
    const map: Record<string, string> = {};
    for (const a of accounts) map[a.id] = a.name;
    return map;
  }, [accounts]);

  const metrics = useMemo(() => {
    const active = subscriptions.filter((s) => s.active);
    const monthly = active.reduce(
      (sum, s) => sum + getMonthlyEquivalent(s.amount, s.cycle),
      0
    );
    const annual = monthly * 12;
    const dueSoon = active.filter((s) => {
      const d = daysUntilDate(s.nextBillingDate);
      return d >= 0 && d <= 30;
    });
    const dueSoonTotal = dueSoon.reduce((s, item) => s + item.amount, 0);
    return {
      activeCount: active.length,
      pausedCount: subscriptions.length - active.length,
      monthly,
      annual,
      dueSoonCount: dueSoon.length,
      dueSoonTotal,
    };
  }, [subscriptions]);

  const sorted = useMemo(
    () =>
      [...subscriptions].sort((a, b) => {
        if (a.active !== b.active) return a.active ? -1 : 1;
        return a.nextBillingDate.localeCompare(b.nextBillingDate);
      }),
    [subscriptions]
  );

  const dueSoonTone = getHealthTone(
    metrics.dueSoonCount === 0
      ? 'safe'
      : metrics.dueSoonCount <= 2
        ? 'good'
        : metrics.dueSoonCount <= 4
          ? 'caution'
          : 'critical'
  );

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white border border-[#E6E8EE] rounded-lg p-5">
          <p className="text-xs font-medium text-[#64748B]">Monthly run rate</p>
          <p className="text-lg font-semibold text-[#0F172A] font-money mt-1.5">
            {formatMoney(metrics.monthly)}
          </p>
          <p className="text-xs text-[#64748B] mt-1.5">
            {metrics.activeCount} active
            {metrics.pausedCount > 0 ? ` · ${metrics.pausedCount} paused` : ''}
          </p>
        </div>

        <div className="bg-white border border-[#E6E8EE] rounded-lg p-5">
          <p className="text-xs font-medium text-[#64748B]">Annualized cost</p>
          <p className="text-lg font-semibold text-[#0F172A] font-money mt-1.5">
            {formatMoney(metrics.annual)}
          </p>
          <p className="text-xs text-[#64748B] mt-1.5">
            Includes monthly, quarterly, and annual billing
          </p>
        </div>

        <div className={`border rounded-lg p-5 transition-colors ${dueSoonTone.card}`}>
          <div className="flex items-baseline justify-between gap-2">
            <p className={`text-xs font-medium ${dueSoonTone.label}`}>Due in next 30 days</p>
            <span className={`text-[11px] font-medium ${dueSoonTone.subtext}`}>
              {metrics.dueSoonCount === 0
                ? 'Clear'
                : metrics.dueSoonCount <= 2
                  ? 'Light'
                  : metrics.dueSoonCount <= 4
                    ? 'Upcoming'
                    : 'Heavy'}
            </span>
          </div>
          <p className={`text-lg font-semibold font-money mt-1.5 ${dueSoonTone.value}`}>
            {formatMoney(metrics.dueSoonTotal)}
          </p>
          <p className={`text-xs mt-1.5 ${dueSoonTone.subtext}`}>
            {metrics.dueSoonCount} upcoming {metrics.dueSoonCount === 1 ? 'charge' : 'charges'}
          </p>
        </div>
      </div>

      <div className="bg-white border border-[#E6E8EE] rounded-lg overflow-hidden">
        {sorted.length === 0 ? (
          <div className="py-12 px-6 text-center">
            <p className="text-sm font-medium text-[#0F172A]">No recurring bills tracked</p>
            <p className="text-xs text-[#64748B] mt-1">
              Track utilities, insurance, memberships, and streaming services in one list.
            </p>
            <button
              type="button"
              onClick={onAdd}
              className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0F5132] hover:bg-[#0B3E26] rounded-md transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              Add subscription
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-[#F8F9FB] border-b border-[#E6E8EE] text-xs text-[#64748B]">
                <tr>
                  <th className="text-left font-medium px-5 py-2.5">Service</th>
                  <th className="text-left font-medium px-4 py-2.5 hidden md:table-cell">
                    Next billing
                  </th>
                  <th className="text-left font-medium px-4 py-2.5 hidden lg:table-cell">
                    Account
                  </th>
                  <th className="text-left font-medium px-4 py-2.5">Status</th>
                  <th className="text-right font-medium px-4 py-2.5">Amount</th>
                  <th className="px-4 py-2.5 w-20" aria-label="Actions" />
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6E8EE]">
                {sorted.map((sub) => {
                  const days = daysUntilDate(sub.nextBillingDate);
                  return (
                    <tr
                      key={sub.id}
                      className={`hover:bg-[#F8F9FB] transition-colors ${
                        sub.active ? '' : 'opacity-60'
                      }`}
                    >
                      <td className="px-5 py-3.5">
                        <p className="text-[13px] font-medium text-[#0F172A]">{sub.name}</p>
                        <p className="text-xs text-[#64748B] mt-0.5">
                          {sub.category} · {sub.cycle}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 text-xs text-[#475569] hidden md:table-cell whitespace-nowrap">
                        <span className="font-money">{formatDateUS(sub.nextBillingDate)}</span>
                        {sub.active && days >= 0 && days <= 14 && (
                          <span className="text-[#B45309] ml-1.5">· in {days}d</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-xs text-[#64748B] hidden lg:table-cell whitespace-nowrap">
                        {accountNameById[sub.accountId] ?? 'Account'}
                      </td>
                      <td className="px-4 py-3.5 text-xs whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onToggleActive(sub)}
                          className={`font-medium hover:underline ${
                            sub.active ? 'text-[#15803D]' : 'text-[#64748B]'
                          }`}
                        >
                          {sub.active ? 'Active' : 'Paused'}
                        </button>
                      </td>
                      <td className="px-4 py-3.5 text-right whitespace-nowrap">
                        <p className="text-[13px] font-semibold text-[#0F172A] font-money">
                          {formatMoney(sub.amount)}
                        </p>
                        {sub.cycle !== 'monthly' && (
                          <p className="text-[11px] text-[#64748B] font-money">
                            {formatMoney(getMonthlyEquivalent(sub.amount, sub.cycle))}/mo
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onEdit(sub)}
                            aria-label={`Edit ${sub.name}`}
                            className="p-1.5 text-[#64748B] hover:text-[#0F172A] hover:bg-[#F2F4F7] rounded-md transition-colors"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDelete(sub.id)}
                            aria-label={`Delete ${sub.name}`}
                            className="p-1.5 text-[#64748B] hover:text-[#B91C1C] hover:bg-red-50 rounded-md transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
