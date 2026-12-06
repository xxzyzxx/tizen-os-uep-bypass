// ssap-query.mjs -- read-only SSAP queries with the saved client key.
// Prints: system info (sdk/firmware/model), presence of Homebrew Channel and
// the LG dev-mode app, and whether the HBC elevate path is visible in listApps.
// Usage: node ssap-query.mjs <tv-ip>
import fs from 'node:fs';
import WebSocket from 'ws';

const TV = process.argv[2] || '169.254.216.152';
const KEYFILE = process.argv[3] || '../../lg-root/client-key.json';
let clientKey = '';
try { clientKey = JSON.parse(fs.readFileSync(KEYFILE, 'utf8')).key || ''; } catch { /* none */ }

const ws = new WebSocket(`wss://${TV}:3001`, { rejectUnauthorized: false });
let reqId = 1;
const pending = new Map();
const send = (m) => ws.send(JSON.stringify(m));
const request = (uri, payload, ms = 8000) => new Promise((resolve) => {
  const id = `q_${reqId++}`;
  pending.set(id, resolve);
  send({ id, type: 'request', uri, payload });
  setTimeout(() => { if (pending.has(id)) { pending.delete(id); resolve({ timeout: true }); } }, ms);
});

ws.on('open', () => send({
  id: 'register_0', type: 'register',
  payload: {
    forcePairing: false, pairingType: 'PROMPT',
    'client-key': clientKey,
    manifest: {
      manifestVersion: 1, appVersion: '1.0',
      signed: { appId: 'com.example.ssap.dangbro', created: '2026-12-05', permissions: ['READ_INSTALLED_APPS', 'READ_NETWORK_STATE'], vendorId: 'com.example' },
      permissions: ['LAUNCH', 'READ_APP_STATUS', 'READ_INSTALLED_APPS'],
      signatures: [{ signatureVersion: 1, signature: 'dangbro-local-demo' }]
    }
  }
}));

ws.on('message', async (data) => {
  const msg = JSON.parse(data.toString());
  if (msg.type === 'registered') {
    const info = await request('ssap://com.webos.service.tv.systemproperty/getSystemInfo',
      { keys: ['sdkVersion', 'firmwareVersion', 'modelName', 'netTvName'] }, 6000);
    console.log('systeminfo:', JSON.stringify(info.payload || info));
    const apps = await request('ssap://com.webos.applicationManager/listApps', {}, 8000);
    const list = (apps.payload && apps.payload.apps) || [];
    for (const id of ['org.webosbrew.hbchannel', 'com.webos.app.dangbei-overlay', 'com.palmdts.devmode']) {
      console.log(`${id}: ${list.some((a) => a && a.id === id) ? 'installed' : 'absent'}`);
    }
    process.exit(0);
    return;
  }
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
});
ws.on('error', (e) => { console.error('ws error:', e.message); process.exit(1); });