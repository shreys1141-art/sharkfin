import { useEffect, useMemo, useState } from 'react';
import { RefreshCw, Upload } from 'lucide-react';
import { DemoProfileId, Holding } from '../types/finance';
import { useCurrency } from '../utils/currency';
import { Modal } from './Modal';
import { getHealthTone } from '../utils/healthTone';

interface InvestmentsViewProps {
  demoProfile: DemoProfileId;
  holdings: Holding[];
  onSyncLiveHoldings: (items: Holding[]) => void;
  onNotify: (msg: string) => void;
}

export function InvestmentsView({
  demoProfile,
  holdings,
  onSyncLiveHoldings,
  onNotify,
}: InvestmentsViewProps) {
  const { formatMoney, formatCompactMoney, convertToUSD } = useCurrency();
  const [brokerStatus, setBrokerStatus] = useState<{
    groww: boolean;
    zerodha: boolean;
    upstox: boolean;
    angelone: boolean;
  }>({ groww: false, zerodha: false, upstox: false, angelone: false });
  const [syncingBroker, setSyncingBroker] = useState<'groww' | 'zerodha' | 'upstox' | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [rawCsv, setRawCsv] = useState('');
  const [assetFilter, setAssetFilter] = useState<'all' | 'Stock' | 'Gold' | 'Fund'>('all');

  useEffect(() => {
    fetch('/api/brokers/status')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { groww?: boolean; zerodha?: boolean; upstox?: boolean; angelone?: boolean } | null) => {
        if (d) {
          setBrokerStatus({
            groww: Boolean(d.groww),
            zerodha: Boolean(d.zerodha),
            upstox: Boolean(d.upstox),
            angelone: Boolean(d.angelone),
          });
        }
      })
      .catch(() => {
        // keep defaults
      });
  }, []);

  const stats = useMemo(() => {
    let invested = 0;
    let current = 0;
    const byClass: Record<string, number> = {};
    for (const h of holdings) {
      const cost = h.quantity * h.avgCost;
      const val = h.quantity * h.currentPrice;
      invested += cost;
      current += val;
      byClass[h.assetClass] = (byClass[h.assetClass] ?? 0) + val;
    }
    const pnl = current - invested;
    const pnlPct = invested > 0 ? (pnl / invested) * 100 : 0;
    const allocation = Object.entries(byClass)
      .map(([name, val]) => ({
        name,
        val,
        pct: current > 0 ? Math.round((val / current) * 100) : 0,
      }))
      .sort((a, b) => b.val - a.val);
    return { invested, current, pnl, pnlPct, allocation };
  }, [holdings]);

  const handleBrokerSync = async (broker: 'groww' | 'zerodha' | 'upstox') => {
    const label = broker === 'groww' ? 'Groww' : broker === 'zerodha' ? 'Zerodha' : 'Upstox';
    setSyncingBroker(broker);
    try {
      const resp = await fetch(`/api/${broker}/holdings`);
      const data = (await resp.json()) as {
        error?: string;
        holdings?: Array<{
          id: string;
          symbol: string;
          name: string;
          platform?: Holding['platform'];
          assetClass?: Holding['assetClass'];
          quantity: number;
          avgCostINR: number;
          currentPriceINR: number;
        }>;
      };
      if (!resp.ok) {
        onNotify(data.error || `${label} API is not configured yet.`);
        return;
      }
      const mapped: Holding[] = (data.holdings ?? []).map((h) => ({
        id: h.id,
        symbol: h.symbol,
        name: h.name,
        platform: h.platform ?? (label as Holding['platform']),
        market: 'IN',
        assetClass: h.assetClass ?? 'Stock',
        quantity: h.quantity,
        avgCost: h.avgCostINR / 84.5,
        currentPrice: h.currentPriceINR / 84.5,
      }));
      if (mapped.length === 0) {
        onNotify(`Connected to ${label}, but no holdings were returned.`);
        return;
      }
      // Merge holdings from this broker with existing holdings from other platforms
      const others = holdings.filter((item) => item.platform.toLowerCase() !== broker);
      onSyncLiveHoldings([...mapped, ...others]);
      onNotify(`Synced ${mapped.length} live holdings from ${label}.`);
    } catch {
      onNotify(`Unable to contact ${label} API proxy.`);
    } finally {
      setSyncingBroker(null);
    }
  };

  const handleImportCsv = () => {
    const lines = rawCsv
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length < 2) {
      onNotify('Paste a CSV with header: Symbol,Name,AssetClass,Quantity,AvgCost,CurrentPrice');
      return;
    }
    const parsed: Holding[] = [];
    for (let i = 1; i < lines.length; i++) {
      const parts = lines[i].split(',').map((s) => s.trim().replace(/^"|"$/g, ''));
      const [symbol, name, assetClassRaw, qtyRaw, avgRaw, curRaw] = parts;
      const qty = parseFloat(qtyRaw ?? '');
      const avg = parseFloat((avgRaw ?? '').replace(/[$,₹\s]/g, ''));
      const cur = parseFloat((curRaw ?? '').replace(/[$,₹\s]/g, ''));
      if (!symbol || Number.isNaN(qty) || Number.isNaN(avg) || Number.isNaN(cur)) continue;
      const ac: Holding['assetClass'] =
        /mutual/i.test(assetClassRaw ?? '')
          ? 'Mutual Fund'
          : /etf/i.test(assetClassRaw ?? '')
            ? 'ETF'
            : /gold/i.test(assetClassRaw ?? '')
              ? 'Gold'
              : 'Stock';
      parsed.push({
        id: `csv_h_${Date.now().toString(36)}_${i}`,
        symbol: symbol.slice(0, 16).toUpperCase(),
        name: (name || symbol).slice(0, 80),
        platform: demoProfile === 'india' ? 'Groww' : 'Fidelity',
        market: demoProfile === 'india' ? 'IN' : 'US',
        assetClass: ac,
        quantity: qty,
        avgCost: convertToUSD(avg),
        currentPrice: convertToUSD(cur),
      });
    }
    if (parsed.length === 0) {
      onNotify('Could not parse holdings rows. Check column order.');
      return;
    }
    onSyncLiveHoldings(parsed);
    setRawCsv('');
    setImportOpen(false);
    onNotify(`Imported ${parsed.length} holdings from CSV.`);
  };

  return (
    <div className="space-y-6">
      {/* Platform Header Banner */}
      <div className="bg-white border border-[#E6E8EE] rounded-lg p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold text-[#0F172A]">
            {demoProfile === 'india'
              ? 'India Portfolio (Groww · Zerodha · Upstox · Angel One)'
              : 'US Brokerage Portfolio (Fidelity · Vanguard · Schwab)'}
          </h2>
          <p className="text-xs text-[#64748B] mt-0.5">
            {brokerStatus.groww || brokerStatus.zerodha || brokerStatus.upstox
              ? 'Live broker token(s) detected on server. Sync NSE/BSE holdings or import CSV statements.'
              : 'Sync Groww, Zerodha Kite, or Upstox via Settings > Secrets, or import holdings CSV from any broker.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setImportOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0F172A] bg-white border border-[#D0D5DD] hover:bg-[#F8F9FB] rounded-md whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5 text-[#64748B]" />
            Import CSV
          </button>
          <button
            type="button"
            disabled={syncingBroker !== null}
            onClick={() => handleBrokerSync('zerodha')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0F172A] bg-white border border-[#D0D5DD] hover:bg-[#F8F9FB] disabled:opacity-50 rounded-md whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncingBroker === 'zerodha' ? 'animate-spin' : ''}`} />
            {syncingBroker === 'zerodha' ? 'Syncing...' : 'Zerodha'}
          </button>
          <button
            type="button"
            disabled={syncingBroker !== null}
            onClick={() => handleBrokerSync('upstox')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0F172A] bg-white border border-[#D0D5DD] hover:bg-[#F8F9FB] disabled:opacity-50 rounded-md whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncingBroker === 'upstox' ? 'animate-spin' : ''}`} />
            {syncingBroker === 'upstox' ? 'Syncing...' : 'Upstox'}
          </button>
          <button
            type="button"
            disabled={syncingBroker !== null}
            onClick={() => handleBrokerSync('groww')}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-[#0F5132] hover:bg-[#0B3E26] disabled:opacity-50 rounded-md whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncingBroker === 'groww' ? 'animate-spin' : ''}`} />
            {syncingBroker === 'groww' ? 'Syncing...' : 'Groww'}
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      {(() => {
        const valueTone = getHealthTone(stats.pnl >= 0 ? 'good' : 'caution');
        const pnlTone = getHealthTone(
          stats.pnlPct >= 10
            ? 'safe'
            : stats.pnl >= 0
              ? 'good'
              : stats.pnlPct > -10
                ? 'caution'
                : 'critical'
        );
        return (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className={`border rounded-lg p-4 transition-colors ${valueTone.card}`}>
              <div className="flex items-baseline justify-between gap-2">
                <p className={`text-xs font-medium ${valueTone.label}`}>Current portfolio value</p>
                <span className={`text-[11px] font-medium ${valueTone.subtext}`}>
                  {stats.pnl >= 0 ? 'In profit' : 'Below cost'}
                </span>
              </div>
              <p className={`text-lg font-semibold font-money mt-1 ${valueTone.value}`}>
                {formatMoney(stats.current)}
              </p>
              <p className={`text-xs mt-1 ${valueTone.subtext}`}>{holdings.length} holdings tracked</p>
            </div>

            <div className="bg-white border border-[#E6E8EE] rounded-lg p-4">
              <p className="text-xs font-medium text-[#64748B]">Total invested</p>
              <p className="text-lg font-semibold text-[#0F172A] font-money mt-1">
                {formatMoney(stats.invested)}
              </p>
              <p className="text-xs text-[#64748B] mt-1">Average cost basis</p>
            </div>

            <div className={`border rounded-lg p-4 transition-colors ${pnlTone.card}`}>
              <div className="flex items-baseline justify-between gap-2">
                <p className={`text-xs font-medium ${pnlTone.label}`}>Total gain / loss</p>
                <span className={`text-[11px] font-medium ${pnlTone.subtext}`}>
                  {stats.pnlPct >= 10 ? 'Strong gain' : stats.pnl >= 0 ? 'Gain' : stats.pnlPct > -10 ? 'Mild loss' : 'Drawdown'}
                </span>
              </div>
              <p className={`text-lg font-semibold font-money mt-1 ${pnlTone.value}`}>
                {formatMoney(stats.pnl, true)}
              </p>
              <p className={`text-xs mt-1 font-money ${pnlTone.subtext}`}>
                {stats.pnlPct >= 0 ? '+' : ''}
                {stats.pnlPct.toFixed(1)}% unrealized return
              </p>
            </div>
          </div>
        );
      })()}

      {/* Allocation Breakdown */}
      {stats.allocation.length > 0 && (
        <div className="bg-white border border-[#E6E8EE] rounded-lg p-5 space-y-3">
          <h3 className="text-sm font-semibold text-[#0F172A]">Asset allocation</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {stats.allocation.map((item) => (
              <div key={item.name} className="space-y-1.5">
                <div className="flex items-baseline justify-between gap-2 text-xs">
                  <span className="font-medium text-[#0F172A]">{item.name}</span>
                  <span className="font-money text-[#475569]">
                    {item.pct}% · {formatCompactMoney(item.val)}
                  </span>
                </div>
                <div className="h-2 bg-[#F2F4F7] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#0F5132] rounded-full"
                    style={{ width: `${Math.max(4, item.pct)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Holdings Table grouped by Notion categories: Stocks / Gold / Mutual Funds & Other */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-[#F2F4F7] rounded-md w-fit">
        {(
          [
            { id: 'all', label: 'All holdings' },
            { id: 'Stock', label: 'Stocks' },
            { id: 'Gold', label: 'Gold' },
            { id: 'Fund', label: 'Mutual Funds & ETFs' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setAssetFilter(tab.id)}
            className={`px-3 py-1.5 text-xs font-medium rounded-[4px] transition-colors whitespace-nowrap ${
              assetFilter === tab.id
                ? 'bg-white text-[#0F172A] shadow-xs'
                : 'text-[#64748B] hover:text-[#0F172A]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {(
        [
          { key: 'Stock', title: 'Stocks', match: (c: Holding['assetClass']) => c === 'Stock' },
          { key: 'Gold', title: 'Gold', match: (c: Holding['assetClass']) => c === 'Gold' },
          {
            key: 'Fund',
            title: 'Mutual Funds & Other',
            match: (c: Holding['assetClass']) => c === 'Mutual Fund' || c === 'ETF',
          },
        ] as const
      )
        .filter((g) => assetFilter === 'all' || assetFilter === g.key)
        .map((group) => {
          const items = holdings.filter((h) => group.match(h.assetClass));
          if (items.length === 0) return null;
          const groupVal = items.reduce((s, h) => s + h.quantity * h.currentPrice, 0);
          const groupCost = items.reduce((s, h) => s + h.quantity * h.avgCost, 0);
          const groupGain = groupVal - groupCost;
          return (
            <div key={group.key} className="bg-white border border-[#E6E8EE] rounded-lg overflow-hidden">
              <div className="px-5 py-3.5 border-b border-[#E6E8EE] flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="text-sm font-semibold text-[#0F172A]">
                  {group.title}{' '}
                  <span className="text-xs font-normal text-[#64748B]">({items.length})</span>
                </h3>
                <div className="flex items-center gap-3 text-xs font-money">
                  <span className="font-semibold text-[#0F172A]">{formatMoney(groupVal)}</span>
                  <span className={groupGain >= 0 ? 'text-[#15803D]' : 'text-[#B91C1C]'}>
                    {formatMoney(groupGain, true)}
                  </span>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-[#F8F9FB] border-b border-[#E6E8EE] text-xs text-[#64748B]">
                    <tr>
                      <th className="text-left font-medium px-5 py-2.5">Instrument</th>
                      <th className="text-left font-medium px-4 py-2.5 hidden sm:table-cell">Platform</th>
                      <th className="text-right font-medium px-4 py-2.5">Qty</th>
                      <th className="text-right font-medium px-4 py-2.5 hidden md:table-cell">Avg cost</th>
                      <th className="text-right font-medium px-4 py-2.5 hidden md:table-cell">LTP</th>
                      <th className="text-right font-medium px-4 py-2.5">Value</th>
                      <th className="text-right font-medium px-5 py-2.5">Gain / Loss</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E6E8EE]">
                    {items.map((h) => {
                      const cost = h.quantity * h.avgCost;
                      const val = h.quantity * h.currentPrice;
                      const gain = val - cost;
                      const gainPct = cost > 0 ? (gain / cost) * 100 : 0;
                      return (
                        <tr key={h.id} className="hover:bg-[#F8F9FB] transition-colors">
                          <td className="px-5 py-3.5">
                            <p className="text-[13px] font-medium text-[#0F172A]">{h.name}</p>
                            <p className="text-xs text-[#64748B] mt-0.5">
                              {h.symbol} · {h.assetClass} · {h.market}
                            </p>
                          </td>
                          <td className="px-4 py-3.5 text-xs text-[#475569] hidden sm:table-cell whitespace-nowrap">
                            {h.platform}
                          </td>
                          <td className="px-4 py-3.5 text-xs text-[#0F172A] font-money text-right whitespace-nowrap">
                            {h.quantity.toLocaleString('en-US')}
                          </td>
                          <td className="px-4 py-3.5 text-xs text-[#64748B] font-money text-right hidden md:table-cell whitespace-nowrap">
                            {formatMoney(h.avgCost)}
                          </td>
                          <td className="px-4 py-3.5 text-xs text-[#0F172A] font-money text-right hidden md:table-cell whitespace-nowrap">
                            {formatMoney(h.currentPrice)}
                          </td>
                          <td className="px-4 py-3.5 text-[13px] font-semibold text-[#0F172A] font-money text-right whitespace-nowrap">
                            {formatMoney(val)}
                          </td>
                          <td
                            className={`px-5 py-3.5 text-xs font-medium font-money text-right whitespace-nowrap ${
                              gain >= 0 ? 'text-[#15803D]' : 'text-[#B91C1C]'
                            }`}
                          >
                            <p>{formatMoney(gain, true)}</p>
                            <p className="text-[11px]">
                              {gainPct >= 0 ? '+' : ''}
                              {gainPct.toFixed(1)}%
                            </p>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })}

      <Modal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title="Import Groww / Brokerage Holdings CSV"
        subtitle="Format: Symbol,Name,AssetClass,Quantity,AvgCost,CurrentPrice"
      >
        <div className="space-y-4">
          <textarea
            rows={6}
            value={rawCsv}
            onChange={(e) => setRawCsv(e.target.value)}
            placeholder={`Symbol,Name,AssetClass,Quantity,AvgCost,CurrentPrice\nHDFCBANK,HDFC Bank Ltd,Stock,100,1520,1795\nPPFCF,Parag Parikh Flexi Cap,Mutual Fund,5000,68.4,89.6`}
            className="w-full p-3 text-xs font-mono border border-[#D0D5DD] rounded-md text-[#0F172A]"
          />
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setImportOpen(false)}
              className="px-4 py-2 text-xs font-medium text-[#475569] border border-[#D0D5DD] rounded-md"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleImportCsv}
              className="px-4 py-2 text-xs font-medium text-white bg-[#0F5132] hover:bg-[#0B3E26] rounded-md"
            >
              Import holdings
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
