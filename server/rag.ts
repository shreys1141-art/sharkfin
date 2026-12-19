export interface RagChunkInput {
  id: string;
  source: string;
  title: string;
  text: string;
}

export type RetrievalMode = 'hybrid' | 'bm25' | 'vector';

export interface RagSearchOptions {
  mode?: RetrievalMode;
  useExpansion?: boolean;
  useMmr?: boolean;
  sourceFilter?: string;
  topK?: number;
}

export interface ExtractiveLine {
  ref: string;
  source: string;
  title: string;
  text: string;
  score: number;
}

export interface RetrievedChunk extends RagChunkInput {
  ref: string;
  score: number;
  bm25Score: number;
  cosineScore: number;
  rrfScore: number;
  matchedTerms: string[];
  topExcerpts: string[];
}

export interface RagSearchResult {
  query: string;
  normalizedTerms: string[];
  expandedTerms: string[];
  mode: RetrievalMode;
  useExpansion: boolean;
  useMmr: boolean;
  totalIndexed: number;
  candidateCount: number;
  latencyMs: number;
  answer: string;
  extractiveLines: ExtractiveLine[];
  sources: RetrievedChunk[];
}

const STOPWORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'but', 'if', 'then', 'else', 'when', 'at', 'by',
  'for', 'with', 'about', 'against', 'between', 'into', 'through', 'during',
  'before', 'after', 'above', 'below', 'to', 'from', 'up', 'down', 'in', 'out',
  'on', 'off', 'over', 'under', 'again', 'further', 'once', 'here', 'there',
  'where', 'why', 'how', 'all', 'any', 'both', 'each', 'few', 'more', 'most',
  'other', 'some', 'such', 'no', 'nor', 'not', 'only', 'own', 'same', 'so',
  'than', 'too', 'very', 'can', 'will', 'just', 'should', 'now', 'is', 'am',
  'are', 'was', 'were', 'be', 'been', 'being', 'have', 'has', 'had', 'do',
  'does', 'did', 'of', 'my', 'me', 'i', 'our', 'we', 'your', 'you', 'it',
  'its', 'they', 'them', 'their', 'this', 'that', 'these', 'those', 'much',
  'many', 'what', 'which', 'who', 'tell', 'show', 'give', 'please', 'find',
]);

// Domain-specific financial thesaurus for deterministic query expansion
const SYNONYM_GROUPS: string[][] = [
  ['loan', 'loans', 'emi', 'emis', 'debt', 'debts', 'liability', 'liabilities', 'apr', 'interest', 'payoff', 'closure', 'principal', 'installment', 'mortgage', 'borrow'],
  ['salary', 'pay', 'paycheck', 'income', 'earning', 'earnings', 'wage', 'survival', 'comfortable', 'stream', 'freelance', 'shortfall', 'gap', 'surplus', 'takehome'],
  ['spend', 'spending', 'expense', 'expenses', 'cost', 'discretionary', 'safe', 'outflow', 'burn', 'purchase'],
  ['budget', 'budgets', 'limit', 'envelope', 'cap', 'allowance', 'remaining', 'left', 'overspent'],
  ['runway', 'emergency', 'cash', 'liquid', 'liquidity', 'buffer', 'cushion', 'checking', 'savings', 'fd', 'deposit', 'months'],
  ['invest', 'investment', 'investments', 'portfolio', 'holding', 'holdings', 'stock', 'stocks', 'equity', 'gold', 'sgb', 'mutual', 'fund', 'funds', 'etf', 'sip', 'return', 'pnl', 'gain', 'loss', 'profit', 'zerodha', 'groww', 'upstox', 'angel', 'broker'],
  ['bill', 'bills', 'subscription', 'subscriptions', 'recurring', 'due', 'upcoming', 'renewal', 'autopay', 'monthly'],
  ['goal', 'goals', 'target', 'targets', 'save', 'saving', 'milestone', 'progress', 'pace', 'funded'],
  ['networth', 'net', 'worth', 'asset', 'assets', 'balance', 'wealth', 'risk', 'risks', 'overview', 'snapshot', 'summary'],
  ['transaction', 'transactions', 'ledger', 'history', 'recent', 'merchant', 'payment', 'transfer'],
];

