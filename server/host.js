'use strict';
// مضيف المحرك: يشغّل ملفات الموقع نفسها (بترتيب index.html، بلا أي نسخة ثانية من المنطق) في بيئة vm معزولة بلا متصفح،
// فيجري على الخادم التحديث نفسه الذي يجري في الصفحة المفتوحة: جلب الشموع، Fast Scan، التحليل العميق، حالة السوق، الإشارات، التنبيهات،
// ثم يكتب db.js السجلات في PostgreSQL عبر خلفية تنفّذ واجهته. ما يختص بالشاشة (document وغيره) يُحاكى بكائنات فارغة لا تفعل شيئًا.
// لا مفاتيح تداول ولا أوامر: المصدر الوحيد بيانات Binance العامة للقراءة فقط (binance.js كما هو).
const fs = require('fs'), path = require('path'), vm = require('vm');
const { OPS } = require('./store');

const BROWSER_ONLY = new Set(['remote.js', 'cache.js']);          // يعمل في الصفحة فقط
const NAME = /^[A-Za-z0-9_-]+\.js$/;
const KEY = 'spot-proto-v1';                          // مفتاح حالة الموقع في localStorage (main.js)
const SYM = /^[A-Z0-9]{1,20}$/;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const J = x => JSON.parse(JSON.stringify(x ?? null));  // ينقل القيم من عالم vm إلى عالم المضيف

// قائمة ملفات الموقع من index.html نفسه (مصدر واحد للترتيب). all: مع ملفات المتصفح فقط (للتقديم الساكن).
function scripts(siteDir, all = false) {
  const html = fs.readFileSync(path.join(siteDir, 'index.html'), 'utf8');
  const out = [];
  for (const m of html.matchAll(/<script\s+src="([^"]+)"\s*>\s*<\/script>/g)) if (NAME.test(m[1]) && (all || !BROWSER_ONLY.has(m[1]))) out.push(m[1]);
  return out;
}

// تعريف المخازن (المفاتيح والفهارس) من db.js نفسه، فلا يُكرَّر في الخادم. يُقرأ في بيئة فارغة قبل إنشاء طبقة التخزين.
function storesOf(siteDir) {
  const c = vm.createContext({ console, setTimeout, clearTimeout });
  vm.runInContext(fs.readFileSync(path.join(siteDir, 'db.js'), 'utf8'), c, { filename: 'db.js' });
  return JSON.parse(vm.runInContext('JSON.stringify(DB.STORES)', c));
}

// عناصر شاشة فارغة: تقبل ما يكتبه main.js ولا تُظهر شيئًا. querySelector يعيد null فلا تعمل خطافات الرسم.
function dom() {
  const el = () => ({ innerHTML: '', textContent: '', value: '', hidden: false, dataset: {}, style: {}, addEventListener() {}, removeEventListener() {}, querySelector: () => null,
    querySelectorAll: () => [], contains: () => false, matches: () => false, closest: () => null, setAttribute() {}, append() {}, focus() {}, setSelectionRange() {} });
  const els = {};
  return {
    document: { hidden: false, title: '', activeElement: null, getElementById: id => (els[id] ??= el()), querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, createElement: el, body: el() },
    window: { addEventListener() {}, removeEventListener() {}, scrollTo() {}, innerWidth: 1280 },
    // #calib ليست من صفحات التحديث الحي، فلا يرسم main.js شيئًا في كل تحديث.
    location: { hash: '#calib', href: 'http://spot-server/', protocol: 'http:', reload() {} },
    navigator: { onLine: true, userAgent: 'spot-server' },
  };
}

// خلفية داخل vm تستدعي الطبقة في المضيف: تُمرَّر القيم نصوص JSON في الاتجاهين فلا تتسرب كائنات بين عالمين (Array/Object مختلفة).
const ADAPTER = `(call => {
  const R = (op, ...a) => call(op, JSON.stringify(a)).then(JSON.parse);
  return { open: () => R('open'), batch: ops => R('batch', ops), all: st => R('all', st), keys: st => R('keys', st), byIndex: (st, ix, v) => R('byIndex', st, ix, v),
    count: st => R('count', st), edge: (st, ix, d) => R('edge', st, ix, d), before: (st, ix, ts) => R('before', st, ix, ts), close() {} };
})`;

