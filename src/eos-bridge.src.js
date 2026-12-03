#!/usr/bin/env node
/*
  spotONgo - Eos helper   (Davis Entertainment, LLC)
  Connects to an ETC Eos console (or Nomad) with OSC over TCP, SLIP framing (OSC 1.1),
  and relays messages to the Followspot Tracking app on this computer over a local WebSocket.
  No installs needed beyond Node.js. Easiest: double-click "Start spotONgo (Mac).command" or
  "Start spotONgo (Windows).bat" in this folder. The console IP is set from the app (Follow Eos > Console)
  and remembered. From a terminal you can also run:   node eos-bridge.js 10.101.100.101   (add --open to open the app)
  Options:  --port 3037 (Eos TCP port for OSC 1.1/SLIP)   --ws 8742 (port the app and operator screens use)
            --local  (only this computer: no operator screens on phones/iPads)
  Operator screens: on a phone or iPad on the same network, open the http:// address printed at startup.
  On the console: Setup > System > Show Control > OSC: turn on OSC RX and OSC TX, and set
  "OSC TCP Format" to "OSC 1.1 (SLIP)".
*/
'use strict';
const net = require('net'), http = require('http'), crypto = require('crypto'), os = require('os'), fs = require('fs'), path = require('path'), cp = require('child_process');

const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf('--' + name); return i >= 0 ? args[i + 1] : def; };
const SETTINGS = path.join(os.homedir(), '.followspot-eos-bridge.json');
const saved = (() => { try { return JSON.parse(fs.readFileSync(SETTINGS, 'utf8')); } catch (e) { return {}; } })();
let EOS_HOST = args.filter((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1].startsWith('--')))[0] || saved.host || '';
let EOS_PORT = +opt('port', saved.port || 3037);
let EDIT_PIN = String(saved.pin || '');   // blank: anyone on the network can edit from another computer
const saveSettings = () => { try { fs.writeFileSync(SETTINGS, JSON.stringify({host: EOS_HOST, port: EOS_PORT, pin: EDIT_PIN})); } catch (e) { log('Could not save settings:', e.message); } };
const OPEN_APP = args.includes('--open');
const BRIDGE_VERSION = '__BRIDGE_VERSION__';
const UPDATE_URL = process.env.SPOTONGO_UPDATE_URL || '__UPDATE_URL__';
// next to this file; in the desktop app, also its resources folder (an updated helper runs from the settings folder)
const APP_DIRS = [__dirname, process.resourcesPath, path.join(path.dirname(process.execPath), '..', 'Resources'), path.join(path.dirname(process.execPath), 'resources')].filter(Boolean);
const APP_FILES = [].concat.apply([], APP_DIRS.map(d => ['spotONgo.html', 'Followspot Tracking.html', 'index.html'].map(n => path.join(d, n))));
const WS_PORT = +opt('ws', 8742), LOCAL_ONLY = args.includes('--local');
const OP_HTML = Buffer.from('__OPERATOR_B64__', 'base64');
const log = (...m) => console.log(new Date().toLocaleTimeString(), ...m);