const SYNONYM_MAP = new Map<string, string[]>();
for (const group of SYNONYM_GROUPS) {
  for (const term of group) {
    const existing = SYNONYM_MAP.get(term) ?? [];
    for (const related of group) {
      if (related !== term && !existing.includes(related)) existing.push(related);
    }
    SYNONYM_MAP.set(term, existing);
  }
}

const PRESERVE_TOKENS = new Set(['emi', 'apr', 'sip', 'etf', 'fd', 'hsa', 'ira', 'pnl', 'sgb', 'apy', '401k']);

function stemToken(token: string): string {
  if (token.length <= 3 || PRESERVE_TOKENS.has(token)) return token;
  if (token.endsWith('ies') && token.length > 4) return `${token.slice(0, -3)}y`;
  if (token.endsWith('ing') && token.length > 5) return token.slice(0, -3);
  if (token.endsWith('ment') && token.length > 6) return token.slice(0, -4);
  if (token.endsWith('ed') && token.length > 4) return token.slice(0, -2);
  if (token.endsWith('es') && token.length > 4) return token.slice(0, -2);
  if (token.endsWith('s') && !token.endsWith('ss') && token.length > 3) return token.slice(0, -1);
  return token;
}

function rawWordTokens(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9%$₹£€]+/g, ' ')
    .split(/\s+/)
    .map((t) => t.replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, ''))
    .filter((t) => t.length >= 2 && !STOPWORDS.has(t));
}

function tokenize(text: string): string[] {
  return rawWordTokens(text).map(stemToken);
}

function charTrigrams(text: string): string[] {
  const words = rawWordTokens(text);
  const grams: string[] = [];
  for (const w of words) {
    if (w.length < 3) {
      grams.push(`w:${w}`);
      continue;
    }
    const padded = `^${w}$`;
    for (let i = 0; i <= padded.length - 3; i++) {
      grams.push(padded.slice(i, i + 3));
    }
  }
  return grams;
}

function expandQuery(question: string, enabled: boolean): {
  baseTerms: string[];
  expandedTerms: string[];
  weightedTerms: Map<string, number>;
} {
  const lower = question.toLowerCase();
  const baseRaw = rawWordTokens(question);
  if (lower.includes('net worth')) baseRaw.push('networth');
  if (lower.includes('credit card')) baseRaw.push('debt', 'liability');
  if (lower.includes('fixed deposit')) baseRaw.push('fd', 'savings', 'deposit');
  if (lower.includes('mutual fund')) baseRaw.push('mutual', 'fund');

  const baseTerms = Array.from(new Set(baseRaw.map(stemToken)));
  const weightedTerms = new Map<string, number>();
  for (const t of baseTerms) weightedTerms.set(t, 1.0);

  const expandedSet = new Set<string>();
  if (enabled) {
    const rawSet = new Set(baseRaw);
    for (const r of baseRaw) {
      const syns = SYNONYM_MAP.get(r);
      if (!syns) continue;
      for (const s of syns.slice(0, 8)) {
        const stemmed = stemToken(s);
        if (!rawSet.has(s) && !weightedTerms.has(stemmed)) {
          expandedSet.add(s);
          weightedTerms.set(stemmed, 0.45);
        }
      }
    }
  }

  return {
    baseTerms,
    expandedTerms: Array.from(expandedSet).slice(0, 12),
    weightedTerms,
  };
}

function buildTermFreq(tokens: string[]): Map<string, number> {
  const tf = new Map<string, number>();
  for (const t of tokens) tf.set(t, (tf.get(t) ?? 0) + 1);
  return tf;
}

function sparseCosine(a: Map<string, number>, b: Map<string, number>): number {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (const v of a.values()) normA += v * v;
  for (const v of b.values()) normB += v * v;
  if (normA === 0 || normB === 0) return 0;
  const [small, large] = a.size <= b.size ? [a, b] : [b, a];
  for (const [k, av] of small.entries()) {
    const bv = large.get(k);
    if (bv !== undefined) dot += av * bv;
  }
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

function splitChunkIntoFacts(text: string): string[] {
  const rawParts = text
    .split(/(?<=[.!?])\s+|;\s+|\n+/)
    .map((p) => p.trim())
    .filter((p) => p.length >= 12);
  return rawParts.length > 0 ? rawParts : [text.trim()];
}

function scoreFactLine(line: string, weightedTerms: Map<string, number>): number {
  const tokens = tokenize(line);
  if (tokens.length === 0) return 0;
  const uniq = new Set(tokens);
  let score = 0;
  for (const [term, w] of weightedTerms.entries()) {
    if (uniq.has(term)) score += w;
  }
  return score / Math.sqrt(Math.max(4, uniq.size));
}

function computeDocJaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  for (const item of a) if (b.has(item)) inter += 1;
  return inter / (a.size + b.size - inter);
}

function extractByRegex(text: string, regex: RegExp): string | null {
  const m = text.match(regex);
  return m?.[1]?.trim() ?? null;
}

function isNegativeMoney(val: string | null): boolean {
  if (!val) return false;
  return val.startsWith('-') || val.startsWith('−');
}

function absMoney(val: string): string {
  return val.replace(/^[-−]\s*/, '');
}

function cleanRawFactForProse(line: string): string {
  return line
    .replace(/\bP&L\b/gi, 'profit or loss')
    .replace(/\bAPR\b/g, 'interest rate')
    .replace(/\bLTP\b/g, 'current price')
    .replace(/\|/g, ',')
    .replace(/\s+/g, ' ')
    .trim();
}

