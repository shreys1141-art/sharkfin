import 'dotenv/config';
import crypto from 'node:crypto';
import path from 'node:path';
import express from 'express';
import cookieParser from 'cookie-parser';
import {
  SESSION_COOKIE_NAME,
  STATE_COOKIE_NAME,
  consumeOAuthState,
  createOAuthState,
  deleteNotionSession,
  getNotionSession,
  getRedirectUri,
  isAllowedRequestOrigin,
  normalizeNotionPageId,
  renderOAuthCallbackHtml,
  saveNotionSession,
} from './server/oauthHelpers.ts';
import { type RagChunkInput, type RetrievalMode, runAdvancedRagSearch } from './server/rag.ts';

const NOTION_AUTHORIZE_URL = 'https://api.notion.com/v1/oauth/authorize';
const NOTION_TOKEN_URL = 'https://api.notion.com/v1/oauth/token';
const NOTION_API_VERSION = '2022-06-28';
const DEFAULT_NOTION_PAGE_ID = '43bac16732c881c99c58e60a6079782d';
const GROWW_HOLDINGS_URL = 'https://api.groww.in/v1/holdings/user';

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '256kb' }));
app.use(cookieParser());

const SESSION_COOKIE_BASE = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/',
};

const STATE_COOKIE_BASE = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/auth/callback',
};

interface NotionRichText {
  plain_text?: string;
}

interface NotionBlock {
  id: string;
  type: string;
  has_children?: boolean;
  [key: string]: unknown;
}

function extractBlockText(block: NotionBlock): string {
  const payload = block[block.type] as
    | { rich_text?: NotionRichText[]; title?: string }
    | undefined;
  if (!payload) return '';
  if (typeof payload.title === 'string') return payload.title;
  if (Array.isArray(payload.rich_text)) {
    return payload.rich_text.map((t) => t.plain_text ?? '').join('').trim();
  }
  return '';
}

function extractPageTitle(pageData: Record<string, unknown>): string {
  const props = pageData['properties'] as Record<string, { type?: string; title?: NotionRichText[] }> | undefined;
  if (!props) return 'Untitled Notion Page';
  for (const prop of Object.values(props)) {
    if (prop?.type === 'title' && Array.isArray(prop.title)) {
      const joined = prop.title.map((t) => t.plain_text ?? '').join('').trim();
      if (joined) return joined;
    }
  }
  return 'Untitled Notion Page';
}

// ---- Notion OAuth 2.0 Routes ----
app.get('/api/notion/status', (req, res) => {
  const configured = Boolean(process.env['NOTION_CLIENT_ID'] && process.env['NOTION_CLIENT_SECRET']);
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const session = getNotionSession(sid);
  res.json({
    configured,
    connected: Boolean(session),
    workspaceName: session?.workspaceName,
    defaultPageId: DEFAULT_NOTION_PAGE_ID,
  });
});

app.get('/api/notion/auth/url', (_req, res) => {
  const clientId = process.env['NOTION_CLIENT_ID'];
  const clientSecret = process.env['NOTION_CLIENT_SECRET'];
  if (!clientId || !clientSecret) {
    res.status(400).json({
      error: 'NOTION_CLIENT_ID and NOTION_CLIENT_SECRET are not configured in Settings > Secrets.',
    });
    return;
  }

  const { state, nonce } = createOAuthState();
  res.cookie(STATE_COOKIE_NAME, nonce, {
    ...STATE_COOKIE_BASE,
    maxAge: 10 * 60 * 1000,
  });

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: getRedirectUri('/auth/callback'),
    response_type: 'code',
    owner: 'user',
    state,
  });

  res.json({ url: `${NOTION_AUTHORIZE_URL}?${params.toString()}` });
});

