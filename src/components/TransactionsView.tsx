import { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Download,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  Account,
  Transaction,
  TransactionType,
} from '../types/finance';
import {
  buildTransactionsCsv,
  formatDateUS,
  formatMonthLabel,
} from '../utils/format';
import { useCurrency } from '../utils/currency';

interface TransactionsViewProps {
  selectedMonth: string;
  accounts: Account[];
  transactions: Transaction[];
  onAdd: () => void;
  onEdit: (tx: Transaction) => void;
  onDelete: (id: string) => void;
  onOpenCsvImport: () => void;
}

type SortKey = 'date' | 'description' | 'amount';

export function TransactionsView({
  selectedMonth,
  accounts,
  transactions,
  onAdd,
  onEdit,
  onDelete,
  onOpenCsvImport,
}: TransactionsViewProps) {
  const { currency, formatMoney } = useCurrency();
  const [scope, setScope] = useState<'month' | 'all'>('month');
  const [typeFilter, setTypeFilter] = useState<'all' | TransactionType>('all');
  const [accountFilter, setAccountFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('date');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const accountNameById = useMemo(() => {
    const map: Record<string, string> = {};
    for (const a of accounts) map[a.id] = a.name;
    return map;
  }, [accounts]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const t of transactions) set.add(t.category);
    return Array.from(set).sort();
  }, [transactions]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions
      .filter((t) => {
        if (scope === 'month' && !t.date.startsWith(selectedMonth)) return false;
        if (typeFilter !== 'all' && t.type !== typeFilter) return false;
        if (accountFilter !== 'all' && t.accountId !== accountFilter) return false;
        if (categoryFilter !== 'all' && t.category !== categoryFilter) return false;
        if (q) {
          const hay = `${t.description} ${t.merchant ?? ''} ${t.category} ${t.notes ?? ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        let cmp = 0;
        if (sortKey === 'date') cmp = a.date.localeCompare(b.date);
        else if (sortKey === 'description') cmp = a.description.localeCompare(b.description);
        else if (sortKey === 'amount') {
          const sa = a.type === 'expense' ? -a.amount : a.amount;
          const sb = b.type === 'expense' ? -b.amount : b.amount;
          cmp = sa - sb;
        }
        return sortDir === 'asc' ? cmp : -cmp;
      });
  }, [
    transactions,
    scope,
    selectedMonth,
    typeFilter,
    accountFilter,
    categoryFilter,
    search,
    sortKey,
    sortDir,
  ]);

  const totals = useMemo(() => {
    let income = 0;
    let expense = 0;
    for (const t of filtered) {
      if (t.type === 'income') income += t.amount;
      else if (t.type === 'expense') expense += t.amount;
    }
    return { income, expense, net: income - expense };
  }, [filtered]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortKey(key);
      setSortDir(key === 'description' ? 'asc' : 'desc');
    }
  };

  const handleExportCsv = () => {
    const csv = buildTransactionsCsv(
      filtered,
      accountNameById,
      currency.code,
      currency.rateFromUSD
    );
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `my-finances-${scope === 'month' ? selectedMonth : 'all'}-${currency.code.toLowerCase()}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const renderSortArrow = (key: SortKey) => {
    if (sortKey !== key) return null;
    return sortDir === 'asc' ? (
      <ArrowUp className="w-3 h-3 inline ml-1" />
    ) : (
      <ArrowDown className="w-3 h-3 inline ml-1" />
    );
  };

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="bg-white border border-[#E6E8EE] rounded-lg p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center p-1 bg-[#F2F4F7] rounded-md">
              {(['all', 'income', 'expense', 'transfer'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTypeFilter(t)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-[4px] transition-colors whitespace-nowrap ${
                    typeFilter === t
                      ? 'bg-white text-[#0F172A] shadow-xs'
                      : 'text-[#64748B] hover:text-[#0F172A]'
                  }`}
                >
                  {t === 'all'
                    ? 'All'
                    : t === 'income'
                      ? 'Income'
                      : t === 'expense'
                        ? 'Expenses'
                        : 'Transfers'}
                </button>
              ))}
            </div>

            <div className="flex items-center p-1 bg-[#F2F4F7] rounded-md">
              <button
                type="button"
                onClick={() => setScope('month')}
                className={`px-3 py-1.5 text-xs font-medium rounded-[4px] transition-colors whitespace-nowrap ${
                  scope === 'month'
                    ? 'bg-white text-[#0F172A] shadow-xs'
                    : 'text-[#64748B] hover:text-[#0F172A]'
                }`}
              >
                {formatMonthLabel(selectedMonth)}
              </button>
              <button
                type="button"
                onClick={() => setScope('all')}
                className={`px-3 py-1.5 text-xs font-medium rounded-[4px] transition-colors whitespace-nowrap ${
                  scope === 'all'
                    ? 'bg-white text-[#0F172A] shadow-xs'
                    : 'text-[#64748B] hover:text-[#0F172A]'
                }`}
              >
                All months
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onOpenCsvImport}
              className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#0F172A] bg-white border border-[#D0D5DD] hover:bg-[#F8F9FB] rounded-md transition-colors whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5 text-[#64748B]" />
              Import CSV
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={filtered.length === 0}
              className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#0F172A] bg-white border border-[#D0D5DD] hover:bg-[#F8F9FB] disabled:opacity-50 rounded-md transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 text-[#64748B]" />
              Export CSV
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-6 relative">
            <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search merchant, description, or note..."
              className="w-full h-9 pl-9 pr-3 text-xs bg-white border border-[#D0D5DD] rounded-md text-[#0F172A] placeholder:text-[#94A3B8]"
            />
          </div>

          <div className="md:col-span-3">
            <select
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="w-full h-9 px-2.5 text-xs bg-white border border-[#D0D5DD] rounded-md text-[#0F172A]"
            >
              <option value="all">All categories</option>
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3">
            <select
              aria-label="Filter by account"
              value={accountFilter}
              onChange={(e) => setAccountFilter(e.target.value)}
              className="w-full h-9 px-2.5 text-xs bg-white border border-[#D0D5DD] rounded-md text-[#0F172A]"
            >
              <option value="all">All accounts</option>
              {accounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Inline totals bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-1 text-xs text-[#64748B]">
        <span>
          {filtered.length} {filtered.length === 1 ? 'transaction' : 'transactions'}
        </span>
        <div className="flex flex-wrap items-center gap-4 font-money">
          <span className="text-[#15803D]">In {formatMoney(totals.income, true)}</span>
          <span className="text-[#0F172A]">Out −{formatMoney(totals.expense)}</span>
          <span
            className={`font-semibold ${
              totals.net >= 0 ? 'text-[#15803D]' : 'text-[#B91C1C]'
            }`}
          >
            Net {formatMoney(totals.net, true)}
          </span>
        </div>
      </div>

      {/* Ledger Table */}
      <div className="bg-white border border-[#E6E8EE] rounded-lg overflow-hidden">
        {filtered.length === 0 ? (
          <div className="py-12 px-6 text-center">
            <p className="text-sm font-medium text-[#0F172A]">No matching transactions</p>
            <p className="text-xs text-[#64748B] mt-1">
              Try widening your filters or add a new income or expense entry.
            </p>
            <button
              type="button"
              onClick={onAdd}
              className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0F5132] hover:bg-[#0B3E26] rounded-md transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              Add transaction
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-[#F8F9FB] border-b border-[#E6E8EE] text-xs text-[#64748B]">
                <tr>
                  <th className="text-left font-medium px-4 py-2.5 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => toggleSort('date')}
                      className="hover:text-[#0F172A] font-medium"
                    >
                      Date{renderSortArrow('date')}
                    </button>
                  </th>
                  <th className="text-left font-medium px-4 py-2.5">
                    <button
                      type="button"
                      onClick={() => toggleSort('description')}
                      className="hover:text-[#0F172A] font-medium"
                    >
                      Description{renderSortArrow('description')}
                    </button>
                  </th>
                  <th className="text-left font-medium px-4 py-2.5 hidden md:table-cell">
                    Category
                  </th>
                  <th className="text-left font-medium px-4 py-2.5 hidden lg:table-cell">
                    Account
                  </th>
                  <th className="text-left font-medium px-4 py-2.5 hidden sm:table-cell">
                    Status
                  </th>
                  <th className="text-right font-medium px-4 py-2.5 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => toggleSort('amount')}
                      className="hover:text-[#0F172A] font-medium"
                    >
                      Amount{renderSortArrow('amount')}
                    </button>
                  </th>
                  <th className="px-4 py-2.5 w-20" aria-label="Actions" />
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6E8EE]">
                {filtered.map((tx) => (
                  <tr key={tx.id} className="hover:bg-[#F8F9FB] transition-colors group">
                    <td className="px-4 py-3 text-xs text-[#475569] font-money whitespace-nowrap">
                      {formatDateUS(tx.date)}
                    </td>
                    <td className="px-4 py-3">
                      <p className="text-[13px] font-medium text-[#0F172A] truncate max-w-[260px]">
                        {tx.description}
                      </p>
                      <p className="text-xs text-[#64748B] md:hidden mt-0.5">
                        {tx.category} · {accountNameById[tx.accountId] ?? 'Account'}
                      </p>
                      {tx.notes && (
                        <p className="text-[11px] text-[#64748B] truncate max-w-[280px] mt-0.5">
                          {tx.notes}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-[#475569] hidden md:table-cell whitespace-nowrap">
                      {tx.category}
                    </td>
                    <td className="px-4 py-3 text-xs text-[#64748B] hidden lg:table-cell whitespace-nowrap">
                      {accountNameById[tx.accountId] ?? 'Account'}
                    </td>
                    <td className="px-4 py-3 text-xs hidden sm:table-cell whitespace-nowrap">
                      <span
                        className={
                          tx.status === 'pending' ? 'text-[#B45309]' : 'text-[#64748B]'
                        }
                      >
                        {tx.status === 'pending' ? 'Pending' : 'Cleared'}
                      </span>
                    </td>
                    <td
                      className={`px-4 py-3 text-[13px] font-medium font-money text-right whitespace-nowrap ${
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
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onEdit(tx)}
                          aria-label={`Edit ${tx.description}`}
                          className="p-1.5 text-[#64748B] hover:text-[#0F172A] hover:bg-[#F2F4F7] rounded-md transition-colors"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDelete(tx.id)}
                          aria-label={`Delete ${tx.description}`}
                          className="p-1.5 text-[#64748B] hover:text-[#B91C1C] hover:bg-red-50 rounded-md transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
