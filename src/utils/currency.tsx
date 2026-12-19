import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';

export interface CurrencyConfig {
  code: string;
  name: string;
  symbol: string;
  rateFromUSD: number;
  decimals: number;
  quickContributeUSD: number;
}

export const CURRENCIES: CurrencyConfig[] = [
  { code: 'USD', name: 'US Dollar', symbol: '$', rateFromUSD: 1, decimals: 2, quickContributeUSD: 250 },
  { code: 'EUR', name: 'Euro', symbol: '€', rateFromUSD: 0.92, decimals: 2, quickContributeUSD: 250 },
  { code: 'GBP', name: 'British Pound', symbol: '£', rateFromUSD: 0.79, decimals: 2, quickContributeUSD: 250 },
  { code: 'INR', name: 'Indian Rupee', symbol: '₹', rateFromUSD: 84.5, decimals: 0, quickContributeUSD: 250 },
  { code: 'CAD', name: 'Canadian Dollar', symbol: 'C$', rateFromUSD: 1.4, decimals: 2, quickContributeUSD: 250 },
  { code: 'AUD', name: 'Australian Dollar', symbol: 'A$', rateFromUSD: 1.54, decimals: 2, quickContributeUSD: 250 },
  { code: 'JPY', name: 'Japanese Yen', symbol: '¥', rateFromUSD: 154, decimals: 0, quickContributeUSD: 250 },
  { code: 'CHF', name: 'Swiss Franc', symbol: 'CHF ', rateFromUSD: 0.88, decimals: 2, quickContributeUSD: 250 },
  { code: 'SGD', name: 'Singapore Dollar', symbol: 'S$', rateFromUSD: 1.34, decimals: 2, quickContributeUSD: 250 },
  { code: 'AED', name: 'UAE Dirham', symbol: 'AED ', rateFromUSD: 3.67, decimals: 2, quickContributeUSD: 250 },
  { code: 'CNY', name: 'Chinese Yuan', symbol: '¥', rateFromUSD: 7.25, decimals: 2, quickContributeUSD: 250 },
  { code: 'HKD', name: 'Hong Kong Dollar', symbol: 'HK$', rateFromUSD: 7.78, decimals: 2, quickContributeUSD: 250 },
  { code: 'KRW', name: 'South Korean Won', symbol: '₩', rateFromUSD: 1410, decimals: 0, quickContributeUSD: 250 },
  { code: 'BRL', name: 'Brazilian Real', symbol: 'R$', rateFromUSD: 5.8, decimals: 2, quickContributeUSD: 250 },
  { code: 'MXN', name: 'Mexican Peso', symbol: 'MX$', rateFromUSD: 20.1, decimals: 2, quickContributeUSD: 250 },
  { code: 'NZD', name: 'New Zealand Dollar', symbol: 'NZ$', rateFromUSD: 1.7, decimals: 2, quickContributeUSD: 250 },
  { code: 'SEK', name: 'Swedish Krona', symbol: 'kr ', rateFromUSD: 10.9, decimals: 0, quickContributeUSD: 250 },
  { code: 'NOK', name: 'Norwegian Krone', symbol: 'kr ', rateFromUSD: 11.1, decimals: 0, quickContributeUSD: 250 },
  { code: 'ZAR', name: 'South African Rand', symbol: 'R', rateFromUSD: 18.2, decimals: 2, quickContributeUSD: 250 },
  { code: 'PLN', name: 'Polish Zloty', symbol: 'zł ', rateFromUSD: 4.05, decimals: 2, quickContributeUSD: 250 },
];

const CURRENCY_MAP: Record<string, CurrencyConfig> = Object.fromEntries(
  CURRENCIES.map((c) => [c.code, c])
);

const STORAGE_KEY = 'my_finances_display_currency';

interface CurrencyContextValue {
  currency: CurrencyConfig;
  currencies: CurrencyConfig[];
  setCurrencyCode: (code: string) => void;
  convertFromUSD: (usdAmount: number) => number;
  convertToUSD: (localAmount: number) => number;
  formatMoney: (usdAmount: number, showPlus?: boolean) => string;
  formatMoneyWhole: (usdAmount: number) => string;
  formatCompactMoney: (usdAmount: number) => string;
  formatRaw: (localAmount: number) => string;
}

const CurrencyContext = createContext<CurrencyContextValue | null>(null);

