import crypto from 'node:crypto';

export const BRANCHES = {
  polangui: {
    id: 'polangui',
    label: "Surbano's Eatery (Polangui)",
    shortLabel: 'Polangui',
    pageId: '111297711674061',
    messengerUrl: 'https://m.me/111297711674061',
    facebookUrl: 'https://www.facebook.com/profile.php?id=100084415201070',
  },
  ligao: {
    id: 'ligao',
    label: "Surbano's SISIG (Ligao)",
    shortLabel: 'Ligao',
    pageId: '100927221764330',
    messengerUrl: 'https://m.me/Surbanosisig',
    facebookUrl: 'https://www.facebook.com/Surbanosisig',
  },
};

const SESSION_TTL_SECONDS = 60 * 60 * 24; // 24 hours (matches Meta messaging window)
const MAX_MESSAGES_PER_SESSION = 60;
const MAX_ACTIVE_SESSIONS = 25;

// Process-local fallback store for local dev / single-instance runs.
const memorySessions = new Map();
const memoryActive = new Map();

function getRedisConfig() {
  const url = (process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || '').replace(
    /\/+$/,
    '',
  );
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || '';
  if (url && token) {
    return { url, token };
  }
  return null;
}

async function redisCommand(commandArgs) {
  const cfg = getRedisConfig();
  if (!cfg) return null;
  const response = await fetch(cfg.url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cfg.token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(commandArgs),
  });
  if (!response.ok) {
    throw new Error(`Redis error (${response.status})`);
  }
  const data = await response.json();
  return data.result ?? null;
}

export function getStorageMode() {
  return getRedisConfig() ? 'redis' : 'memory';
}

export function getBranch(branchId) {
  if (branchId && BRANCHES[branchId]) return BRANCHES[branchId];
  return BRANCHES.polangui;
}

export function getMetaConfig(branchId = 'polangui') {
  const branch = getBranch(branchId);
  const isLigao = branch.id === 'ligao';
  const pageAccessToken = isLigao
    ? process.env.META_PAGE_ACCESS_TOKEN_LIGAO || process.env.META_PAGE_ACCESS_TOKEN || ''
    : process.env.META_PAGE_ACCESS_TOKEN || '';
  const ownerPsid = isLigao
    ? process.env.META_OWNER_PSID_LIGAO || process.env.META_OWNER_PSID || ''
    : process.env.META_OWNER_PSID || '';
  const appSecret = process.env.META_APP_SECRET || '';
  const verifyToken = process.env.META_VERIFY_TOKEN || '';
  const graphVersion = process.env.META_GRAPH_VERSION || 'v21.0';

  return {
    branch,
    pageAccessToken,
    ownerPsid,
    appSecret,
    verifyToken,
    graphVersion,
    webhookConfigured: Boolean(verifyToken),
    sendConfigured: Boolean(pageAccessToken && ownerPsid),
  };
}

export function sanitizeSessionId(raw) {
  if (typeof raw !== 'string') return '';
  const cleaned = raw.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
  if (cleaned.length < 4 || cleaned.length > 32) return '';
  return cleaned;
}

export function makeShortCode(sessionId) {
  return sanitizeSessionId(sessionId).slice(-4) || 'chat';
}

export function createSessionId() {
  return `w${crypto.randomBytes(4).toString('hex')}`;
}

export function sanitizeText(raw, maxLen = 600) {
  if (typeof raw !== 'string') return '';
  return raw.replace(/\r\n/g, '\n').trim().slice(0, maxLen);
}

export function sanitizeName(raw) {
  if (typeof raw !== 'string') return 'Website visitor';
  const cleaned = raw.replace(/[^\p{L}\p{N} .'-]/gu, '').trim().slice(0, 40);
  return cleaned || 'Website visitor';
}

export async function getSession(sessionId) {
  const id = sanitizeSessionId(sessionId);
  if (!id) return null;

  const redis = getRedisConfig();
  if (redis) {
    const raw = await redisCommand(['GET', `chat:session:${id}`]);
    if (!raw) return null;
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  return memorySessions.get(id) || null;
}

export async function saveSession(session) {
  const id = sanitizeSessionId(session?.id);
  if (!id) return null;

  if (Array.isArray(session.messages) && session.messages.length > MAX_MESSAGES_PER_SESSION) {
    session.messages = session.messages.slice(-MAX_MESSAGES_PER_SESSION);
  }
  session.updatedAt = Date.now();

  const redis = getRedisConfig();
  if (redis) {
    await redisCommand([
      'SET',
      `chat:session:${id}`,
      JSON.stringify(session),
      'EX',
      String(SESSION_TTL_SECONDS),
    ]);
  } else {
    memorySessions.set(id, session);
  }

  await touchActiveSession(session.branch || 'polangui', id);
  return session;
}

async function touchActiveSession(branchId, sessionId) {
  const branch = getBranch(branchId).id;
  const redis = getRedisConfig();
  if (redis) {
    const key = `chat:active:${branch}`;
    const raw = await redisCommand(['GET', key]);
    let list = [];
    if (raw) {
      try {
        list = JSON.parse(raw);
      } catch {
        list = [];
      }
    }
    const next = [sessionId, ...list.filter((item) => item !== sessionId)].slice(
      0,
      MAX_ACTIVE_SESSIONS,
    );
    await redisCommand(['SET', key, JSON.stringify(next), 'EX', String(SESSION_TTL_SECONDS)]);
    return;
  }

  const existing = memoryActive.get(branch) || [];
  const next = [sessionId, ...existing.filter((item) => item !== sessionId)].slice(
    0,
    MAX_ACTIVE_SESSIONS,
  );
  memoryActive.set(branch, next);
}

export async function getActiveSessionIds(branchId) {
  const branch = getBranch(branchId).id;
  const redis = getRedisConfig();
  if (redis) {
    const raw = await redisCommand(['GET', `chat:active:${branch}`]);
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return memoryActive.get(branch) || [];
}

export async function appendMessage({ sessionId, branch, name, from, text }) {
  const id = sanitizeSessionId(sessionId);
  const cleanText = sanitizeText(text);
  if (!id || !cleanText) return null;

  const existing = (await getSession(id)) || {
    id,
    shortCode: makeShortCode(id),
    branch: getBranch(branch).id,
    name: sanitizeName(name),
    createdAt: Date.now(),
    updatedAt: Date.now(),
    messages: [],
  };

  if (branch && BRANCHES[branch]) {
    existing.branch = branch;
  }
  if (name) {
    existing.name = sanitizeName(name);
  }

  const entry = {
    id: crypto.randomUUID(),
    from, // 'visitor' | 'owner'
    text: cleanText,
    ts: Date.now(),
  };

  existing.messages.push(entry);
  await saveSession(existing);
  return { session: existing, entry };
}

/**
 * Parse an owner reply from Messenger.
 * Owners can prefix a message with `#<shortCode>` (e.g., `#a1b2 Ready in 20 mins`)
 * to target a specific visitor chat. Without a prefix, it routes to the latest active chat.
 */
export function parseOwnerReply(rawText) {
  const text = sanitizeText(rawText, 1000);
  if (!text) return { targetCode: null, text: '' };
  const match = text.match(/^#([a-z0-9]{4,32})\s+([\s\S]+)$/i);
  if (match) {
    return { targetCode: match[1].toLowerCase(), text: match[2].trim() };
  }
  return { targetCode: null, text };
}

export async function findSessionForOwnerReply(branchId, targetCode) {
  const branch = getBranch(branchId).id;
  const activeIds = await getActiveSessionIds(branch);
  const fallbackIds =
    branch === 'ligao' ? await getActiveSessionIds('polangui') : await getActiveSessionIds('ligao');
  const candidates = [...new Set([...activeIds, ...fallbackIds])];

  if (candidates.length === 0) return null;

  if (targetCode) {
    for (const id of candidates) {
      const session = await getSession(id);
      if (!session) continue;
      if (session.id === targetCode || session.shortCode === targetCode || session.id.endsWith(targetCode)) {
        return session;
      }
    }
  }

  // Fallback to the most recently updated active session
  return getSession(candidates[0]);
}

export async function sendMetaMessage({ recipientId, text, pageAccessToken, graphVersion = 'v21.0' }) {
  const url = `https://graph.facebook.com/${graphVersion}/me/messages?access_token=${encodeURIComponent(
    pageAccessToken,
  )}`;
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      recipient: { id: recipientId },
      messaging_type: 'RESPONSE',
      message: { text: sanitizeText(text, 1900) },
    }),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(`Meta Graph API returned ${response.status}: ${errText.slice(0, 200)}`);
  }

  return response.json();
}

export function verifyMetaSignature(rawBody, signatureHeader, appSecret) {
  if (!appSecret) return true; // Only skip when secret isn't configured (e.g., local smoke test)
  if (typeof signatureHeader !== 'string' || !signatureHeader.startsWith('sha256=')) {
    return false;
  }
  const provided = signatureHeader.slice('sha256='.length);
  const expected = crypto.createHmac('sha256', appSecret).update(rawBody).digest('hex');
  try {
    const a = Buffer.from(provided, 'hex');
    const b = Buffer.from(expected, 'hex');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export async function readRawBody(req) {
  if (typeof req.body === 'string') return req.body;
  if (Buffer.isBuffer(req.body)) return req.body.toString('utf8');
  if (req.body && typeof req.body === 'object') return JSON.stringify(req.body);

  const chunks = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks).toString('utf8');
}

export function sendJson(res, status, payload) {
  if (typeof res.status === 'function' && typeof res.json === 'function') {
    return res.status(status).json(payload);
  }
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(payload));
}

export function sendText(res, status, body) {
  if (typeof res.status === 'function' && typeof res.send === 'function') {
    return res.status(status).send(body);
  }
  res.writeHead(status, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

export function getQuery(req) {
  if (req.query && typeof req.query === 'object') return req.query;
  const parsed = new URL(req.url || '/', 'http://localhost');
  return Object.fromEntries(parsed.searchParams.entries());
}
