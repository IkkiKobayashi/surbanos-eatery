import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

import statusHandler from '../api/chat/status.js';
import sendHandler from '../api/chat/send.js';
import messagesHandler from '../api/chat/messages.js';
import webhookHandler from '../api/webhook.js';

function createMockRes() {
  const res = {
    statusCode: 200,
    headers: {},
    body: '',
    jsonBody: null,
    writeHead(status, headers) {
      res.statusCode = status;
      res.headers = { ...headers };
    },
    end(payload = '') {
      res.body = payload;
      try {
        res.jsonBody = JSON.parse(payload);
      } catch {
        res.jsonBody = null;
      }
    },
  };
  return res;
}

function clearMetaEnv() {
  delete process.env.META_VERIFY_TOKEN;
  delete process.env.META_APP_SECRET;
  delete process.env.META_PAGE_ACCESS_TOKEN;
  delete process.env.META_PAGE_ACCESS_TOKEN_LIGAO;
  delete process.env.META_OWNER_PSID;
  delete process.env.META_OWNER_PSID_LIGAO;
  delete process.env.UPSTASH_REDIS_REST_URL;
  delete process.env.UPSTASH_REDIS_REST_TOKEN;
}

test('GET /api/chat/status reports unconfigured truthfully without leaking secrets', async () => {
  clearMetaEnv();
  const res = createMockRes();
  await statusHandler({ method: 'GET', url: '/api/chat/status' }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.jsonBody.ok, true);
  assert.equal(res.jsonBody.configured, false);
  assert.equal(res.jsonBody.storage, 'memory');
  assert.equal(res.jsonBody.branches.length, 2);
});

test('POST /api/chat/send rejects empty messages and falls back gracefully when unconfigured', async () => {
  clearMetaEnv();

  const badRes = createMockRes();
  await sendHandler(
    { method: 'POST', url: '/api/chat/send', body: JSON.stringify({ message: '   ' }) },
    badRes,
  );
  assert.equal(badRes.statusCode, 400);

  const okRes = createMockRes();
  await sendHandler(
    {
      method: 'POST',
      url: '/api/chat/send',
      body: JSON.stringify({
        sessionId: 'wtest1111',
        branch: 'polangui',
        name: 'Juan',
        message: 'May sisig pa po?',
      }),
    },
    okRes,
  );
  assert.equal(okRes.statusCode, 200);
  assert.equal(okRes.jsonBody.ok, true);
  assert.equal(okRes.jsonBody.delivered, false);
  assert.equal(okRes.jsonBody.reason, 'not_configured');
  assert.equal(okRes.jsonBody.sessionId, 'wtest1111');
  assert.equal(okRes.jsonBody.entry.text, 'May sisig pa po?');
});

test('GET /api/webhook verifies hub.verify_token and rejects mismatches', async () => {
  clearMetaEnv();
  process.env.META_VERIFY_TOKEN = 'surbano-secret-verify';

  const goodRes = createMockRes();
  await webhookHandler(
    {
      method: 'GET',
      url: '/api/webhook?hub.mode=subscribe&hub.verify_token=surbano-secret-verify&hub.challenge=987654',
    },
    goodRes,
  );
  assert.equal(goodRes.statusCode, 200);
  assert.equal(goodRes.body, '987654');

  const badRes = createMockRes();
  await webhookHandler(
    {
      method: 'GET',
      url: '/api/webhook?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=987654',
    },
    badRes,
  );
  assert.equal(badRes.statusCode, 403);
});

test('End-to-end send + signed Meta webhook owner reply routing', async () => {
  clearMetaEnv();
  process.env.META_VERIFY_TOKEN = 'verify-123';
  process.env.META_APP_SECRET = 'app-secret-xyz';
  process.env.META_PAGE_ACCESS_TOKEN = 'page-token-abc';
  process.env.META_OWNER_PSID = '999888777';

  const originalFetch = globalThis.fetch;
  let capturedUrl = '';
  let capturedBody = null;
  globalThis.fetch = async (url, init) => {
    capturedUrl = String(url);
    capturedBody = JSON.parse(init.body);
    return {
      ok: true,
      status: 200,
      json: async () => ({ message_id: 'mid.test' }),
      text: async () => '',
    };
  };

  try {
    // 1. Visitor sends inquiry from website
    const sendRes = createMockRes();
    await sendHandler(
      {
        method: 'POST',
        url: '/api/chat/send',
        body: JSON.stringify({
          sessionId: 'wchat9001',
          branch: 'ligao',
          name: 'Ana',
          message: 'How much for 1 medium pancit bato?',
        }),
      },
      sendRes,
    );

    assert.equal(sendRes.statusCode, 200);
    assert.equal(sendRes.jsonBody.delivered, true);
    assert.ok(capturedUrl.includes('graph.facebook.com/v21.0/me/messages'));
    assert.equal(capturedBody.recipient.id, '999888777');
    assert.ok(capturedBody.message.text.includes('#9001'));

    // 2. Reject webhook with invalid signature
    const webhookPayload = JSON.stringify({
      object: 'page',
      entry: [
        {
          id: '100927221764330',
          messaging: [
            {
              sender: { id: '999888777' },
              message: { text: '#9001 ₱550 po, available today!' },
            },
          ],
        },
      ],
    });

    const invalidSigRes = createMockRes();
    await webhookHandler(
      {
        method: 'POST',
        url: '/api/webhook',
        headers: { 'x-hub-signature-256': 'sha256=0000' },
        body: webhookPayload,
      },
      invalidSigRes,
    );
    assert.equal(invalidSigRes.statusCode, 401);

    // 3. Accept webhook with valid HMAC-SHA256 signature
    const validSig =
      'sha256=' +
      crypto.createHmac('sha256', 'app-secret-xyz').update(webhookPayload).digest('hex');

    const hookRes = createMockRes();
    await webhookHandler(
      {
        method: 'POST',
        url: '/api/webhook',
        headers: { 'x-hub-signature-256': validSig },
        body: webhookPayload,
      },
      hookRes,
    );
    assert.equal(hookRes.statusCode, 200);
    assert.equal(hookRes.jsonBody.routed, 1);

    // 4. Visitor polls /api/chat/messages and sees the owner's reply
    const pollRes = createMockRes();
    await messagesHandler(
      { method: 'GET', url: '/api/chat/messages?sessionId=wchat9001&after=0' },
      pollRes,
    );
    assert.equal(pollRes.statusCode, 200);
    assert.equal(pollRes.jsonBody.messages.length, 2);
    assert.equal(pollRes.jsonBody.messages[0].from, 'visitor');
    assert.equal(pollRes.jsonBody.messages[1].from, 'owner');
    assert.equal(pollRes.jsonBody.messages[1].text, '₱550 po, available today!');
  } finally {
    globalThis.fetch = originalFetch;
    clearMetaEnv();
  }
});
