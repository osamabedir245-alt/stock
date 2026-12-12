'use strict';
// اختبار ربط المتصفح بالخادم (remote.js) تكامليًا: يُحمَّل كود الصفحة نفسه (بما فيه db.js الحقيقي) في بيئة معزولة ويتكلم عبر HTTP حقيقي
// مع خادم حقيقي في العملية نفسها (ذاكرة + Binance محاكى). يغطي: الاكتشاف، الربط واستيراد السجل، الدفع بعد التغيير، التعارض بين متصفحين،
// مصدر السجل (خادم/متصفح)، سقوط الخادم، سلامة العرض مع ردود عدائية، وأن رمز الربط لا يدخل النسخ الاحتياطية.
// تشغيل: node tests/test_remote.js <مجلد crypto-app>
const fs = require('fs'), path = require('path'), vm = require('vm'), http = require('http');
const dir = path.resolve(process.argv[2] || path.join(__dirname, '..'));
const { createMemStore } = require(path.join(dir, 'server/store'));
const { createEngine, storesOf } = require(path.join(dir, 'server/host'));
const { createApp } = require(path.join(dir, 'server/server'));
const { createFake } = require('./fake_binance');

let pass = 0, fail = 0;
const ok = (name, c, extra) => { if (c) { pass++; console.log('ok   ' + name); } else { fail++; console.log('FAIL ' + name, extra === undefined ? '' : (typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 500)); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const FILES = ['views.js', 'binance.js', 'live.js', 'deep.js', 'chart.js', 'cycle.js', 'pages.js', 'journal.js', 'alerts.js', 'replay.js', 'db.js', 'history.js', 'remote.js', 'backup.js'];
const T0 = Math.floor(Date.now() / 9e5) * 9e5 + 7 * 60e3;
const SYMS = ['BTC', 'ETH', 'SOL', 'ADA', 'XRP'];

// الاختبار لا يعتمد على حال الجهاز: ما على المنفذ الافتراضي 8766 (قد يكون خادمًا حقيقيًا يعمل الآن) يُعامَل كأنه غير موجود.
let netCalls = 0;
const hermetic = (url, ...a) => (netCalls++, /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\]):8766\//.test(String(url)) ? Promise.reject(new TypeError('fetch failed (محاكاة: لا خادم على 8766)')) : globalThis.fetch(url, ...a));

// صفحة معزولة: كود الموقع الحقيقي، وlocalStorage مشترك بين «إعادات التحميل» إن مُرّر store.
function page(origin, store = new Map()) {
  const u = new URL(origin);
  const ls = { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); }, removeItem: k => { store.delete(k); } };
  const ctx = { console, setTimeout, clearTimeout, fetch: hermetic, AbortController, URL, Intl, localStorage: ls, HALAL: { BTC: { name: 'Bitcoin' }, ETH: { name: 'Ethereum' }, SOL: { name: 'Solana' } }, halalNote: () => '', CU: {}, HALAL_APPROVED: [],
    document: { hidden: false, activeElement: null, querySelector: () => null, addEventListener() {} }, location: { protocol: u.protocol, origin: u.origin, hostname: u.hostname, hash: '#prefs' } };
  vm.createContext(ctx);
  for (const f of FILES) vm.runInContext(fs.readFileSync(path.join(dir, f), 'utf8'), ctx, { filename: f });
  const G = vm.runInContext('({ RM, DB, HV, BK, AL, PDEF, V, ACT, FORM, AFTER, BN })', ctx);
  return { ctx, G, store, run: c => vm.runInContext(c, ctx) };
}
const J = x => JSON.parse(JSON.stringify(x));

