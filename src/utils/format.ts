import { BillingCycle, Transaction, TransactionType } from '../types/finance';

const currencyFmt = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const currencyWholeFmt = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

export function formatUSD(value: number, showPlus = false): string {
  const absFormatted = currencyFmt.format(Math.abs(value));
  if (value < 0) return `−${absFormatted}`;
  if (showPlus && value > 0) return `+${absFormatted}`;
  return absFormatted;
}

export function formatUSDWhole(value: number): string {
  const absFormatted = currencyWholeFmt.format(Math.abs(value));
  return value < 0 ? `−${absFormatted}` : absFormatted;
}

export function formatCompactUSD(value: number): string {
  const abs = Math.abs(value);
  const prefix = value < 0 ? '−' : '';
  if (abs >= 1_000_000) return `${prefix}$${(abs / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${prefix}$${(abs / 1_000).toFixed(abs >= 10_000 ? 0 : 1)}k`;
  return `${prefix}$${abs.toFixed(0)}`;
}

export function formatDateUS(iso: string): string {
  const segs = iso.split('-').map(Number);
  if (segs.length !== 3 || segs.some(Number.isNaN)) return iso;
  return new Date(segs[0], segs[1] - 1, segs[2]).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatShortDateUS(iso: string): string {
  const segs = iso.split('-').map(Number);
  if (segs.length !== 3 || segs.some(Number.isNaN)) return iso;
  return new Date(segs[0], segs[1] - 1, segs[2]).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });
}

export function formatMonthLabel(monthKey: string): string {
  const [yr, mo] = monthKey.split('-').map(Number);
  if (!yr || !mo) return monthKey;
  return new Date(yr, mo - 1, 1).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });
}

export function formatShortMonthLabel(monthKey: string): string {
  const [yr, mo] = monthKey.split('-').map(Number);
  if (!yr || !mo) return monthKey;
  return new Date(yr, mo - 1, 1).toLocaleDateString('en-US', {
    month: 'short',
  });
}

export function shiftMonth(monthKey: string, offset: number): string {
  const [yr, mo] = monthKey.split('-').map(Number);
  const dt = new Date(yr, mo - 1 + offset, 1);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
}

export function getMonthlyEquivalent(amount: number, cycle: BillingCycle): number {
  if (cycle === 'annual') return amount / 12;
  if (cycle === 'quarterly') return amount / 3;
  return amount;
}

export function daysUntilDate(targetIso: string, todayIso = '2026-12-19'): number {
  const [y1, m1, d1] = todayIso.split('-').map(Number);
  const [y2, m2, d2] = targetIso.split('-').map(Number);
  const diffMs =
    new Date(y2, m2 - 1, d2).getTime() - new Date(y1, m1 - 1, d1).getTime();
  return Math.round(diffMs / 86_400_000);
}

export function monthsUntilDate(targetIso: string, todayIso = '2026-12-19'): number {
  const [y1, m1] = todayIso.split('-').map(Number);
  const [y2, m2] = targetIso.split('-').map(Number);
  return Math.max(1, (y2 - y1) * 12 + (m2 - m1));
}

export function buildTransactionsCsv(
  items: Transaction[],
  accountNames: Record<string, string>,
  currencyCode = 'USD',
  rateFromUSD = 1
): string {
  const cols = [
    'Date',
    'Description',
    'Merchant',
    'Category',
    'Type',
    `Amount (${currencyCode})`,
    'Account',
    'Status',
    'Notes',
  ];
  const quote = (raw: string) => {
    const escaped = raw.replace(/"/g, '""');
    return /[",\n\r]/.test(escaped) ? `"${escaped}"` : escaped;
  };
  const body = items.map((t) => {
    const converted = t.amount * rateFromUSD;
    const signed = t.type === 'expense' ? -converted : converted;
    return [
      t.date,
      t.description,
      t.merchant ?? '',
      t.category,
      t.type,
      signed.toFixed(2),
      accountNames[t.accountId] ?? t.accountId,
      t.status,
      t.notes ?? '',
    ]
      .map(quote)
      .join(',');
  });
  return [cols.join(','), ...body].join('\n');
}

function splitCsvRow(row: string): string[] {
  const out: string[] = [];
  let buf = '';
  let quoted = false;
  for (let i = 0; i < row.length; i++) {
    const c = row[i];
    if (quoted) {
      if (c === '"' && row[i + 1] === '"') {
        buf += '"';
        i += 1;
      } else if (c === '"') {
        quoted = false;
      } else {
        buf += c;
      }
    } else if (c === '"') {
      quoted = true;
    } else if (c === ',') {
      out.push(buf.trim());
      buf = '';
    } else {
      buf += c;
    }
  }
  out.push(buf.trim());
  return out;
}

function toIsoDate(value: string): string {
  const trimmed = value.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  const us = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (us) {
    return `${us[3]}-${us[1].padStart(2, '0')}-${us[2].padStart(2, '0')}`;
  }
  const dt = new Date(trimmed);
  if (!Number.isNaN(dt.getTime())) {
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
  }
  return '2026-12-19';
}

export function importTransactionsFromCsv(
  rawText: string,
  fallbackAccountId: string
): Omit<Transaction, 'id'>[] {
  const rows = rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  if (rows.length < 2) return [];

  const header = splitCsvRow(rows[0]).map((cell) => cell.toLowerCase());
  const col = (keywords: string[]) =>
    header.findIndex((h) => keywords.some((k) => h.includes(k)));

  const dateCol = col(['date']);
  const descCol = col(['description', 'name', 'title', 'memo', 'merchant']);
  const catCol = col(['category', 'tag']);
  const typeCol = col(['type']);
  const amtCol = col(['amount', 'usd', 'value', 'cost', 'price']);
  const statusCol = col(['status']);
  const noteCol = col(['note']);

  if (amtCol < 0 || descCol < 0) return [];

  const imported: Omit<Transaction, 'id'>[] = [];
  for (let r = 1; r < rows.length && imported.length < 150; r++) {
    const cells = splitCsvRow(rows[r]);
    const numeric = parseFloat((cells[amtCol] ?? '').replace(/[$,\s]/g, ''));
    if (Number.isNaN(numeric) || numeric === 0) continue;

    const kindText = (cells[typeCol] ?? '').toLowerCase();
    let kind: TransactionType = numeric < 0 ? 'expense' : 'income';
    if (kindText.includes('expense') || kindText.includes('debit')) kind = 'expense';
    else if (kindText.includes('income') || kindText.includes('credit')) kind = 'income';
    else if (kindText.includes('transfer')) kind = 'transfer';

    const desc = (cells[descCol] ?? 'Imported Entry').slice(0, 120);
    const category = (cells[catCol] || (kind === 'income' ? 'Salary' : 'Shopping & Home')).slice(0, 50);
    const pending = (cells[statusCol] ?? '').toLowerCase().includes('pending');

    imported.push({
      date: toIsoDate(cells[dateCol] ?? '2026-12-19'),
      description: desc,
      merchant: desc.slice(0, 80),
      category,
      type: kind,
      amount: Math.round(Math.abs(numeric) * 100) / 100,
      accountId: fallbackAccountId,
      status: pending ? 'pending' : 'cleared',
      notes: (cells[noteCol] ?? '').slice(0, 280),
    });
  }
  return imported;
}