/* ---------- OSC encode / decode ---------- */
const pad4 = n => (4 - (n % 4)) % 4;
function oscString(s){ const b = Buffer.from(String(s) + '\0', 'utf8'); return Buffer.concat([b, Buffer.alloc(pad4(b.length))]); }
function oscEncode(address, list = []){
  let tags = ',', parts = [];
  for (const a of list){
    if (typeof a === 'number' && Number.isInteger(a)){ tags += 'i'; const b = Buffer.alloc(4); b.writeInt32BE(a); parts.push(b); }
    else if (typeof a === 'number'){ tags += 'f'; const b = Buffer.alloc(4); b.writeFloatBE(a); parts.push(b); }
    else if (a === true) tags += 'T'; else if (a === false) tags += 'F';
    else { tags += 's'; parts.push(oscString(a)); }
  }
  return Buffer.concat([oscString(address), oscString(tags), ...parts]);
}
function readStr(buf, o){ let e = o; while (e < buf.length && buf[e] !== 0) e++; const s = buf.toString('utf8', o, e); e++; return [s, e + pad4(e - o)]; }
function oscDecode(buf){
  if (buf.toString('utf8', 0, 8) === '#bundle\0'){ const out = []; let o = 16;
    while (o + 4 <= buf.length){ const n = buf.readInt32BE(o); o += 4; out.push(...oscDecode(buf.slice(o, o + n))); o += n; } return out; }
  let [address, o] = readStr(buf, 0); if (o >= buf.length) return [{address, args: []}];
  let tags; [tags, o] = readStr(buf, o); const a = [];
  for (const t of tags.slice(1)){
    if (t === 'i'){ a.push(buf.readInt32BE(o)); o += 4; }
    else if (t === 'f'){ a.push(buf.readFloatBE(o)); o += 4; }
    else if (t === 'h'){ a.push(buf.readInt32BE(o) * 4294967296 + buf.readUInt32BE(o + 4)); o += 8; }
    else if (t === 'd'){ a.push(buf.readDoubleBE(o)); o += 8; }
    else if (t === 's' || t === 'S'){ let s; [s, o] = readStr(buf, o); a.push(s); }
    else if (t === 'T') a.push(true); else if (t === 'F') a.push(false); else if (t === 'N') a.push(null);
    else if (t === 'b'){ const n = buf.readInt32BE(o); o += 4 + n + pad4(n); }
  }
  return [{address, args: a}];
}
/* ---------- SLIP ---------- */
const END = 0xC0, ESC = 0xDB, ESC_END = 0xDC, ESC_ESC = 0xDD;
function slipEncode(b){ const out = [END]; for (const x of b){ if (x === END) out.push(ESC, ESC_END); else if (x === ESC) out.push(ESC, ESC_ESC); else out.push(x); } out.push(END); return Buffer.from(out); }
function slipDecoder(onPacket){ let cur = [], esc = false;
  return chunk => { for (const x of chunk){
    if (esc){ cur.push(x === ESC_END ? END : x === ESC_ESC ? ESC : x); esc = false; }
    else if (x === ESC) esc = true;
    else if (x === END){ if (cur.length){ onPacket(Buffer.from(cur)); cur = []; } }
    else cur.push(x); } }; }

/* ---------- local WebSocket server (text frames only) ---------- */
const clients = new Set();
function wsSend(sock, text){ const p = Buffer.from(text, 'utf8'); let h;
  if (p.length < 126) h = Buffer.from([0x81, p.length]);
  else if (p.length < 65536){ h = Buffer.alloc(4); h[0] = 0x81; h[1] = 126; h.writeUInt16BE(p.length, 2); }
  else { h = Buffer.alloc(10); h[0] = 0x81; h[1] = 127; h.writeUInt32BE(Math.floor(p.length / 4294967296), 2); h.writeUInt32BE(p.length >>> 0, 6); }
  try { sock.write(Buffer.concat([h, p])); } catch (e) {} }
const broadcast = obj => { const t = JSON.stringify(obj); for (const c of clients) wsSend(c, t); };
const isLocal = sock => /^(127\.|::1$|::ffff:127\.)/.test(sock.remoteAddress || '');

/* ---------- shared editing ----------
   The helper holds the master copy of the show. Every editing app (this computer's app, plus other computers that open
   http://<this computer>:8742/app) sends its changes here as field-level ops. The helper applies them in the order they
   arrive and passes them to everyone else, so all copies end up identical. Two edits to the same field: the later one wins.
   Edits to different fields of the same cue both survive. Other computers start as viewers; editing needs the edit PIN
   when one is set (set it from the app on this computer). */
/* collab-core: field-level diff and apply for shared editing. The same block is pasted into src/app.html and
   src/eos-bridge.src.js (tests/collab.test.js checks that all three match). Keep it Node 6 compatible:
   no object spread, no optional chaining. Ops:
     {p:path, v:value}  set a value            {p:path, d:1}  delete a key        {p:path, mk:1}  make sure an object exists
     {p:path, ins:item, after:id|null}          {p:path, del:id}                   {p:path, ord:[ids]}   (lists of items with ids)
   A path holds object keys and {id:'...'} steps into lists of items with ids, e.g. ['cues', {id:'k3'}, 'cells', 'sp1', 'action']. */
