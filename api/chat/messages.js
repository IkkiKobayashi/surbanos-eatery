import {
  getMetaConfig,
  getQuery,
  getSession,
  sanitizeSessionId,
  sendJson,
} from '../_lib/store.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return sendJson(res, 405, { ok: false, error: 'Method not allowed' });
  }

  const query = getQuery(req);
  const sessionId = sanitizeSessionId(query.sessionId);
  if (!sessionId) {
    return sendJson(res, 400, { ok: false, error: 'Missing or invalid sessionId' });
  }

  const after = Number(query.after) || 0;
  const session = await getSession(sessionId);
  const branchId = session?.branch || 'polangui';
  const configured = getMetaConfig(branchId).sendConfigured;

  if (!session) {
    return sendJson(res, 200, {
      ok: true,
      sessionId,
      configured,
      messages: [],
    });
  }

  const messages = (session.messages || []).filter((msg) => msg.ts > after);

  return sendJson(res, 200, {
    ok: true,
    sessionId,
    shortCode: session.shortCode,
    branch: session.branch,
    configured,
    messages,
  });
}
