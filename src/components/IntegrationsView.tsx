import { useCallback, useEffect, useRef, useState } from 'react';
import { ExternalLink, LogOut, RefreshCw } from 'lucide-react';

interface NotionStatus {
  configured: boolean;
  connected: boolean;
  workspaceName?: string;
  defaultPageId?: string;
}

interface NotionPageData {
  id: string;
  title: string;
  lastEdited?: string;
  blocks: Array<{
    id: string;
    type: string;
    text: string;
    hasChildren: boolean;
  }>;
}

interface IntegrationsViewProps {
  onNotify: (msg: string) => void;
  onGoToInvestments: () => void;
}

const DEFAULT_NOTION_LINK =
  'https://app.notion.com/p/My-Finances-43bac16732c881c99c58e60a6079782d';

// Flip to true to unhide the Notion OAuth sync section later.
const SHOW_NOTION_INTEGRATION = false;

export function IntegrationsView({
  onNotify,
  onGoToInvestments,
}: IntegrationsViewProps) {
  const [notionStatus, setNotionStatus] = useState<NotionStatus>({
    configured: false,
    connected: false,
  });
  const [brokerStatus, setBrokerStatus] = useState({
    groww: false,
    zerodha: false,
    upstox: false,
    angelone: false,
  });
  const [pageInput, setPageInput] = useState(DEFAULT_NOTION_LINK);
  const [pageData, setPageData] = useState<NotionPageData | null>(null);
  const [loadingPage, setLoadingPage] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  const stopPolling = () => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  };

  const refreshStatus = useCallback(async () => {
    try {
      const requests: Promise<Response>[] = [fetch('/api/brokers/status')];
      if (SHOW_NOTION_INTEGRATION) {
        requests.push(fetch('/api/notion/status', { credentials: 'include' }));
      }
      const [bRes, nRes] = await Promise.all(requests);
      if (nRes && nRes.ok) setNotionStatus((await nRes.json()) as NotionStatus);
      if (bRes && bRes.ok) {
        const b = (await bRes.json()) as Partial<typeof brokerStatus>;
        setBrokerStatus({
          groww: Boolean(b.groww),
          zerodha: Boolean(b.zerodha),
          upstox: Boolean(b.upstox),
          angelone: Boolean(b.angelone),
        });
      }
    } catch {
      // ignore transient status errors
    }
  }, []);

  useEffect(() => {
    refreshStatus();
  }, [refreshStatus]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (!popupRef.current || event.source !== popupRef.current) return;

      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        setError(null);
        onNotify('Connected to Notion.');
        refreshStatus();
      } else if (event.data?.type === 'OAUTH_AUTH_ERROR') {
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        setError(String(event.data.error || 'Notion authentication failed'));
      }
    };
    window.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('message', onMessage);
      stopPolling();
    };
  }, [onNotify, refreshStatus]);

  const handleConnectNotion = async () => {
    setError(null);
    setConnecting(true);
    try {
      const resp = await fetch('/api/notion/auth/url', { credentials: 'include' });
      const data = (await resp.json()) as { url?: string; error?: string };
      if (!resp.ok || !data.url) {
        setConnecting(false);
        setError(data.error || 'Notion OAuth is not configured yet.');
        return;
      }

      const popup = window.open(data.url, 'notion_oauth_popup', 'width=620,height=720');
      if (!popup) {
        setConnecting(false);
        setError('Please allow popups for this site to connect Notion.');
        return;
      }
      popupRef.current = popup;
      stopPolling();
      pollTimerRef.current = window.setInterval(async () => {
        if (!popup.closed) return;
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        await refreshStatus();
      }, 500);
    } catch {
      setConnecting(false);
      setError('Unable to initiate Notion OAuth.');
    }
  };

  const handleDisconnectNotion = async () => {
    try {
      await fetch('/api/notion/logout', { method: 'POST', credentials: 'include' });
      setPageData(null);
      await refreshStatus();
      onNotify('Disconnected Notion.');
    } catch {
      onNotify('Could not disconnect Notion.');
    }
  };

  const handleLoadPage = async () => {
    setError(null);
    setLoadingPage(true);
    try {
      const q = encodeURIComponent(pageInput.trim());
      const resp = await fetch(`/api/notion/page?pageId=${q}`, { credentials: 'include' });
      const data = (await resp.json()) as NotionPageData & { error?: string };
      if (!resp.ok) {
        setError(data.error || 'Could not read Notion page.');
        return;
      }
      setPageData(data);
      onNotify(`Loaded "${data.title}" from Notion.`);
    } catch {
      setError('Unable to fetch Notion page.');
    } finally {
      setLoadingPage(false);
    }
  };

  const callbackUrl = `${window.location.origin}/auth/callback`;

  return (
    <div className="space-y-6">
      {/* Notion Integration Card (hidden while SHOW_NOTION_INTEGRATION is false) */}
      {SHOW_NOTION_INTEGRATION && (
      <div className="bg-white border border-[#E6E8EE] rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E6E8EE] flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-[#0F172A]">Notion Template & Optional Live Sync</h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              All core SharkFin views (Monthly/Quarterly/Yearly overview, Liabilities & EMI payoff, Budgets, Subscriptions, Goals, and Investments) are built to mirror a Notion finance dashboard. Optionally connect via Notion OAuth 2.0 below to pull raw blocks from your private page.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {notionStatus.connected ? (
              <>
                <span className="text-xs font-medium text-[#15803D]">
                  Connected{notionStatus.workspaceName ? ` · ${notionStatus.workspaceName}` : ''}
                </span>
                <button
                  type="button"
                  onClick={handleDisconnectNotion}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#475569] border border-[#D0D5DD] hover:bg-[#F8F9FB] rounded-md"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Disconnect
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={connecting}
                onClick={handleConnectNotion}
                className="px-4 py-2 text-xs font-medium text-white bg-[#0F5132] hover:bg-[#0B3E26] disabled:opacity-50 rounded-md whitespace-nowrap"
              >
                {connecting ? 'Connecting...' : 'Connect Notion'}
              </button>
            )}
          </div>
        </div>

        <div className="p-5 space-y-4">
          <div>
            <label
              htmlFor="notion-page-url"
              className="block text-xs font-medium text-[#475569] mb-1.5"
            >
              Target Notion page URL or ID
            </label>
            <div className="flex flex-wrap sm:flex-nowrap gap-2">
              <input
                id="notion-page-url"
                type="url"
                value={pageInput}
                onChange={(e) => setPageInput(e.target.value)}
                className="flex-1 h-10 px-3 text-xs font-mono bg-white border border-[#D0D5DD] rounded-md text-[#0F172A]"
              />
              <button
                type="button"
                disabled={!notionStatus.connected || loadingPage}
                onClick={handleLoadPage}
                className="inline-flex items-center gap-1.5 px-4 h-10 text-xs font-medium text-[#0F172A] bg-white border border-[#D0D5DD] hover:bg-[#F8F9FB] disabled:opacity-50 rounded-md whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingPage ? 'animate-spin' : ''}`} />
                Fetch page blocks
              </button>
            </div>
          </div>

          {!notionStatus.configured && (
            <div className="p-4 bg-[#F8F9FB] border border-[#E6E8EE] rounded-md text-xs text-[#475569] space-y-1.5">
              <p className="font-semibold text-[#0F172A]">One-time setup to enable live Notion reading</p>
              <p>
                Add <code className="font-mono text-[#0F172A]">NOTION_CLIENT_ID</code> and{' '}
                <code className="font-mono text-[#0F172A]">NOTION_CLIENT_SECRET</code> in{' '}
                <strong>Settings → Secrets</strong>, and register this OAuth redirect URI in your Notion public integration:
              </p>
              <p className="font-mono text-[11px] text-[#0F172A] break-all pt-1">
                {callbackUrl}
              </p>
            </div>
          )}

          {error && <p className="text-xs text-[#B91C1C]" role="alert">{error}</p>}

          {pageData && (
            <div className="border border-[#E6E8EE] rounded-md overflow-hidden">
              <div className="px-4 py-3 bg-[#F8F9FB] border-b border-[#E6E8EE] flex items-center justify-between">
                <span className="text-sm font-semibold text-[#0F172A]">{pageData.title}</span>
                <span className="text-xs text-[#64748B]">
                  {pageData.blocks.length} blocks loaded
                </span>
              </div>
              <div className="p-4 space-y-2 max-h-[320px] overflow-y-auto">
                {pageData.blocks.map((b) => (
                  <div
                    key={b.id}
                    className={`text-sm ${
                      b.type.startsWith('heading')
                        ? 'font-semibold text-[#0F172A] pt-2'
                        : 'text-[#475569]'
                    }`}
                  >
                    <span className="text-[11px] text-[#94A3B8] mr-2 font-mono">
                      {b.type.replace('_', ' ')}
                    </span>
                    {b.text || '(Embedded Notion database / subpage)'}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
      )}

      {/* Multi-Broker API Integrations Card */}
      <div className="bg-white border border-[#E6E8EE] rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E6E8EE] flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-[#0F172A]">Brokerage Sync (Zerodha · Groww · Upstox · Angel One)</h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              Server-side proxies keep broker tokens out of the browser. Configure tokens in <strong>Settings → Secrets</strong>, or import CSV holdings for any US or Indian brokerage.
            </p>
          </div>
          <button
            type="button"
            onClick={onGoToInvestments}
            className="px-4 py-2 text-xs font-medium text-white bg-[#0F5132] hover:bg-[#0B3E26] rounded-md whitespace-nowrap"
          >
            Open Investments
          </button>
        </div>

        <div className="divide-y divide-[#E6E8EE]">
          {[
            {
              name: 'Zerodha (Kite Connect v3)',
              secrets: 'ZERODHA_API_KEY, ZERODHA_ACCESS_TOKEN',
              desc: 'Sync live NSE/BSE equity & SGB holdings from api.kite.trade.',
              configured: brokerStatus.zerodha,
              docs: 'https://kite.trade/docs/connect/v3/',
            },
            {
              name: 'Groww Trading API',
              secrets: 'GROWW_ACCESS_TOKEN',
              desc: 'Sync NSE/BSE equity holdings from api.groww.in. Direct mutual funds import via CSV.',
              configured: brokerStatus.groww,
              docs: 'https://groww.in/trade-api',
            },
            {
              name: 'Upstox v2 API',
              secrets: 'UPSTOX_ACCESS_TOKEN',
              desc: 'Sync long-term equity holdings from api.upstox.com.',
              configured: brokerStatus.upstox,
              docs: 'https://upstox.com/developer/api-documentation/',
            },
            {
              name: 'Angel One SmartAPI',
              secrets: 'ANGELONE_API_KEY, ANGELONE_JWT_TOKEN',
              desc: 'Token readiness tracked on server; import holdings via CSV export.',
              configured: brokerStatus.angelone,
              docs: 'https://smartapi.angelone.in/docs',
            },
          ].map((b) => (
            <div key={b.name} className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-sm font-medium text-[#0F172A]">{b.name}</p>
                <p className="text-xs text-[#64748B] mt-0.5">
                  {b.desc} <code className="font-mono text-[11px] text-[#0F172A]">{b.secrets}</code>
                </p>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <span className={`text-xs font-medium ${b.configured ? 'text-[#15803D]' : 'text-[#64748B]'}`}>
                  {b.configured ? 'Token configured' : 'CSV / demo mode'}
                </span>
                <a
                  href={b.docs}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#475569] hover:text-[#0F172A]"
                >
                  Docs <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
