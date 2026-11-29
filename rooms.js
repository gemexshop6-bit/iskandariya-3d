/* Alexandria 3D: rooms, state sync, voice signaling */
const fs = require('fs'), path = require('path');
const MAXP = 8, TICK = 100;
const rooms = {};
const rd = f => fs.readFileSync(path.join(__dirname, f));
let PAGE = null; const page = () => PAGE || (PAGE = rd('index.html'));
const COLORS = [0x2f5d8a, 0xc0392b, 0x27ae60, 0xf39c12, 0x8e44ad, 0x16a085, 0xe84393, 0x636e72];
const clean = (s, n) => String(s == null ? '' : s).replace(/[<>&"'`]/g, '').trim().slice(0, n || 20);
const num = (v, a, b) => { v = +v; return Number.isFinite(v) ? Math.max(a, Math.min(b, v)) : 0 };
const rid = () => Math.random().toString(36).slice(2, 8);
const code = () => { let c; do { c = String(Math.floor(1000 + Math.random() * 9000)) } while (rooms[c]); return c };
const send = (ws, o) => { try { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)) } catch (e) { } };
const pub = p => ({ id: p.id, name: p.name, color: p.color, mic: p.mic ? 1 : 0, mm: p.mm ? 1 : 0 });

function http(q, r, u) {
  const h = { 'cache-control': 'no-cache' };
  if (u === '/rooms') {
    const l = Object.values(rooms).filter(x => x.pub && Object.keys(x.players).length < MAXP).map(x => ({ code: x.code, host: (x.players[x.host] || {}).name || '', n: Object.keys(x.players).length, max: MAXP }));
    r.writeHead(200, { ...h, 'content-type': 'application/json' }); r.end(JSON.stringify(l)); return;
  }
  if (u === '/stats') { r.writeHead(200, { ...h, 'content-type': 'application/json' }); r.end(JSON.stringify({ rooms: Object.keys(rooms).length, players: Object.values(rooms).reduce((a, x) => a + Object.keys(x.players).length, 0) })); return }
  r.writeHead(200, { ...h, 'content-type': 'text/html; charset=utf-8' }); r.end(page());
}

function leave(ws) {
  const room = ws.room; if (!room) return; const id = ws.pid; ws.room = null;
  delete room.players[id];
  for (const p of Object.values(room.players)) { send(p.ws, { t: 'pl', id }); send(p.ws, { t: 'vleave', from: id }) }
  if (!Object.keys(room.players).length) { delete rooms[room.code]; return }
  if (room.host === id) { room.host = Object.keys(room.players)[0]; for (const p of Object.values(room.players)) send(p.ws, { t: 'host', id: room.host }) }
}

function join(ws, room, m) {
  if (Object.keys(room.players).length >= MAXP) return send(ws, { t: 'err', e: 'الغرفة مليانة' });
  const id = rid(), used = new Set(Object.values(room.players).map(p => p.color));
  let color = COLORS.find(c => !used.has(c)); if (color == null) color = COLORS[0];
  const p = { id, ws, name: clean(m.name, 14) || 'لاعب', color, mic: 0, mm: 0, s: null, dirty: false };
  ws.room = room; ws.pid = id; room.players[id] = p;
  send(ws, { t: 'hi', id, code: room.code, host: room.host, tod: room.tod, players: Object.values(room.players).map(pub), pub: room.pub });
  for (const q of Object.values(room.players)) if (q.id !== id) send(q.ws, { t: 'pj', p: pub(p) });
}

function msg(ws, m) {
  if (!m || typeof m !== 'object') return;
  const now = Date.now(); ws.rl = ws.rl || { t: now, n: 0 };
  if (now - ws.rl.t > 1000) { ws.rl.t = now; ws.rl.n = 0 } if (++ws.rl.n > 40) return;
  if (m.t === 'create') {
    if (ws.room) leave(ws);
    const room = { code: code(), host: null, players: {}, pub: m.pub !== false, tod: 'day', t0: now };
    rooms[room.code] = room; join(ws, room, m); room.host = ws.pid; send(ws, { t: 'host', id: room.host }); return;
  }
  if (m.t === 'join') {
    const room = rooms[String(m.code || '')]; if (!room) return send(ws, { t: 'err', e: 'الغرفة دي مش موجودة' });
    if (ws.room) leave(ws); join(ws, room, m); return;
  }
  const room = ws.room; if (!room) return; const p = room.players[ws.pid]; if (!p) return;
  if (m.t === 's') {
    p.s = [num(m.x, -400, 800), num(m.z, -400, 400), num(m.y, -5, 50), num(m.yaw, -20, 20), num(m.pitch, -2, 2), num(m.jh, 0, 10), num(m.sp, 0, 60), m.dr ? 1 : 0, num(m.cx, -400, 800), num(m.cz, -400, 400), num(m.ch, -20, 20), num(m.cv, -80, 80), num(m.cs, -3, 3)];
    p.dirty = true; return;
  }
  if (m.t === 'chat') { const text = clean(m.text, 120); if (!text) return; for (const q of Object.values(room.players)) send(q.ws, { t: 'chat', from: p.id, name: p.name, text }); return }
  if (m.t === 'tod') { if (['day', 'sunset', 'night'].includes(m.v)) { room.tod = m.v; for (const q of Object.values(room.players)) send(q.ws, { t: 'tod', v: m.v }) } return }
  if (m.t === 'rtc') { const q = room.players[m.to]; if (q && m.d && typeof m.d === 'object') send(q.ws, { t: 'rtc', from: p.id, d: m.d }); return }
  if (m.t === 'vjoin' || m.t === 'vleave') { p.mic = m.t === 'vjoin' ? 1 : 0; p.mm = 0; for (const q of Object.values(room.players)) if (q.id !== p.id) send(q.ws, { t: m.t, from: p.id }); return }
  if (m.t === 'vmute') { p.mm = m.m ? 1 : 0; for (const q of Object.values(room.players)) if (q.id !== p.id) send(q.ws, { t: 'vmute', from: p.id, m: p.mm }); return }
  if (m.t === 'leave') { leave(ws); return }
}

function ws(sock, req) {
  sock.isAlive = true; sock.on('pong', () => { sock.isAlive = true });
  sock.on('message', d => { try { msg(sock, JSON.parse(d)) } catch (e) { } });
  sock.on('close', () => { try { leave(sock) } catch (e) { } });
  sock.on('error', () => { });
}

/* snapshots at 10Hz, only when something moved */
setInterval(() => {
  for (const room of Object.values(rooms)) {
    const ps = Object.values(room.players); if (ps.length < 2) { ps.forEach(p => p.dirty = false); continue }
    const all = ps.filter(p => p.s).map(p => [p.id, ...p.s.map(v => Math.round(v * 100) / 100)]);
    if (!ps.some(p => p.dirty)) continue; ps.forEach(p => p.dirty = false);
    for (const p of ps) send(p.ws, { t: 'snap', p: all.filter(a => a[0] !== p.id) });
  }
}, TICK);
/* drop dead connections */
setInterval(() => { for (const room of Object.values(rooms)) for (const p of Object.values(room.players)) { const w = p.ws; if (!w) continue; if (w.isAlive === false) { try { w.terminate() } catch (e) { } continue } w.isAlive = false; try { w.ping() } catch (e) { } } }, 25000);

module.exports = { http, ws };
