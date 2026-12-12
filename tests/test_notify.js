'use strict';
// اختبار إشعارات الهاتف (server/notify.js) بلا شبكة حقيقية: محرك مصغّر وfetch مزيّف.
// يغطي: عدم إرسال القديم عند التشغيل، الأنواع المسموحة فقط، عدم التكرار، ترتيب الأقدم أولًا، السقف لكل دورة،
// إعادة المحاولة بعد فشل مؤقت، إسقاط الرفض الدائم والتنبيه القديم، تحقق الإعداد، ألا يظهر اسم القناة في الحالة ولا في أخطاء الاتصال،
// ومسار /api/notify/test (بلا إشعارات، مع إشعارات، مع الربط).
// تشغيل: node tests/test_notify.js <مجلد crypto-app>
const fs = require('fs'), path = require('path'), http = require('http');
const dir = path.resolve(process.argv[2] || path.join(__dirname, '..'));
const { createNotifier, KINDS, DEFAULT_KINDS } = require(path.join(dir, 'server/notify'));
const { createApp } = require(path.join(dir, 'server/server'));
const { createMemStore } = require(path.join(dir, 'server/store'));
const { storesOf } = require(path.join(dir, 'server/host'));

let pass = 0, fail = 0;
const ok = (name, c, extra) => { if (c) { pass++; console.log('ok   ' + name); } else { fail++; console.log('FAIL ' + name, extra === undefined ? '' : String(extra).slice(0, 300)); } };
const TOPIC = 'spot-testtopic0123456789';
let T = 1_000_000_000_000;
const now = () => T;

function rig(opts = {}) {
  const sent = []; let mode = 'ok';
  const fx = async (url, init) => {
    if (mode === 'down') throw Object.assign(new TypeError('fetch failed: https://ntfy.sh/ ' + TOPIC), { name: 'TypeError' });
    if (mode === 'abort') throw Object.assign(new Error('x'), { name: 'AbortError' });
    if (mode !== 'ok') return { status: mode };
    sent.push({ url, init, body: JSON.parse(init.body) });
    return { status: 200 };
  };
  const eng = { ready: Promise.resolve(), list: [], alerts: async () => eng.list };
  const n = createNotifier({ engine: eng, topic: TOPIC, fetch: fx, now, timers: false, ...opts });
  return { sent, eng, n, setMode: m => { mode = m; } };
}
const al = (id, k, text = 'نص ' + id, at = T) => ({ id, k, s: 'BTC', at, text });

