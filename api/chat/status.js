import { BRANCHES, getMetaConfig, getStorageMode, sendJson } from '../_lib/store.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return sendJson(res, 405, { ok: false, error: 'Method not allowed' });
  }

  const polangui = getMetaConfig('polangui');
  const ligao = getMetaConfig('ligao');
  const configured = polangui.sendConfigured || ligao.sendConfigured;

  return sendJson(res, 200, {
    ok: true,
    configured,
    webhookConfigured: polangui.webhookConfigured,
    storage: getStorageMode(),
    branches: Object.values(BRANCHES).map((branch) => ({
      id: branch.id,
      label: branch.label,
      shortLabel: branch.shortLabel,
      messengerUrl: branch.messengerUrl,
      configured: getMetaConfig(branch.id).sendConfigured,
    })),
  });
}