(async () => {
  const fake = createFake({ symbols: SYMS, hot: ['BTC'], now: () => T0 });
  const STORES = storesOf(dir), store = createMemStore({ STORES });
  const engine = await createEngine({ siteDir: dir, store, fetch: fake.fetch, timers: false }); await engine.ready;
  const app = await createApp({ engine, store, siteDir: dir });
  await new Promise(o => app.server.listen(0, '127.0.0.1', o));
  const port = app.server.address().port, ORIGIN = `http://127.0.0.1:${port}`;

  console.log('--- الاكتشاف قبل الربط');
  const pg = page(ORIGIN), { G } = pg, RM = G.RM;
  const S = { v: 2, mine: { BTC: 'approved', ETH: 'approved', XYZ: 'review' }, P: { ...G.PDEF }, log: [], last: {}, sigs: [], dlog: [], dlast: {}, alog: [], qlog: [], mlog: [], trades: [], fav: { BTC: true }, al: G.AL.defaults(), xr: { XYZ: 'سبب' }, exec: {}, adk: {}, hist: [] };
  await G.DB.init(S, { backend: G.DB.mem() });
  S.log.push({ s: 'BTC', at: Date.now() - 5000, data: null, reason: 'first', from: null, to: 'candidate', why: 'سجل المتصفح المحلي', f: null, ps: G.DB.ps(S.P) });
  G.DB.sync(S); await G.DB.flush();

  ok('قبل أي فحص: البطاقة تذكر عدم وجود خادم ولا شارة', /لم يُعثر على خادم/.test(RM.cached()) && RM.badge() === '' && !RM.linked() && !RM.useServer());
  ok('العناوين المرشحة: أصل الصفحة ثم منفذ الخادم', JSON.stringify(RM.cands()) === JSON.stringify([ORIGIN, `http://127.0.0.1:8766`]), RM.cands());
  await RM.probe();
  ok('الاكتشاف: يجد الخادم من أصل الصفحة نفسها', RM.state.ok && RM.state.base === ORIGIN && RM.state.status?.app === 'spot-server' && RM.state.status.linked === false, RM.state);
  ok('شارة «متاح (غير مرتبط)» وبطاقة فيها زر الربط', /متاح \(غير مرتبط\)/.test(RM.badge()) && /data-act="srvlink"/.test(RM.cached()) && /الاعتماد يبقى قرارك/.test(RM.cached()));
  ok('بلا ربط لا يُرسل شيء: لا قوائم على الخادم', engine.status().approved === 0 && (await store.backend.count('scans')) === 0);
  RM.sync(S); await sleep(1800);
  ok('sync قبل الربط لا يدفع شيئًا', engine.status().approved === 0 && !RM.state.pushAt);

  console.log('--- الربط واستيراد السجل');
  await RM.link(S, false);
  const r1 = J(RM.state);
  ok('الربط ينجح: مرتبط ورسالة نتيجة بعدد المعتمدة والسجل المستورد', RM.linked() && /العملات المعتمدة التي يراقبها الخادم الآن: 2\./.test(r1.msg) && !r1.conflict, r1.msg);
  ok('الخادم صار يراقب القائمة المرسلة (المعتمدة فقط)', engine.status().approved === 2 && engine.S().mine.XYZ === 'review' && engine.S().fav.BTC && engine.S().xr.XYZ === 'سبب');
  ok('سجل المتصفح المحلي وصل قاعدة الخادم', (await store.backend.all('scans')).some(x => x.why === 'سجل المتصفح المحلي') && (await store.backend.count('paramsets')) >= 1);
  const lsKey = pg.store.get('spot-remote-v1');
  ok('رمز الربط محفوظ في مفتاح منفصل لا في حالة الموقع', /"link":"[0-9a-f]{32}"/.test(lsKey) && ![...pg.store.keys()].some(k => k !== 'spot-remote-v1' && /[0-9a-f]{32}/.test(pg.store.get(k))));
  const linkId = JSON.parse(lsKey).link;
  ok('النسخة الاحتياطية للمتصفح لا تحمل رمز الربط ولا عنوان الخادم', !G.BK.doc(S).includes(linkId) && !G.BK.doc(S).includes(ORIGIN));
  ok('بعد الربط: شارة «يسجّل» وبطاقة بأزرار التنزيل وفك الربط وأعداد القاعدة', /يسجّل/.test(RM.badge()) && /srvunlink/.test(RM.cached()) && /api\/export/.test(RM.cached()) && /انتقالات Fast Scan/.test(RM.cached()));

  console.log('--- دفع التغييرات بعد الربط');
  let applied = 0; const orig = engine.applyConfig; engine.applyConfig = (...a) => { applied++; return orig.apply(engine, a); };
  RM.sync(S); await sleep(1800);
  ok('تغيير غير موجود: لا دفع', applied === 0);
  S.mine.SOL = 'approved'; S.fav.ETH = true; S.P.tMove = 1.9;
  RM.sync(S); RM.sync(S); RM.sync(S);
  await sleep(1900);
  ok('تغيير القوائم والمفضلة والمعلمة يُدفع مرة واحدة (تجميع التغييرات المتتالية)', applied === 1 && engine.status().approved === 3 && engine.S().fav.ETH && engine.S().P.tMove === 1.9, { applied, approved: engine.status().approved });
  ok('الإرسال يُسجَّل وقته ولا خطأ', RM.state.pushAt > 0 && RM.state.pushErr === '');
  engine.applyConfig = orig;
  await engine.refreshNow(); await engine.eval('DB.flush()');
  const dec = await store.backend.all('decisions');
  ok('الخادم سجّل قرار SOL «بقرارك» بتاريخ وصوله', dec.some(x => x.s === 'SOL' && x.to === 'approved' && x.how === 'user'), dec.map(x => x.s + ':' + x.how));

  console.log('--- مصدر السجل في صفحة العملة');
  ok('RM.coin يعيد سجل الخادم بالشكل نفسه الذي تقرؤه الصفحة', await RM.coin('BTC').then(h => ['decisions', 'scans', 'analyses', 'signals', 'outcomes', 'trades', 'quality'].every(k => Array.isArray(h[k])) && h.scans.length >= 1, () => false));
  const el = { dataset: { hist: 'BTC' }, isConnected: true, innerHTML: '' };
  const view = { querySelector: sel => (sel === '[data-hist]' ? el : null) };
  const runAfter = async () => { el.innerHTML = ''; for (const f of G.AFTER) f(view, S); await sleep(250); return el.innerHTML; };
  let h = await runAfter();
  ok('صفحة العملة ترسم سجل الخادم افتراضيًا (زر الخادم مضغوط) وفيها سجل المتصفح المرفوع', RM.useServer() && /aria-pressed="true"[^>]*>الخادم|data-v="server" aria-pressed="true"/.test(h) && h.includes('سجل المتصفح المحلي'), h.slice(0, 300));
  ACT_srvsrc('local');
  h = await runAfter();
  ok('اختيار «هذا المتصفح» يعرض سجل المتصفح والزر المقابل مضغوط', !RM.useServer() && /data-v="local" aria-pressed="true"/.test(h) && h.includes('سجل المتصفح المحلي'), h.slice(0, 200));
  ACT_srvsrc('server');
  function ACT_srvsrc(v) { G.ACT.srvsrc({ S }, { v }); }
  ok('الاختيار يُحفظ في إعداد الجهاز', /"src":"server"/.test(pg.store.get('spot-remote-v1')));

  console.log('--- تعارض بين متصفحين');
  const other = await fetch(ORIGIN + '/api/link', { method: 'POST', headers: { 'content-type': 'application/json', 'x-spot': '1' }, body: JSON.stringify({ force: true, config: { mine: { ADA: 'approved' } } }) }).then(r => r.json());
  ok('متصفح آخر يستولي على الربط بـ force', other.ok && other.linkId !== linkId);
  await RM.probe();
  ok('متصفحنا لم يعد المالك: لا ربط ولا دفع، والشارة والبطاقة تبيّنان ذلك', !RM.linked() && /متاح \(غير مرتبط\)/.test(RM.badge()) && /مرتبط بمتصفح آخر/.test(RM.cached()) && !RM.useServer());
  S.mine.DOGE = 'approved'; RM.sync(S); await sleep(1800);
  ok('تغيير بعد فقد الربط لا يصل الخادم ولا يمحو قائمة المالك الجديد', engine.status().approved === 1 && engine.S().mine.ADA === 'approved' && !('DOGE' in engine.S().mine));
  await RM.link(S, false);
  ok('الربط من متصفحنا يُعاد بلا force فيُسأل: تعارض ظاهر وزر الاستبدال', RM.state.conflict === true && /srvforce/.test(RM.cached()) && !RM.linked() && engine.status().approved === 1);
  G.ACT.srvcancel();
  ok('إلغاء التعارض يخفي الزر', RM.state.conflict === false && !/srvforce/.test(RM.cached()));
  await RM.link(S, true);
  ok('الاستبدال بـ force يعيد الربط لنا ويضبط قوائمنا على الخادم', RM.linked() && engine.status().approved === 4 && engine.S().mine.DOGE === 'approved' && !RM.state.conflict, { approved: engine.status().approved });

  console.log('--- إعادة تحميل الصفحة (إعداد الجهاز يبقى)');
  const pg2 = page(ORIGIN, pg.store), RM2 = pg2.G.RM;
  ok('بلا اتصال بعد: الإعداد المحفوظ مقروء لكن الربط غير مؤكد حتى يُفحص الخادم', !RM2.linked() && /غير متصل/.test(RM2.badge()));
  await RM2.probe();
  ok('بعد الفحص: الصفحة الجديدة ما زالت مالكة الربط (رمز وتاريخ محفوظان)', RM2.linked() && RM2.useServer());

  console.log('--- تحديد معدل تحديث البطاقة');
  {
    await RM2.refreshCard(true);
    const n0 = netCalls; await RM2.refreshCard(); await RM2.refreshCard(); await RM2.refreshCard();
    ok('إعادة الرسم المتتابعة لا تسأل الخادم (من الذاكرة خلال 15 ثانية)', netCalls === n0, netCalls - n0);
    await RM2.refreshCard(true);
    ok('الزر اليدوي (force) يسأل الخادم فورًا', netCalls > n0);
  }

  console.log('--- عنوان الخادم');
  const pg3 = page(ORIGIN), R3 = pg3.G.RM;
  ok('عناوين غير آمنة تُرفض (javascript وftp وبيانات دخول)', !R3.setUrl('javascript:alert(1)') && !R3.setUrl('ftp://x') && !R3.setUrl('http://u:p@localhost:1') && !R3.setUrl('ليس رابطًا'));
  ok('عنوان صالح يُجرَّد إلى الأصل ويُحفظ', R3.setUrl('http://localhost:9999/مسار?x=1#y') && JSON.stringify(R3.cands()) === JSON.stringify(['http://localhost:9999']) && /"url":"http:\/\/localhost:9999"/.test(pg3.store.get('spot-remote-v1')));
  ok('مسح العنوان يعيد الاكتشاف التلقائي', R3.setUrl('') && R3.cands()[0] === ORIGIN);
  const f1 = { S: { msg: '' } }; pg3.G.FORM.srvurl(f1, null, { get: () => 'javascript:1' });
  ok('نموذج العنوان يُبلغ عن العنوان غير الصالح', /غير صالح/.test(f1.S.msg));

  console.log('--- سقوط الخادم');
  app.server.close(); app.server.closeAllConnections?.();
  await RM.probe();
  ok('الخادم متوقف: لا اتصال وشارة «غير متصل» وبطاقة البحث', !RM.state.ok && /الخادم: <b>غير متصل/.test(RM.badge()) && /لم يُعثر على خادم/.test(RM.cached()) && !RM.useServer() && !RM.linked());
  h = await runAfter();
  ok('صفحة العملة تعود إلى سجل المتصفح بلا خطأ', h.includes('سجل المتصفح المحلي') && !/تعذرت قراءة/.test(h), h.slice(0, 200));
  ok('RM.coin يفشل برسالة عند سقوط الخادم', await RM.coin('BTC').then(() => false, () => true));
  S.mine.TRX = 'approved'; RM.sync(S); await sleep(100);
  ok('sync بلا خادم لا يرمي ولا يعلّق', true);

  console.log('--- ردود خادم عدائية لا تحقن HTML');
  const evil = '<img src=x onerror=alert(1)>';
  const bad = http.createServer((q, r) => {
    const send = o => { r.writeHead(200, { 'content-type': 'application/json' }); r.end(JSON.stringify(o)); };
    if (q.url === '/api/health') return send({ app: 'spot-server', ok: true });
    if (q.method === 'POST' && q.url === '/api/link') { q.resume(); return send({ ok: true, linkId: 'a'.repeat(32), linkedAt: 12345, approved: 1, imported: { scans: evil } }); }
    if (q.url === '/api/status') return send({ app: 'spot-server', linked: true, linkedAt: 12345, store: evil, approved: evil, signals: { active: evil }, fast: { candidate: evil }, binance: { status: evil, updated: Date.now() }, db: { err: evil } });
    if (q.url === '/api/info') return send({ counts: { scans: evil, analyses: evil }, usage: evil, edge: {} });
    if (q.url.startsWith('/api/coin/')) return send({ decisions: [{ id: 'x', s: 'BTC', at: 1, from: evil, to: evil, how: evil }], scans: [{ id: 'y', s: 'BTC', at: 2, from: evil, to: 'candidate', why: evil, f: { mv: evil, vr: evil } }], analyses: [], signals: [], outcomes: [], trades: [], quality: [] });
    r.writeHead(404); r.end();
  });
  await new Promise(o => bad.listen(0, '127.0.0.1', o));
  const pg4 = page(ORIGIN), R4 = pg4.G.RM;
  R4.setUrl(`http://127.0.0.1:${bad.address().port}`);
  await R4.probe(); await R4.link(S, false); await R4.refreshCard();
  const card = R4.cached();
  ok('بطاقة الحالة تهرب نصوص الخادم (لا وسم خام، والنص المهرَّب ظاهر)', R4.state.ok && !/<img/i.test(card) && card.includes('&#60;img'), card.slice(0, 300));
  ok('شارة الرأس لا تحمل وسمًا من الخادم', !/<img/i.test(R4.badge()));
  el.innerHTML = '';
  for (const f of pg4.G.AFTER) f(view, S);
  await sleep(300);
  ok('بعد الربط بخادم عدائي: صفحة العملة تعرض الخادم ولا تنهار (رسالة خطأ مهرَّبة أو جدول مهرَّب) ولا وسم خام', R4.useServer() && el.innerHTML.length > 40 && !/<img/i.test(el.innerHTML), el.innerHTML.slice(0, 300));
  ok('رسالة الربط من الخادم العدائي مهرَّبة', !/<img/i.test(R4.cached()));
  bad.close();

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });
