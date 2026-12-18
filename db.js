// السجل الدائم: قاعدة بيانات داخل متصفحك (IndexedDB) لما لا يمكن إعادة جلبه من Binance لاحقًا: قراراتك بتواريخها، ونسخ المعلمات وإصدارات القواعد،
// وما قاله النظام وقت قاله (الفحوص والتحليل)، والإشارات كما صدرت ونتائجها في سجل منفصل، ودورات الأيام، وتنبيهاتك، ومرآة لدفتر صفقاتك.
// الشموع الخام لا تُخزَّن: Binance تعيدها عند الطلب، وأي طبقة مشتقة منها يمكن إعادة بنائها (المواصفات الفنية §2 و§6).
// localStorage يبقى حالة العمل السريعة (بسقوف)، وهذا السجل طويل بلا سقف، عدا الفحوص والتحليلات والتنبيهات (سياسة احتفاظ تجريبية).
// السجلات المنظومية تُضاف ولا تُعدَّل: إعادة إضافة سجل موجود تُهمَل. الدورة اليومية ودفتر صفقاتك يُكتبان فوق نفسيهما لأنهما يتغيران.
// لا يُسجَّل شيء في المتصفح والصفحة مغلقة. التسجيل المستمر يتولاه الخادم الاختياري (مجلد server، Docker + PostgreSQL):
// يشغّل هذا الملف نفسه بخلفية PostgreSQL تنفّذ واجهة الخلفية نفسها (open, batch, all, keys, byIndex, count, edge, before)، فتتطابق السجلات.
const DB = (() => {
  const NAME = 'spot-history', DBV = 2;   // 2: مخزنان جديدان (جودة البيانات، وسجل حالة السوق). الترقية تضيفهما ولا تمس ما سبق.
  const KEEP = { scans: 365, analyses: 365, alerts: 365, quality: 365 };   // أيام الاحتفاظ (تجريبية). ما عداها بلا حد.
  const STORES = {
    meta: { key: 'k' },
    paramsets: { key: 'id' },
    decisions: { key: 'id', idx: ['s', 'at'] },
    scans: { key: 'id', idx: ['s', 'at'] },
    analyses: { key: 'id', idx: ['s', 'at'] },
    signals: { key: 'id', idx: ['s', 'at'] },
    outcomes: { key: 'sig', idx: ['s', 'at'] },
    cycles: { key: 'd' },
    trades: { key: 'id', idx: ['s'] },
    alerts: { key: 'id', idx: ['s', 'at'] },
    quality: { key: 'id', idx: ['s', 'at'] },
    market: { key: 'id', idx: ['at'] },
  };
  const HIST = ['paramsets', 'decisions', 'scans', 'analyses', 'signals', 'outcomes', 'cycles', 'alerts', 'quality', 'market'];   // ما يُصدَّر؛ الصفقات مرآة لدفترك وتُعاد من الحالة
  const SYM = /^[A-Z0-9]{1,20}$/, DAY = /^\d{4}-\d{2}-\d{2}$/;
  const clone = o => JSON.parse(JSON.stringify(o));
  const byKey = (a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0;

  // ---------- خلفية IndexedDB ----------
  function idbBackend() {
    let db = null;
    const wrap = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
    const fin = t => new Promise((ok, no) => { t.oncomplete = () => ok(); t.onerror = () => no(t.error); t.onabort = () => no(t.error || new Error('أُلغيت العملية')); });
    const open = () => new Promise((ok, no) => {
      const r = indexedDB.open(NAME, DBV);
      r.onupgradeneeded = () => {
        const d = r.result;
        for (const [n, def] of Object.entries(STORES)) { if (d.objectStoreNames.contains(n)) continue; const s = d.createObjectStore(n, { keyPath: def.key }); for (const i of def.idx || []) s.createIndex(i, i); }
      };
      r.onsuccess = () => { db = r.result; db.onversionchange = () => { db.close(); db = null; }; ok(); };   // نافذة أخرى تمسح القاعدة أو تحدّثها: لا نعطلها
      r.onerror = () => no(r.error || new Error('تعذر فتح قاعدة البيانات'));
      r.onblocked = () => no(new Error('القاعدة مفتوحة في نافذة أخرى بإصدار أقدم'));
    });
    const T = (names, mode = 'readonly') => db.transaction(names, mode);
    const ensure = async () => { if (!db) await open(); };
    return {
      open,
      // دفعة واحدة في معاملة واحدة: إما تُكتب كلها أو لا شيء. add يُهمل المكرر (سجل منظومي لا يُعدَّل).
      async batch(ops) {
        await ensure();
        const t = T([...new Set(ops.map(o => o.st))], 'readwrite'), p = fin(t);
        try {
          for (const o of ops) {
            const s = t.objectStore(o.st);
            if (o.op === 'clear') s.clear();
            else if (o.op === 'del') s.delete(o.key);
            else if (o.op === 'put') s.put(o.rec);
            else { const r = s.add(o.rec); r.onerror = e => { if (r.error && r.error.name === 'ConstraintError') { e.preventDefault(); e.stopPropagation(); } }; }
          }
        } catch (e) { p.catch(() => {}); try { t.abort(); } catch {} throw e; }
        return p;
      },
      async all(st) { await ensure(); return wrap(T([st]).objectStore(st).getAll()); },
      async keys(st) { await ensure(); return wrap(T([st]).objectStore(st).getAllKeys()); },
      async byIndex(st, ix, v) { await ensure(); return wrap(T([st]).objectStore(st).index(ix).getAll(IDBKeyRange.only(v))); },
      async count(st) { await ensure(); return wrap(T([st]).objectStore(st).count()); },
      async edge(st, ix, dir) {
        await ensure();
        return new Promise((ok, no) => { const r = T([st]).objectStore(st).index(ix).openCursor(null, dir); r.onsuccess = () => ok(r.result ? r.result.value : null); r.onerror = () => no(r.error); });
      },
      async before(st, ix, ts) {
        await ensure();
        return new Promise((ok, no) => {
          const t = T([st], 'readwrite'); let n = 0;
          const r = t.objectStore(st).index(ix).openCursor(IDBKeyRange.upperBound(ts, true));
          r.onsuccess = () => { const c = r.result; if (c) { c.delete(); n++; c.continue(); } };
          t.oncomplete = () => ok(n); t.onerror = () => no(t.error); t.onabort = () => no(t.error || new Error('أُلغيت العملية'));
        });
      },
      close() { try { db?.close(); } catch {} db = null; },
    };
  }

  // ---------- خلفية في الذاكرة: للاختبار، ولمتصفح لا يدعم IndexedDB (لا تبقى بعد إغلاق الصفحة) ----------
  function memBackend() {
    const m = Object.fromEntries(Object.keys(STORES).map(n => [n, new Map()]));
    const rows = n => [...m[n].entries()].sort(byKey).map(([, r]) => clone(r));
    return {
      async open() {},
      async batch(ops) {
        for (const o of ops) {
          if (!m[o.st]) throw new Error('مخزن غير معروف: ' + o.st);
          if (o.op !== 'clear' && (o.op === 'del' ? o.key : o.rec?.[STORES[o.st].key]) === undefined) throw new Error('مفتاح مفقود');
        }
        for (const o of ops) {
          if (o.op === 'clear') m[o.st].clear();
          else if (o.op === 'del') m[o.st].delete(o.key);
          else { const k = o.rec[STORES[o.st].key]; if (o.op === 'add' && m[o.st].has(k)) continue; m[o.st].set(k, clone(o.rec)); }
        }
      },
      async all(st) { return rows(st); },
      async keys(st) { return [...m[st].keys()].sort(); },
      async byIndex(st, ix, v) { return rows(st).filter(r => r[ix] === v); },
      async count(st) { return m[st].size; },
      async edge(st, ix, dir) { const a = rows(st).filter(r => r[ix] != null).sort((x, y) => x[ix] - y[ix]); return (dir === 'prev' ? a.at(-1) : a[0]) ?? null; },
      async before(st, ix, ts) { let n = 0; for (const [k, r] of [...m[st].entries()]) if (r[ix] < ts) { m[st].delete(k); n++; } return n; },
      close() {},
    };
  }

  // ---------- الحالة والطابور ----------
  let backend = null, ready = false, booting = null, locked = false, queue = [], flushing = null, timer = 0, fails = 0, retryAt = 0;
  let created = 0, hintv = '', cycSig = '', dropped = 0;
  const st = { mode: 'none', why: '', err: '' };
  const known = { scans: new Set(), analyses: new Set(), signals: new Set(), outcomes: new Set(), cycles: new Set(), alerts: new Set(), quality: new Set(), market: new Set() };
  const dec = new Map(), decAt = new Map(), psKnown = new Map(), tradeSig = new Map();

  function schedule(ms) {
    if (!ready || locked || timer) return;
    timer = setTimeout(() => { timer = 0; flush(); }, Math.max(ms, retryAt - Date.now()));
    timer?.unref?.();
  }

  // كل عملية تُنسخ عند الإدراج فلا تتأثر بما يتغير في الحالة بعدها. مفتاح غير صالح يعطّل الدفعة كلها، فيُسقَط هنا.
  function enqueue(op) {
    const def = STORES[op.st];
    if (!def) return;
    if (op.op === 'del') { if (typeof op.key !== 'string' || !op.key) return; }
    else if (op.op !== 'clear') {
      const k = op.rec?.[def.key];
      if (!(typeof k === 'string' && k) && !Number.isFinite(k)) { dropped++; return; }
      op = { ...op, rec: clone(op.rec) };
    }
    queue.push(op);
    if (queue.length > 50000) queue.splice(0, queue.length - 50000);   // لا ننمو بلا حد إن تعذرت الكتابة طويلًا
    schedule(400);
  }

  function flush() {
    if (flushing) return flushing;
    if (!ready || !queue.length) return Promise.resolve();
    const ops = queue.splice(0);
    flushing = (async () => {
      try { await backend.batch(ops); st.err = ''; fails = 0; retryAt = 0; return; }
      catch (e) { st.err = String(e?.message || e); }
      // سجل فاسد واحد لا يجوز أن يوقف الكتابة للأبد: نجرّب كل عملية وحدها ونُسقط الفاسدة. إن فشلت كلها فالعطل عام (مساحة أو قاعدة مغلقة) فنعيدها ونكرر لاحقًا.
      if (ops.length > 1) {
        const bad = [];
        for (const o of ops) { try { await backend.batch([o]); } catch { bad.push(o); } }
        if (bad.length < ops.length) { dropped += bad.length; st.err = ''; fails = 0; retryAt = 0; return; }
      }
      queue = ops.concat(queue);
      const wait = Math.min(300e3, 5e3 * 2 ** Math.min(++fails, 6));
      retryAt = Date.now() + wait; schedule(wait);
    })().finally(() => { flushing = null; if (queue.length && !st.err) schedule(400); });
    return flushing;
  }
  async function flushNow() { for (let i = 0; i < 6 && (queue.length || flushing); i++) { await flush(); if (st.err) break; } }

  // ---------- نسخة المعلمات: بصمة ثابتة لكل المعلمات وإصدارات القواعد والمصدر ----------
  // السجل يحمل رقم النسخة التي أنتجته؛ تغيير أي معلمة أو إصدار ينتج نسخة جديدة، والقديمة تبقى كما كانت (المواصفات §6).
  function cyrb53(str, seed = 0) {
    let h1 = 0xdeadbeef ^ seed, h2 = 0x41c6ce57 ^ seed;
    for (let i = 0; i < str.length; i++) { const ch = str.charCodeAt(i); h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677); }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return 4294967296 * (2097151 & h2) + (h1 >>> 0);
  }
  const body = P => ({ P: Object.fromEntries(Object.keys(P || {}).sort().filter(k => Number.isFinite(P[k])).map(k => [k, P[k]])), scan: BN.VERSION, deep: DEEP.VERSION, prov: 'binance-spot' });
  function ps(P) {
    const b = body(P), c = JSON.stringify(b);
    let id = 'ps-' + cyrb53(c).toString(36), n = 1;
    while (psKnown.has(id) && psKnown.get(id) !== c) id = 'ps-' + cyrb53(c, n++).toString(36);   // تصادم نادر جدًا
    if (!psKnown.has(id)) { psKnown.set(id, c); enqueue({ st: 'paramsets', op: 'add', rec: { id, at: Date.now(), ...b } }); }
    return id;
  }

  // ---------- بناء السجلات من حالة الموقع ----------
  const pick = (o, ks) => { const r = {}; for (const k of ks) if (o[k] !== undefined) r[k] = o[k]; return r; };
  const ISSUE = ['id', 's', 'at', 'ref', 'px', 'sl', 'inv', 'tp', 'rr', 'rrMix', 'dur', 'total', 'sc', 'scen', 'why', 'ver', 'rp', 'mk', 'tpw'];
  const issue = g => ({ ...pick(g, ISSUE), ps: g.ps ?? null });
  const outcome = (g, now) => ({ sig: g.id, s: g.s, at: g.end.at, k: g.end.k, px: g.end.px ?? null, r1: g.r1 ?? null, mfe: g.mfe ?? 0, mae: g.mae ?? 0, hi: g.hi ?? 0,
    tpAt: g.tpAt || {}, amb: !!g.amb, gap: !!g.gap, late: !!g.late, tchk: g.tchk ?? null, rec: now, ps: g.end.ps ?? null, ...('mk' in g.end ? { mk: g.end.mk ?? null } : {}), ...(g.end.nx ? { nx: g.end.nx } : {}), ...(g.end.seen !== undefined ? { seen: g.end.seen } : {}) });
  const cycle = (w, pid) => ({ d: w.day, at: w.at ?? 0, fill: w.fill ?? 0, members: w.members.map(m => ({ s: m.s, t: m.t, r: m.r, st: m.st, it: m.it })),
    drop: (w.drop || []).map(d => ({ s: d.s, r: d.r })), auto: (w.auto || []).map(a => ({ at: a.at, n: a.n, good: a.good, before: a.before })), ps: pid });

  // يضيف الجديد فقط: القوائم مرتبة زمنيًا، فنمشي من الأحدث ونقف عند أول سجل معروف. full يفحص الكل (عند البدء وبعد الاستيراد).
  function feed(list, store, key, mk, seen, full, newestFirst) {
    const n = list?.length || 0;
    for (let k = 0; k < n; k++) {
      const e = list[newestFirst ? k : n - 1 - k], id = e && key(e);
      if (!id) continue;
      if (seen.has(id)) { if (full) continue; break; }
      const r = mk(e);
      if (!r) continue;   // أقدم من مدة الاحتفاظ
      seen.add(id); enqueue({ st: store, op: 'add', rec: r });
    }
  }

  // يُستدعى بعد كل حفظ: يقارن حالة الموقع بما في السجل ويكتب الفرق فقط. أي مسار في الكود يغيّر الحالة يُلتقط هنا دون ربط خاص.
  function sync(S, opt = {}) {
    if (!ready || locked) return;
    const now = Date.now(), full = !!opt.full, base = !!opt.baseline, cut = now - KEEP.scans * 864e5, pid = ps(S.P);
    // قراراتك: كل تغيير في قوائمك. «مصدر خارجي» الافتراضي ليس قرارًا فلا يُسجَّل.
    for (const s of Object.keys(S.mine || {})) {
      const to = S.mine[s], was = dec.has(s) ? dec.get(s) : null;
      if ((was ?? 'external') === to) continue;
      const at = base ? created : Math.max(now, (decAt.get(s) || 0) + 1), from = was ?? (typeof HALAL !== 'undefined' && HALAL[s] ? 'external' : null);   // المفتاح s@at فريد حتى لو تكرر القرار في اللحظة نفسها
      enqueue({ st: 'decisions', op: 'add', rec: { id: s + '@' + at, s, at, from: base ? null : from, to, how: base ? 'baseline' : hintv || 'user' } });
      dec.set(s, to); decAt.set(s, at);
    }
    hintv = '';
    const ok = (e, sym = true) => e && (!sym || SYM.test(e.s)) && Number.isFinite(e.at);
    feed(S.log, 'scans', e => ok(e) && e.s + '@' + e.at, e => e.at < cut ? null : ({ id: e.s + '@' + e.at, s: e.s, at: e.at, data: e.data ?? null, reason: e.reason ?? null,
      from: e.from ?? null, to: e.to, why: e.why ?? '', f: e.f ?? null, ps: e.ps ?? null }), known.scans, full, false);
    feed(S.dlog, 'analyses', e => ok(e) && e.s + '@' + e.at, e => e.at < cut ? null : ({ id: e.s + '@' + e.at, s: e.s, at: e.at, from: e.from ?? null, to: e.to,
      gate: e.gate ?? 0, why: e.why ?? '', tot: e.tot ?? null, ps: e.ps ?? null, v: e.v ?? null, r: e.r ?? null, sm: e.sm ?? null }), known.analyses, full, false);
    // جودة البيانات (المواصفات d5 §9) وسجل حالة السوق (d2 §22): سجلان زمنيان يُضافان ولا يُعدَّلان.
    const TFK = ['15m', '1h', '4h'];
    feed(S.qlog, 'quality', e => ok(e) && TFK.includes(e.tf) && e.s + '|' + e.tf + '@' + e.at, e => e.at < cut ? null : ({ id: e.s + '|' + e.tf + '@' + e.at, s: e.s, tf: e.tf, at: e.at, from: e.from ?? null, to: e.to,
      mkt: e.mkt ?? null, rcv: e.rcv ?? null, codes: Array.isArray(e.codes) ? e.codes : [], miss: e.miss ?? 0, rt: e.rt ?? 0, dec: e.dec ?? null, why: e.why ?? '', prov: e.prov ?? 'binance', ps: e.ps ?? null }), known.quality, full, false);
    feed(S.mlog, 'market', e => ok(e, false) && 'm@' + e.at, e => ({ id: 'm@' + e.at, at: e.at, from: e.from ?? null, to: e.to, n: e.n ?? 0, up4: e.up4 ?? null, dn4: e.dn4 ?? null, up1: e.up1 ?? null, dn1: e.dn1 ?? null, su: e.su ?? null, cr: e.cr ?? null }), known.market, full, false);
    feed(S.alog, 'alerts', e => ok(e, false) && typeof e.id === 'string' && e.id, e => e.at < cut ? null : ({ id: e.id, k: e.k, s: e.s || '', at: e.at, text: e.text, go: e.go || '' }), known.alerts, full, true);
    // الإشارة تُسجَّل كما صدرت مرة واحدة، ونتيجتها في سجل منفصل حين تنتهي. لا يُعاد كتابة أيٍّ منهما.
    for (const g of S.sigs || []) {
      if (!g || typeof g.id !== 'string' || !g.id) continue;
      if (!known.signals.has(g.id)) { known.signals.add(g.id); enqueue({ st: 'signals', op: 'add', rec: issue(g) }); }
      if (g.st === 'ended' && g.end && !known.outcomes.has(g.id)) { known.outcomes.add(g.id); enqueue({ st: 'outcomes', op: 'add', rec: outcome(g, now) }); }
    }
    // الدورة اليومية: سجل اليوم يُكتب فوق نفسه ما دام يتغير (إعادة بناء أو دفعة إضافية)، وأيام سابقة لا نملك منها إلا أعدادها تُحفظ كما هي.
    const w = S.win;
    if (w && DAY.test(w.day) && Array.isArray(w.members)) {
      const sg = [w.day, w.at, w.members.length, w.drop?.length || 0, w.auto?.length || 0].join('|');
      if (sg !== cycSig) { cycSig = sg; known.cycles.add(w.day); enqueue({ st: 'cycles', op: 'put', rec: cycle(w, pid) }); }
    }
    const pw = S.pw;
    if (pw && DAY.test(pw.day) && Array.isArray(pw.members) && pw.day !== w?.day && !known.cycles.has(pw.day)) { known.cycles.add(pw.day); enqueue({ st: 'cycles', op: 'add', rec: cycle(pw, null) }); }
    if (full) for (const h of S.hist || []) {
      if (!h || !DAY.test(h.d) || known.cycles.has(h.d) || h.d === w?.day) continue;
      known.cycles.add(h.d); enqueue({ st: 'cycles', op: 'add', rec: { d: h.d, at: 0, fill: 0, members: null, drop: null, n: h.n ?? 0, f: h.f ?? 0, p: h.p ?? 0, x: h.x ?? 0, c: h.c ?? 0, ps: null } });
    }
    // صفقاتك: مرآة لدفترك (تحرير وإغلاق وحذف). هذا دفترك أنت، فما تحذفه يُحذف هنا أيضًا.
    const cur = new Map();
    for (const t of S.trades || []) if (t && typeof t.id === 'string' && t.id) cur.set(t.id, JSON.stringify(t));
    for (const [id, js] of cur) if (tradeSig.get(id) !== js) { tradeSig.set(id, js); enqueue({ st: 'trades', op: 'put', rec: JSON.parse(js) }); }
    for (const id of [...tradeSig.keys()]) if (!cur.has(id)) { tradeSig.delete(id); enqueue({ st: 'trades', op: 'del', key: id }); }
  }

  // ---------- البدء ----------
  async function loadKnown() {
    for (const n of Object.keys(known)) known[n] = new Set(await backend.keys(n));
    dec.clear(); decAt.clear(); psKnown.clear(); tradeSig.clear();
    for (const r of (await backend.all('decisions')).sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1))) { dec.set(r.s, r.to); decAt.set(r.s, r.at); }
    // مفاتيح P تُرتَّب قبل المقارنة: بعض الخلفيات (PostgreSQL jsonb) تُعيد المفاتيح بترتيب غير الذي كُتبت به، ولا يجوز أن يُحسب ذلك تصادمًا فتُنشأ نسخة معلمات جديدة كاذبة.
    for (const r of await backend.all('paramsets')) psKnown.set(r.id, JSON.stringify({ P: Object.fromEntries(Object.keys(r.P || {}).sort().map(k => [k, r.P[k]])), scan: r.scan, deep: r.deep, prov: r.prov }));
    for (const r of await backend.all('trades')) tradeSig.set(r.id, '');   // موجودة في القاعدة ومحتواها غير معروف: تُكتب من جديد أو تُحذف إن غابت من دفترك
    cycSig = '';
  }
  async function boot(b, mode) {
    backend = b; await backend.open(); st.mode = mode;
    const meta = Object.fromEntries((await backend.all('meta')).map(r => [r.k, r.v]));
    await loadKnown();
    return meta;
  }

  // قاعدة جديدة: كل ما في الحالة المحفوظة يصبح أول سجل (قراراتك بتاريخ أول تسجيل لأن تاريخها الأصلي غير معروف). قاعدة موجودة: نكتب ما فات كتابته قبل إغلاق الصفحة.
  function init(S, opt = {}) {
    if (ready) return Promise.resolve();
    if (booting) return booting;
    booting = (async () => {
      let meta;
      try {
        if (opt.backend) meta = await boot(opt.backend, 'injected');
        else if (typeof indexedDB === 'undefined') throw new Error('هذا المتصفح لا يدعم IndexedDB');
        else meta = await boot(idbBackend(), 'idb');
      } catch (e) {
        st.why = String(e?.message || e);
        meta = await boot(memBackend(), 'memory');
      }
      const fresh = !meta.created;
      created = meta.created || Date.now();
      ready = true;
      if (fresh) for (const [k, v] of [['created', created], ['schema', DBV]]) enqueue({ st: 'meta', op: 'put', rec: { k, v } });
      else if ((meta.schema ?? 1) < DBV) enqueue({ st: 'meta', op: 'put', rec: { k: 'schema', v: DBV } });   // قاعدة أقدم رُقّيت: تُسجَّل نسختها الجديدة
      sync(S, { full: true, baseline: fresh });
      // «رُحّل» لا يُكتب إلا إن كان في الحالة القديمة شيء فعلًا (متصفح جديد فارغ لا يُرحَّل منه شيء).
      if (fresh && queue.some(o => o.st !== 'meta' && o.st !== 'paramsets')) enqueue({ st: 'meta', op: 'put', rec: { k: 'migrated', v: { at: created, from: 'localStorage v' + (S.v ?? 0) } } });
      await flushNow();
      prune().catch(() => {});
    })();
    return booting;
  }

  // سياسة الاحتفاظ التجريبية: الفحوص والتحليلات والتنبيهات أقدم من المدة. غيرها لا يُحذف أبدًا.
  async function prune(now = Date.now()) {
    const out = {};
    for (const [n, d] of Object.entries(KEEP)) out[n] = await backend.before(n, 'at', now - d * 864e5);
    return out;
  }

  // ---------- القراءة والتصدير والاستيراد ----------
  async function dump() { await flushNow(); const o = {}; for (const n of HIST) o[n] = await backend.all(n); return o; }

  // استبدال السجل كله بنسخة مستوردة (مفحوصة مسبقًا) في معاملة واحدة، فإن فشلت بقي القديم كما هو. تبقى الكتابة معلّقة حتى resume.
  async function restore(h) {
    locked = true;
    await flushNow();
    queue = [];
    const ops = HIST.map(n => ({ st: n, op: 'clear' }));
    for (const n of HIST) for (const r of h?.[n] || []) ops.push({ st: n, op: 'put', rec: r });
    await backend.batch(ops);
    await loadKnown();
  }
  function resume(S) { locked = false; if (S && ready) sync(S, { full: true }); }
  // بعد أن يُكتب في القاعدة سجل من خارج هذا الكائن (استيراد سجل على الخادم) نعيد قراءة ما هو معروف حتى لا يُكرَّر ولا يُحكم على قرار قديم.
  async function reload() { await flushNow(); await loadKnown(); }

  async function wipe() {
    locked = true; queue = []; ready = false;
    try { backend?.close(); } catch {}
    if (st.mode === 'idb' && typeof indexedDB !== 'undefined') await new Promise(ok => { const r = indexedDB.deleteDatabase(NAME); r.onsuccess = r.onerror = r.onblocked = () => ok(); setTimeout(ok, 3000); });
  }

  async function coin(s) {
    await flushNow();
    const by = (a, b) => a.at - b.at, g = n => backend.byIndex(n, 's', s).then(a => a.sort(by));
    const [decisions, scans, analyses, signals, outcomes, trades, quality] = await Promise.all(['decisions', 'scans', 'analyses', 'signals', 'outcomes', 'trades', 'quality'].map(g));
    return { decisions, scans, analyses, signals, outcomes, trades, quality };
  }

  async function info() {
    const counts = {}, edge = {};
    for (const n of Object.keys(STORES)) if (n !== 'meta') counts[n] = await backend.count(n);
    for (const n of ['scans', 'analyses']) edge[n] = [(await backend.edge(n, 'at', 'next'))?.at ?? null, (await backend.edge(n, 'at', 'prev'))?.at ?? null];
    let usage = null, quota = null, persisted = null;
    try { const e = await navigator.storage.estimate(); usage = e.usage ?? null; quota = e.quota ?? null; } catch {}
    try { persisted = await navigator.storage.persisted(); } catch {}
    const sets = (await backend.all('paramsets')).sort((a, b) => a.at - b.at);
    return { mode: st.mode, why: st.why, err: st.err, pending: queue.length, dropped, counts, edge, usage, quota, persisted, created, sets };
  }
  const persist = async () => { try { return await navigator.storage.persist(); } catch { return false; } };
  const problem = () => st.err ? 'تعذر حفظ السجل الدائم' : st.mode === 'memory' ? 'السجل الدائم غير متاح في هذا المتصفح' : '';

  return { init, sync, ps, hint: h => { hintv = h; }, flush: flushNow, dump, restore, resume, reload, wipe, prune, coin, info, persist, problem,
    STORES, HIST, KEEP, mem: memBackend, ready: () => ready, pending: () => queue.length, state: () => ({ ...st, dropped, created }) };
})();
