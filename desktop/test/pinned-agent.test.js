import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import https from 'node:https';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadOrCreateTls } from '../../server/src/tls.js';
import { createPinnedAgent } from '../src/pinned-agent.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ipchat-pin-'));
const tls = loadOrCreateTls(dir);
const server = https.createServer({ key: tls.key, cert: tls.cert }, (req, res) => res.end('ok'));
await new Promise((r) => server.listen(0, '127.0.0.1', r));
after(() => {
  server.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

const get = (agent) =>
  new Promise((resolve, reject) => {
    https.get({ host: '127.0.0.1', port: server.address().port, path: '/', agent }, (res) => {
      res.resume();
      res.on('end', () => resolve(res.statusCode));
    }).on('error', reject);
  });

test('doğru parmak izi: bağlanır', async () => {
  assert.equal(await get(createPinnedAgent(() => tls.fingerprint)), 200);
});

test('yanlış ya da boş parmak izi: bağlantı reddedilir', async () => {
  await assert.rejects(get(createPinnedAgent(() => 'a'.repeat(64))), /eşleşmedi/);
  await assert.rejects(get(createPinnedAgent(() => null)), /eşleşmedi/);
});
