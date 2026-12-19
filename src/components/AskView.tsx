import { FormEvent, useMemo, useRef, useState } from 'react';
import { RotateCcw, Search } from 'lucide-react';
import {
  Account,
  Budget,
  Goal,
  Holding,
  IncomeSource,
  SalaryPlanConfig,
  Subscription,
  Transaction,
} from '../types/finance';
import { useCurrency } from '../utils/currency';
import { buildFinanceKnowledgeChunks } from '../utils/financeChunks';

interface ExtractiveLine {
  ref: string;
  source: string;
  title: string;
  text: string;
  score: number;
}

interface RetrievedChunk {
  ref: string;
  id: string;
  source: string;
  title: string;
  text: string;
  score: number;
  matchedTerms: string[];
  topExcerpts: string[];
}

interface RagSearchResponse {
  query: string;
  normalizedTerms: string[];
  expandedTerms: string[];
  totalIndexed: number;
  candidateCount: number;
  answer: string;
  extractiveLines: ExtractiveLine[];
  sources: RetrievedChunk[];
}

interface AskViewProps {
  profileLabel: string;
  selectedMonth: string;
  accounts: Account[];
  holdings: Holding[];
  transactions: Transaction[];
  budgets: Budget[];
  subscriptions: Subscription[];
  goals: Goal[];
  salaryPlan: SalaryPlanConfig;
  incomeSources: IncomeSource[];
}

const STARTER_QUESTIONS = [
  'How much can I safely spend this month?',
  'When will my loans be paid off?',
  'Am I earning enough for comfortable living?',
  'Which budgets are on track or over?',
  'How are my investments doing?',
  'What bills are coming up soon?',
];

export function AskView({
  profileLabel,
  selectedMonth,
  accounts,
  holdings,
  transactions,
  budgets,
  subscriptions,
  goals,
  salaryPlan,
  incomeSources,
}: AskViewProps) {
  const { currency, formatMoney, formatMoneyWhole } = useCurrency();
  const [query, setQuery] = useState('');
  const [sourceFilter, setSourceFilter] = useState<string>('All');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<RagSearchResponse | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const knowledgeChunks = useMemo(
    () =>
      buildFinanceKnowledgeChunks({
        profileLabel,
        currencyCode: currency.code,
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
      }),
    [
      profileLabel,
      currency.code,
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
    ]
  );

  const sourceCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const c of knowledgeChunks) map[c.source] = (map[c.source] ?? 0) + 1;
    return Object.entries(map);
  }, [knowledgeChunks]);

  const runSearch = async (rawQuery: string, filterOverride?: string) => {
    const trimmed = rawQuery.trim();
    if (!trimmed) return;

    const activeFilter = filterOverride ?? sourceFilter;
    setQuery(trimmed);
    setLoading(true);
    setError(null);

    try {
      const resp = await fetch('/api/rag/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: trimmed,
          chunks: knowledgeChunks,
          mode: 'hybrid',
          useExpansion: true,
          useMmr: true,
          sourceFilter: activeFilter,
          topK: 5,
        }),
      });
      const data = (await resp.json()) as RagSearchResponse & { error?: string };
      if (!resp.ok) {
        setError(data.error || 'Could not look that up right now. Please try again.');
        return;
      }
      setResult(data);
    } catch {
      setError('Unable to reach search right now. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    runSearch(query);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[1fr_240px] gap-6 items-start">
      {/* Main Search & Answer Area */}
      <div className="space-y-4">
        <div className="bg-white border border-[#E6E8EE] rounded-lg p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-[#0F172A]">
                Find answers in your finances
              </h2>
              <p className="text-xs text-[#64748B] mt-0.5">
                Type a plain-English question and we’ll pull the exact numbers straight from your {profileLabel} records ({currency.code}).
              </p>
            </div>
            {result && (
              <button
                type="button"
                onClick={() => {
                  setResult(null);
                  setQuery('');
                  setError(null);
                  inputRef.current?.focus();
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#475569] border border-[#E6E8EE] hover:bg-[#F8F9FB] rounded-md shrink-0"
              >
                <RotateCcw className="w-3 h-3" />
                Clear
              </button>
            )}
          </div>

          <form onSubmit={handleSubmit} className="flex gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={inputRef}
                type="search"
                maxLength={400}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Ask about your savings, loans, bills, or spending..."
                className="w-full h-10 pl-9 pr-3 text-sm bg-white border border-[#D0D5DD] rounded-md text-[#0F172A] placeholder:text-[#94A3B8]"
              />
            </div>
            <button
              type="submit"
              disabled={loading || !query.trim()}
              className="px-4 h-10 text-xs font-medium text-white bg-[#0F5132] hover:bg-[#0B3E26] disabled:opacity-50 rounded-md whitespace-nowrap"
            >
              {loading ? 'Looking up...' : 'Find answer'}
            </button>
          </form>
        </div>

        {error && (
          <div className="bg-[#FDECEC] border border-[#EEAFAF] text-[#991B1B] rounded-lg px-4 py-3 text-xs font-medium">
            {error}
          </div>
        )}

        {/* Friendly starter prompts */}
        {!result && !loading && (
          <div className="bg-white border border-[#E6E8EE] rounded-lg p-5 space-y-3.5">
            <p className="text-xs font-medium text-[#64748B]">Popular questions</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {STARTER_QUESTIONS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => runSearch(q)}
                  className="text-left px-3.5 py-2.5 text-xs font-medium text-[#334155] bg-[#F8F9FB] hover:bg-[#ECFDF5] hover:text-[#065F46] border border-[#E6E8EE] hover:border-[#A7E3C6] rounded-md transition-colors"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Conversational Human Answer (no citations, no raw stat dumps) */}
        {result && (
          <div className="bg-[#F4FBF7] border border-[#CBEAD9] rounded-lg p-5">
            <p className="text-[14px] leading-relaxed text-[#0F172A]">
              {result.answer}
            </p>
          </div>
        )}
      </div>

      {/* Simple Section Filter Sidebar */}
      <aside className="bg-white border border-[#E6E8EE] rounded-lg p-4 space-y-3">
        <div>
          <h3 className="text-xs font-semibold text-[#0F172A]">Look in</h3>
          <p className="text-[11px] text-[#64748B] mt-0.5">
            Searching {knowledgeChunks.length} records
          </p>
        </div>

        <div className="space-y-0.5 text-xs">
          <button
            type="button"
            onClick={() => {
              setSourceFilter('All');
              if (result) runSearch(result.query, 'All');
            }}
            className={`w-full px-2.5 py-2 rounded-md flex items-center justify-between transition-colors ${
              sourceFilter === 'All'
                ? 'bg-[#ECFDF5] text-[#065F46] font-semibold'
                : 'text-[#475569] hover:bg-[#F8F9FB]'
            }`}
          >
            <span>Everything</span>
            <span className="font-money">{knowledgeChunks.length}</span>
          </button>
          {sourceCounts.map(([src, count]) => (
            <button
              key={src}
              type="button"
              onClick={() => {
                setSourceFilter(src);
                if (result) runSearch(result.query, src);
              }}
              className={`w-full px-2.5 py-2 rounded-md flex items-center justify-between transition-colors ${
                sourceFilter === src
                  ? 'bg-[#ECFDF5] text-[#065F46] font-semibold'
                  : 'text-[#475569] hover:bg-[#F8F9FB]'
              }`}
            >
              <span>{src}</span>
              <span className="font-money">{count}</span>
            </button>
          ))}
        </div>
      </aside>
    </div>
  );
}