(async () => {
  // إعداد
  const bad = (o, re) => { try { createNotifier({ engine: {}, topic: TOPIC, ...o }); return false; } catch (e) { return re.test(e.message); } };
  ok('قناة قصيرة مرفوضة', bad({ topic: 'abc' }, /NTFY_TOPIC/));
  ok('قناة بمحارف غريبة مرفوضة', bad({ topic: 'spot topic/../x12345' }, /NTFY_TOPIC/));
  ok('عنوان بلا بروتوكول آمن مرفوض', bad({ url: 'ftp://ntfy.sh' }, /NTFY_URL/));
  ok('عنوان فيه اسم مستخدم مرفوض', bad({ url: 'https://u:p@ntfy.sh' }, /NTFY_URL/));
  ok('http لمضيف عام مرفوض', bad({ url: 'http://ntfy.example.com' }, /NTFY_URL/));
  ok('http لمضيف داخلي مقبول', !bad({ url: 'http://ntfy:80' }, /NTFY_URL/) && !bad({ url: 'http://localhost:2586' }, /NTFY_URL/));
  ok('نوع مجهول مرفوض', bad({ kinds: ['new', 'zzz'] }, /NTFY_KINDS/));
  ok('الأنواع الافتراضية كلها معروفة', DEFAULT_KINDS.every(k => KINDS[k]));
  ok('كل نوع له عنوان وأولوية 1..5', Object.values(KINDS).every(([t, p, g]) => t && p >= 1 && p <= 5 && g));

  // لا إرسال لما قبل التشغيل
  let r = rig(); r.eng.list = [al('a3', 'new'), al('a2', 'cand'), al('a1', 'sl')];
  await r.n.tick();
  ok('لا يُرسل شيء عن تنبيهات سابقة للتشغيل', r.sent.length === 0);
  // تنبيهات جديدة: الأقدم أولًا، والنوع غير المسموح لا يُرسل، ولا تكرار
  r.eng.list = [al('b4', 'mkt'), al('b3', 'new', 'ثالث'), al('b2', 'sl', 'ثانٍ'), al('b1', 'cand', 'أول'), ...r.eng.list];
  await r.n.tick();
  ok('أُرسلت الثلاثة المسموحة فقط', r.sent.length === 3, r.sent.length);
  ok('بترتيب الأقدم أولًا', r.sent.map(s => s.body.message).join('|') === 'أول|ثانٍ|ثالث', r.sent.map(s => s.body.message));
  ok('mkt غير مسموح افتراضيًا فلم يُرسل', !r.sent.some(s => s.body.message.includes('b4')));
  await r.n.tick();
  ok('لا تكرار عند الدورة التالية', r.sent.length === 3);
  const first = r.sent[0];
  ok('الطلب POST إلى ntfy.sh بجسم JSON فيه القناة', first.url === 'https://ntfy.sh/' && first.init.method === 'POST' && first.body.topic === TOPIC);
  ok('الجسم عنوان ونص وأولوية ووسم فقط', Object.keys(first.body).sort().join() === 'message,priority,tags,title,topic', Object.keys(first.body));
  ok('أولوية sl أعلى من cand', r.sent[1].body.priority === 5 && r.sent[0].body.priority === 3);
  const st = JSON.stringify(r.n.status());
  ok('الحالة بلا اسم القناة', !st.includes(TOPIC) && JSON.parse(st).sent === 3, st);

  // سقف الدورة
  r = rig(); await r.n.tick();
  r.eng.list = Array.from({ length: 8 }, (_, i) => al('c' + (8 - i), 'new')).reverse().reverse();
  await r.n.tick();
  ok('سقف 5 إشعارات في الدورة', r.sent.length === 5, r.sent.length);
  await r.n.tick();
  ok('الباقي في الدورة التالية', r.sent.length === 8, r.sent.length);

  // فشل مؤقت ثم نجاح
  r = rig(); await r.n.tick(); r.eng.list = [al('d1', 'new')];
  r.setMode('down'); await r.n.tick();
  ok('عند انقطاع الشبكة لا يُعدّ مرسلًا', r.sent.length === 0 && r.n.status().failed === 1);
  ok('رسالة الخطأ لا تحمل القناة ولا العنوان', !r.n.status().err.includes(TOPIC) && !/ntfy\.sh/.test(r.n.status().err), r.n.status().err);
  r.setMode('abort'); await r.n.tick();
  ok('مهلة الاتصال تُسمّى بلا تفاصيل', /مهلة/.test(r.n.status().err));
  r.setMode('ok'); await r.n.tick();
  ok('يُعاد الإرسال بعد زوال العطل', r.sent.length === 1 && r.n.status().err === '');
  r.setMode(503); r.eng.list = [al('d2', 'new'), ...r.eng.list]; await r.n.tick();
  r.setMode('ok'); await r.n.tick();
  ok('HTTP 5xx يُعاد لاحقًا', r.sent.length === 2);
  // رفض دائم
  r.setMode(403); r.eng.list = [al('d3', 'new'), ...r.eng.list]; await r.n.tick();
  r.setMode('ok'); await r.n.tick();
  ok('HTTP 4xx يُسقط التنبيه ولا يعلق الطابور', r.sent.length === 2 && r.n.status().failed >= 3);
  r.eng.list = [al('d4', 'new'), ...r.eng.list]; await r.n.tick();
  ok('ما بعده يُرسل عاديًا', r.sent.length === 3);

  // تنبيه قديم يُسقط
  r = rig(); await r.n.tick(); r.eng.list = [al('e1', 'new', 'قديم', T - 3 * 3600e3)]; await r.n.tick();
  ok('تنبيه عمره أكثر من ساعتين يُسقط', r.sent.length === 0 && r.n.status().dropped === 1);

  // أنواع مخصصة
  r = rig({ kinds: ['mkt'] }); await r.n.tick(); r.eng.list = [al('f2', 'mkt'), al('f1', 'new')]; await r.n.tick();
  ok('NTFY_KINDS يحدد الأنواع', r.sent.length === 1 && r.sent[0].body.title === KINDS.mkt[0]);

  // بيانات تالفة
  r = rig(); await r.n.tick(); r.eng.list = [null, 5, { id: 1 }, { id: 'g1', k: 'new', text: 5, at: T }, { id: 'g2', k: 'new', text: 'x'.repeat(5000), at: T }];
  await r.n.tick();
  ok('السجل التالف يُتجاهل والنص الطويل يُقصّ', r.sent.length === 1 && r.sent[0].body.message.length === 600, r.sent.length);

  // خادم ntfy خاص
  r = rig({ url: 'https://ntfy.example.org/base/' }); await r.n.tick(); r.eng.list = [al('h1', 'new')]; await r.n.tick();
  ok('NTFY_URL يُستعمل', r.sent[0]?.url === 'https://ntfy.example.org/base/');

  // إشعار تجريبي
  r = rig(); await r.n.test();
  ok('الإشعار التجريبي ثابت النص بلا بيانات', r.sent.length === 1 && r.sent[0].body.title === 'إشعار تجريبي' && !/BTC/.test(r.sent[0].body.message));
  let e429 = null; try { await r.n.test(); } catch (e) { e429 = e; }
  ok('حد تكرار الإشعار التجريبي', e429 && e429.code === 429);
  T += 6000;
  await r.n.test(); ok('يعود بعد 5 ثوانٍ', r.sent.length === 2);

  // المسار /api/notify/test
  const STORES = storesOf(dir), store = createMemStore({ STORES });
  const eng = { ready: Promise.resolve(), status: () => ({}) };
  const call = (srv, method, p, headers = {}, body = '{}') => new Promise(res => {
    const rq = http.request({ host: '127.0.0.1', port: srv.address().port, path: p, method, headers: { 'X-Spot': '1', 'Content-Type': 'application/json', ...headers } }, rs => { let d = ''; rs.on('data', c => d += c); rs.on('end', () => res({ code: rs.statusCode, body: d })); });
    rq.end(method === 'POST' ? body : undefined);
  });
  const start = async notifier => { const app = await createApp({ engine: eng, store, siteDir: dir, notifier }); await new Promise(o => app.server.listen(0, '127.0.0.1', o)); return app; };

  let app = await start(null);
  let x = await call(app.server, 'POST', '/api/notify/test');
  ok('بلا إشعارات: 409', x.code === 409, x.code);
  x = await call(app.server, 'GET', '/api/status');
  ok('الحالة تقول إن الإشعارات متوقفة', JSON.parse(x.body).notify?.on === false, x.body);
  await new Promise(o => app.server.close(o));

  r = rig(); app = await start(r.n);
  x = await call(app.server, 'POST', '/api/notify/test');
  ok('مع الإشعارات: 200 وإرسال واحد', x.code === 200 && r.sent.length === 1, x.body);
  x = await call(app.server, 'POST', '/api/notify/test');
  ok('الطلب المتكرر سريعًا: 429', x.code === 429, x.code);
  x = await call(app.server, 'GET', '/api/status');
  ok('الحالة تعرض الأنواع بلا اسم القناة', JSON.parse(x.body).notify.on === true && !x.body.includes(TOPIC), x.body.slice(0, 200));
  x = await call(app.server, 'POST', '/api/notify/test', { 'X-Spot': '' });
  ok('بلا رأس X-Spot: 403', x.code === 403, x.code);
  r.setMode('down'); T += 6000;
  x = await call(app.server, 'POST', '/api/notify/test');
  ok('فشل ntfy يعود 502 بلا القناة', x.code === 502 && !x.body.includes(TOPIC), x.body);
  await new Promise(o => app.server.close(o));

  // مرتبط: يلزم رمز الربط
  await store.kvPut('link', JSON.stringify({ id: 'abc123', at: 5 }));
  r = rig(); app = await start(r.n);
  x = await call(app.server, 'POST', '/api/notify/test');
  ok('خادم مرتبط بلا رمز الربط: 403', x.code === 403 && r.sent.length === 0, x.code);
  x = await call(app.server, 'POST', '/api/notify/test', { 'X-Link': 'abc123' });
  ok('برمز الربط: 200', x.code === 200 && r.sent.length === 1, x.body);
  await new Promise(o => app.server.close(o));

  // ربط ثابت
  const src = fs.readFileSync(path.join(dir, 'server/server.js'), 'utf8');
  ok('server.js يمرر NTFY_* ولا يطبعها', /env\.NTFY_TOPIC/.test(src) && !/log\([^)]*NTFY_TOPIC/.test(src) && !/log\([^)]*env\.NTFY_URL/.test(src));
  ok('Dockerfile ينسخ notify.js', /server\/notify\.js/.test(fs.readFileSync(path.join(dir, 'Dockerfile'), 'utf8')));
  const comp = fs.readFileSync(path.join(dir, 'docker-compose.yml'), 'utf8');
  ok('compose يمرر NTFY_TOPIC من .env بلا قيمة مكتوبة', /NTFY_TOPIC: \$\{NTFY_TOPIC:-\}/.test(comp));
  ok('اسم القناة لا يظهر في أي ملف متتبَّع', !fs.readdirSync(dir).filter(f => /\.(js|md|yml|html)$/.test(f)).concat(['server/notify.js', 'server/server.js', 'server/README.md']).some(f => /spot-[0-9a-f]{20}/.test(fs.readFileSync(path.join(dir, f), 'utf8'))));

  const rem = fs.readFileSync(path.join(dir, 'remote.js'), 'utf8');
  ok('زر الإشعار التجريبي في الموقع يرسل رمز الربط ويظهر فقط عند تفعيل الخادم له', /'\/api\/notify\/test'[^\n]*'X-Link': cfg\.link/.test(rem) && /s\?\.notify\?\.on \? `<button data-act="srvnotify"/.test(rem) && /srvnotify\(\) \{ RM\.notifyTest\(\)/.test(rem));

  console.log(`\n${pass} نجح، ${fail} فشل`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
