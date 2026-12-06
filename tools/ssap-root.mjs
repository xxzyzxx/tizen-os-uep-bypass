// ssap-root.mjs -- air-gapped LG webOS root chain driver (jsbro flow, LAN-mirrored).
// Connects wss to the TV's SSAP port, registers with PROMPT pairing (accept on TV),
// checks dangbei-overlay presence, then launches it pointed at the LAN mirror URL.
// Usage: node ssap-root.mjs <tv-ip> [target-url]
import fs from 'node:fs';
import WebSocket from 'ws';

const TV = process.argv[2] || '169.254.216.152';
const TARGET = process.argv[3] || 'http://169.254.192.10:8000/jsbro/';
const KEYFILE = new URL('./client-key.json', import.meta.url);

let clientKey = '';
try { clientKey = JSON.parse(fs.readFileSync(KEYFILE, 'utf8')).key || ''; } catch { /* first run */ }

const ws = new WebSocket(`wss://${TV}:3001`, { rejectUnauthorized: false });
let reqId = 1;
const pending = new Map();

const send = (m) => ws.send(JSON.stringify(m));
const nextId = (p) => `${p}_${reqId++}`;
const request = (uri, payload, ms = 15000) => new Promise((resolve) => {
  const id = nextId('call');
  pending.set(id, resolve);
  send({ id, type: 'request', uri, payload });
  setTimeout(() => {
    if (!pending.has(id)) return;
    pending.delete(id);
    resolve({ timeout: true });
  }, ms);
});

function register() {
  const msg = {
    id: nextId('register'),
    type: 'register',
    payload: {
      forcePairing: false,
      pairingType: 'PROMPT',
      manifest: {
        manifestVersion: 1,
        appVersion: '1.0',
        signed: {
          appId: 'com.example.ssap.dangbro',
          created: '2026-12-05',
          permissions: [
            'TEST_SECURE', 'READ_INSTALLED_APPS', 'READ_RUNNING_APPS',
            'READ_NOTIFICATIONS', 'READ_NETWORK_STATE', 'READ_POWER_STATE',
            'READ_COUNTRY_INFO', 'WRITE_NOTIFICATION_TOAST'
          ],
          vendorId: 'com.example'
        },
        permissions: [
          'LAUNCH', 'APP_TO_APP', 'CLOSE', 'TEST_OPEN', 'TEST_PROTECTED',
          'READ_APP_STATUS', 'READ_INSTALLED_APPS', 'READ_RUNNING_APPS',
          'READ_NETWORK_STATE', 'READ_POWER_STATE', 'READ_COUNTRY_INFO',
          'WRITE_NOTIFICATION_TOAST'
        ],
        signatures: [{ signatureVersion: 1, signature: 'dangbro-local-demo' }]
      }
    }
  };
  if (clientKey) msg.payload['client-key'] = clientKey;
  send(msg);
  console.log(clientKey
    ? 'register sent with stored client key'
    : 'register sent (PROMPT pairing) -- accept the prompt on the TV with the remote');
}

ws.on('open', () => { console.log(`ws open to ${TV}:3001`); register(); });

ws.on('message', async (data) => {
  let msg;
  try { msg = JSON.parse(data.toString()); } catch { return; }
  if (msg.type === 'response' && msg.payload && msg.payload.pairingType === 'PROMPT') {
    console.log('pairing prompt is on the TV now -- accept it');
    return;
  }
  if (msg.type === 'registered') {
    const ck = msg.payload && msg.payload['client-key'];
    if (ck) {
      fs.writeFileSync(KEYFILE, JSON.stringify({ key: ck }));
      console.log('registered; client key saved for re-runs');
    } else {
      console.log('registered (no client key in response)');
    }
    const apps = await request('ssap://com.webos.applicationManager/listApps', {}, 8000);
    const list = (apps.payload && apps.payload.apps) || [];
    const has = list.some((a) => a && a.id === 'com.webos.app.dangbei-overlay');
    console.log(`dangbei-overlay present: ${has} (apps seen: ${list.length})`);
    if (!has) console.log('WARNING: launch will likely no-op; firmware may lack the overlay app');
    const r = await request('ssap://system.launcher/launch', {
      id: 'com.webos.app.dangbei-overlay',
      params: { source: 'ssap-dangbro', target: TARGET }
    });
    console.log('launch response:', JSON.stringify(r).slice(0, 400));
    console.log('watch the TV: download from LAN mirror, then jsserver root run');
    setTimeout(() => process.exit(0), 8000);
    return;
  }
  if (msg.id && pending.has(msg.id)) {
    pending.get(msg.id)(msg);
    pending.delete(msg.id);
  }
});

ws.on('error', (e) => { console.error('ws error:', e.message); process.exit(1); });
ws.on('close', (c, r) => { console.log(`ws close ${c} ${r}`); process.exit(1); });