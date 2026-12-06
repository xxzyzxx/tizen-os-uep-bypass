// serve-mirror.mjs -- static server for the LAN root mirror, directory-index
// fallback so /jsbro/ serves /jsbro/index.html like the github.io origin did.
// POST /collect/<name> appends the body to <dir>/collected-<name>.log so a
// TV-side script can ship logs back over the same link.
// Usage: node serve-mirror.mjs <dir> <bind-ip> <port>
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const [dir, ip, portS] = process.argv.slice(2);
const port = Number(portS || 8000);
const TYPES = {
  '.html': 'text/html', '.js': 'text/javascript', '.sh': 'text/x-sh',
  '.json': 'application/json', '.ipk': 'application/octet-stream'
};

http.createServer((req, res) => {
  console.log('req', req.method, req.url);
 if ((req.url || '').startsWith('/time')) {
   const n = new Date();
   const pad = (x) => String(x).padStart(2, '0');
   const stamp = `${n.getFullYear()}-${pad(n.getMonth() + 1)}-${pad(n.getDate())} ${pad(n.getHours())}:${pad(n.getMinutes())}:${pad(n.getSeconds())}`;
   res.writeHead(200, { 'content-type': 'text/plain' }).end(`${Math.floor(n.getTime() / 1000)} ${stamp}`);
   return;
 }
  if (req.method === 'POST' && (req.url || '').startsWith('/collect/')) {
    const name = (req.url || '').slice(9).replace(/[^a-zA-Z0-9._-]/g, '_');
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const body = Buffer.concat(chunks);
      fs.appendFileSync(path.join(dir, 'collected-' + name + '.log'), body);
      console.log('collected', name, body.length, 'bytes');
      res.writeHead(200).end('ok');
    });
    return;
  }
  let rel = decodeURIComponent((req.url || '/').split('?')[0]);
  let file = path.join(dir, rel);
  if (!file.startsWith(path.resolve(dir))) { res.writeHead(403).end(); return; }
  try {
    if (fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
    const body = fs.readFileSync(file);
    res.writeHead(200, {
      'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream',
      'Content-Length': body.length
    });
    res.end(body);
  } catch {
    res.writeHead(404).end('not found');
  }
}).listen(port, ip, () => console.log(`serving ${dir} on ${ip}:${port}`));