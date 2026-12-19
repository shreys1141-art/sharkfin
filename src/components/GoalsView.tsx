import { useMemo } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { Account, Goal } from '../types/finance';
import { formatDateUS, monthsUntilDate } from '../utils/format';
import { useCurrency } from '../utils/currency';
import { getHealthTone } from '../utils/healthTone';

interface GoalsViewProps {
  accounts: Account[];
  goals: Goal[];
  onAdd: () => void;
  onEdit: (goal: Goal) => void;
  onContribute: (goal: Goal, delta: number) => void;
  onDelete: (id: string) => void;
}

export function GoalsView({
  accounts,
  goals,
  onAdd,
  onEdit,
  onContribute,
  onDelete,
}: GoalsViewProps) {
  const { formatMoney, formatMoneyWhole } = useCurrency();
  const accountNameById = useMemo(() => {
    const map: Record<string, string> = {};
    for (const a of accounts) map[a.id] = a.name;
    return map;
  }, [accounts]);

  const totals = useMemo(() => {
    const target = goals.reduce((s, g) => s + g.targetAmount, 0);
    const saved = goals.reduce((s, g) => s + g.currentAmount, 0);
    const pct = target > 0 ? Math.round((saved / target) * 100) : 0;
    return { target, saved, remaining: Math.max(0, target - saved), pct };
  }, [goals]);

  const savedTone = getHealthTone(
    totals.pct >= 75 ? 'safe' : totals.pct >= 40 ? 'good' : totals.pct > 0 ? 'caution' : 'critical'
  );
  const remainingTone = getHealthTone(
    totals.remaining === 0 ? 'safe' : totals.pct >= 50 ? 'good' : totals.pct >= 20 ? 'caution' : 'critical'
  );

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className={`border rounded-lg p-5 transition-colors ${savedTone.card}`}>
          <div className="flex items-baseline justify-between gap-2">
            <p className={`text-xs font-medium ${savedTone.label}`}>Total saved toward goals</p>
            <span className={`text-[11px] font-medium ${savedTone.subtext}`}>
              {savedTone.statusText}
            </span>
          </div>
          <p className={`text-lg font-semibold font-money mt-1.5 ${savedTone.value}`}>
            {formatMoney(totals.saved)}
          </p>
          <p className={`text-xs mt-1.5 font-money ${savedTone.subtext}`}>
            {totals.pct}% of combined targets
          </p>
        </div>

        <div className="bg-white border border-[#E6E8EE] rounded-lg p-5">
          <p className="text-xs font-medium text-[#64748B]">Combined goal target</p>
          <p className="text-lg font-semibold text-[#0F172A] font-money mt-1.5">
            {formatMoney(totals.target)}
          </p>
          <p className="text-xs text-[#64748B] mt-1.5">
            {goals.length} active {goals.length === 1 ? 'goal' : 'goals'}
          </p>
        </div>

        <div className={`border rounded-lg p-5 transition-colors ${remainingTone.card}`}>
          <div className="flex items-baseline justify-between gap-2">
            <p className={`text-xs font-medium ${remainingTone.label}`}>Remaining to fund</p>
            <span className={`text-[11px] font-medium ${remainingTone.subtext}`}>
              {totals.remaining === 0 ? 'Funded' : remainingTone.statusText}
            </span>
          </div>
          <p className={`text-lg font-semibold font-money mt-1.5 ${remainingTone.value}`}>
            {formatMoney(totals.remaining)}
          </p>
          <p className={`text-xs mt-1.5 ${remainingTone.subtext}`}>
            Across safety net, retirement, and savings
          </p>
        </div>
      </div>

      {goals.length === 0 ? (
        <div className="bg-white border border-[#E6E8EE] rounded-lg py-12 px-6 text-center">
          <p className="text-sm font-medium text-[#0F172A]">No savings goals yet</p>
          <p className="text-xs text-[#64748B] mt-1">
            Add targets such as an emergency fund, 2026 Roth IRA cap, or a home down payment.
          </p>
          <button
            type="button"
            onClick={onAdd}
            className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0F5132] hover:bg-[#0B3E26] rounded-md transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            Add goal
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {goals.map((goal) => {
            const pct = Math.min(
              100,
              Math.round((goal.currentAmount / goal.targetAmount) * 100)
            );
            const remaining = Math.max(0, goal.targetAmount - goal.currentAmount);
            const monthsLeft = monthsUntilDate(goal.targetDate);
            const monthlyNeeded = remaining > 0 ? remaining / monthsLeft : 0;
            const complete = remaining === 0;
            const goalTone = getHealthTone(
              complete ? 'safe' : pct >= 60 ? 'good' : pct >= 25 ? 'caution' : 'critical'
            );

            return (
              <div
                key={goal.id}
                className={`border rounded-lg p-5 flex flex-col justify-between gap-4 transition-colors ${goalTone.card}`}
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className={`text-xs ${goalTone.subtext}`}>
                        {goal.category}
                        {goal.linkedAccountId && accountNameById[goal.linkedAccountId]
                          ? ` · ${accountNameById[goal.linkedAccountId]}`
                          : ''}
                      </p>
                      <h3 className={`text-base font-semibold mt-0.5 truncate ${goalTone.value}`}>
                        {goal.name}
                      </h3>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onEdit(goal)}
                        aria-label={`Edit ${goal.name}`}
                        className="p-1.5 text-[#64748B] hover:text-[#0F172A] hover:bg-white/70 rounded-md transition-colors"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDelete(goal.id)}
                        aria-label={`Delete ${goal.name}`}
                        className="p-1.5 text-[#64748B] hover:text-[#B91C1C] hover:bg-red-100/70 rounded-md transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div>
                    <div className="flex items-baseline justify-between gap-2 mb-1.5 font-money">
                      <span className={`text-lg font-semibold ${goalTone.value}`}>
                        {formatMoneyWhole(goal.currentAmount)}
                        <span className="text-xs font-normal text-[#64748B]">
                          {' '}
                          / {formatMoneyWhole(goal.targetAmount)}
                        </span>
                      </span>
                      <span className={`text-xs font-semibold ${goalTone.label}`}>
                        {pct}% · {complete ? 'Funded' : pct >= 60 ? 'On track' : pct >= 25 ? 'Needs focus' : 'Early'}
                      </span>
                    </div>
                    <div className="h-2 w-full bg-white/80 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full ${goalTone.bar}`}
                        style={{ width: `${Math.max(goal.currentAmount > 0 ? 3 : 0, pct)}%` }}
                      />
                    </div>
                  </div>
                </div>

                <div className="pt-3 border-t border-black/10 flex flex-wrap items-center justify-between gap-3">
                  <div className={`text-xs ${goalTone.subtext}`}>
                    {complete ? (
                      <span className={`font-medium ${goalTone.label}`}>Goal funded</span>
                    ) : (
                      <>
                        Target {formatDateUS(goal.targetDate)} ·{' '}
                        <span className={`font-money font-medium ${goalTone.value}`}>
                          {formatMoneyWhole(monthlyNeeded)}/mo
                        </span>{' '}
                        pace
                      </>
                    )}
                  </div>

                  {!complete && (
                    <button
                      type="button"
                      onClick={() => onContribute(goal, 250)}
                      className="px-3 py-1.5 text-xs font-medium text-[#0F5132] bg-white hover:bg-[#ECFDF5] border border-[#CBEAD9] rounded-md transition-colors whitespace-nowrap"
                    >
                      + {formatMoneyWhole(250)}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
