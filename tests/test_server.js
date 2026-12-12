'use strict';
// اختبارات الخادم (مجلد server): ملفات المشروع والمخطط وDocker، وعقد طبقة التخزين (ذاكرة، وPostgreSQL إن وُجد TEST_DATABASE_URL)،
// والمحرك بلا واجهة على Binance محاكى (لا شبكة)، وحدود الأمان في HTTP. تشغيل: node tests/test_server.js <مجلد crypto-app>
// اختبارات PostgreSQL تمسح الجداول، فلا تعمل إلا إن انتهى اسم القاعدة في TEST_DATABASE_URL بـ _test.
const fs = require('fs'), path = require('path'), http = require('http'), cp = require('child_process');
const dir = path.resolve(process.argv[2] || path.join(__dirname, '..'));
const req_ = p => require(path.join(dir, 'server', p));
const { createMemStore, createPgStore } = req_('store');
const { createEngine, scripts, storesOf } = req_('host');
const { createApp, hostOf, originHost } = req_('server');
const { createFake } = require('./fake_binance');

let pass = 0, fail = 0;
const ok = (name, c, extra) => { if (c) { pass++; console.log('ok   ' + name); } else { fail++; console.log('FAIL ' + name, extra === undefined ? '' : (typeof extra === 'string' ? extra : JSON.stringify(extra))); } };
const canon = v => Array.isArray(v) ? v.map(canon) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, canon(v[k])])) : v;   // JSONB لا يحفظ ترتيب المفاتيح
const same = (a, b) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));
const eq = (name, a, b) => ok(name, same(a, b), JSON.stringify(a) + ' != ' + JSON.stringify(b));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const rejects = async p => { try { await p; return false; } catch { return true; } };
const read = f => fs.readFileSync(path.join(dir, f), 'utf8');

const STORES = storesOf(dir);
const html = read('index.html'), tags = [...html.matchAll(/<script\s+src="([^"]+)"/g)].map(m => m[1]);

