import { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

interface FinanceQuote {
  text: string;
  author: string;
}

const FINANCE_QUOTES: FinanceQuote[] = [
  {
    text: 'A kingdom is only as strong as its ledger.',
    author: 'SharkFin Principle',
  },
  {
    text: 'Saving is the gap between your ego and your income.',
    author: 'Morgan Housel',
  },
  {
    text: 'Do not save what is left after spending, spend what is left after saving.',
    author: 'Warren Buffett',
  },
  {
    text: 'Wealth consists not in having great possessions, but in having few wants.',
    author: 'Epictetus',
  },
  {
    text: 'Beware of little expenses; a small leak will sink a great ship.',
    author: 'Benjamin Franklin',
  },
  {
    text: 'The first rule of compounding is to never interrupt it unnecessarily.',
    author: 'Charlie Munger',
  },
  {
    text: 'Time in the market beats timing the market.',
    author: 'John C. Bogle',
  },
  {
    text: 'It is not the man who has too little, but the man who craves more, that is poor.',
    author: 'Seneca',
  },
  {
    text: 'Every rupee and dollar tracked with clarity buys back a piece of your time.',
    author: 'SharkFin Principle',
  },
  {
    text: 'Small, steady margins build unshakable peace of mind.',
    author: 'SharkFin Principle',
  },
];

function getDailyStartIndex(): number {
  const now = new Date();
  const start = new Date(now.getFullYear(), 0, 0);
  const diff = now.getTime() - start.getTime();
  const day = Math.floor(diff / 86400000);
  return Math.abs(day) % FINANCE_QUOTES.length;
}

export function QuoteBanner() {
  const [index, setIndex] = useState<number>(() => getDailyStartIndex());
  const quote = FINANCE_QUOTES[index] ?? FINANCE_QUOTES[0]!;

  const prev = () => setIndex((i) => (i - 1 + FINANCE_QUOTES.length) % FINANCE_QUOTES.length);
  const next = () => setIndex((i) => (i + 1) % FINANCE_QUOTES.length);

  return (
    <div className="relative overflow-hidden rounded-lg bg-[#0D3B26] text-white px-5 py-4 sm:px-6 sm:py-5 border border-[#0A2E1D]">
      {/* Minimal geometric contour wave & hairline motif */}
      <svg
        aria-hidden="true"
        viewBox="0 0 360 120"
        preserveAspectRatio="none"
        className="pointer-events-none absolute right-0 top-0 h-full w-[58%] opacity-[0.16]"
        fill="none"
      >
        <path d="M40 120 C 120 40, 210 15, 360 10" stroke="#A7F3D0" strokeWidth="1" />
        <path d="M85 120 C 155 58, 240 34, 360 32" stroke="#A7F3D0" strokeWidth="1" />
        <path d="M130 120 C 195 76, 265 56, 360 55" stroke="#A7F3D0" strokeWidth="1" />
        <path d="M175 120 C 230 92, 290 78, 360 78" stroke="#A7F3D0" strokeWidth="1" />
        <path
          d="M272 92 C 286 72, 298 48, 305 24 C 314 48, 324 72, 338 88 C 320 82, 306 84, 294 92"
          stroke="#FFFFFF"
          strokeWidth="1.2"
          strokeLinecap="round"
        />
        <circle cx="305" cy="24" r="2.2" fill="#A7F3D0" />
      </svg>

      <div className="relative z-10 flex items-center justify-between gap-4">
        <div className="flex items-start gap-3.5 min-w-0">
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            className="w-5 h-5 text-[#6EE7B7] shrink-0 mt-0.5"
            fill="currentColor"
          >
            <path d="M9.5 6.5C7.1 7.9 5.5 10.3 5.5 13.5H10V19H4V13.8C4 9.5 6 6.2 9.1 4.5L9.5 6.5ZM19.5 6.5C17.1 7.9 15.5 10.3 15.5 13.5H20V19H14V13.8C14 9.5 16 6.2 19.1 4.5L19.5 6.5Z" />
          </svg>
          <div className="min-w-0">
            <p className="text-[13px] sm:text-sm font-medium leading-snug text-white tracking-[-0.01em]">
              {quote.text}
            </p>
            <p className="text-[11px] text-[#A7F3D0] mt-1 tracking-wide">
              {quote.author}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={prev}
            aria-label="Previous quote"
            className="p-1.5 rounded-md text-[#A7F3D0] hover:text-white hover:bg-white/10 transition-colors"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={next}
            aria-label="Next quote"
            className="p-1.5 rounded-md text-[#A7F3D0] hover:text-white hover:bg-white/10 transition-colors"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}

export function QuietQuoteFooter() {
  const quote = FINANCE_QUOTES[(getDailyStartIndex() + 1) % FINANCE_QUOTES.length]!;
  return (
    <footer className="pt-4 mt-2 border-t border-[#E6E8EE] flex flex-wrap items-center justify-between gap-3 text-[11px] text-[#64748B]">
      <div className="flex items-center gap-2 min-w-0">
        <svg
          aria-hidden="true"
          viewBox="0 0 28 12"
          className="w-7 h-3 text-[#0F5132] shrink-0"
          fill="none"
        >
          <path d="M1 10H27" stroke="currentColor" strokeOpacity="0.3" strokeWidth="1.2" strokeLinecap="round" />
          <path d="M7 10C10 8 12.2 5 13.8 1.5C15.2 4.8 17.5 7.6 20 9.4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <span className="truncate">
          “{quote.text}” <span className="text-[#94A3B8]">— {quote.author}</span>
        </span>
      </div>
      <span className="font-mono text-[11px] text-[#94A3B8] shrink-0">SharkFin</span>
    </footer>
  );
}
