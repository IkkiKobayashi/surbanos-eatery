import {
  appendMessage,
  createSessionId,
  getMetaConfig,
  makeShortCode,
  readRawBody,
  sanitizeName,
  sanitizeSessionId,
  sanitizeText,
  sendJson,
  sendMetaMessage,
} from '../_lib/store.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return sendJson(res, 405, { ok: false, error: 'Method not allowed' });
  }

  let body;
  try {
    const raw = await readRawBody(req);
    body = raw ? JSON.parse(raw) : {};
  } catch {
    return sendJson(res, 400, { ok: false, error: 'Invalid JSON request body' });
  }

  const text = sanitizeText(body.message, 600);
  if (!text) {
    return sendJson(res, 400, { ok: false, error: 'Please type a message before sending.' });
  }

  const sessionId = sanitizeSessionId(body.sessionId) || createSessionId();
  const branchId = body.branch === 'ligao' ? 'ligao' : 'polangui';
  const name = sanitizeName(body.name);
  const meta = getMetaConfig(branchId);

  const saved = await appendMessage({
    sessionId,
    branch: branchId,
    name,
    from: 'visitor',
    text,
  });

  if (!saved) {
    return sendJson(res, 400, { ok: false, error: 'Could not save message.' });
  }

  const shortCode = makeShortCode(sessionId);

  if (!meta.sendConfigured) {
    return sendJson(res, 200, {
      ok: true,
      sessionId,
      shortCode,
      delivered: false,
      reason: 'not_configured',
      messengerUrl: meta.branch.messengerUrl,
      entry: saved.entry,
    });
  }

  const forwardedText = `[Web #${shortCode} · ${meta.branch.shortLabel} · ${name}]\n${text}\n\nReply "#${shortCode} your message" (or send a normal reply for the latest chat).`;

  try {
    await sendMetaMessage({
      recipientId: meta.ownerPsid,
      text: forwardedText,
      pageAccessToken: meta.pageAccessToken,
      graphVersion: meta.graphVersion,
    });

    return sendJson(res, 200, {
      ok: true,
      sessionId,
      shortCode,
      delivered: true,
      messengerUrl: meta.branch.messengerUrl,
      entry: saved.entry,
    });
  } catch (err) {
    console.error('[chat/send] Meta forward failed:', err.message);
    return sendJson(res, 502, {
      ok: false,
      sessionId,
      shortCode,
      delivered: false,
      reason: 'meta_error',
      messengerUrl: meta.branch.messengerUrl,
      error: 'Could not reach the Facebook Page inbox right now. Try Messenger directly.',
      entry: saved.entry,
    });
  }
}