var Collab = (function(){
  var BAD = {'__proto__':1, 'constructor':1, 'prototype':1};
  function isObj(x){ return x !== null && typeof x === 'object' && !Array.isArray(x); }
  function isIdList(x){ return Array.isArray(x) && x.every(function(e){ return isObj(e) && typeof e.id === 'string'; }); }
  function clone(x){ return x === undefined ? undefined : JSON.parse(JSON.stringify(x)); }
  function same(a, b){ return a === b || JSON.stringify(a) === JSON.stringify(b); }
  function index(list){ var m = Object.create(null); list.forEach(function(e){ m[e.id] = e; }); return m; }
  function diff(a, b, path, out){
    path = path || []; out = out || [];
    var keys = Object.keys(a).concat(Object.keys(b).filter(function(k){ return !Object.prototype.hasOwnProperty.call(a, k); }));
    keys.forEach(function(k){
      var p = path.concat([k]), av = a[k], bv = b[k];
      if (bv === undefined){ if (av !== undefined) out.push({p: p, d: 1}); return; }
      if (av === undefined && isObj(bv)){ out.push({p: p, mk: 1}); diff({}, bv, p, out); return; }
      if (isObj(av) && isObj(bv)){ diff(av, bv, p, out); return; }
      if (isIdList(av) && isIdList(bv) && (av.length || bv.length)){ diffList(av, bv, p, out); return; }
      if (!same(av, bv)) out.push({p: p, v: clone(bv)});
    });
    return out;
  }
  function diffList(a, b, p, out){
    var ai = index(a), bi = index(b);
    a.forEach(function(e){ if (!bi[e.id]) out.push({p: p, del: e.id}); });
    var sim = a.filter(function(e){ return bi[e.id]; }).map(function(e){ return e.id; });
    b.forEach(function(e, i){ if (ai[e.id]) return; var after = i ? b[i - 1].id : null;
      out.push({p: p, ins: clone(e), after: after}); sim.splice(after === null ? 0 : sim.indexOf(after) + 1, 0, e.id); });
    var want = b.map(function(e){ return e.id; });
    if (sim.join('\n') !== want.join('\n')) out.push({p: p, ord: want});
    b.forEach(function(e){ if (ai[e.id]) diff(ai[e.id], e, p.concat([{id: e.id}]), out); });
  }
  function find(list, id){ for (var i = 0; i < list.length; i++) if (list[i] && list[i].id === id) return list[i]; return null; }
  function walk(doc, p, n, create){
    var cur = doc;
    for (var i = 0; i < n; i++){ var k = p[i];
      if (isObj(k)){ if (!Array.isArray(cur)) return null; cur = find(cur, String(k.id)); if (!cur) return null; continue; }
      if (typeof k !== 'string' || BAD[k] || !isObj(cur)) return null;
      if (cur[k] === undefined || cur[k] === null){ if (!create) return null; cur[k] = {}; }
      cur = cur[k];
    }
    return cur;
  }
  function apply(doc, ops){
    (ops || []).forEach(function(o){
      if (!o || !Array.isArray(o.p) || !o.p.length) return;
      if (o.ins !== undefined || o.del !== undefined || o.ord !== undefined){
        var list = walk(doc, o.p, o.p.length, false); if (!Array.isArray(list)) return;
        if (o.del !== undefined){ for (var i = list.length - 1; i >= 0; i--) if (list[i] && list[i].id === o.del) list.splice(i, 1); }
        else if (o.ins !== undefined){ if (!isObj(o.ins) || typeof o.ins.id !== 'string' || find(list, o.ins.id)) return;
          var at = 0; if (o.after !== null && o.after !== undefined){ var prev = find(list, o.after); at = prev ? list.indexOf(prev) + 1 : list.length; }
          list.splice(at, 0, clone(o.ins)); }
        else if (Array.isArray(o.ord)){ var pos = Object.create(null); o.ord.forEach(function(id, j){ pos[id] = j; });
          var lead = [], groups = [], cur = lead;
          list.forEach(function(e){ if (e && pos[e.id] !== undefined){ cur = [e]; groups.push(cur); } else cur.push(e); });
          groups.sort(function(x, y){ return pos[x[0].id] - pos[y[0].id]; });
          var res = lead; groups.forEach(function(g){ res = res.concat(g); });
          list.length = 0; res.forEach(function(e){ list.push(e); }); }
        return;
      }
      var last = o.p[o.p.length - 1]; if (typeof last !== 'string' || BAD[last]) return;
      var box = walk(doc, o.p, o.p.length - 1, true); if (!isObj(box)) return;
      if (o.d) delete box[last];
      else if (o.mk){ if (!isObj(box[last])) box[last] = {}; }
      else if (o.v !== undefined) box[last] = clone(o.v);
    });
    return doc;
  }
  return {diff: function(a, b){ return diff(a, b); }, apply: apply, clone: clone};
})();
/* collab-core end */

const meta = new Map();   // socket -> {id, local, role: 'host' | 'editor' | 'viewer', collab}
let shared = null, sharedRev = 0, sharedKey = '', sharedName = '';
const sendTo = (sock, obj) => wsSend(sock, JSON.stringify(obj));
const broadcastCollab = obj => { const t = JSON.stringify(obj); for (const c of clients){ const m = meta.get(c); if (m && m.collab) wsSend(c, t); } };
const canEdit = m => m && (m.role === 'host' || m.role === 'editor');
const peerList = () => { const out = []; for (const c of clients){ const m = meta.get(c); if (m && m.collab) out.push({id: m.id, role: m.role, ip: m.ip}); } return out; };
const sendPeers = () => broadcastCollab({type: 'peers', list: peerList(), pin: !!EDIT_PIN});
function setRole(sock, m, want, pin){
  const before = m.role;
  m.role = m.local ? 'host' : want === 'edit' && (!EDIT_PIN || String(pin || '') === EDIT_PIN) ? 'editor' : 'viewer';
  const denied = want === 'edit' && m.role === 'viewer' ? (pin ? 'wrong-pin' : 'need-pin') : undefined;
  sendTo(sock, {type: 'welcome', id: m.id, role: m.role, pin: !!EDIT_PIN, denied: denied});
  if (before !== m.role && m.role === 'editor') log(`Editing turned on for ${m.ip}`);
}
function collabMessage(sock, m, msg){
  if (msg.type === 'hello'){ const first = !m.collab; m.collab = true; setRole(sock, m, msg.want, msg.pin);
    if (first) sendTo(sock, {type: 'doc', rev: sharedRev, key: sharedKey, name: sharedName, show: shared});
    sendPeers(); return true; }
  if (msg.type === 'edit'){ setRole(sock, m, msg.want || 'edit', msg.pin); sendPeers(); return true; }
  if (msg.type === 'load'){ if (!canEdit(m) || !msg.show || typeof msg.show !== 'object' || !Array.isArray(msg.show.cues)) return true;
    shared = msg.show; sharedRev++; sharedKey = crypto.randomBytes(6).toString('hex'); sharedName = String(msg.name || '');
    log(`Shared show ${m.local ? 'opened on this computer' : 'replaced from ' + m.ip}: ${(shared.meta && shared.meta.title) || 'Untitled'}`);
    broadcastCollab({type: 'doc', rev: sharedRev, key: sharedKey, name: sharedName, show: shared, from: m.id}); return true; }
  if (msg.type === 'ops'){ if (!canEdit(m) || !shared || !Array.isArray(msg.ops)) return true;
    try { Collab.apply(shared, msg.ops); } catch (e) { log('Could not apply an edit:', e.message); return true; }
    sharedRev++; broadcastCollab({type: 'ops', rev: sharedRev, key: sharedKey, from: m.id, seq: msg.seq, ops: msg.ops}); return true; }
  if (msg.type === 'pin'){ if (!m.local) return true; EDIT_PIN = String(msg.pin || '').trim(); saveSettings();
    log(EDIT_PIN ? 'Edit PIN set. Other computers need it to edit.' : 'Edit PIN cleared. Any computer on the network can edit.');
    for (const c of clients){ const cm = meta.get(c); if (cm && cm.collab && cm.role === 'editor' && EDIT_PIN) setRole(c, cm, 'view'); } sendPeers(); return true; }
  return false;
}
let lastShow = null, lastActive = null, lastPending = null;   // replayed to screens that join late
const server = http.createServer((req, res) => {
  if (req.method === 'GET' && /^\/(op|operator)?(\.html)?(\?.*)?$/.test(req.url)){ res.writeHead(200, {'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store'}); res.end(OP_HTML); return; }
  if (req.method === 'GET' && /^\/(app|viewer)(\.html)?\/?(\?.*)?$/.test(req.url)){ const f = APP_FILES.find(x => fs.existsSync(x));
    if (!f || (LOCAL_ONLY && !isLocal(req.socket))){ res.writeHead(404, {'content-type': 'text/plain'}); res.end(f ? 'The editing app only opens on the computer running the bridge.\n' : 'Put "spotONgo.html" in the same folder as eos-bridge.js.\n'); return; }
    res.writeHead(200, {'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store'}); fs.createReadStream(f).pipe(res); return; }
  res.writeHead(404, {'content-type': 'text/plain'}); res.end('Not found\n'); });
