import { useMemo } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { Budget, Transaction } from '../types/finance';
import { formatMonthLabel } from '../utils/format';
import { useCurrency } from '../utils/currency';
import { getHealthTone } from '../utils/healthTone';

interface BudgetsViewProps {
  selectedMonth: string;
  budgets: Budget[];
  transactions: Transaction[];
  onAdd: () => void;
  onEdit: (budget: Budget) => void;
  onDelete: (id: string) => void;
}

export function BudgetsView({
  selectedMonth,
  budgets,
  transactions,
  onAdd,
  onEdit,
  onDelete,
}: BudgetsViewProps) {
  const { formatMoney } = useCurrency();
  const spentByCategory = useMemo(() => {
    const map: Record<string, number> = {};
    for (const t of transactions) {
      if (t.type !== 'expense' || !t.date.startsWith(selectedMonth)) continue;
      map[t.category] = (map[t.category] ?? 0) + t.amount;
    }
    return map;
  }, [transactions, selectedMonth]);

  const rows = useMemo(
    () =>
      budgets.map((b) => {
        const spent = spentByCategory[b.category] ?? 0;
        const remaining = b.monthlyLimit - spent;
        const pct = b.monthlyLimit > 0 ? Math.round((spent / b.monthlyLimit) * 100) : 0;
        const state: 'on-track' | 'approaching' | 'over' =
          pct > 100 ? 'over' : pct >= 80 ? 'approaching' : 'on-track';
        return { ...b, spent, remaining, pct, state };
      }),
    [budgets, spentByCategory]
  );

  const summary = useMemo(() => {
    const totalLimit = rows.reduce((s, r) => s + r.monthlyLimit, 0);
    const totalSpent = rows.reduce((s, r) => s + r.spent, 0);
    const remaining = totalLimit - totalSpent;
    const pct = totalLimit > 0 ? Math.round((totalSpent / totalLimit) * 100) : 0;
    return { totalLimit, totalSpent, remaining, pct };
  }, [rows]);

  const spentTone = getHealthTone(
    summary.pct > 100 ? 'critical' : summary.pct >= 80 ? 'caution' : 'good'
  );
  const remainingTone = getHealthTone(
    summary.remaining < 0 ? 'critical' : summary.pct >= 80 ? 'caution' : 'safe'
  );

  return (
    <div className="space-y-6">
      {/* Top Overview Bar */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white border border-[#E6E8EE] rounded-lg p-5">
          <p className="text-xs font-medium text-[#64748B]">
            Total budgeted · {formatMonthLabel(selectedMonth)}
          </p>
          <p className="text-lg font-semibold text-[#0F172A] font-money mt-1.5">
            {formatMoney(summary.totalLimit)}
          </p>
          <p className="text-xs text-[#64748B] mt-1.5">
            {budgets.length} monthly envelopes
          </p>
        </div>

        <div className={`border rounded-lg p-5 transition-colors ${spentTone.card}`}>
          <div className="flex items-baseline justify-between gap-2">
            <p className={`text-xs font-medium ${spentTone.label}`}>Actual spent</p>
            <span className={`text-[11px] font-medium ${spentTone.subtext}`}>
              {summary.pct > 100 ? 'Over' : summary.pct >= 80 ? 'Tight' : 'On track'}
            </span>
          </div>
          <p className={`text-lg font-semibold font-money mt-1.5 ${spentTone.value}`}>
            {formatMoney(summary.totalSpent)}
          </p>
          <p className={`text-xs mt-1.5 font-money ${spentTone.subtext}`}>
            {summary.pct}% of monthly plan
          </p>
        </div>

        <div className={`border rounded-lg p-5 transition-colors ${remainingTone.card}`}>
          <div className="flex items-baseline justify-between gap-2">
            <p className={`text-xs font-medium ${remainingTone.label}`}>Remaining to spend</p>
            <span className={`text-[11px] font-medium ${remainingTone.subtext}`}>
              {summary.remaining < 0 ? 'Deficit' : remainingTone.statusText}
            </span>
          </div>
          <p className={`text-lg font-semibold font-money mt-1.5 ${remainingTone.value}`}>
            {formatMoney(summary.remaining)}
          </p>
          <p className={`text-xs mt-1.5 ${remainingTone.subtext}`}>
            {summary.remaining >= 0 ? 'On pace for the month' : 'Over total budget'}
          </p>
        </div>
      </div>

      {/* Category Rows */}
      {rows.length === 0 ? (
        <div className="bg-white border border-[#E6E8EE] rounded-lg py-12 px-6 text-center">
          <p className="text-sm font-medium text-[#0F172A]">No budgets set up</p>
          <p className="text-xs text-[#64748B] mt-1">
            Create monthly category limits to compare against your logged expenses.
          </p>
          <button
            type="button"
            onClick={onAdd}
            className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0F5132] hover:bg-[#0B3E26] rounded-md transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            Add budget
          </button>
        </div>
      ) : (
        <div className="bg-white border border-[#E6E8EE] rounded-lg divide-y divide-[#E6E8EE] overflow-hidden">
          {rows.map((row) => {
            const rowTone = getHealthTone(
              row.state === 'over' ? 'critical' : row.state === 'approaching' ? 'caution' : 'good'
            );
            return (
              <div key={row.id} className={`p-5 space-y-2.5 ${rowTone.cell}`}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-baseline gap-2">
                      <h3 className={`text-sm font-semibold ${rowTone.value}`}>
                        {row.category}
                      </h3>
                      <span className={`text-xs font-medium ${rowTone.label}`}>
                        {row.state === 'over'
                          ? 'Over budget'
                          : row.state === 'approaching'
                            ? 'Approaching limit'
                            : 'On track'}
                      </span>
                    </div>
                    {row.notes && (
                      <p className="text-xs text-[#64748B] mt-0.5">{row.notes}</p>
                    )}
                  </div>

                  <div className="flex items-center gap-4 shrink-0">
                    <div className="text-right font-money">
                      <p className={`text-sm font-semibold ${rowTone.value}`}>
                        {formatMoney(row.spent)}{' '}
                        <span className="text-xs font-normal text-[#64748B]">
                          / {formatMoney(row.monthlyLimit)}
                        </span>
                      </p>
                      <p className={`text-xs mt-0.5 ${rowTone.subtext}`}>
                        {row.remaining >= 0
                          ? `${formatMoney(row.remaining)} left`
                          : `${formatMoney(Math.abs(row.remaining))} over`}
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onEdit(row)}
                        aria-label={`Edit ${row.category} budget`}
                        className="p-1.5 text-[#64748B] hover:text-[#0F172A] hover:bg-white/70 rounded-md transition-colors"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDelete(row.id)}
                        aria-label={`Delete ${row.category} budget`}
                        className="p-1.5 text-[#64748B] hover:text-[#B91C1C] hover:bg-red-100/70 rounded-md transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>

                <div className="h-2 w-full bg-white/80 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full ${rowTone.bar}`}
                    style={{ width: `${Math.min(100, Math.max(row.spent > 0 ? 3 : 0, row.pct))}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