// تطبيق الإعداد (قوائمك ومعلماتك ومفضلتك وصفقاتك) يمر عبر BK.parse نفسه الذي يفحص الاستيراد في الموقع: كل حقل يُفحص ويُسقَط ما لا يصح.
const APPLY = `((S, h, txt, first) => {
  const r = BK.parse(txt);
  if (r.err) return JSON.stringify({ err: r.err });
  const st = r.state, had = Object.values(S.mine).some(v => v !== 'external'), pchg = JSON.stringify(st.P) !== JSON.stringify(S.P);
  const before = JSON.stringify([S.mine, S.P, S.fav, S.trades, S.al, S.xr]);
  if (first || !had) { try { DB.hint('import'); } catch {} }
  S.mine = st.mine; S.P = st.P; S.fav = st.fav; S.trades = st.trades; S.al = st.al; S.xr = st.xr;
  for (const k in HALAL) S.mine[k] ??= 'external';
  if (pchg) { h.approved().forEach(s => LIVE.series[s] && h.evaluate(s, 'manual')); h.EV.length = 0; }
  h.save();
  return JSON.stringify({ ok: 1, approved: h.approved().length, changed: before !== JSON.stringify([S.mine, S.P, S.fav, S.trades, S.al, S.xr]) });
})`;

const PROBE = `(S => JSON.stringify({
  binance: { status: LIVE.status, updated: LIVE.updated || 0, px: LIVE.px || 0, err: LIVE.err || '' },
  approved: Object.keys(S.mine).filter(k => S.mine[k] === 'approved').length,
  fast: (() => { const c = {}; for (const k in S.last) if (S.mine[k] === 'approved') c[S.last[k]] = (c[S.last[k]] || 0) + 1; return c; })(),
  signals: { active: S.sigs.filter(g => g.st === 'active').length, total: S.sigs.length },
  market: S.ms ? { st: S.ms.st, since: S.ms.since } : null,
  db: DB.state(), pending: DB.pending(), params: LIVE.ps || null,
}))`;