server.on('upgrade', (req, sock) => {
  const key = req.headers['sec-websocket-key']; if (!key){ sock.destroy(); return; }
  const accept = crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  sock.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
  const local = isLocal(sock), ip = String(sock.remoteAddress || '').replace('::ffff:', ''); clients.add(sock); log(local ? 'App connected' : `Screen connected (${ip})`);
  const me = {id: crypto.randomBytes(4).toString('hex'), local: local, ip: local ? 'this computer' : ip, role: local ? 'host' : 'viewer', collab: false}; meta.set(sock, me);
  wsSend(sock, JSON.stringify({type: 'status', eos: eosUp, host: EOS_HOST, port: EOS_PORT}));
  for (const m of [lastShow, lastActive, lastPending]) if (m) wsSend(sock, m);
  let buf = Buffer.alloc(0);
  sock.on('data', d => { buf = Buffer.concat([buf, d]);
    for (;;){ if (buf.length < 2) return; const op = buf[0] & 15, masked = buf[1] & 128; let len = buf[1] & 127, o = 2;
      if (len === 126){ if (buf.length < 4) return; len = buf.readUInt16BE(2); o = 4; } else if (len === 127){ if (buf.length < 10) return; len = Number(buf.readBigUInt64BE(2)); o = 10; }
      const need = o + (masked ? 4 : 0) + len; if (buf.length < need) return;
      let payload = buf.slice(o + (masked ? 4 : 0), need); if (masked){ const m = buf.slice(o, o + 4); payload = Buffer.from(payload.map((x, i) => x ^ m[i % 4])); }
      buf = buf.slice(need);
      if (op === 8){ sock.end(); return; } if (op === 9){ sock.write(Buffer.from([0x8A, 0])); continue; }
      if (op === 1){ try { const msg = JSON.parse(payload.toString('utf8'));
        if (collabMessage(sock, me, msg)) continue;
        if (msg.type === 'show' && canEdit(me)){ lastShow = JSON.stringify({type: 'show', data: msg.data}); for (const c of clients) if (c !== sock) wsSend(c, lastShow); continue; }
        if (!local) continue;   // only the app on this computer may change the console or send to Eos
        if (msg.type === 'show'){ lastShow = JSON.stringify({type: 'show', data: msg.data}); for (const c of clients) if (c !== sock) wsSend(c, lastShow); }
        else if (msg.type === 'config'){ const h = String(msg.host || '').trim(), pt = +msg.port || 3037;
          if (h !== EOS_HOST || pt !== EOS_PORT){ EOS_HOST = h; EOS_PORT = pt; saveSettings(); log(h ? `Console set to ${h}:${pt}` : 'Console cleared'); connectEos(); } }
        else if (msg.address) sendEos(msg.address, msg.args || []); } catch (e) {} } } });
  const bye = () => { if (clients.delete(sock)){ const m = meta.get(sock); meta.delete(sock); log(local ? 'App disconnected' : 'Screen disconnected'); if (m && m.collab) sendPeers(); } };
  sock.on('close', bye); sock.on('error', bye);
});
function listenServer(){
server.listen(WS_PORT, LOCAL_ONLY ? '127.0.0.1' : '0.0.0.0', () => {
  const appUrl = `http://localhost:${WS_PORT}/app`, hasApp = APP_FILES.some(x => fs.existsSync(x));
  log(`spotONgo helper ${BRIDGE_VERSION} is running. Leave this window open; close it to stop.`);
  if (hasApp) log(`Editing app: ${appUrl}`); else log(`Waiting for the app on ws://localhost:${WS_PORT}`);
  if (OPEN_APP && hasApp){ const c = process.platform === 'darwin' ? `open "${appUrl}"` : process.platform === 'win32' ? `start "" "${appUrl}"` : `xdg-open "${appUrl}"`; cp.exec(c, () => {}); }
  if (LOCAL_ONLY) return;
  const ips = [].concat.apply([], Object.keys(os.networkInterfaces()).map(k => os.networkInterfaces()[k])).filter(n => n && n.family === 'IPv4' && !n.internal).map(n => n.address);
  log('Operator screens: open one of these on a phone or iPad on the same network:');
  for (const ip of ips) console.log(`      http://${ip}:${WS_PORT}/`);
  if (hasApp){ log('Cue sheet on other computers (view, or edit with the PIN if one is set):'); for (const ip of ips) console.log(`      http://${ip}:${WS_PORT}/app`); }
  if (!ips.length) console.log('      (no network found yet)');
});}