function composeHumanAnswer(
  question: string,
  allChunks: RagChunkInput[],
  topChunks: RetrievedChunk[],
  extractiveLines: ExtractiveLine[]
): string {
  const q = question.toLowerCase();
  const findChunk = (id: string) => allChunks.find((c) => c.id === id);
  const overview = findChunk('overview_snapshot')?.text ?? '';
  const salary = findChunk('salary_plan')?.text ?? '';
  const budgetsSum = findChunk('budgets_summary')?.text ?? '';
  const holdingsSum = findChunk('holdings_summary')?.text ?? '';
  const subsSum = findChunk('subscriptions_summary')?.text ?? '';
  const goalsSum = findChunk('goals_summary')?.text ?? '';

  const parts: string[] = [];

  const wantsSpend = /\b(spend|safe|afford|discretionary|left over|extra|buy|money left)\b/.test(q);
  const wantsDebt = /\b(loan|loans|debt|emi|emis|payoff|pay off|interest|owe|credit card|liability)\b/.test(q);
  const wantsSalary = /\b(salary|earn|earning|income|comfortable|survival|enough|paycheck|gap|shortfall|surplus)\b/.test(q);
  const wantsBudget = /\b(budget|budgets|limit|overspend|over budget|track|remaining)\b/.test(q);
  const wantsInvest = /\b(invest|investment|investments|stock|stocks|gold|mutual|fund|etf|portfolio|holding|groww|zerodha|upstox|profit|loss|return|pnl)\b/.test(q);
  const wantsBills = /\b(bill|bills|subscription|subscriptions|recurring|due|upcoming|autopay)\b/.test(q);
  const wantsGoals = /\b(goal|goals|target|saving for|milestone|progress|funded)\b/.test(q);
  const wantsRunway = /\b(runway|emergency|liquid|cushion|buffer|how long|survive)\b/.test(q);
  const wantsSummary = /\b(net worth|overview|summary|snapshot|how am i doing|risk|overall|health|balance)\b/.test(q);

  if (wantsSpend && overview) {
    const safe = extractByRegex(overview, /Safe monthly discretionary spend:\s*(.+?)\s*\(Baseline/i);
    const inc = extractByRegex(overview, /Baseline income\s+(.+?)\s+minus loan EMI/i);
    const emi = extractByRegex(overview, /minus loan EMI\s+(.+?),\s*active bills/i);
    const bills = extractByRegex(overview, /active bills\s+(.+?),\s*goal pace/i);
    if (safe) {
      if (isNegativeMoney(safe)) {
        parts.push(
          `Right now things look a little tight—after your regular commitments, you're actually overcommitted by about ${absMoney(safe)} a month.`
        );
      } else {
        parts.push(
          `You can comfortably spend about ${safe.trim()} this month on everyday extras and wants without throwing off your plan.`
        );
      }
      if (inc && emi && bills) {
        parts.push(
          `That leaves room after setting aside ${emi.trim()} for loan payments and ${bills.trim()} for recurring bills from your ${inc.trim()} monthly baseline income.`
        );
      }
    }
  }

  if (wantsRunway && overview) {
    const cash = extractByRegex(overview, /Liquid cash [^:]*:\s*(.+?)\.\s*Estimated cash runway/i);
    const runway = extractByRegex(overview, /Estimated cash runway[^:]*:\s*([^.]+)/i);
    if (cash && runway) {
      const moNum = parseFloat(runway);
      const comment =
        !Number.isNaN(moNum) && moNum >= 6
          ? 'That is a really healthy safety cushion.'
          : !Number.isNaN(moNum) && moNum >= 3
            ? 'That gives you a solid starting cushion, though nudging it toward 6 months will feel even safer.'
            : 'That is a bit thin right now, so building up liquid savings should stay a priority.';
      parts.push(
        `You currently have ${cash.trim()} in liquid cash, which can cover about ${runway.trim()} of core bills and loan payments if your income paused. ${comment}`
      );
    }
  }

  if (wantsDebt && overview) {
    const principal = extractByRegex(overview, /Total debt principal:\s*(.+?),\s*remaining interest/i);
    const interest = extractByRegex(overview, /remaining interest:\s*(.+?),\s*total monthly EMI/i);
    const emi = extractByRegex(overview, /total monthly EMI[^:]*:\s*(.+?),\s*estimated debt-free date/i);
    const debtFree = extractByRegex(overview, /estimated debt-free date:\s*([^.(]+)/i);
    const duration = extractByRegex(overview, /estimated debt-free date:[^(]+\(([^)]+)\)/i);
    if (principal) {
      if (principal.replace(/[^\d]/g, '') === '0') {
        parts.push(`Good news—you don't have any active debt right now.`);
      } else {
        let sentence = `You currently owe ${principal.trim()} in total`;
        if (emi) sentence += `, paying about ${emi.trim()} each month toward it`;
        sentence += '.';
        if (debtFree) {
          sentence += ` At your current pace, you'll be completely debt-free by ${debtFree.trim()}`;
          if (duration) sentence += ` (${duration.trim()} from now)`;
          sentence += '.';
        }
        if (interest) {
          sentence += ` Expect roughly ${interest.trim()} in remaining interest along the way, so any small extra payment helps cut that down.`;
        }
        parts.push(sentence);
      }
    }
  }

  if (wantsSalary && salary) {
    const survival = extractByRegex(salary, /Minimum survival salary:\s*(.+?)\/mo/i);
    const comfortable = extractByRegex(salary, /Comfortable living salary:\s*(.+?)\/mo/i);
    const active = extractByRegex(salary, /Active monthly income from income sources:\s*(.+?)\/mo/i);
    const gap = extractByRegex(salary, /Gap to comfortable living:\s*(.+?)\/mo/i);
    if (comfortable && active) {
      if (gap && isNegativeMoney(gap)) {
        parts.push(
          `You're in a good spot—your active income of ${active.trim()} a month already beats your comfortable living target of ${comfortable.trim()} by ${absMoney(gap.trim())}.`
        );
      } else if (gap) {
        parts.push(
          `Your active income is around ${active.trim()} a month, which is about ${gap.trim()} short of your comfortable living target of ${comfortable.trim()}.`
        );
      } else {
        parts.push(
          `Your active income is ${active.trim()} a month compared with a comfortable living target of ${comfortable.trim()}.`
        );
      }
      if (survival) {
        parts.push(
          `Just to cover essentials and loan payments, the bare minimum you need is ${survival.trim()} a month.`
        );
      }
    }
  }

  if (wantsBudget && budgetsSum) {
    const total = extractByRegex(budgetsSum, /Total monthly budget:\s*(.+?)\.\s*Actual/i);
    const spent = extractByRegex(budgetsSum, /Actual spent:\s*(.+?)\.\s*Remaining/i);
    const rem = extractByRegex(budgetsSum, /Remaining budget:\s*(.+?)\.(?:\s|$)/i);
    if (total && spent && rem) {
      if (isNegativeMoney(rem)) {
        parts.push(
          `You've spent ${spent.trim()} against a monthly budget of ${total.trim()}, which puts you ${absMoney(rem.trim())} over plan so far.`
        );
      } else {
        parts.push(
          `So far this month you've spent ${spent.trim()} out of your ${total.trim()} budget, leaving ${rem.trim()} to work with.`
        );
      }
    }
    const overCats = allChunks
      .filter((c) => c.source === 'Budgets' && c.id.startsWith('budget_') && /over budget/i.test(c.text))
      .map((c) => c.title.replace(/^Budget\s*·\s*/, ''));
    if (overCats.length > 0) {
      parts.push(`The only area running over right now is ${overCats.join(', ')}, so that's the best place to ease back first.`);
    } else if (allChunks.some((c) => c.id.startsWith('budget_'))) {
      parts.push(`Every category is staying within its limit right now.`);
    }
  }

  if (wantsInvest && holdingsSum) {
    const invested = extractByRegex(holdingsSum, /Total invested:\s*(.+?)\.\s*Current/i);
    const value = extractByRegex(holdingsSum, /Current portfolio value:\s*(.+?)\.\s*Unrealized/i);
    const pnl = extractByRegex(holdingsSum, /Unrealized P&L:\s*(.+?)\.\s*Total/i);
    if (value && invested && pnl) {
      const losing = isNegativeMoney(pnl);
      parts.push(
        `Your portfolio is currently worth ${value.trim()}, compared to ${invested.trim()} that you put in—so you're ${losing ? 'down' : 'up'} by ${absMoney(pnl.trim())} overall.`
      );
      const holdingNames = allChunks
        .filter((c) => c.id.startsWith('holding_'))
        .slice(0, 3)
        .map((c) => c.title.split(' (')[0]);
      if (holdingNames.length > 0) {
        parts.push(`Your main holdings right now include ${holdingNames.join(', ')}.`);
      }
    }
  }

  if (wantsBills && subsSum) {
    const rate = extractByRegex(subsSum, /Active monthly run rate:\s*(.+?)\/mo/i);
    const count = extractByRegex(subsSum, /Active bills count:\s*(\d+)/i);
    if (rate) {
      parts.push(
        `Your active recurring bills add up to about ${rate.trim()} a month${count ? ` across ${count} active bills` : ''}.`
      );
    }
    const subItems = allChunks
      .filter((c) => c.id.startsWith('sub_') && /Status:\s*active/i.test(c.text))
      .slice(0, 3)
      .map((c) => {
        const name = c.title.split(' (')[0];
        const amt = extractByRegex(c.text, /Amount:\s*(.+?)\.\s*Status/i);
        const due = extractByRegex(c.text, /Next due date:\s*([^.]+)/i);
        return amt && due ? `${name} (${amt} due ${due})` : name;
      });
    if (subItems.length > 0) {
      parts.push(`The ones coming up include ${subItems.join(', ')}.`);
    }
  }

  if (wantsGoals && goalsSum) {
    const progress = extractByRegex(goalsSum, /Combined goal progress:\s*(.+?)\.\s*$/i);
    if (progress) {
      parts.push(`Across your goals, you have ${progress.trim()}.`);
    }
    const goalItems = allChunks
      .filter((c) => c.id.startsWith('goal_'))
      .slice(0, 2)
      .map((c) => {
        const name = c.title.replace(/^Goal\s*·\s*/, '');
        const pct = extractByRegex(c.text, /\((\d+% funded)\)/i);
        const pace = extractByRegex(c.text, /Monthly pace needed:\s*(.+?)\.\s*$/i);
        return `${name}${pct ? ` is ${pct}` : ''}${pace ? ` and needs about ${pace} to stay on time` : ''}`;
      });
    if (goalItems.length > 0) {
      parts.push(`Specifically, ${goalItems.join(', while ')}.`);
    }
  }

  if ((wantsSummary || parts.length === 0) && overview && (wantsSummary || topChunks.some((c) => c.id === 'overview_snapshot'))) {
    const nw = extractByRegex(overview, /Net worth:\s*(.+?)\s*\(Assets:/i);
    const assets = extractByRegex(overview, /Assets:\s*(.+?),\s*Liabilities:/i);
    const liab = extractByRegex(overview, /Liabilities:\s*(.+?)\)/i);
    const flow = extractByRegex(overview, /net cash flow:\s*(.+?)\./i);
    if (nw && assets && liab) {
      parts.push(
        `Overall, your net worth sits at ${nw.trim()}—you have ${assets.trim()} in assets and ${liab.trim()} in debt.${flow ? ` Your net cash flow this month is ${flow.trim()}.` : ''}`
      );
    }
  }

  if (parts.length === 0) {
    const bestFacts = extractiveLines.slice(0, 3).map((l) => cleanRawFactForProse(l.text));
    if (bestFacts.length === 0) {
      return `I couldn't find anything matching that in your records yet. Try asking about your spending, loans, salary, budgets, bills, savings goals, or investments.`;
    }
    const joined = bestFacts.join(' ').replace(/\s+/g, ' ').trim();
    return `Here's the clearest picture from what you have tracked: ${joined}`;
  }

  return parts.join(' ');
}

export function runAdvancedRagSearch(
  question: string,
  chunks: RagChunkInput[],
  options: RagSearchOptions = {}
): RagSearchResult {
  const startedAt = performance.now();
  const mode: RetrievalMode = options.mode ?? 'hybrid';
  const useExpansion = options.useExpansion ?? true;
  const useMmr = options.useMmr ?? true;
  const topK = Math.max(1, Math.min(12, options.topK ?? 6));
  const sourceFilter = options.sourceFilter && options.sourceFilter !== 'All' ? options.sourceFilter : null;

  const candidates = sourceFilter
    ? chunks.filter((c) => c.source.toLowerCase() === sourceFilter.toLowerCase())
    : chunks;

  const { baseTerms, expandedTerms, weightedTerms } = expandQuery(question, useExpansion);

  if (candidates.length === 0) {
    return {
      query: question,
      normalizedTerms: baseTerms,
      expandedTerms,
      mode,
      useExpansion,
      useMmr,
      totalIndexed: chunks.length,
      candidateCount: 0,
      latencyMs: Math.round((performance.now() - startedAt) * 100) / 100,
      answer: `There aren't any records in that section yet. Try asking across Everything instead.`,
      extractiveLines: [],
      sources: [],
    };
  }

  // ---- Stage 1: Multi-field Tokenization & Statistics ----
  const docData = candidates.map((chunk) => {
    const titleTokens = tokenize(chunk.title);
    const sourceTokens = tokenize(chunk.source);
    const bodyTokens = tokenize(chunk.text);
    // Weighted multi-field token bag for BM25
    const combinedTokens: string[] = [
      ...titleTokens, ...titleTokens, ...titleTokens,
      ...sourceTokens, ...sourceTokens,
      ...bodyTokens,
    ];
    const tf = buildTermFreq(combinedTokens);
    const allTermsSet = new Set(combinedTokens);
    const wordAndGram = [
      ...combinedTokens,
      ...charTrigrams(`${chunk.source} ${chunk.title} ${chunk.text}`),
    ];
    const featureTf = buildTermFreq(wordAndGram);
    return { chunk, tf, len: combinedTokens.length, allTermsSet, featureTf };
  });

  const N = docData.length;
  const avgdl = docData.reduce((s, d) => s + d.len, 0) / Math.max(1, N);

  // Document frequency for BM25 & TF-IDF
  const dfBm25 = new Map<string, number>();
  const dfVec = new Map<string, number>();
  for (const d of docData) {
    for (const term of d.tf.keys()) {
      dfBm25.set(term, (dfBm25.get(term) ?? 0) + 1);
    }
    for (const feat of d.featureTf.keys()) {
      dfVec.set(feat, (dfVec.get(feat) ?? 0) + 1);
    }
  }

  // ---- Stage 2A: Okapi BM25 Lexical Scoring ----
  const k1 = 1.5;
  const b = 0.75;
  const bm25RawScores = docData.map((d) => {
    let score = 0;
    for (const [term, qWeight] of weightedTerms.entries()) {
      const f = d.tf.get(term) ?? 0;
      if (f === 0) continue;
      const df = dfBm25.get(term) ?? 0;
      const idf = Math.log(1 + (N - df + 0.5) / (df + 0.5));
      const denom = f + k1 * (1 - b + b * (d.len / Math.max(1, avgdl)));
      score += qWeight * idf * ((f * (k1 + 1)) / denom);
    }
    return score;
  });

  // ---- Stage 2B: Sublinear TF-IDF + Character Trigram Vector Cosine ----
  const queryFeatureWeights = new Map<string, number>();
  for (const [term, qWeight] of weightedTerms.entries()) {
    queryFeatureWeights.set(term, qWeight);
  }
  for (const g of charTrigrams(question)) {
    queryFeatureWeights.set(g, (queryFeatureWeights.get(g) ?? 0) + 0.25);
  }
  const queryVec = new Map<string, number>();
  for (const [feat, w] of queryFeatureWeights.entries()) {
    const df = dfVec.get(feat) ?? 0;
    const idf = Math.log((N + 1) / (df + 1)) + 1;
    queryVec.set(feat, (1 + Math.log(1 + w)) * idf);
  }

  const cosineScores = docData.map((d) => {
    const docVec = new Map<string, number>();
    for (const [feat, f] of d.featureTf.entries()) {
      const df = dfVec.get(feat) ?? 0;
      const idf = Math.log((N + 1) / (df + 1)) + 1;
      docVec.set(feat, (1 + Math.log(f)) * idf);
    }
    return sparseCosine(queryVec, docVec);
  });

  const maxBm25 = Math.max(...bm25RawScores, 0.0001);

  // ---- Stage 3: Reciprocal Rank Fusion (RRF) ----
  const bm25Order = docData
    .map((_, idx) => ({ idx, val: bm25RawScores[idx] ?? 0 }))
    .sort((a, b2) => b2.val - a.val);
  const cosOrder = docData
    .map((_, idx) => ({ idx, val: cosineScores[idx] ?? 0 }))
    .sort((a, b2) => b2.val - a.val);

  const bm25Rank = new Map<number, number>();
  const cosRank = new Map<number, number>();
  bm25Order.forEach((item, r) => bm25Rank.set(item.idx, r + 1));
  cosOrder.forEach((item, r) => cosRank.set(item.idx, r + 1));

  const RRF_K = 60;
  const scored = docData.map((d, idx) => {
    const bm25Norm = Math.min(1, (bm25RawScores[idx] ?? 0) / maxBm25);
    const cos = cosineScores[idx] ?? 0;
    const rrfRaw = 1 / (RRF_K + (bm25Rank.get(idx) ?? N)) + 1 / (RRF_K + (cosRank.get(idx) ?? N));
    const maxRrf = 2 / (RRF_K + 1);
    const rrfNorm = Math.min(1, rrfRaw / maxRrf);

    const matchedTerms = Array.from(weightedTerms.keys()).filter((t) => d.allTermsSet.has(t));

    // Blend rank fusion score with normalized magnitude so weak matches stay visibly lower
    const signalMag = 0.5 * bm25Norm + 0.5 * cos;
    const hybridScore = 0.55 * rrfNorm * Math.max(0.25, signalMag) + 0.45 * signalMag;

    const finalScore =
      mode === 'bm25' ? bm25Norm : mode === 'vector' ? cos : Math.min(1, hybridScore);

    const factLines = splitChunkIntoFacts(d.chunk.text)
      .map((line) => ({ line, s: scoreFactLine(line, weightedTerms) }))
      .sort((a, b2) => b2.s - a.s);

    const topExcerpts = factLines.slice(0, 2).map((f) => f.line);

    return {
      ...d.chunk,
      bm25Score: Math.round(bm25Norm * 1000) / 1000,
      cosineScore: Math.round(cos * 1000) / 1000,
      rrfScore: Math.round(rrfNorm * 1000) / 1000,
      score: Math.round(Math.max(0, Math.min(1, finalScore)) * 1000) / 1000,
      matchedTerms: matchedTerms.slice(0, 8),
      topExcerpts,
      allTermsSet: d.allTermsSet,
      factCandidates: factLines,
    };
  });

  scored.sort((a, b2) => b2.score - a.score);

  // ---- Stage 4: Optional Maximal Marginal Relevance (MMR) Reranking ----
  let selected: typeof scored = [];
  if (useMmr && scored.length > 1) {
    const lambda = 0.78;
    const pool = [...scored];
    while (selected.length < topK && pool.length > 0) {
      let bestIdx = 0;
      let bestMmr = -Infinity;
      for (let i = 0; i < pool.length; i++) {
        const cand = pool[i]!;
        let maxSim = 0;
        for (const chosen of selected) {
          const sim = computeDocJaccard(cand.allTermsSet, chosen.allTermsSet);
          if (sim > maxSim) maxSim = sim;
        }
        const mmr = lambda * cand.score - (1 - lambda) * maxSim;
        if (mmr > bestMmr) {
          bestMmr = mmr;
          bestIdx = i;
        }
      }
      selected.push(pool.splice(bestIdx, 1)[0]!);
    }
  } else {
    selected = scored.slice(0, topK);
  }

  // ---- Stage 5: Cross-Chunk Extractive Fact Synthesis (Zero LLM) ----
  const withRefs = selected.map((c, idx) => ({
    ...c,
    ref: `S${idx + 1}`,
  }));

  const extractivePool: ExtractiveLine[] = [];
  const seenLines = new Set<string>();
  for (const doc of withRefs) {
    for (const fact of doc.factCandidates.slice(0, 3)) {
      const key = fact.line.toLowerCase();
      if (seenLines.has(key)) continue;
      seenLines.add(key);
      // Combine document score and sentence-level match score
      const combined = fact.s * 0.65 + doc.score * 0.35;
      extractivePool.push({
        ref: doc.ref,
        source: doc.source,
        title: doc.title,
        text: fact.line,
        score: Math.round(combined * 1000) / 1000,
      });
    }
  }
  extractivePool.sort((a, b2) => b2.score - a.score);

  const sources: RetrievedChunk[] = withRefs.map((c) => ({
    ref: c.ref,
    id: c.id,
    source: c.source,
    title: c.title,
    text: c.text,
    score: c.score,
    bm25Score: c.bm25Score,
    cosineScore: c.cosineScore,
    rrfScore: c.rrfScore,
    matchedTerms: c.matchedTerms,
    topExcerpts: c.topExcerpts,
  }));

  const extractiveLines = extractivePool.slice(0, 6);
  const answer = composeHumanAnswer(question, candidates, sources, extractiveLines);
  const latencyMs = Math.round((performance.now() - startedAt) * 100) / 100;

  return {
    query: question,
    normalizedTerms: baseTerms,
    expandedTerms,
    mode,
    useExpansion,
    useMmr,
    totalIndexed: chunks.length,
    candidateCount: candidates.length,
    latencyMs,
    answer,
    extractiveLines,
    sources,
  };
}