function readInitialCurrency(): string {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved && CURRENCY_MAP[saved]) return saved;
  } catch {
    // ignore storage error
  }
  return 'USD';
}

export function CurrencyProvider({ children }: { children: ReactNode }) {
  const [code, setCode] = useState<string>(() => readInitialCurrency());

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, code);
    } catch {
      // ignore storage error
    }
  }, [code]);

  const currency = CURRENCY_MAP[code] ?? CURRENCIES[0];

  const setCurrencyCode = useCallback((nextCode: string) => {
    if (CURRENCY_MAP[nextCode]) {
      setCode(nextCode);
    }
  }, []);

  const convertFromUSD = useCallback(
    (usdAmount: number) => usdAmount * currency.rateFromUSD,
    [currency.rateFromUSD]
  );

  const convertToUSD = useCallback(
    (localAmount: number) => localAmount / currency.rateFromUSD,
    [currency.rateFromUSD]
  );

  const formatMoney = useCallback(
    (usdAmount: number, showPlus = false) => {
      const converted = usdAmount * currency.rateFromUSD;
      const fmt = new Intl.NumberFormat(
        currency.code === 'INR' ? 'en-IN' : 'en-US',
        {
          minimumFractionDigits: currency.decimals,
          maximumFractionDigits: currency.decimals,
        }
      );
      const num = fmt.format(Math.abs(converted));
      if (converted < 0) return `−${currency.symbol}${num}`;
      if (showPlus && converted > 0) return `+${currency.symbol}${num}`;
      return `${currency.symbol}${num}`;
    },
    [currency]
  );

  const formatMoneyWhole = useCallback(
    (usdAmount: number) => {
      const converted = usdAmount * currency.rateFromUSD;
      const fmt = new Intl.NumberFormat(
        currency.code === 'INR' ? 'en-IN' : 'en-US',
        {
          minimumFractionDigits: 0,
          maximumFractionDigits: 0,
        }
      );
      const num = fmt.format(Math.abs(converted));
      return converted < 0
        ? `−${currency.symbol}${num}`
        : `${currency.symbol}${num}`;
    },
    [currency]
  );

  const formatCompactMoney = useCallback(
    (usdAmount: number) => {
      const converted = usdAmount * currency.rateFromUSD;
      const abs = Math.abs(converted);
      const prefix = converted < 0 ? '−' : '';
      if (currency.code === 'INR') {
        if (abs >= 10_000_000) return `${prefix}${currency.symbol}${(abs / 10_000_000).toFixed(1)}Cr`;
        if (abs >= 100_000) return `${prefix}${currency.symbol}${(abs / 100_000).toFixed(1)}L`;
        if (abs >= 1_000) return `${prefix}${currency.symbol}${(abs / 1_000).toFixed(0)}k`;
        return `${prefix}${currency.symbol}${abs.toFixed(0)}`;
      }
      if (abs >= 1_000_000) return `${prefix}${currency.symbol}${(abs / 1_000_000).toFixed(1)}M`;
      if (abs >= 1_000)
        return `${prefix}${currency.symbol}${(abs / 1_000).toFixed(abs >= 10_000 ? 0 : 1)}k`;
      return `${prefix}${currency.symbol}${abs.toFixed(0)}`;
    },
    [currency]
  );

  const formatRaw = useCallback(
    (localAmount: number) => {
      const fmt = new Intl.NumberFormat(
        currency.code === 'INR' ? 'en-IN' : 'en-US',
        {
          minimumFractionDigits: 0,
          maximumFractionDigits: currency.decimals,
        }
      );
      return `${currency.symbol}${fmt.format(Math.abs(localAmount))}`;
    },
    [currency]
  );

  const value = useMemo<CurrencyContextValue>(
    () => ({
      currency,
      currencies: CURRENCIES,
      setCurrencyCode,
      convertFromUSD,
      convertToUSD,
      formatMoney,
      formatMoneyWhole,
      formatCompactMoney,
      formatRaw,
    }),
    [
      currency,
      setCurrencyCode,
      convertFromUSD,
      convertToUSD,
      formatMoney,
      formatMoneyWhole,
      formatCompactMoney,
      formatRaw,
    ]
  );

  return (
    <CurrencyContext.Provider value={value}>
      {children}
    </CurrencyContext.Provider>
  );
}

export function useCurrency(): CurrencyContextValue {
  const ctx = useContext(CurrencyContext);
  if (!ctx) throw new Error('useCurrency must be used within CurrencyProvider');
  return ctx;
}