app.get(['/auth/callback', '/auth/callback/'], async (req, res) => {
  const error = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
  const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
  const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
  const stateNonce = req.cookies?.[STATE_COOKIE_NAME] as string | undefined;

  res.clearCookie(STATE_COOKIE_NAME, STATE_COOKIE_BASE);

  if (error || !code || !consumeOAuthState(state, stateNonce)) {
    res
      .status(400)
      .type('html')
      .send(renderOAuthCallbackHtml(false, error || 'Invalid or expired OAuth state'));
    return;
  }

  try {
    const clientId = process.env['NOTION_CLIENT_ID'] || '';
    const clientSecret = process.env['NOTION_CLIENT_SECRET'] || '';
    const basicAuth = Buffer.from(`${clientId}:${clientSecret}`, 'utf8').toString('base64');

    const tokenResp = await fetch(NOTION_TOKEN_URL, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basicAuth}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        grant_type: 'authorization_code',
        code,
        redirect_uri: getRedirectUri('/auth/callback'),
      }),
    });

    const tokenData = (await tokenResp.json()) as {
      access_token?: string;
      workspace_name?: string;
      workspace_id?: string;
      error?: string;
      message?: string;
    };

    if (!tokenResp.ok || !tokenData.access_token) {
      throw new Error(tokenData.message || tokenData.error || 'Notion token exchange failed');
    }

    const sessionId = crypto.randomBytes(32).toString('hex');
    saveNotionSession(sessionId, {
      accessToken: tokenData.access_token,
      workspaceName: tokenData.workspace_name,
      workspaceId: tokenData.workspace_id,
    });

    res.cookie(SESSION_COOKIE_NAME, sessionId, {
      ...SESSION_COOKIE_BASE,
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
    res.type('html').send(renderOAuthCallbackHtml(true));
  } catch (err) {
    console.error('Notion OAuth callback error:', err);
    res
      .status(500)
      .type('html')
      .send(renderOAuthCallbackHtml(false, 'Token exchange failed'));
  }
});

app.get('/api/notion/page', async (req, res) => {
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const session = getNotionSession(sid);
  if (!session) {
    res.status(401).json({ error: 'Not connected to Notion. Click Connect Notion first.' });
    return;
  }

  const rawInput =
    typeof req.query['pageId'] === 'string' && req.query['pageId'].trim()
      ? req.query['pageId'].trim()
      : DEFAULT_NOTION_PAGE_ID;

  const pageId = normalizeNotionPageId(rawInput);
  if (!pageId) {
    res.status(400).json({ error: 'Invalid Notion page ID or link.' });
    return;
  }

  try {
    const headers = {
      Authorization: `Bearer ${session.accessToken}`,
      'Notion-Version': NOTION_API_VERSION,
      Accept: 'application/json',
    };

    const [pageResp, blocksResp] = await Promise.all([
      fetch(`https://api.notion.com/v1/pages/${pageId}`, { headers }),
      fetch(`https://api.notion.com/v1/blocks/${pageId}/children?page_size=50`, { headers }),
    ]);

    if (!pageResp.ok) {
      const errBody = await pageResp.json().catch(() => ({})) as { message?: string };
      res.status(pageResp.status === 404 ? 404 : 400).json({
        error:
          errBody.message ||
          'Page not accessible. Share the page with your Notion integration during OAuth.',
      });
      return;
    }

    const pageJson = (await pageResp.json()) as Record<string, unknown>;
    const blocksJson = blocksResp.ok
      ? ((await blocksResp.json()) as { results?: NotionBlock[] })
      : { results: [] };

    const items = (blocksJson.results ?? [])
      .map((b) => ({
        id: b.id,
        type: b.type,
        text: extractBlockText(b),
        hasChildren: Boolean(b.has_children),
      }))
      .filter((b) => b.text.length > 0 || b.type === 'child_database' || b.type === 'child_page');

    res.json({
      id: pageId,
      title: extractPageTitle(pageJson),
      lastEdited: typeof pageJson['last_edited_time'] === 'string' ? pageJson['last_edited_time'] : undefined,
      blocks: items,
    });
  } catch (err) {
    console.error('Notion fetch error:', err);
    res.status(500).json({ error: 'Unable to fetch Notion page right now.' });
  }
});

app.post('/api/notion/logout', (req, res) => {
  if (!isAllowedRequestOrigin(req.headers.origin)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  deleteNotionSession(sid);
  res.clearCookie(SESSION_COOKIE_NAME, SESSION_COOKIE_BASE);
  res.json({ ok: true });
});

// ---- Groww Trading API Server-Side Proxy ----
app.get('/api/groww/status', (_req, res) => {
  res.json({
    configured: Boolean(process.env['GROWW_ACCESS_TOKEN']),
  });
});

app.get('/api/groww/holdings', async (_req, res) => {
  const token = process.env['GROWW_ACCESS_TOKEN'];
  if (!token) {
    res.status(400).json({
      error: 'GROWW_ACCESS_TOKEN is not configured in Settings > Secrets.',
    });
    return;
  }

  try {
    const resp = await fetch(GROWW_HOLDINGS_URL, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
        'X-API-VERSION': '1.0',
      },
    });

    if (!resp.ok) {
      res.status(resp.status >= 500 ? 500 : 400).json({
        error: `Groww API returned HTTP ${resp.status}. Access tokens typically expire daily at 6:00 AM IST.`,
      });
      return;
    }

    const payload = (await resp.json()) as {
      payload?: { holdings?: Array<Record<string, unknown>> };
      holdings?: Array<Record<string, unknown>>;
    };
    const rawList = payload.payload?.holdings ?? payload.holdings ?? [];

    const normalized = rawList.map((item, idx) => {
      const qty = Number(item['quantity'] ?? item['tradable_quantity'] ?? 0);
      const avgPrice = Number(item['average_price'] ?? 0);
      const ltp = Number(item['last_price'] ?? item['ltp'] ?? avgPrice);
      return {
        id: `groww_live_${idx}`,
        symbol: String(item['trading_symbol'] ?? item['symbol'] ?? 'EQUITY'),
        name: String(item['company_name'] ?? item['trading_symbol'] ?? 'Equity Holding'),
        platform: 'Groww' as const,
        market: 'IN' as const,
        assetClass: 'Stock' as const,
        quantity: qty,
        avgCostINR: avgPrice,
        currentPriceINR: ltp,
      };
    });

    res.json({ holdings: normalized });
  } catch (err) {
    console.error('Groww API error:', err);
    res.status(500).json({ error: 'Unable to reach Groww API.' });
  }
});

// ---- Unified Multi-Broker Status (India & US) ----
app.get('/api/brokers/status', (_req, res) => {
  res.json({
    groww: Boolean(process.env['GROWW_ACCESS_TOKEN']),
    zerodha: Boolean(process.env['ZERODHA_API_KEY'] && process.env['ZERODHA_ACCESS_TOKEN']),
    upstox: Boolean(process.env['UPSTOX_ACCESS_TOKEN']),
    angelone: Boolean(process.env['ANGELONE_API_KEY'] && process.env['ANGELONE_JWT_TOKEN']),
  });
});

// ---- Zerodha Kite Connect v3 Server-Side Proxy ----
app.get('/api/zerodha/holdings', async (_req, res) => {
  const apiKey = process.env['ZERODHA_API_KEY'];
  const accessToken = process.env['ZERODHA_ACCESS_TOKEN'];
  if (!apiKey || !accessToken) {
    res.status(400).json({
      error: 'ZERODHA_API_KEY and ZERODHA_ACCESS_TOKEN are not configured in Settings > Secrets.',
    });
    return;
  }

  try {
    const resp = await fetch('https://api.kite.trade/portfolio/holdings', {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'X-Kite-Version': '3',
        Authorization: `token ${apiKey}:${accessToken}`,
      },
    });

    if (!resp.ok) {
      res.status(resp.status >= 500 ? 500 : 400).json({
        error: `Zerodha Kite API returned HTTP ${resp.status}. Access tokens reset daily at 6:00 AM IST.`,
      });
      return;
    }

    const payload = (await resp.json()) as {
      data?: Array<Record<string, unknown>>;
    };
    const rawList = Array.isArray(payload.data) ? payload.data : [];

    const normalized = rawList.map((item, idx) => {
      const qty = Number(item['quantity'] ?? 0) + Number(item['t1_quantity'] ?? 0);
      const avgPrice = Number(item['average_price'] ?? 0);
      const ltp = Number(item['last_price'] ?? avgPrice);
      const symbol = String(item['tradingsymbol'] ?? 'EQUITY');
      return {
        id: `zerodha_live_${idx}`,
        symbol,
        name: symbol,
        platform: 'Zerodha' as const,
        market: 'IN' as const,
        assetClass: /GOLD|SGB/i.test(symbol) ? ('Gold' as const) : ('Stock' as const),
        quantity: qty,
        avgCostINR: avgPrice,
        currentPriceINR: ltp,
      };
    });

    res.json({ holdings: normalized });
  } catch (err) {
    console.error('Zerodha API error:', err);
    res.status(500).json({ error: 'Unable to reach Zerodha Kite API.' });
  }
});

// ---- Upstox v2 Holdings Server-Side Proxy ----
app.get('/api/upstox/holdings', async (_req, res) => {
  const token = process.env['UPSTOX_ACCESS_TOKEN'];
  if (!token) {
    res.status(400).json({
      error: 'UPSTOX_ACCESS_TOKEN is not configured in Settings > Secrets.',
    });
    return;
  }

  try {
    const resp = await fetch('https://api.upstox.com/v2/portfolio/long-term-holdings', {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
    });

    if (!resp.ok) {
      res.status(resp.status >= 500 ? 500 : 400).json({
        error: `Upstox API returned HTTP ${resp.status}. Verify UPSTOX_ACCESS_TOKEN in Settings > Secrets.`,
      });
      return;
    }

    const payload = (await resp.json()) as {
      data?: Array<Record<string, unknown>>;
    };
    const rawList = Array.isArray(payload.data) ? payload.data : [];

    const normalized = rawList.map((item, idx) => {
      const qty = Number(item['quantity'] ?? 0);
      const avgPrice = Number(item['average_price'] ?? 0);
      const ltp = Number(item['last_price'] ?? avgPrice);
      const symbol = String(item['trading_symbol'] ?? 'EQUITY');
      return {
        id: `upstox_live_${idx}`,
        symbol,
        name: String(item['company_name'] ?? symbol),
        platform: 'Upstox' as const,
        market: 'IN' as const,
        assetClass: /GOLD|SGB/i.test(symbol) ? ('Gold' as const) : ('Stock' as const),
        quantity: qty,
        avgCostINR: avgPrice,
        currentPriceINR: ltp,
      };
    });

    res.json({ holdings: normalized });
  } catch (err) {
    console.error('Upstox API error:', err);
    res.status(500).json({ error: 'Unable to reach Upstox API.' });
  }
});

// ---- SharkFin Pure Advanced RAG Endpoint (No Generative AI) ----
app.post('/api/rag/search', (req, res) => {
  const body = (req.body ?? {}) as {
    question?: unknown;
    chunks?: unknown;
    mode?: unknown;
    useExpansion?: unknown;
    useMmr?: unknown;
    sourceFilter?: unknown;
    topK?: unknown;
  };

  const question = typeof body.question === 'string' ? body.question.trim().slice(0, 400) : '';
  if (!question) {
    res.status(400).json({ error: 'Enter a query to search your ledger.' });
    return;
  }

  const rawChunks = Array.isArray(body.chunks) ? body.chunks : [];
  const safeChunks: RagChunkInput[] = rawChunks
    .slice(0, 120)
    .map((c, idx) => {
      const item = (c ?? {}) as Record<string, unknown>;
      return {
        id: String(item['id'] ?? `chunk_${idx}`).slice(0, 80),
        source: String(item['source'] ?? 'Ledger').slice(0, 40),
        title: String(item['title'] ?? 'Record').slice(0, 120),
        text: String(item['text'] ?? '').slice(0, 1600),
      };
    })
    .filter((c) => c.text.length > 0);

  const modeRaw = typeof body.mode === 'string' ? body.mode : 'hybrid';
  const mode: RetrievalMode =
    modeRaw === 'bm25' || modeRaw === 'vector' || modeRaw === 'hybrid' ? modeRaw : 'hybrid';

  const result = runAdvancedRagSearch(question, safeChunks, {
    mode,
    useExpansion: typeof body.useExpansion === 'boolean' ? body.useExpansion : true,
    useMmr: typeof body.useMmr === 'boolean' ? body.useMmr : true,
    sourceFilter: typeof body.sourceFilter === 'string' ? body.sourceFilter.slice(0, 40) : undefined,
    topK: typeof body.topK === 'number' ? body.topK : 6,
  });

  res.json(result);
});

// ---- Start Express + Vite Server ----
async function startServer() {
  const port = Number(process.env['PORT'] || 3000);
  if (process.env['NODE_ENV'] !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve('dist');
    app.use(express.static(distPath));
    app.get(/.*/, (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${port}`);
  });
}

startServer();