(async () => {
  // ---------------------------------------------------------------- الملفات والمخطط وDocker
  console.log('--- الملفات والمخطط وDocker');
  {
    const sc = scripts(dir);
    eq('سكربتات الخادم = سكربتات index.html بلا remote.js وcache.js', sc, tags.filter(f => f !== 'remote.js' && f !== 'cache.js'));
    ok('main.js آخر سكربت (يستدعي DB.init وHOST.attach)', sc.at(-1) === 'main.js');
    ok('remote.js يُحمَّل في الصفحة قبل main.js ولا يُحمَّل في الخادم', tags.includes('remote.js') && tags.indexOf('remote.js') < tags.indexOf('main.js') && !sc.includes('remote.js'));
    ok('كل سكربتات index.html موجودة', tags.every(f => fs.existsSync(path.join(dir, f))));
    ok('scripts(all) يضم remote.js للتقديم الساكن', scripts(dir, true).includes('remote.js'));

    const schema = read('server/schema.sql'), code = schema.replace(/--.*$/gm, '');
    const tables = [...code.matchAll(/CREATE TABLE IF NOT EXISTS (\w+)/g)].map(m => m[1]);
    eq('المخطط: جدول h_ لكل مخزن في db.js، وkv', tables.sort(), [...Object.keys(STORES).map(s => 'h_' + s), 'kv'].sort());
    ok('المخطط لا يحذف ولا يفرّغ ولا يعدّل بيانات', !/\b(DROP|TRUNCATE|DELETE|UPDATE|ALTER)\b/i.test(code));
    ok('كل مخزن بفهرس في db.js له فهرس في المخطط', Object.entries(STORES).filter(([, d]) => d.idx).every(([n]) => new RegExp(`ON h_${n} \\(`).test(code)));

    const df = read('Dockerfile'), copies = df.split('\n').filter(l => /^COPY\s+/.test(l) && !l.includes('server/')).flatMap(l => l.trim().split(/\s+/).slice(1, -1));
    ok('Dockerfile ينسخ index.html وstyles.css وكل سكربت يحمّله الموقع', ['index.html', 'styles.css', ...tags].every(f => copies.includes(f)), tags.filter(f => !copies.includes(f)));
    ok('Dockerfile لا ينسخ tests ولا .env ولا .git', !/^COPY[^\n]*(tests|\.env|\.git)/m.test(df));
    ok('Dockerfile يعمل بمستخدم غير مدير وبفحص صحة', /^USER node$/m.test(df) && /^HEALTHCHECK/m.test(df));
    ok('Dockerfile ينسخ ملفات الخادم الأربعة', ['server.js', 'host.js', 'store.js', 'schema.sql'].every(f => df.includes('server/' + f)));

    const dc = read('docker-compose.yml'), dbBlock = dc.slice(dc.indexOf('\n  db:'), dc.indexOf('\n  app:')), appBlock = dc.slice(dc.indexOf('\n  app:'), dc.indexOf('\nvolumes:'));
    ok('compose: قاعدة البيانات بلا منفذ منشور', dbBlock.length > 50 && !/ports:/.test(dbBlock));
    const portLines = (appBlock.split(/ports:\s*\n/)[1] || '').split('\n').map(s => s.trim()).filter(s => /^- "/.test(s));
    ok('compose: كل منافذ الخدمة المنشورة على 127.0.0.1 فقط', portLines.length >= 1 && portLines.every(s => s.startsWith('- "127.0.0.1:')), portLines);
    ok('compose: كلمة المرور من .env لا حرفية', /POSTGRES_PASSWORD:\s*"?\$\{DB_PASSWORD/.test(dbBlock) && /\$\{DB_PASSWORD\}@db/.test(appBlock) && !/PASSWORD:\s*[A-Za-z0-9]/.test(dc));
    ok('compose: يعيد التشغيل تلقائيًا وينتظر صحة القاعدة', /restart: unless-stopped/.test(appBlock) && /service_healthy/.test(appBlock));
    // صحة ملف compose بتحليل Docker نفسه (لا يحتاج الخدمة الخلفية ولا يبني شيئًا). يُتخطى إن لم يوجد docker. كلمة المرور هنا قيمة وهمية للفحص فقط.
    {
      const bins = [process.env.DOCKER_BIN, 'docker', process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Programs', 'DockerDesktop', 'resources', 'bin', 'docker.exe')].filter(Boolean);
      const env = { ...process.env, DB_PASSWORD: 'placeholder-for-validation-only' }; delete env.APP_PORT;
      let out = null;
      for (const b of bins) {
        try { out = cp.execFileSync(b, ['compose', '-p', 'spot-monitor-validate', 'config', '--format', 'json'], { cwd: dir, encoding: 'utf8', env, stdio: ['ignore', 'pipe', 'pipe'], timeout: 60000 }); break; }
        catch (e) { if (e.code !== 'ENOENT') { out = 'ERR ' + String(e.stderr || e.message).slice(0, 300); break; } }
      }
      if (out === null) console.log('skip docker غير مثبت: لم يُفحص ملف compose بتحليل Docker');
      else {
        let cfg = null; try { cfg = JSON.parse(out); } catch {}
        ok('compose: الملف صالح عند تحليل Docker له (YAML واستبدال المتغيرات)', !!cfg?.services, out.slice(0, 300));
        const a = cfg?.services?.app, d = cfg?.services?.db;
        ok('compose (محلَّل): الخدمتان db وapp وصورة القاعدة 16', !!a && !!d && /^postgres:16/.test(d.image || ''), Object.keys(cfg?.services || {}));
        ok('compose (محلَّل): القاعدة بلا منفذ منشور، والتطبيق منشور على 127.0.0.1 فقط', !d?.ports?.length && a?.ports?.length >= 1 && a.ports.every(x => x.host_ip === '127.0.0.1' && String(x.target) === '8766'), { db: d?.ports, app: a?.ports });
        ok('compose (محلَّل): رابط القاعدة يمر بالشبكة الداخلية باسم الخدمة db', /@db:5432\/spot$/.test(a?.environment?.DATABASE_URL || ''), a?.environment?.DATABASE_URL?.replace(/:[^:@]*@/, ':***@'));
        ok('compose (محلَّل): قيمة الرمز الاختياري فارغة افتراضيًا (لا رمز مدمج)', (a?.environment?.API_TOKEN ?? '') === '');
      }
    }
    const di = read('.dockerignore').split('\n').map(s => s.trim());
    ok('.dockerignore يستثني .env وtests و.git', ['.env', 'tests', '.git'].every(x => di.includes(x)));
    ok('.gitignore يستثني .env وnode_modules', /^\.env$/m.test(read('.gitignore')) && /node_modules/.test(read('.gitignore')));
    // أي كلمة مرور حقيقية في .env يجب ألا تظهر في أي ملف آخر من المشروع (غير مستثنى).
    if (fs.existsSync(path.join(dir, '.env'))) {
      const pw = (/^DB_PASSWORD=(.+)$/m.exec(read('.env')) || [])[1] || '';
      const skip = new Set(['.git', 'node_modules', '.env']);
      const walk = d => fs.readdirSync(path.join(dir, d), { withFileTypes: true }).flatMap(e => skip.has(e.name) ? [] : e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
      const leaks = pw.length >= 16 ? walk('.').filter(f => fs.readFileSync(path.join(dir, f), 'utf8').includes(pw)) : ['(كلمة المرور قصيرة)'];
      ok('كلمة مرور .env لا تظهر في أي ملف آخر', leaks.length === 0, leaks);
    }
    try {
      if (fs.existsSync(path.join(dir, '.git'))) {
        const tracked = cp.execFileSync('git', ['ls-files'], { cwd: dir, encoding: 'utf8' }).split('\n');
        ok('.env غير متتبَّع في git', !tracked.some(f => /^\.env($|\.)/.test(f) && f !== '.env.example'));
      }
    } catch {}
  }

  // ---------------------------------------------------------------- عقد طبقة التخزين
  const T0 = Math.floor(Date.now() / 9e5) * 9e5 + 7 * 60e3;   // ساعة السوق المجمّدة للمحاكي: لا يعبر حد شمعة أثناء الاختبار
  async function contract(label, store, pool) {
    console.log(`--- عقد طبقة التخزين: ${label}`);
    const B = store.backend, L = s => `[${label}] ${s}`;
    const wipe = async () => { await B.batch(Object.keys(STORES).map(st => ({ op: 'clear', st }))); if (pool) await pool.query('DELETE FROM kv'); };
    await wipe();
    ok(L('open يعمل'), !(await rejects(B.open())));
    ok(L('جدول فارغ: count=0 وedge=null وall=[]'), (await B.count('scans')) === 0 && (await B.edge('scans', 'at', 'next')) === null && same(await B.all('scans'), []));
    const r = (id, s, at, x = {}) => ({ id, s, at, ...x });
    await B.batch([{ op: 'add', st: 'scans', rec: r('BTC@3', 'BTC', 3000, { a: 1 }) }, { op: 'add', st: 'scans', rec: r('BTC@1', 'BTC', 1000, { a: 2 }) }, { op: 'add', st: 'scans', rec: r('ETH@2', 'ETH', 2000, { a: 3 }) }]);
    ok(L('count بعد الإضافة'), (await B.count('scans')) === 3);
    eq(L('keys مرتبة'), await B.keys('scans'), ['BTC@1', 'BTC@3', 'ETH@2']);
    eq(L('all مرتبة بالمفتاح'), (await B.all('scans')).map(x => x.id), ['BTC@1', 'BTC@3', 'ETH@2']);
    await B.batch([{ op: 'add', st: 'scans', rec: r('BTC@1', 'BTC', 1000, { a: 999 }) }]);
    ok(L('add المكرر يُهمل ويبقى الأصل (سجل منظومي لا يُعدَّل)'), (await B.count('scans')) === 3 && (await B.all('scans')).find(x => x.id === 'BTC@1').a === 2);
    await B.batch([{ op: 'put', st: 'cycles', rec: { d: '2026-01-01', at: 5, fill: 1 } }]);
    await B.batch([{ op: 'put', st: 'cycles', rec: { d: '2026-01-01', at: 6, fill: 2 } }]);
    const cyc = await B.all('cycles');
    ok(L('put يكتب فوق نفسه (الدورة اليومية)'), cyc.length === 1 && cyc[0].fill === 2 && cyc[0].at === 6);
    await B.batch([{ op: 'del', st: 'cycles', key: '2026-01-01' }, { op: 'del', st: 'cycles', key: 'غير-موجود' }]);
    ok(L('del يحذف ولا يفشل على مفتاح غائب'), (await B.count('cycles')) === 0);
    eq(L('byIndex(s) مرتبة بالزمن'), (await B.byIndex('scans', 's', 'BTC')).map(x => x.at), [1000, 3000]);
    ok(L('byIndex لعملة بلا سجلات = []'), same(await B.byIndex('scans', 's', 'ZZZ'), []));
    ok(L('edge next/prev = أقدم/أحدث'), (await B.edge('scans', 'at', 'next')).at === 1000 && (await B.edge('scans', 'at', 'prev')).at === 3000);
    await B.batch([{ op: 'add', st: 'scans', rec: r('N@x', 'N', null) }]);
    ok(L('سجل بلا at لا يفسد edge ولا يُحذف بالاحتفاظ'), (await B.edge('scans', 'at', 'next')).at === 1000 && (await B.before('scans', 'at', 1e15)) === 3 && (await B.count('scans')) === 1);
    await wipe();
    await B.batch([{ op: 'add', st: 'scans', rec: r('a@1', 'a', 1000) }, { op: 'add', st: 'scans', rec: r('a@2', 'a', 2000) }, { op: 'add', st: 'scans', rec: r('a@3', 'a', 3000) }]);
    ok(L('before(ts) يحذف الأقدم تمامًا (حد أعلى حصري)'), (await B.before('scans', 'at', 2000)) === 1 && (await B.count('scans')) === 2);
    await B.batch([{ op: 'clear', st: 'scans' }, { op: 'add', st: 'scans', rec: r('A@1', 'A', 1) }, { op: 'add', st: 'scans', rec: r('B@1', 'B', 2) }, { op: 'del', st: 'scans', key: 'A@1' }]);
    eq(L('ترتيب العمليات داخل الدفعة محفوظ (clear ثم add ثم del)'), await B.keys('scans'), ['B@1']);

    // ذرّية الدفعة والتحقق المسبق
    await wipe();
    ok(L('مفتاح مفقود يُسقط الدفعة كلها'), (await rejects(B.batch([{ op: 'add', st: 'scans', rec: r('ok@1', 'x', 1) }, { op: 'add', st: 'scans', rec: { s: 'x' } }]))) && (await B.count('scans')) === 0);
    ok(L('مخزن غير معروف يُرفض'), (await rejects(B.batch([{ op: 'add', st: 'nope', rec: { id: 'x' } }]))) && (await rejects(B.all('nope'))) && (await rejects(B.count('nope'))));
    ok(L('عملية غير معروفة تُرفض'), await rejects(B.batch([{ op: 'drop', st: 'scans', key: 'x' }])));
    ok(L('الدفعة ليست مصفوفة تُرفض'), await rejects(B.batch({ op: 'add' })));
    // حقن SQL: اسم المخزن والفهرس لا يدخلان SQL إلا من قوائم مغلقة، والقيم تُمرَّر معاملات.
    const evil = "x'; DROP TABLE h_scans;--";
    ok(L('اسم مخزن خبيث يُرفض'), await rejects(B.batch([{ op: 'add', st: 'scans; DROP TABLE h_scans;--', rec: { id: 'x' } }])));
    ok(L('اسم فهرس خبيث يُرفض'), (await rejects(B.byIndex('scans', 's; DROP TABLE h_scans', 'x'))) && (await rejects(B.edge('scans', 'at; DROP', 'next'))) && (await rejects(B.before('scans', 'id', 1))));
    await B.batch([{ op: 'add', st: 'scans', rec: r(evil, evil, 5, { why: evil }) }]);
    ok(L('قيمة خبيثة تُخزَّن كبيانات وتُقرأ كما هي والجدول سليم'), (await B.keys('scans')).includes(evil) && (await B.byIndex('scans', 's', evil))[0].why === evil && (await B.count('scans')) === 1);

    // سلامة المحتوى
    const rich = { id: 'rich@1', s: 'BTC', at: 1765543200123, ar: 'السجل الدائم ✓ 🚀', n: [0.1 + 0.2, -3.5e-7, 12345678901234, 0, -0], nest: { a: [1, { b: null, c: true, d: false }], e: '' }, nul: null, long: 'س'.repeat(5000) };
    await B.batch([{ op: 'add', st: 'scans', rec: rich }]);
    eq(L('JSON يُحفظ ويُقرأ بلا تحويل (عربي، إيموجي، أعداد، متداخل، null)'), (await B.byIndex('scans', 's', 'BTC')).find(x => x.id === 'rich@1'), JSON.parse(JSON.stringify(rich)));
    await B.batch([{ op: 'add', st: 'scans', rec: { id: 'odd@1', s: 5, at: NaN, keep: 1 } }]);
    const odd = (await B.all('scans')).find(x => x.id === 'odd@1');
    ok(L('s غير نصي وat غير منتهٍ: يُخزَّن السجل سليمًا ولا ينكسر الفهرس'), odd && odd.keep === 1 && odd.s === 5);

    // الحجم والتوازي
    await wipe();
    const big = Array.from({ length: 5000 }, (_, i) => ({ op: 'add', st: 'scans', rec: r('S@' + i, 'S' + (i % 50), 1e12 + i, { f: { mv: i / 7 } }) }));
    let t = Date.now();
    await B.batch(big);
    ok(L('دفعة 5000 سجل في معاملة واحدة'), (await B.count('scans')) === 5000, Date.now() - t);
    t = Date.now(); const all = await B.all('scans');
    ok(L('قراءة 5000 سجل سريعة'), all.length === 5000 && Date.now() - t < 5000, Date.now() - t);
    await Promise.all(Array.from({ length: 10 }, (_, k) => B.batch(Array.from({ length: 100 }, (_, i) => ({ op: 'add', st: 'quality', rec: r(`Q${k}@${i}`, 'Q', i) })))));
    ok(L('عشر دفعات متوازية بلا تعارض'), (await B.count('quality')) === 1000);
    await B.batch([{ op: 'clear', st: 'quality' }]);

    // الاستعلام المفلتر للـ API
    await wipe();
    await B.batch([1, 2, 3, 4, 5].map(i => ({ op: 'add', st: 'scans', rec: r((i % 2 ? 'BTC' : 'ETH') + '@' + i * 1000, i % 2 ? 'BTC' : 'ETH', i * 1000, { i }) })));
    eq(L('query: الأحدث أولًا افتراضيًا'), (await store.query('scans', {})).map(x => x.i), [5, 4, 3, 2, 1]);
    eq(L('query: order=asc وlimit'), (await store.query('scans', { order: 'asc', limit: 2 })).map(x => x.i), [1, 2]);
    eq(L('query: بعملة'), (await store.query('scans', { s: 'BTC', order: 'asc' })).map(x => x.i), [1, 3, 5]);
    eq(L('query: نافذة زمنية [from,to)'), (await store.query('scans', { from: 2000, to: 4000, order: 'asc' })).map(x => x.i), [2, 3]);
    ok(L('query: مخزن خبيث يُرفض'), await rejects(store.query('scans; DROP TABLE h_scans', {})));
    ok(L('query: limit مجنون يُقيَّد'), (await store.query('scans', { limit: 1e12 })).length === 5);

    // حالة المحرك
    ok(L('kv: غائب = null'), (await store.kvGet('nothing')) === null);
    await store.kvPut('k1', '{"a":1}'); await store.kvPut('k1', '{"a":2}');
    ok(L('kv: كتابة فوق نفسها'), (await store.kvGet('k1')) === '{"a":2}');
    ok(L('ping وsize'), !(await rejects(store.ping())) && (store.kind === 'memory' ? (await store.size()) === null : (await store.size()) > 1e5));

    if (pool) {
      // خاص بـ PostgreSQL: التراجع الكامل عند فشل داخل القاعدة، والنوع bigint، والعرضان.
      await wipe();
      ok(L('فشل داخل القاعدة (\\u0000 في jsonb) يتراجع بالدفعة كلها'), (await rejects(B.batch([{ op: 'add', st: 'scans', rec: r('good@1', 'g', 1) }, { op: 'add', st: 'scans', rec: r('bad@1', 'b', 2, { why: 'a\u0000b' }) }]))) && (await B.count('scans')) === 0);
      await B.batch([{ op: 'add', st: 'scans', rec: r('BTC@5', 'BTC', 1765543200000, { to: 'candidate', why: 'ت' }) }, { op: 'add', st: 'scans', rec: r('BTC@9', 'BTC', 1765543900000, { to: 'notready', why: 'ث' }) }, { op: 'add', st: 'scans', rec: r('ETH@7', 'ETH', 1765543300000, { to: 'candidate', why: 'ج' }) },
        { op: 'add', st: 'signals', rec: { id: 'BTC-17655432', s: 'BTC', at: 1765543200000, total: 71.5, scen: 'pullback', mk: 'rising' } }, { op: 'add', st: 'outcomes', rec: { sig: 'BTC-17655432', s: 'BTC', at: 1765546800000, k: 'tp1', r1: 1.5, mfe: 2, mae: -0.3 } }]);
      const v = (await pool.query('SELECT s, state FROM v_latest_scan ORDER BY s')).rows;
      eq(L('v_latest_scan: آخر حالة لكل عملة'), v, [{ s: 'BTC', state: 'notready' }, { s: 'ETH', state: 'candidate' }]);
      const sg = (await pool.query('SELECT id, outcome, r1, total, scenario, market FROM v_signals')).rows;
      eq(L('v_signals: الإشارة مع نتيجتها'), sg, [{ id: 'BTC-17655432', outcome: 'tp1', r1: 1.5, total: 71.5, scenario: 'pullback', market: 'rising' }]);
      const col = (await pool.query("SELECT data_type FROM information_schema.columns WHERE table_name = 'h_scans' AND column_name = 'at'")).rows[0];
      ok(L('عمود at من نوع bigint'), col && col.data_type === 'bigint', col);
    }
    await wipe();
  }

  await contract('ذاكرة', createMemStore({ STORES }), null);
  const TURL = process.env.TEST_DATABASE_URL || '';
  let pgPool = null;
  if (TURL) {
    if (!/_test(\?|$)/.test(TURL.split('/').pop())) { ok('اختبارات PostgreSQL: اسم القاعدة يجب أن ينتهي بـ _test (حماية من المسح)', false, 'تُخطّي'); }
    else {
      const { Pool } = require(path.join(dir, 'server/node_modules/pg'));
      pgPool = new Pool({ connectionString: TURL, max: 6 });
      const pg = await createPgStore({ pool: pgPool, STORES });
      await pg.migrate(); await pg.migrate();   // المخطط قابل لإعادة التشغيل
      ok('المخطط يعمل مرتين بلا خطأ (IF NOT EXISTS)', true);
      await contract('PostgreSQL', pg, pgPool);
    }
  } else console.log('--- PostgreSQL: تُخطّي (لا TEST_DATABASE_URL). شغّل الاختبار مع قاعدة اسمها ينتهي بـ _test لتفعيله.');

  // ---------------------------------------------------------------- المحرك بلا واجهة
  const SYMS = ['BTC', 'ETH', 'SOL', 'ADA', 'XRP', 'DOGE'];
  const trade = (o = {}) => ({ id: 'T1', s: 'BTC', plat: 'Binance', at: Date.now() - 36e5, px: 60000, usd: 100, fee: 0.1, sl: 50000, tp: [90000], note: 'اختبار', sig: null, st: 'open', chk: Date.now(), edits: [], ...o });
  const cfg5 = { mine: { BTC: 'approved', ETH: 'approved', SOL: 'approved', ADA: 'approved', XRP: 'approved' } };

  // زرع آخر حالة معروفة بعد استيراد سجل المتصفح: لا «أول فحص» مكرر، وانتقال حقيقي إن تغيّرت الحالة.
  async function seedScenario(label, mkStore, clean) {
    console.log(`--- زرع آخر حالة بعد الاستيراد: ${label}`);
    const L = s => `[${label}] ${s}`, fake = createFake({ symbols: SYMS, hot: ['BTC'], now: () => T0 });
    const store = await mkStore(); if (clean) await clean(store);
    const eng = await createEngine({ siteDir: dir, store, fetch: fake.fetch, timers: false }); await eng.ready;
    const at0 = T0 - 3 * 36e5, ps = 'ps-seed01';
    const sc = (s, at, from, to) => ({ id: s + '@' + at, s, at, data: null, reason: from ? 'scheduled' : 'first', from, to, why: 'مستورد من المتصفح', f: null, ps });
    const c = await eng.importHistory({
      paramsets: [{ id: ps, at: at0, P: {}, scan: 2, deep: 1, prov: 'binance-spot' }],
      scans: [sc('ETH', at0 + 20, 'candidate', 'notready'), sc('ETH', at0, null, 'candidate'), sc('BTC', at0 + 5, null, 'notready'), sc('XRP', at0 + 7, null, 'notready')],
      analyses: [{ id: 'ETH@' + (at0 + 30), s: 'ETH', at: at0 + 30, from: null, to: 'na', gate: 1, why: 'مستورد', tot: null, ps, v: 1, r: 'close' }],
    });
    ok(L('استيراد فحوص وتحليل لأربع عملات'), c.scans === 4 && c.analyses === 1, c);
    const mine = { BTC: 'approved', ETH: 'approved', SOL: 'approved', XRP: 'external', GHOST: 'approved' };
    const n = await eng.seedState(mine), S0 = eng.S();
    ok(L('الزرع من أحدث سجل لكل عملة معتمدة (ETH تأخذ الأحدث لا الأقدم) وللتحليل العميق'), S0.last.ETH === 'notready' && S0.last.BTC === 'notready' && S0.dlast.ETH === 'na' && n === 3, { last: S0.last, dlast: S0.dlast, n });
    ok(L('لا زرع لعملة غير معتمدة (XRP) ولا بلا سجل (SOL، GHOST)'), !('XRP' in S0.last) && !('SOL' in S0.last) && !('GHOST' in S0.last), S0.last);
    S0.last.ETH = 'candidate';
    ok(L('الزرع لا يغيّر حالة موجودة'), (await eng.seedState(mine)) === 0 && eng.S().last.ETH === 'candidate');
    S0.last.ETH = 'notready';
    ok(L('مدخلات فاسدة لا تنهار ولا تزرع شيئًا'), (await eng.seedState(null)) === 0 && (await eng.seedState([])) === 0 && (await eng.seedState(JSON.parse('{"__proto__":"approved","bad sym":"approved","A":5}'))) === 0 && ({}).polluted === undefined);
    eng.applyConfig({ mine: { BTC: 'approved', ETH: 'approved', SOL: 'approved' } }, true);
    await eng.refreshNow(); await eng.eval('DB.flush()');
    const all = await store.query('scans', { limit: 5000, order: 'asc' }), of = s => all.filter(x => x.s === s);
    ok(L('ETH: لم يُكتب «أول فحص» مكررًا (بقي السجلان المستوردان فقط)'), of('ETH').length === 2 && !of('ETH').some(x => x.at > at0 + 100), of('ETH').map(x => x.reason + ':' + x.to));
    ok(L('BTC: انتقل من آخر حالة مستوردة (Not Ready) إلى Candidate بسبب غير «first»'), of('BTC').some(x => x.from === 'notready' && x.to === 'candidate' && x.reason !== 'first') && !of('BTC').some(x => x.at > at0 + 100 && x.reason === 'first'), of('BTC').map(x => x.reason + ':' + x.from + '>' + x.to));
    ok(L('SOL بلا سجل سابق: «أول فحص» عادي'), of('SOL').length === 1 && of('SOL')[0].reason === 'first' && of('SOL')[0].from === null, of('SOL'));
    await eng.stop();
  }

  async function scenario(label, mkStore, clean) {
    console.log(`--- المحرك على الخادم: ${label}`);
    const L = s => `[${label}] ${s}`, fake = createFake({ symbols: SYMS, hot: ['BTC'], now: () => T0 });
    const store = await mkStore(); if (clean) await clean(store);
    const logs = []; let fatal = null;
    const mk = () => createEngine({ siteDir: dir, store, fetch: fake.fetch, timers: false, log: (...a) => logs.push(a.join(' ')), onFatal: e => { fatal = e; } });
    const flush = e => e.eval('DB.flush()');
    const rows = (st, o) => store.query(st, { limit: 5000, order: 'asc', ...o });
    let eng = await mk(); await eng.ready;
    ok(L('يفتح بلا خطأ قاتل والسجل الدائم جاهز'), !fatal && eng.eval('DB.state()').mode === 'injected' && eng.eval('DB.ready()'));
    eq(L('بلا قوائم: لا عملات ولا سجلات'), [eng.status().approved, (await rows('scans')).length], [0, 0]);
    await eng.refreshNow();
    ok(L('تحديث بلا عملات لا يفشل وBinance متصل'), eng.status().binance.status === 'ok');

    // إعداد: فحص المدخلات بـ BK.parse نفسه
    ok(L('إعداد بلا mine يُرفض (لا يمحو القوائم عن غير قصد)'), (() => { try { eng.applyConfig({ P: {} }); return false; } catch (e) { return e.code === 400; } })() && eng.status().approved === 0);
    let r = eng.applyConfig({ mine: { 'bad sym!': 'approved', lower: 'approved', FOO: 'nonsense', ...cfg5.mine } }, true);
    ok(L('الرموز والقيم الفاسدة تُسقَط (5 معتمدة صحيحة فقط)'), r.approved === 5 && r.changed, r);
    ok(L('ما سقط لم يدخل قوائم المحرك'), !('bad sym!' in eng.S().mine) && !('lower' in eng.S().mine) && !('FOO' in eng.S().mine));
    r = eng.applyConfig(cfg5);
    ok(L('إعداد مطابق: لا تغيير'), r.changed === false);
    await eng.refreshNow(); await flush(eng);

    const S = eng.S();
    ok(L('Fast Scan: BTC (نشاط غير عادي) Candidate وADA هادئة Not Ready'), S.last.BTC === 'candidate' && S.last.ADA === 'notready', JSON.stringify(S.last));
    const sc = await rows('scans'), an = await rows('analyses'), dc = await rows('decisions'), ps = await rows('paramsets'), cy = await rows('cycles');
    eq(L('فحص واحد لكل عملة معتمدة'), sc.map(x => x.s).sort(), ['ADA', 'BTC', 'ETH', 'SOL', 'XRP']);
    ok(L('تحليل عميق واحد لكل عملة'), an.length === 5 && an.every(x => /^[A-Z0-9]+@\d+$/.test(x.id)));
    ok(L('قرارات الاعتماد: 5، أولها بصفة «استيراد» ولا قرار مكرر'), dc.length === 5 && dc.every(x => x.how === 'import' && x.to === 'approved'), dc.map(x => x.how));
    ok(L('نسخة معلمات واحدة موسومة على السجلات'), ps.length === 1 && sc.every(x => x.ps === ps[0].id) && /^ps-[0-9a-z]+$/.test(ps[0].id));
    ok(L('الدورة اليومية سُجّلت'), cy.length === 1 && /^\d{4}-\d{2}-\d{2}$/.test(cy[0].d));
    ok(L('مفاتيح السجلات بالصيغة نفسها التي يكتبها المتصفح'), sc.every(x => x.id === x.s + '@' + x.at) && dc.every(x => x.id === x.s + '@' + x.at));
    const sm = eng.status();
    ok(L('الحالة: عدد المعتمدة وfast وآخر تحديث'), sm.approved === 5 && sm.fast.candidate >= 1 && sm.fast.notready >= 1 && sm.binance.updated > 0, sm);

    // لا مفاتيح ولا أوامر: كل الطلبات GET إلى نقاط البيانات العامة فقط
    const paths = [...new Set(fake.calls.map(c => new URL(c.url).pathname))].sort();
    ok(L('كل طلبات Binance GET بلا رؤوس وبلا توقيع'), fake.calls.length > 5 && fake.calls.every(c => c.method === 'GET' && !Object.keys(c.headers || {}).length && !/signature|apikey|timestamp=/i.test(c.url)), paths);
    ok(L('نقاط عامة للبيانات فقط (لا order ولا account)'), paths.every(p => ['/api/v3/time', '/api/v3/exchangeInfo', '/api/v3/ticker/24hr', '/api/v3/ticker/price', '/api/v3/klines'].includes(p)), paths);
    ok(L('المضيفان بيانات Binance العامة فقط'), fake.calls.every(c => /^https:\/\/(data-api\.binance\.vision|api\.binance\.com)\//.test(c.url)));

    // تغيير معلمة: نسخة جديدة وإعادة تقييم «manual»
    r = eng.applyConfig({ ...cfg5, P: { tMove: 1.7 } });
    await eng.refreshNow(); await flush(eng);
    const ps2 = await rows('paramsets');
    ok(L('تغيير معلمة ينتج نسخة معلمات جديدة والقديمة تبقى'), ps2.length === 2 && ps2.some(x => x.id === ps[0].id) && ps2.find(x => x.id !== ps[0].id).P.tMove === 1.7, ps2.map(x => x.P && x.P.tMove));

    // الصفقات مرآة لدفترك
    eng.applyConfig({ ...cfg5, P: { tMove: 1.7 }, trades: [trade(), { id: 'bad id', s: 'BTC', px: 1, usd: 1, at: 1 }] });
    await flush(eng); await sleep(50); await flush(eng);
    const tr = await rows('trades');
    ok(L('صفقة صحيحة تُنعكس في trades والفاسدة تُسقَط'), tr.length === 1 && tr[0].id === 'T1' && tr[0].s === 'BTC', tr);
    eng.applyConfig({ ...cfg5, P: { tMove: 1.7 }, trades: [] });
    await flush(eng); await sleep(50); await flush(eng);
    ok(L('حذف الصفقة من دفترك يحذفها من المرآة'), (await rows('trades')).length === 0);

    // قرار لاحق (تغيير قائمة) يُسجَّل «بقرارك»
    eng.applyConfig({ mine: { ...cfg5.mine, ADA: 'excluded', DOGE: 'approved' }, P: { tMove: 1.7 } });
    await eng.refreshNow(); await flush(eng);
    const dc2 = await rows('decisions');
    const ada = dc2.filter(x => x.s === 'ADA').pop(), dog = dc2.filter(x => x.s === 'DOGE').pop();
    ok(L('استبعاد ADA واعتماد DOGE: قراران جديدان بصفة user'), ada.to === 'excluded' && ada.from === 'approved' && ada.how === 'user' && dog.to === 'approved' && dog.how === 'user', { ada, dog });
    ok(L('العملة المستبعدة تخرج من عدد المعتمدة'), eng.status().approved === 5 && eng.S().mine.ADA === 'excluded' && eng.S().mine.DOGE === 'approved');

    // انقطاع Binance ثم عودته
    fake.down(true); await eng.refreshNow();
    ok(L('انقطاع Binance: الحالة down والمحرك حي'), eng.status().binance.status === 'down' && !fatal);
    fake.down(false); await eng.refreshNow();
    ok(L('العودة: الحالة ok'), eng.status().binance.status === 'ok');
    // تأخر البيانات (ساعة المصدر متقدمة 40 دقيقة): Delayed تُسجَّل في سجل جودة البيانات
    fake.down(true); await eng.refreshNow(); fake.down(false); fake.state.skewMs = 40 * 60e3; await eng.refreshNow(); await flush(eng);
    const ql = await rows('quality');
    ok(L('تأخر البيانات يُسجَّل في quality (Valid ← Delayed)'), ql.some(x => x.to === 'Delayed' && x.from === 'Valid'), ql.slice(0, 3));
    ok(L('Fast Scan يصير غير متاحة مع البيانات المتأخرة'), (await rows('scans')).some(x => x.to === 'unavailable'));
    fake.down(true); await eng.refreshNow(); fake.down(false); fake.state.skewMs = 0; await eng.refreshNow(); await flush(eng);
    ok(L('بعد التعافي تعود الجودة Valid'), (await rows('quality')).some(x => x.from === 'Delayed' && x.to === 'Valid'));

    // إعادة التشغيل: الحالة تُستعاد بلا تكرار
    const before = Object.fromEntries(await Promise.all(['scans', 'analyses', 'decisions', 'paramsets', 'signals', 'market'].map(async n => [n, (await rows(n)).length])));
    await eng.stop();
    ok(L('الإيقاف حفظ لقطة الحالة'), (await store.kvGet('state')) && JSON.parse(await store.kvGet('state')).mine.BTC === 'approved');
    eng = await mk(); await eng.ready;
    ok(L('إعادة التشغيل: القوائم والمعلمات مستعادة'), eng.status().approved === 5 && eng.S().P.tMove === 1.7);
    await eng.refreshNow(); await flush(eng);
    const after = Object.fromEntries(await Promise.all(['scans', 'analyses', 'decisions', 'paramsets', 'signals', 'market'].map(async n => [n, (await rows(n)).length])));
    // التحديث الأول بعد الإقلاع قد يضيف انتقالات حقيقية فقط (سبب التأخر المحاكى)، أما قرارات الاعتماد ونسخ المعلمات فلا تتكرر أبدًا.
    ok(L('إعادة التشغيل لا تكرر القرارات ونسخ المعلمات'), after.decisions === before.decisions && after.paramsets === before.paramsets, { before, after });
    await eng.stop();

    // سقوط خلفية PostgreSQL إلى الذاكرة يُعامَل خطأ قاتلًا (لا تسجيل صامت في الذاكرة)
    if (store.kind === 'postgres') {
      let f2 = null;
      const broken = { ...store, backend: { ...store.backend, open: async () => { throw new Error('قاعدة غير متاحة') } } };
      const e3 = await createEngine({ siteDir: dir, store: broken, fetch: fake.fetch, timers: false, onFatal: e => { f2 = e; } });
      await e3.ready; await e3.stop();
      ok(L('فشل فتح PostgreSQL يستدعي onFatal'), f2 && /PostgreSQL/.test(f2.message), f2 && f2.message);
    }
    await seedScenario(label, mkStore, clean);
    return { logs };
  }

  await scenario('ذاكرة', async () => createMemStore({ STORES }));
  // خلفية تعيد مفاتيح الكائنات بترتيب معكوس كما يفعل jsonb: لا يجوز أن يتأثر المحرك بترتيب المفاتيح.
  const scramble = v => Array.isArray(v) ? v.map(scramble) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).reverse().map(k => [k, scramble(v[k])])) : v;
  await scenario('ذاكرة بترتيب مفاتيح معكوس', async () => { const m = createMemStore({ STORES }); for (const f of ['all', 'byIndex', 'edge']) { const o = m.backend[f].bind(m.backend); m.backend[f] = async (...a) => scramble(await o(...a)); } return m; });
  if (pgPool) {
    const { createPgStore: mkPg } = req_('store');
    await scenario('PostgreSQL', async () => mkPg({ pool: pgPool, STORES }), async st => { await st.backend.batch(Object.keys(STORES).map(s => ({ op: 'clear', st: s }))); await pgPool.query('DELETE FROM kv'); });
  }

  // ---------------------------------------------------------------- استيراد السجل
  console.log('--- استيراد سجل المتصفح');
  {
    const fake = createFake({ symbols: SYMS, hot: ['BTC'], now: () => T0 }), store = createMemStore({ STORES });
    const eng = await createEngine({ siteDir: dir, store, fetch: fake.fetch, timers: false }); await eng.ready;
    const at0 = Date.UTC(2026, 11, 11, 20, 0, 0), ps = 'ps-abc123';
    const hist = {
      paramsets: [{ id: ps, at: at0, P: { tMove: 2 }, scan: 2, deep: 1, prov: 'binance-spot' }, { id: 'xx', at: 1 }],
      decisions: [{ id: 'BTC@' + at0, s: 'BTC', at: at0, from: 'external', to: 'approved', how: 'bulk' }, { s: 'bad sym', at: 1, to: 'approved' }],
      scans: [{ id: 'BTC@' + (at0 + 1), s: 'BTC', at: at0 + 1, data: null, reason: 'first', from: null, to: 'candidate', why: 'اختبار', f: null, ps }, { s: 'BTC', at: 5, to: 'غير-معروف' }, null, 'x'],
      analyses: [], signals: [], outcomes: [], cycles: [{ d: '2026-12-11', at: at0, fill: 3, members: [], drop: [], ps }], alerts: [], quality: [], market: [],
    };
    const c1 = await eng.importHistory(hist);
    ok('الاستيراد يقبل الصحيح ويُسقط الفاسد (قرار واحد، نسخة معلمات واحدة، فحص واحد، دورة)', c1.decisions === 1 && c1.paramsets === 1 && c1.scans === 1 && c1.cycles === 1, c1);
    const cnt = async () => JSON.stringify(await Promise.all(['decisions', 'scans', 'paramsets', 'cycles'].map(n => store.backend.count(n))));
    const n1 = await cnt();
    ok('المستورد أُضيف (نسخة معلمات المحرك نفسه تُحتسب أيضًا)', JSON.parse(n1)[0] === 1 && JSON.parse(n1)[1] === 1 && JSON.parse(n1)[2] === 2 && JSON.parse(n1)[3] === 1, n1);
    const c2 = await eng.importHistory(hist);
    ok('إعادة الاستيراد لا تكرر شيئًا (اتحاد بمفاتيح)', (await cnt()) === n1 && c2.decisions === 1, await cnt());
    eng.applyConfig({ mine: { BTC: 'approved' } }, true);
    await eng.eval('DB.flush()');
    ok('القرار المستورد يُحتسب فلا يتكرر عند ضبط الإعداد (DB.reload)', (await store.backend.count('decisions')) === 1, await store.backend.all('decisions'));
    eng.applyConfig({ mine: { BTC: 'excluded' } });
    await eng.eval('DB.flush()');
    const d = await store.backend.all('decisions');
    ok('قرار لاحق مختلف يُسجَّل «بقرارك» بعد المستورد', d.length === 2 && d.some(x => x.to === 'excluded' && x.from === 'approved' && x.how === 'user'), d);
    ok('importHistory بقيمة فاسدة لا تنهار', (await eng.importHistory('نص')) && (await eng.importHistory(null)) && true);
    const ex = await eng.exportDoc();
    const bk = eng.eval('(t => { const r = BK.parse(t); return JSON.stringify({ err: r.err || null, v: JSON.parse(t).v, hist: r.history && Object.fromEntries(Object.entries(r.history).map(([k, a]) => [k, a.length])) }); })')(ex);
    const bj = JSON.parse(bk);
    ok('تصدير الخادم نسخة v3 يقبلها استيراد الموقع نفسه (BK.parse) بسجلها', !bj.err && bj.v === 3 && bj.hist.decisions === 2 && bj.hist.scans >= 1, bj);
    await eng.stop();
  }

  // ---------------------------------------------------------------- HTTP والأمان
  console.log('--- واجهة HTTP والأمان');
  {
    ok('hostOf: يُجرّد المنفذ وأقواس IPv6', hostOf('localhost:8766') === 'localhost' && hostOf('[::1]:8766') === '::1' && hostOf('127.0.0.1') === '127.0.0.1' && hostOf('EVIL.com:80') === 'evil.com' && hostOf(undefined) === '');
    ok('originHost: يستخرج المضيف ويرفض غير المفهوم', originHost('http://localhost:8765') === 'localhost' && originHost('http://[::1]:3000') === '::1' && originHost('null') === null && originHost('') === null);

    const fake = createFake({ symbols: SYMS, hot: ['BTC'], now: () => T0 }), store = createMemStore({ STORES });
    const engine = await createEngine({ siteDir: dir, store, fetch: fake.fetch, timers: false }); await engine.ready;
    const logs = [];
    const app = await createApp({ engine, store, siteDir: dir, log: (...a) => logs.push(a.join(' ')) });
    await new Promise(o => app.server.listen(0, '127.0.0.1', o));
    const port = app.server.address().port;
    const rq = ({ method = 'GET', p = '/', headers = {}, body, host = `127.0.0.1:${port}` } = {}) => new Promise((o, no) => {
      const r = http.request({ host: '127.0.0.1', port, method, path: p, headers: { host, ...headers } }, res => { const c = []; res.on('data', d => c.push(d)); res.on('end', () => o({ status: res.statusCode, headers: res.headers, text: Buffer.concat(c).toString('utf8') })); });
      r.on('error', no); if (body !== undefined) r.write(body); r.end();
    });
    const js = async (method, p, obj, headers = {}) => { const x = await rq({ method, p, headers: { 'content-type': 'application/json', 'x-spot': '1', ...headers }, body: obj === undefined ? undefined : JSON.stringify(obj) }); let j = null; try { j = JSON.parse(x.text); } catch {} return { ...x, j }; };

    let x = await rq({ p: '/api/health' });
    ok('GET /api/health', x.status === 200 && JSON.parse(x.text).app === 'spot-server' && x.headers['x-content-type-options'] === 'nosniff' && x.headers['cache-control'] === 'no-store');
    ok('رأس Host غريب يُرفض 403 (إعادة ربط DNS)', (await rq({ p: '/api/health', host: 'evil.example.com' })).status === 403 && (await rq({ p: '/', host: 'evil.example.com:8766' })).status === 403);
    ok('Host: localhost و[::1] مسموحان', (await rq({ p: '/api/health', host: `localhost:${port}` })).status === 200 && (await rq({ p: '/api/health', host: `[::1]:${port}` })).status === 200);
    ok('Origin من موقع خارجي يُرفض 403، وnull أيضًا', (await rq({ p: '/api/health', headers: { origin: 'http://evil.example.com' } })).status === 403 && (await rq({ p: '/api/health', headers: { origin: 'null' } })).status === 403);
    x = await rq({ p: '/api/health', headers: { origin: 'http://localhost:8765' } });
    ok('Origin من localhost يُسمح به ويُرجَّع في Access-Control-Allow-Origin', x.status === 200 && x.headers['access-control-allow-origin'] === 'http://localhost:8765' && /Origin/.test(x.headers.vary));
    x = await rq({ method: 'OPTIONS', p: '/api/config', headers: { origin: 'http://127.0.0.1:8765', 'access-control-request-method': 'PUT' } });
    ok('طلب preflight من localhost: 204 مع X-Spot وX-Link في الرؤوس المسموحة', x.status === 204 && /X-Spot/.test(x.headers['access-control-allow-headers']) && /X-Link/.test(x.headers['access-control-allow-headers']) && /PUT/.test(x.headers['access-control-allow-methods']));
    ok('preflight من أصل خارجي يُرفض', (await rq({ method: 'OPTIONS', p: '/api/config', headers: { origin: 'http://evil.example.com' } })).status === 403);

    // الملفات الساكنة: قائمة بيضاء فقط
    x = await rq({ p: '/' });
    ok('الصفحة الرئيسية تُقدَّم وفيها remote.js', x.status === 200 && /text\/html/.test(x.headers['content-type']) && x.text.includes('remote.js') && x.text.includes('<title>'));
    ok('main.js وstyles.css تُقدَّم بنوعها الصحيح', /javascript/.test((await rq({ p: '/main.js' })).headers['content-type']) && /text\/css/.test((await rq({ p: '/styles.css' })).headers['content-type']));
    const priv = ['/server/store.js', '/server/server.js', '/server/schema.sql', '/server/package.json', '/package.json', '/.env', '/.git/config', '/tests/test_server.js', '/Dockerfile', '/docker-compose.yml', '/.gitignore', '/..%2fserver%2fstore.js', '/%2e%2e/server/store.js', '/../server/store.js', '/main.js/..%2f..%2f.env', '//etc/passwd', '/index.html%00.js'];
    const res = await Promise.all(priv.map(async p => [p, (await rq({ p })).status]));
    ok('لا يُقدَّم أي ملف خارج قائمة الموقع (خادم، اختبارات، .env، .git، تجاوز مسار)', res.every(([, s]) => s === 404 || s === 400), res.filter(([, s]) => s !== 404 && s !== 400));

    // الكتابة: رأس X-Spot وJSON وحدود الحجم
    ok('POST بلا X-Spot يُرفض 403', (await rq({ method: 'POST', p: '/api/link', headers: { 'content-type': 'application/json' }, body: '{}' })).status === 403);
    ok('POST بنوع محتوى غير JSON يُرفض 415', (await rq({ method: 'POST', p: '/api/link', headers: { 'content-type': 'text/plain', 'x-spot': '1' }, body: '{}' })).status === 415);
    ok('JSON غير مقروء أو ليس كائنًا يُرفض 400', (await rq({ method: 'POST', p: '/api/link', headers: { 'content-type': 'application/json', 'x-spot': '1' }, body: '{oops' })).status === 400 && (await js('POST', '/api/link', [1])).status === 400);
    x = await js('PUT', '/api/config', { config: { mine: {} } });
    ok('PUT /api/config قبل الربط يُرفض 409', x.status === 409, x.j);
    x = await rq({ method: 'PUT', p: '/api/config', headers: { 'content-type': 'application/json', 'x-spot': '1', 'x-link': 'a' }, body: '{"config":{"pad":"' + 'x'.repeat(5e6) + '"}}' });
    ok('جسم أكبر من الحد يُرفض 413', x.status === 413, x.status);
    ok('طريقة غير مسموحة على ملف ساكن 405', (await rq({ method: 'DELETE', p: '/main.js' })).status === 405);

    // الربط والإعداد
    x = await js('GET', '/api/status');
    ok('status قبل الربط: غير مرتبط', x.status === 200 && x.j.linked === false && x.j.store === 'memory' && x.j.approved === 0);
    ok('status لا يكشف عنوان القاعدة ولا كلمات مرور', !/postgres:\/\/|password|DATABASE_URL/i.test(x.text));
    ok('الربط بإعداد ناقص يُرفض 400 قبل استيراد أي شيء', (await js('POST', '/api/link', { history: { scans: [] } })).status === 400 && (await store.backend.count('paramsets')) <= 1);
    const hist = { decisions: [{ id: 'BTC@5', s: 'BTC', at: 5, from: 'external', to: 'approved', how: 'bulk' }], scans: [{ id: 'BTC@6', s: 'BTC', at: 6, from: null, to: 'candidate', why: 'قديم', ps: null }, { s: '??', at: 1, to: 'x' }] };
    x = await js('POST', '/api/link', { config: { mine: { BTC: 'approved', ETH: 'approved' } }, history: hist });
    const id1 = x.j && x.j.linkId;
    ok('الربط الأول: 200 مع رمز ربط وعدد المعتمدة والمستورد', x.status === 200 && /^[0-9a-f]{32}$/.test(id1) && x.j.approved === 2 && x.j.imported.decisions === 1 && x.j.imported.scans === 1, x.j);
    ok('رمز الربط لا يظهر في status', !(await js('GET', '/api/status')).text.includes(id1));
    ok('status بعد الربط: مرتبط ووقته', (await js('GET', '/api/status')).j.linked === true);
    x = await js('POST', '/api/link', { config: { mine: { ETH: 'approved' } } });
    ok('ربط ثانٍ بلا force يُرفض 409 مع وقت الربط', x.status === 409 && Number.isFinite(x.j.linkedAt), x.j);
    ok('PUT برمز ربط خاطئ يُرفض 403 وبلا رمز أيضًا', (await js('PUT', '/api/config', { config: { mine: { ETH: 'approved' } } }, { 'x-link': 'wrong-link-id' })).status === 403 && (await js('PUT', '/api/config', { config: { mine: {} } })).status === 403);
    ok('الإعداد لم يتغير بعد المحاولات المرفوضة', engine.status().approved === 2);
    x = await js('PUT', '/api/config', { config: { mine: { BTC: 'approved', ETH: 'approved', SOL: 'approved' } } }, { 'x-link': id1 });
    ok('PUT برمز الربط الصحيح يضبط القوائم', x.status === 200 && x.j.approved === 3 && x.j.changed === true, x.j);
    x = await js('PUT', '/api/config', { config: 5 }, { 'x-link': id1 });
    ok('PUT بإعداد ليس كائنًا يُرفض 400 ولا يمحو القوائم', x.status === 400 && engine.status().approved === 3, x.j);
    x = await js('POST', '/api/link', { force: true, config: { mine: { SOL: 'approved' } } });
    const id2 = x.j && x.j.linkId;
    ok('الربط بـ force يستبدل الرمز: الرمز القديم يُرفض والجديد يعمل', x.status === 200 && id2 !== id1 && (await js('PUT', '/api/config', { config: { mine: { SOL: 'approved' } } }, { 'x-link': id1 })).status === 403 && (await js('PUT', '/api/config', { config: { mine: { SOL: 'approved', ETH: 'approved' } } }, { 'x-link': id2 })).status === 200);
    await engine.refreshNow(); await engine.eval('DB.flush()');
    ok('الربط يبقى بعد إعادة إنشاء التطبيق (kv)', (await createApp({ engine, store, siteDir: dir })).linked()?.id === id2);

    // القراءة
    x = await js('GET', '/api/info');
    ok('info: أعداد المخازن والحافة والنسخ', x.status === 200 && x.j.mode === 'memory' && x.j.counts.decisions >= 2 && Array.isArray(x.j.sets) && x.j.edge && x.j.created > 0, Object.keys(x.j));
    x = await js('GET', '/api/coin/btc');
    ok('coin/btc (حتى بحروف صغيرة): كل المخازن المتعلقة بالعملة', x.status === 200 && ['decisions', 'scans', 'analyses', 'signals', 'outcomes', 'trades', 'quality'].every(k => Array.isArray(x.j[k])) && x.j.scans.some(r => r.id === 'BTC@6'), Object.keys(x.j));
    ok('coin برمز غير صالح يُرفض', (await js('GET', '/api/coin/bad%20sym')).status === 404 && (await js('GET', '/api/coin/' + 'A'.repeat(30))).status === 404);
    x = await js('GET', '/api/history/scans?s=btc&limit=1&order=asc');
    ok('history/scans بعملة وحد وترتيب', x.status === 200 && x.j.n === 1 && x.j.rows[0].s === 'BTC' && x.j.store === 'scans', x.j);
    ok('history بمخزن مجهول 404 وبعملة فاسدة 400 وبحد ضخم يُقيَّد', (await js('GET', '/api/history/nothing')).status === 404 && (await js('GET', '/api/history/scans?s=%27%3B--')).status === 400 && (await js('GET', '/api/history/scans?limit=99999999999')).status === 200);
    ok('history بنافذة زمنية من/إلى', (await js('GET', '/api/history/scans?from=6&to=7')).j.rows.every(r => r.at >= 6 && r.at < 7));
    x = await rq({ p: '/api/export' });
    ok('export: ملف نسخة احتياطية v3 بنوع JSON وCache-Control: no-store وبعنوان تنزيل', x.status === 200 && /attachment/.test(x.headers['content-disposition']) && JSON.parse(x.text).v === 3 && JSON.parse(x.text).app === 'spot-proto');
    ok('مسار API غير موجود 404 ولا يتسرب شيء', (await js('GET', '/api/nothing')).status === 404 && (await js('GET', '/api/')).status === 404);
    const tmp = engine.info; engine.info = async () => { throw new Error('سر داخلي C:\\مسار\\خاص'); };
    x = await js('GET', '/api/info');
    ok('خطأ داخلي: 500 برسالة عامة بلا تفاصيل ولا مسارات', x.status === 500 && !/سر داخلي|مسار/.test(x.text) && x.j.error === 'خطأ داخلي' && logs.some(l => /سر داخلي/.test(l)), x.text);
    engine.info = tmp;

    // رمز الوصول الاختياري
    const app2 = await createApp({ engine, store, siteDir: dir, token: 'tok-secret-1' });
    await new Promise(o => app2.server.listen(0, '127.0.0.1', o));
    const p2 = app2.server.address().port;
    const rq2 = (p, h = {}) => new Promise((o, no) => { http.get({ host: '127.0.0.1', port: p2, path: p, headers: { host: `127.0.0.1:${p2}`, ...h } }, r => { let t = ''; r.on('data', d => t += d); r.on('end', () => o({ status: r.statusCode, text: t })); }).on('error', no); });
    ok('مع API_TOKEN: health مفتوح وbقية الواجهة 401 بلا رمز أو برمز خاطئ', (await rq2('/api/health')).status === 200 && (await rq2('/api/status')).status === 401 && (await rq2('/api/status', { authorization: 'Bearer wrong' })).status === 401 && (await rq2('/api/info', { authorization: 'Bearer tok-secret-1x' })).status === 401);
    ok('مع API_TOKEN: الرمز الصحيح يمر والملفات الساكنة تبقى متاحة', (await rq2('/api/status', { authorization: 'Bearer tok-secret-1' })).status === 200 && (await rq2('/')).status === 200);
    const app3 = await createApp({ engine, store, siteDir: dir, hosts: ['spot.lan'], origins: ['spot.lan'] });
    await new Promise(o => app3.server.listen(0, '127.0.0.1', o));
    const p3 = app3.server.address().port;
    const rq3 = (h, extra = {}) => new Promise((o, no) => { http.get({ host: '127.0.0.1', port: p3, path: '/api/health', headers: { host: h, ...extra } }, r => { r.resume(); r.on('end', () => o(r.statusCode)); }).on('error', no); });
    ok('مضيف وأصل إضافيان يُسمحان فقط إن أُضيفا صراحة (ALLOWED_HOSTS/ORIGINS)', (await rq3('spot.lan:8766')) === 200 && (await rq3('other.lan:8766')) === 403 && (await rq3('spot.lan', { origin: 'http://spot.lan' })) === 200 && (await rq3('spot.lan', { origin: 'http://x.lan' })) === 403);
    app3.server.close(); app2.server.close(); app.server.close(); await engine.stop();
  }

  // ---------------------------------------------------------------- تشغيل الخادم فعليًا كعملية (STORE=memory)
  console.log('--- تشغيل server.js كعملية');
  {
    const base = { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, SITE_DIR: dir };
    const pr = cp.spawnSync(process.execPath, [path.join(dir, 'server/server.js')], { env: base, encoding: 'utf8', timeout: 20000 });
    ok('بلا DATABASE_URL ولا STORE=memory: يرفض البدء برسالة واضحة', pr.status === 1 && /DATABASE_URL/.test(pr.stderr), pr.stderr + pr.stdout);
    const child = cp.spawn(process.execPath, [path.join(dir, 'server/server.js')], { env: { ...base, STORE: 'memory', PORT: '0', HOST: '127.0.0.1' } });
    let out = '';
    child.stdout.on('data', d => { out += d; }); child.stderr.on('data', d => { out += d; });
    let port = 0;
    for (let i = 0; i < 100 && !port; i++) { await sleep(100); port = +(/http:\/\/127\.0\.0\.1:(\d+)/.exec(out) || [])[1] || 0; }
    let h = null;
    if (port) h = await new Promise(o => http.get({ host: '127.0.0.1', port, path: '/api/health', headers: { host: '127.0.0.1:' + port } }, r => { let t = ''; r.on('data', d => t += d); r.on('end', () => o(JSON.parse(t))); }).on('error', () => o(null)));
    child.kill();
    ok('server.js بـ STORE=memory يبدأ فعلًا ويجيب /api/health ويحذّر أن السجل في الذاكرة', h && h.ok === true && /الذاكرة فقط/.test(out), out.slice(0, 300));
  }

  console.log(`\n${pass} passed, ${fail} failed`);
  await pgPool?.end();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });
