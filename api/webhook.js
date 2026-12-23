import {
  BRANCHES,
  appendMessage,
  findSessionForOwnerReply,
  getMetaConfig,
  getQuery,
  parseOwnerReply,
  readRawBody,
  sendJson,
  sendText,
  verifyMetaSignature,
} from './_lib/store.js';

export const config = {
  api: {
    bodyParser: false,
  },
};

function resolveBranchFromPageId(pageId) {
  if (pageId === BRANCHES.ligao.pageId) return 'ligao';
  return 'polangui';
}

export default async function handler(req, res) {
  // Step 1: Meta webhook verification handshake
  if (req.method === 'GET') {
    const query = getQuery(req);
    const mode = query['hub.mode'];
    const token = query['hub.verify_token'];
    const challenge = query['hub.challenge'];
    const expectedToken = process.env.META_VERIFY_TOKEN || '';

    if (mode === 'subscribe' && expectedToken && token === expectedToken) {
      return sendText(res, 200, String(challenge || ''));
    }

    return sendText(res, 403, 'Verification failed');
  }

  if (req.method !== 'POST') {
    return sendJson(res, 405, { ok: false, error: 'Method not allowed' });
  }

  const rawBody = await readRawBody(req);
  const signature = req.headers['x-hub-signature-256'];
  const appSecret = process.env.META_APP_SECRET || '';

  if (!verifyMetaSignature(rawBody, signature, appSecret)) {
    return sendJson(res, 401, { ok: false, error: 'Invalid webhook signature' });
  }

  let payload;
  try {
    payload = rawBody ? JSON.parse(rawBody) : {};
  } catch {
    return sendJson(res, 400, { ok: false, error: 'Invalid JSON payload' });
  }

  if (payload.object !== 'page' || !Array.isArray(payload.entry)) {
    return sendJson(res, 200, { ok: true, ignored: true });
  }

  let routed = 0;

  for (const entry of payload.entry) {
    const branchId = resolveBranchFromPageId(String(entry.id || ''));
    const meta = getMetaConfig(branchId);
    const events = Array.isArray(entry.messaging) ? entry.messaging : [];

    for (const event of events) {
      const text = event?.message?.text;
      if (!text || typeof text !== 'string') continue;

      const senderId = String(event?.sender?.id || '');
      const isEcho = Boolean(event?.message?.is_echo);

      // Ignore our own automated forwarded inquiry messages so they don't echo back to the visitor.
      if (isEcho && text.startsWith('[Web #')) {
        continue;
      }

      // Accept replies from the configured owner PSID, or Page echoes typed in Meta Business Suite.
      const fromOwner =
        isEcho ||
        (meta.ownerPsid && senderId === String(meta.ownerPsid));

      if (!fromOwner) {
        // Helpful setup log so the owner can capture their PSID by messaging the Page once.
        if (!meta.ownerPsid && senderId) {
          console.log(`[webhook] Candidate PSID on ${branchId}: ${senderId}`);
        }
        continue;
      }

      const { targetCode, text: replyText } = parseOwnerReply(text);
      if (!replyText) continue;

      const session = await findSessionForOwnerReply(branchId, targetCode);
      if (!session) continue;

      await appendMessage({
        sessionId: session.id,
        branch: session.branch,
        name: session.name,
        from: 'owner',
        text: replyText,
      });
      routed += 1;
    }
  }

  return sendJson(res, 200, { ok: true, routed });
}
