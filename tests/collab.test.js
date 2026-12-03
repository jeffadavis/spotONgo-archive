// node tests/collab.test.js : checks the shared-editing core and that the app and helper carry the same copy of it.
'use strict';
const fs = require('fs'), path = require('path'), assert = require('assert');
const root = path.join(__dirname, '..'), core = fs.readFileSync(path.join(root, 'src/collab.js'), 'utf8');
for (const f of ['src/app.html', 'src/eos-bridge.src.js'])
  assert(fs.readFileSync(path.join(root, f), 'utf8').includes(core), f + ' does not contain the current src/collab.js block');
const Collab = new Function(core + '; return Collab;')();
const C = Collab.clone;

// seeded random
let seed = 7; const rnd = n => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
const uid = () => 'k' + rnd(1e9).toString(36);
const F = ['action', 'intensity', 'character', 'frame', 'note'];
function base(){ return {meta: {title: 'T'}, spots: [{id: 's1', name: 'Spot 1', frames: ['', '']}, {id: 's2', name: 'Spot 2', frames: ['', '']}],
  cues: Array.from({length: 6}, (_, i) => ({id: 'q' + i, lq: String(i + 1), label: '', cells: {}, rehTo: []})), scenes: [], colors: []}; }
function edit(s){ // one random user edit, the way the app makes them (mutating the show)
  const q = s.cues[rnd(s.cues.length)], r = rnd(10);
  if (!q){ s.cues.push({id: uid(), lq: 'x', label: '', cells: {}, rehTo: []}); return; }
  if (r < 4){ const sp = s.spots[rnd(2)].id; (q.cells[sp] = q.cells[sp] || {})[F[rnd(5)]] = 'v' + rnd(100); }
  else if (r < 5) q.label = 'L' + rnd(100);
  else if (r < 6) s.cues.splice(rnd(s.cues.length + 1), 0, {id: uid(), lq: 'n' + rnd(99), label: '', cells: {}, rehTo: []});
  else if (r < 7 && s.cues.length > 2) s.cues.splice(rnd(s.cues.length), 1);
  else if (r < 8){ const i = rnd(s.cues.length), j = rnd(s.cues.length), [x] = s.cues.splice(i, 1); s.cues.splice(j, 0, x); }
  else if (r < 9) q.rehTo = rnd(2) ? ['Spot 1'] : [];
  else s.meta.title = 'T' + rnd(100);
}

// diff/apply round trip
for (let i = 0; i < 300; i++){ const a = base(); for (let k = 0; k < rnd(5); k++) edit(a); const b = C(a); for (let k = 0; k < 1 + rnd(6); k++) edit(b);
  assert.deepStrictEqual(Collab.apply(C(a), Collab.diff(a, b)), b, 'round trip ' + i); }

// a hub plus three editors with random network delays: everyone must end up identical to the hub
function sim(round){
  const hub = {doc: base(), rev: 0, inbox: []};
  const peers = [0, 1, 2].map(id => ({id, show: base(), base: base(), shadow: base(), pend: [], seq: 0, inbox: []}));
  const flush = p => { const ops = Collab.diff(p.shadow, p.show); if (!ops.length) return; p.shadow = C(p.show); const seq = ++p.seq; p.pend.push({seq, ops}); hub.inbox.push({from: p.id, seq, ops}); };
  const deliver = p => { const m = p.inbox.shift(); flush(p); Collab.apply(p.base, m.ops);
    if (m.from === p.id){ p.pend = p.pend.filter(b => b.seq > m.seq); return; }
    p.show = C(p.base); for (const b of p.pend) Collab.apply(p.show, b.ops); p.shadow = C(p.show); };
  for (let step = 0; step < 400; step++){
    const r = rnd(10), p = peers[rnd(3)];
    if (r < 4){ edit(p.show); if (rnd(2)) flush(p); }
    else if (r < 7 && hub.inbox.length){ const m = hub.inbox.shift(); Collab.apply(hub.doc, m.ops); hub.rev++; for (const q of peers) q.inbox.push(m); }
    else if (p.inbox.length) deliver(p);
  }
  for (const p of peers) flush(p);
  while (hub.inbox.length || peers.some(p => p.inbox.length)){
    while (hub.inbox.length){ const m = hub.inbox.shift(); Collab.apply(hub.doc, m.ops); for (const q of peers) q.inbox.push(m); }
    for (const p of peers) while (p.inbox.length) deliver(p);
  }
  for (const p of peers){ assert.deepStrictEqual(p.show, hub.doc, `round ${round}: editor ${p.id} differs from the host`); assert.strictEqual(p.pend.length, 0); }
}
for (let i = 0; i < 200; i++) sim(i);

// same field, two editors: the edit the host receives last wins everywhere; different fields of one cue both survive
{ const a = base(), b1 = C(a), b2 = C(a); b1.cues[0].label = 'one'; b1.cues[0].lq = '1A'; b2.cues[0].label = 'two';
  const hub = C(a); Collab.apply(hub, Collab.diff(a, b1)); Collab.apply(hub, Collab.diff(a, b2));
  assert.strictEqual(hub.cues[0].label, 'two'); assert.strictEqual(hub.cues[0].lq, '1A'); }
// edits to a cue someone else deleted are dropped
{ const a = base(), b1 = C(a), b2 = C(a); b1.cues.splice(2, 1); b2.cues[2].label = 'late';
  const hub = C(a); Collab.apply(hub, Collab.diff(a, b1)); Collab.apply(hub, Collab.diff(a, b2));
  assert(!hub.cues.some(q => q.id === 'q2')); }
// prototype keys are ignored
{ const d = {}; Collab.apply(d, [{p: ['__proto__', 'x'], v: 1}, {p: ['a', 'constructor'], v: 1}]); assert.strictEqual(({}).x, undefined); }
console.log('collab tests passed');