server.on('error', e => { if (e.code === 'EADDRINUSE'){ log(`The bridge is already running.`); if (OPEN_APP && APP_FILES.some(x => fs.existsSync(x))){ const u = `http://localhost:${WS_PORT}/app`; cp.exec(process.platform === 'darwin' ? `open "${u}"` : process.platform === 'win32' ? `start "" "${u}"` : `xdg-open "${u}"`, () => {}); } setTimeout(() => process.exit(0), 1500); return; } log(e.message); process.exit(1); });

/* ---------- Eos TCP connection with auto-reconnect ---------- */
let eos = null, eosUp = false, pingT = null;
function sendEos(address, list){ if (eos && eosUp) eos.write(slipEncode(oscEncode(address, list))); }
let gen = 0, retryT = null;
const status = () => broadcast({type: 'status', eos: eosUp, host: EOS_HOST, port: EOS_PORT});
function connectEos(){
  const my = ++gen; clearTimeout(retryT); clearInterval(pingT);
  if (eos){ try { eos.removeAllListeners(); eos.on('error', () => {}); eos.destroy(); } catch (e) {} eos = null; }
  if (eosUp){ eosUp = false; } status();
  if (!EOS_HOST){ log('No console set yet. In the app, press Follow Eos and enter the console IP.'); return; }
  log(`Connecting to Eos at ${EOS_HOST}:${EOS_PORT} ...`);
  const sock = eos = net.createConnection({host: EOS_HOST, port: EOS_PORT});
  sock.setNoDelay(true);
  sock.on('connect', () => { if (my !== gen) return; eosUp = true; log('Connected to Eos'); status();
    sendEos('/eos/subscribe', [1]); sendEos('/eos/ping', ['followspot']);
    clearInterval(pingT); pingT = setInterval(() => sendEos('/eos/ping', ['followspot']), 5000); });
  sock.on('data', slipDecoder(pkt => { if (my !== gen) return; try { for (const m of oscDecode(pkt)){ const o = {type: 'osc', address: m.address, args: m.args};
      if (/^\/eos\/out\/active\/cue(\/[^/]+\/[^/]+)?$/.test(m.address)) lastActive = JSON.stringify(o); else if (/^\/eos\/out\/pending\/cue\/[^/]+\/[^/]+$/.test(m.address)) lastPending = JSON.stringify(o);
      broadcast(o); } } catch (e) { log('Bad OSC packet', e.message); } }));
  sock.on('error', e => { if (my === gen && !eosUp) log('Eos not reachable:', e.code || e.message); });
  sock.on('close', () => { if (my !== gen) return; if (eosUp) log('Lost Eos connection'); eosUp = false; clearInterval(pingT); status(); retryT = setTimeout(connectEos, 3000); });
}
if (EOS_HOST && EOS_HOST !== saved.host) saveSettings();
function start(){ listenServer(); connectEos(); }


