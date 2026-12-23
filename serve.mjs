import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import statusHandler from './api/chat/status.js';
import sendHandler from './api/chat/send.js';
import messagesHandler from './api/chat/messages.js';
import webhookHandler from './api/webhook.js';

const root = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT) || 4173;
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.json': 'application/json; charset=utf-8',
};

const API_ROUTES = new Map([
  ['/api/chat/status', statusHandler],
  ['/api/chat/send', sendHandler],
  ['/api/chat/messages', messagesHandler],
  ['/api/webhook', webhookHandler],
]);

http
  .createServer(async (req, res) => {
    const cleanUrl = (req.url || '/').split('?')[0];
    const apiHandler = API_ROUTES.get(cleanUrl);
    if (apiHandler) {
      try {
        await apiHandler(req, res);
      } catch (err) {
        console.error(`[local-api] ${cleanUrl} failed:`, err);
        res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: false, error: 'Internal server error' }));
      }
      return;
    }

    const rel = cleanUrl === '/' ? '/index.html' : cleanUrl;
    const filePath = path.join(root, path.normalize(rel).replace(/^(\.\.[/\\])+/, ''));
    if (!filePath.startsWith(root) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }
    const ext = path.extname(filePath);
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    fs.createReadStream(filePath).pipe(res);
  })
  .listen(port, '127.0.0.1', () => {
    console.log(`Surbano's Eatery running at http://localhost:${port}`);
  });