async function createEngine({ siteDir, store, fetch: fx = globalThis.fetch, log = () => {}, retainDays = 0, timers = true, onFatal = e => { throw e; } }) {
  const ls = new Map(), saved = await store.kvGet('state');
  if (saved) ls.set(KEY, saved);
  let flushTimer = null, dirty = false, handles = null, stopped = false;
  const handleSet = new Set();

  async function flushState() {
    if (!dirty) return;
    dirty = false;
    try { await store.kvPut('state', ls.get(KEY)); } catch (e) { dirty = true; throw e; }
  }
  // لقطة الحالة تُحفظ بعد ثوانٍ من آخر تغيير (تتجمع التغييرات المتتالية)، وعند الإيقاف فورًا.
  function queueState() {
    dirty = true;
    if (flushTimer) return;
    flushTimer = setTimeout(() => { flushTimer = null; flushState().catch(e => log('تعذر حفظ لقطة الحالة:', e.message)); }, 3000);
    flushTimer.unref?.();
  }

  const localStorage = {
    getItem: k => (ls.has(k) ? ls.get(k) : null),
    setItem: (k, v) => { ls.set(k, String(v)); if (k === KEY) queueState(); },
    removeItem: k => { ls.delete(k); },
  };
  const D = dom();
  const sandbox = {
    console, setTimeout, clearTimeout, clearInterval, fetch: fx, AbortController, URL, URLSearchParams, localStorage, ...D,
    setInterval: (f, ms) => { if (!timers) return 0; const t = setInterval(f, ms); handleSet.add(t); return t; },
    HOST: { attach: h => { handles = h; }, dbReady: null },
  };
  vm.createContext(sandbox);
  const ctx = sandbox;
  const run = (code, filename = 'host') => vm.runInContext(code, ctx, { filename });

  // الاستدعاء من الخلفية داخل vm إلى طبقة التخزين: أسماء العمليات من قائمة مغلقة.
  const call = (op, json) => Promise.resolve().then(async () => {
    if (!OPS.has(op)) throw new Error('عملية غير معروفة');
    return JSON.stringify((await store.backend[op](...JSON.parse(json))) ?? null);
  });

  const files = scripts(siteDir);
  for (const f of files) {
    if (f === 'main.js') {
      // قبل main.js: نحقن خلفية التخزين في DB.init (main.js يستدعيه بلا خيارات)، ونحدد الاحتفاظ (الافتراضي بلا حد: الخادم للتاريخ الطويل).
      run(`((mk, call, days) => {
        const be = mk(call), init = DB.init;
        DB.init = (S, o = {}) => (HOST.dbReady = init(S, { backend: be, ...o }));
        for (const k of Object.keys(DB.KEEP)) DB.KEEP[k] = days > 0 ? days : 36500;
      })`, 'host-db')(run(ADAPTER, 'host-adapter'), call, retainDays);
    }
    run(fs.readFileSync(path.join(siteDir, f), 'utf8'), f);
  }
  if (!handles) throw new Error('main.js لم يسلّم مقابضه (HOST.attach)');
  const apply = run(APPLY, 'host-apply'), probe = run(PROBE, 'host-probe');
  const evalIn = code => run(code, 'host-eval');

  // الخادم لا يقبل التسجيل في الذاكرة بصمت: إن سقطت الخلفية إلى الذاكرة (تعذر فتح القاعدة) نُبلغ ليتوقف ويعيد المحاولة.
  const ready = Promise.resolve().then(() => ctx.HOST.dbReady).then(() => {
    const m = evalIn('DB.state()').mode;
    if (store.kind === 'postgres' && m === 'memory') onFatal(new Error('تعذر فتح قاعدة PostgreSQL: ' + (evalIn('DB.state()').why || '')));
  }, e => onFatal(e));

  const engine = {
    ctx, ready, store, stores: storesOf(siteDir),
    eval: evalIn,   // للاختبارات وفحص الحالة فقط
    S: () => handles.S,

    // يتم انتظار أي تحديث جارٍ ثم يُشغَّل تحديث كامل ويُنتظر حتى ينتهي (بما فيه ما استُدعي خلفه).
    async refreshNow() {
      const idle = async () => { for (let i = 0; i < 24000 && handles.busy(); i++) await sleep(5); };
      await ready; await idle(); await handles.refresh(); await idle();
    },

    // إعداد بلا قوائم (mine) لا يُقبل: لا يجوز أن يمحو طلب ناقص قوائمك.
    checkConfig(cfg) {
      if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg) || !cfg.mine || typeof cfg.mine !== 'object' || Array.isArray(cfg.mine)) { const e = new Error('الإعداد ناقص: القوائم (mine) مطلوبة'); e.code = 400; throw e; }
    },

    // قوائمك ومعلماتك من الموقع. first: أول ربط (يُوسَم قرار الاعتماد «استيراد» لا «بقرارك»).
    applyConfig(cfg, first = false) {
      engine.checkConfig(cfg);
      const body = cfg;
      const txt = JSON.stringify({ app: 'spot-proto', v: 2, at: Date.now(), state: { mine: body.mine, P: body.P, fav: body.fav, trades: body.trades, al: body.al, xr: body.xr } });
      const r = JSON.parse(apply(handles.S, handles, txt, !!first));
      if (r.err) { const e = new Error(r.err); e.code = 400; throw e; }
      if (r.changed) handles.refresh().catch(e => log('تحديث بعد الإعداد:', e?.message || e));
      return r;
    },

    // استيراد سجل (ناتج DB.dump في المتصفح): يُفحص كل سجل بـ BK.parse نفسه ثم يُضاف بلا استبدال (ON CONFLICT DO NOTHING)، ثم تُعاد قراءة المعروف.
    async importHistory(hist) {
      await ready;
      const doc = JSON.stringify({ app: 'spot-proto', v: 3, at: Date.now(), state: {}, history: hist && typeof hist === 'object' ? hist : {} });
      const r = run('(t => { const r = BK.parse(t); return JSON.stringify(r.err ? { err: r.err } : { history: r.history }); })', 'host-import')(doc);
      const res = JSON.parse(r);
      if (res.err) { const e = new Error(res.err); e.code = 400; throw e; }
      const counts = {};
      for (const [st, recs] of Object.entries(res.history || {})) {
        counts[st] = recs.length;
        for (let i = 0; i < recs.length; i += 2000) await store.backend.batch(recs.slice(i, i + 2000).map(rec => ({ op: 'add', st, rec })));
      }
      await evalIn('DB.reload()');
      return counts;
    },

    // بعد استيراد سجل المتصفح وقبل أول تقييم: آخر حالة معروفة لكل عملة معتمدة تُؤخذ من أحدث سجل لها (Fast Scan والتحليل العميق)،
    // فلا يكتب الخادم «أول فحص» مكررًا لعملة فُحصت في المتصفح؛ ينتقل من حالتها المعروفة إن تغيّرت وإلا فلا يسجّل شيئًا.
    // لا يمسّ حالة موجودة، ولا يقرأ إلا من القاعدة (سجلات فُحصت عند الاستيراد). يعيد عدد الحالات المزروعة.
    async seedState(mine) {
      await ready;
      const src = mine && typeof mine === 'object' && !Array.isArray(mine) ? mine : {};
      const syms = Object.keys(src).filter(s => SYM.test(s) && src[s] === 'approved').slice(0, 5000);
      const newest = async (st, s) => {
        let b = null;
        for (const r of await store.backend.byIndex(st, 's', s)) if (r && Number.isFinite(r.at) && typeof r.to === 'string' && /^[a-z]{1,16}$/.test(r.to) && (!b || r.at > b.at)) b = r;
        return b && b.to;
      };
      const m = {}, d = {};
      for (const s of syms) { const a = await newest('scans', s), g = await newest('analyses', s); if (a) m[s] = a; if (g) d[s] = g; }
      return run('((S, j) => { const { m, d } = JSON.parse(j); let n = 0; S.dlast ??= {}; for (const k in m) if (S.last[k] === undefined) { S.last[k] = m[k]; n++; } for (const k in d) if (S.dlast[k] === undefined) { S.dlast[k] = d[k]; n++; } return n; })', 'host-seed')(handles.S, JSON.stringify({ m, d }));
    },

    async info() {
      await ready;
      const i = J(await evalIn('DB.info()'));
      return { ...i, mode: store.kind, usage: await store.size().catch(() => null), quota: null, persisted: store.kind === 'postgres' ? true : null };
    },
    async coin(sym) {
      if (!SYM.test(sym)) { const e = new Error('رمز غير صالح'); e.code = 400; throw e; }
      await ready;
      return J(await run('(s => DB.coin(s))', 'host-coin')(sym));
    },
    async exportDoc() { await ready; return run('(async S => BK.doc(S, await DB.dump()))', 'host-export')(handles.S).then(String); },
    status() { return { ...JSON.parse(probe(handles.S)), startedAt, now: Date.now() }; },
    // آخر تنبيهات المحرك (الأحدث أولًا) لوحدة الإشعارات: حقول مختصرة فقط.
    alerts() { return JSON.parse(run('(S => JSON.stringify((S.alog || []).slice(0, 60).map(a => ({ id: a.id, k: a.k, s: a.s, at: a.at, text: a.text }))))', 'host-alerts')(handles.S)); },

    async stop() {
      if (stopped) return;
      stopped = true;
      for (const t of handleSet) clearInterval(t);
      handleSet.clear();
      try { await evalIn('DB.flush()'); } catch (e) { log('تعذر إفراغ السجل عند الإيقاف:', e.message); }
      if (flushTimer) { clearTimeout(flushTimer); flushTimer = null; }
      try { await flushState(); } catch (e) { log('تعذر حفظ لقطة الحالة عند الإيقاف:', e.message); }
    },
  };
  const startedAt = Date.now();
  return engine;
}

module.exports = { createEngine, scripts, storesOf, KEY, SYM };
