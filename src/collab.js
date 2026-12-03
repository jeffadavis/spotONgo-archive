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