/* ---------- self-update: check GitHub at start, replace files, restart ---------- */
function fetchUrl(url, ms, cb){ let done = false; const fin = (e, d) => { if (!done){ done = true; cb(e, d); } };
  const lib = /^https:/.test(url) ? require('https') : http;
  let req; try { req = lib.get(Object.assign(require('url').parse(url + (url.indexOf('?') < 0 ? '?' : '&') + 't=' + Date.now()), {headers: {'User-Agent': 'spotONgo-helper'}}), res => {
    if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location){ res.resume(); fetchUrl(res.headers.location, ms, fin); return; }
    if (res.statusCode !== 200){ res.resume(); fin(new Error('HTTP ' + res.statusCode)); return; }
    const parts = []; res.on('data', c => parts.push(c)); res.on('end', () => fin(null, Buffer.concat(parts))); }); } catch (e) { fin(e); return; }
  req.on('error', e => fin(e)); req.setTimeout(ms, () => { req.abort(); fin(new Error('timeout')); }); }
const vcmp = (a, b) => { a = String(a).split('.').map(Number); b = String(b).split('.').map(Number); for (let i = 0; i < 3; i++){ const d = (a[i] || 0) - (b[i] || 0); if (d) return d > 0 ? 1 : -1; } return 0; };
function checkUpdate(next){
  if (args.includes('--no-update') || !/^https?:/.test(UPDATE_URL) || process.env.SPOTONGO_UPDATED){ next(); return; }
  fetchUrl(UPDATE_URL, 3000, (err, body) => {
    let info = null; try { info = JSON.parse(body.toString('utf8')); } catch (e) {}
    if (err || !info || !info.version || vcmp(info.version, BRIDGE_VERSION) <= 0){ next(); return; }
    log(`Updating spotONgo ${BRIDGE_VERSION} -> ${info.version} ...`);
    const base = UPDATE_URL.replace(/[^/]*$/, ''), abs = u => /^https?:/.test(u) ? u : base + u;
    const files = [['eos-bridge.js', info.bridge], ['spotONgo.html', info.launcher]].filter(f => f[1]);
    const got = {}; let left = files.length, failed = false;
    files.forEach(f => fetchUrl(abs(f[1]), 20000, (e, data) => { if (e || !data || data.length < 1000) failed = true; else got[f[0]] = data;
      if (--left) return;
      if (failed){ log('Update download failed; running the current version.'); next(); return; }
      try { for (const name of Object.keys(got)){ const dest = path.join(__dirname, name);
          if (fs.existsSync(dest)) fs.writeFileSync(dest + '.bak', fs.readFileSync(dest)); fs.writeFileSync(dest + '.new', got[name]); fs.renameSync(dest + '.new', dest); } }
      catch (e2){ log('Could not install the update:', e2.message); next(); return; }
      log(`Updated to ${info.version}. Restarting...`);
      const env = Object.assign({}, process.env, {SPOTONGO_UPDATED: '1'});
      const child = cp.spawn(process.execPath, [path.join(__dirname, 'eos-bridge.js')].concat(args), {stdio: 'inherit', env: env});
      child.on('exit', code => process.exit(code || 0)); }));
  });
}
checkUpdate(start);
