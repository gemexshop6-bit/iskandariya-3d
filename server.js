const http = require('http'), fs = require('fs'), path = require('path');
const { WebSocketServer } = require('ws');
const R = require('./rooms.js');
const PORT = process.env.PORT || 3000;
const srv = http.createServer((q, r) => {
  const u = q.url.split('?')[0];
  if (u === '/health') { r.end('ok'); return }
  if (u === '/ice') {
    const f = [{ urls: 'stun:stun.l.google.com:19302' }, { urls: ['turn:openrelay.metered.ca:80', 'turn:openrelay.metered.ca:443', 'turn:openrelay.metered.ca:443?transport=tcp'], username: 'openrelayproject', credential: 'openrelayproject' }];
    const tu = process.env.TURN_USER, tc = process.env.TURN_CRED;
    const L = tu && tc ? [{ urls: 'stun:stun.relay.metered.ca:80' }, { urls: ['turn:global.relay.metered.ca:80', 'turn:global.relay.metered.ca:80?transport=tcp', 'turn:global.relay.metered.ca:443', 'turns:global.relay.metered.ca:443?transport=tcp'], username: tu, credential: tc }] : f;
    r.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); r.end(JSON.stringify({ iceServers: L })); return;
  }
  if (u === '/robots.txt') { r.writeHead(200, { 'content-type': 'text/plain' }); r.end('User-agent: *\nAllow: /\n'); return }
  R.http(q, r, u);
});
const wss = new WebSocketServer({ server: srv, maxPayload: 8192 });
wss.on('connection', (ws, req) => R.ws(ws, req));
srv.listen(PORT, () => console.log('up ' + PORT));
