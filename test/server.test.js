import { test } from 'node:test';
import http from 'node:http';
import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {testServer as startServer} from './device-fixture.js';
import { encryptedFixture } from './browser/encrypted-fixture.js';
import { clearVault } from '../src/encryption.js';
import { sampleNotebook } from '../src/sample.js';

async function setup(t) {
  const { workspace: ws, vault, deviceStore } = await encryptedFixture(await mkdtemp(path.join(os.tmpdir(), 'observanda-http-')), sampleNotebook());
  const app = await startServer({ root: ws.root, port: 0, deviceStore }); t.after(async () => { await app.close(); await clearVault(vault); });
  const auth = await fetch(app.origin + '/api/session', { method: 'POST', headers: { Origin: app.origin, 'Content-Type': 'application/json' }, body: JSON.stringify({ token: app.launchToken }) });
  const cookie = auth.headers.get('x-observanda-session').split(';')[0];
  const request = (route, data) => fetch(app.origin + route, { headers: { 'X-Observanda-Session': cookie, Origin: app.origin, 'Content-Type': 'application/json' }, ...(data === undefined ? {} : { method: 'POST', body: JSON.stringify(data) }) });
  return { ...app, ws, request, cookie };
}

test('loopback service requires session, expected Host, and same-origin mutations', async t => {
  const app = await setup(t);
  assert.equal((await fetch(app.origin + '/api/media-policy')).status, 401);
  // fetch normalizes Host. Use the HTTP client to send the hostile header unchanged.
  const hostileStatus = await new Promise((resolve, reject) => {
    const req = http.get(app.origin + '/api/media-policy', { headers: { Host: 'attacker.invalid' } }, res => { res.resume(); resolve(res.statusCode); });
    req.on('error', reject);
  });
  assert.equal(hostileStatus, 403);
  assert.equal((await fetch(app.origin + '/api/workspace/save', { method: 'POST', headers: { 'X-Observanda-Session': app.cookie, Origin: 'https://attacker.invalid', 'Content-Type': 'application/json' }, body: '{}' })).status, 403);
  assert.equal((await fetch(app.origin + '/api/session', { method: 'POST', headers: { Origin: app.origin, 'Content-Type': 'application/json' }, body: JSON.stringify({ token: 'é'.repeat(64) }) })).status, 401);
  assert.equal((await app.request('/api/media-policy')).status, 200);
  // The workspace's own research file is never served as a static path.
  const traversal = await fetch(app.origin + '/workspace.observanda'); assert.equal(traversal.status, 401);
});
