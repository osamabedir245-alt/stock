'use strict';
// خادم الموقع والسجل الدائم: يقدّم ملفات الموقع نفسها، ويشغّل المحرك (host.js) باستمرار، ويفتح واجهة قراءة وربط صغيرة (JSON).
// الأمان الافتراضي: يستمع على 127.0.0.1 فقط (في Docker يُنشر المنفذ على 127.0.0.1 من الجهاز). لا مفاتيح تداول ولا أوامر في أي مكان.
//   - يُرفض أي طلب رأس Host فيه غير localhost/127.0.0.1/::1 (ما لم يُضَف في ALLOWED_HOSTS): يمنع هجوم إعادة ربط DNS.
//   - CORS لأصول localhost فقط (ما لم تُضَف في ALLOWED_ORIGINS)، والعمليات الكاتبة تشترط الرأس X-Spot: 1 وJSON.
//   - API_TOKEN (اختياري): إن وُضع صار كل /api عدا /api/health يشترط Authorization: Bearer.
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const { createEngine, scripts, storesOf, SYM } = require('./host');
const { createPgStore, createMemStore, clamp } = require('./store');
const { createNotifier } = require('./notify');

const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8' };
const LOCAL = new Set(['localhost', '127.0.0.1', '::1']);
const MAX = { small: 1e6, link: 120e6 };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const csv = s => String(s || '').split(',').map(x => x.trim().toLowerCase()).filter(Boolean);
const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };
const fail = (code, msg, extra) => Object.assign(new Error(msg), { code, extra });

// اسم المضيف من رأس Host (مع إزالة المنفذ وأقواس IPv6).
const hostOf = h => { h = String(h || '').toLowerCase(); return h.startsWith('[') ? h.slice(1, h.indexOf(']')) : h.replace(/:\d+$/, ''); };
const originHost = o => { try { return new URL(o).hostname.replace(/^\[|\]$/g, '').toLowerCase(); } catch { return null; } };

async function createApp({ engine, store, siteDir, token = '', hosts = [], origins = [], log = () => {}, notifier = null }) {
  const okHosts = new Set([...LOCAL, ...hosts]), okOrigins = new Set([...LOCAL, ...origins]);
  const files = new Set(['index.html', 'styles.css', ...scripts(siteDir, true)]);   // ما يُقدَّم ساكنًا: لا شيء غيره (لا server ولا tests ولا .git)
  let link = null;
  try { link = JSON.parse((await store.kvGet('link')) || 'null'); } catch { link = null; }

  const send = (res, code, body, type = 'application/json; charset=utf-8', extra = {}) => {
    const data = typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body);
    res.writeHead(code, { 'Content-Type': type, 'Content-Length': Buffer.byteLength(data), 'Cache-Control': type.startsWith('application/json') ? 'no-store' : 'no-cache', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY', ...extra });
    res.end(data);
  };
  // عند تجاوز الحد نكفّ عن التجميع ونردّ 413 فورًا؛ يتولى Node تجاهل ما تبقى من الجسم دون أن نقطع الاتصال قبل وصول الرد.
  const readBody = (req, res, max) => new Promise((ok, no) => {
    const chunks = []; let n = 0, over = false;
    req.on('data', c => { if (over) return; n += c.length; if (n > max) { over = true; chunks.length = 0; no(fail(413, 'الطلب أكبر من المسموح')); } else chunks.push(c); });
    req.on('end', () => ok(Buffer.concat(chunks).toString('utf8')));
    req.on('error', no);
  });
  const jsonBody = async (req, res, max) => {
    if (req.headers['x-spot'] !== '1') throw fail(403, 'طلب مرفوض: الرأس X-Spot مفقود');
    if (!/^application\/json\b/i.test(req.headers['content-type'] || '')) throw fail(415, 'يجب أن يكون المحتوى JSON');
    try { const v = JSON.parse(await readBody(req, res, max)); if (!v || typeof v !== 'object' || Array.isArray(v)) throw 0; return v; }
    catch (e) { if (e?.code) throw e; throw fail(400, 'JSON غير مقروء'); }
  };
  const dbOk = async () => { try { await Promise.race([store.ping(), sleep(2000).then(() => { throw 0; })]); return true; } catch { return false; } };
  const num = v => (v == null || v === '' ? undefined : Number(v));

  async function api(req, res, url) {
    const m = req.method, p = url.pathname;
    if (m === 'GET' && p === '/api/health') return send(res, 200, { ok: true, app: 'spot-server', v: 1, db: await dbOk() });
    if (token && !same((req.headers.authorization || '').replace(/^Bearer\s+/i, ''), token)) throw fail(401, 'يلزم رمز الوصول');

    if (m === 'GET' && p === '/api/status') { await engine.ready; return send(res, 200, { app: 'spot-server', v: 1, linked: !!link, linkedAt: link?.at ?? null, store: store.kind, ...engine.status(), notify: notifier ? notifier.status() : { on: false } }); }
    if (m === 'GET' && p === '/api/info') return send(res, 200, await engine.info());
    let mt;
    if (m === 'GET' && (mt = /^\/api\/coin\/([A-Za-z0-9]{1,20})$/.exec(p))) return send(res, 200, await engine.coin(mt[1].toUpperCase()));
    if (m === 'GET' && (mt = /^\/api\/history\/([a-z]+)$/.exec(p))) {
      const st = mt[1];
      if (!Object.prototype.hasOwnProperty.call(engine.stores, st)) throw fail(404, 'مخزن غير معروف');
      const s = url.searchParams.get('s');
      if (s && !SYM.test(s.toUpperCase())) throw fail(400, 'رمز غير صالح');
      const rows = await store.query(st, { s: s && s.toUpperCase(), from: num(url.searchParams.get('from')), to: num(url.searchParams.get('to')), limit: clamp(url.searchParams.get('limit'), 1, 5000, 500), order: url.searchParams.get('order') });
      return send(res, 200, { store: st, n: rows.length, rows });
    }
    if (m === 'GET' && p === '/api/export') {
      const doc = await engine.exportDoc();
      return send(res, 200, doc, 'application/json; charset=utf-8', { 'Content-Disposition': `attachment; filename="spot-server-backup-${new Date().toISOString().slice(0, 10)}.json"` });
    }
    // الربط الأول (أو الاستيلاء بـ force): يستورد سجل المتصفح (اتحاد بلا استبدال) ثم يضبط القوائم، ويعطي رمز ربط يلزم لكل تحديث لاحق للقوائم.
    if (m === 'POST' && p === '/api/link') {
      const b = await jsonBody(req, res, MAX.link);
      engine.checkConfig(b.config);   // قبل استيراد أي شيء
      if (link && !b.force) throw fail(409, 'الخادم مرتبط بمتصفح آخر', { linkedAt: link.at });
      const imported = b.history ? await engine.importHistory(b.history) : {};
      await engine.seedState(b.config.mine);   // آخر حالة معروفة من السجل المستورد: لا «أول فحص» مكرر
      const r = engine.applyConfig(b.config, true);
      link = { id: crypto.randomBytes(16).toString('hex'), at: Date.now() };
      await store.kvPut('link', JSON.stringify(link));
      log(`رُبط الخادم بمتصفح (المعتمدة: ${r.approved}، السجلات المستوردة: ${Object.values(imported).reduce((a, b) => a + b, 0)})`);
      return send(res, 200, { ok: true, linkId: link.id, linkedAt: link.at, approved: r.approved, imported });
    }
    // إشعار تجريبي ثابت النص إلى هاتفك. إن كان الخادم مرتبطًا فيلزم رمز الربط كتعديل القوائم.
    if (m === 'POST' && p === '/api/notify/test') {
      await jsonBody(req, res, MAX.small);
      if (!notifier) throw fail(409, 'الإشعارات غير مفعّلة في الخادم (NTFY_TOPIC غير مضبوط)');
      if (link && !same(req.headers['x-link'] || '', link.id)) throw fail(403, 'الخادم مرتبط بمتصفح آخر', { linkedAt: link.at });
      try { await notifier.test(); } catch (e) { throw fail(e.code === 429 ? 429 : 502, e.message); }
      return send(res, 200, { ok: true });
    }
    if (m === 'PUT' && p === '/api/config') {
      const b = await jsonBody(req, res, MAX.small * 4);
      if (!link) throw fail(409, 'الخادم غير مرتبط بعد');
      if (!same(req.headers['x-link'] || '', link.id)) throw fail(403, 'الخادم مرتبط بمتصفح آخر', { linkedAt: link.at });
      const r = engine.applyConfig(b.config, false);
      return send(res, 200, { ok: true, approved: r.approved, changed: r.changed });
    }
    throw fail(404, 'غير موجود');
  }

  const handler = async (req, res) => {
    try {
      if (!okHosts.has(hostOf(req.headers.host))) throw fail(403, 'مضيف غير مسموح');
      const url = new URL(req.url, 'http://local');
      const origin = req.headers.origin;
      if (origin) {
        if (!okOrigins.has(originHost(origin))) throw fail(403, 'أصل غير مسموح');
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
      }
      if (req.method === 'OPTIONS') return send(res, 204, '', 'text/plain', { 'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type, X-Spot, X-Link, Authorization', 'Access-Control-Max-Age': '600' });
      const p = url.pathname;
      if (p.startsWith('/api/')) return await api(req, res, url);
      if (req.method !== 'GET' && req.method !== 'HEAD') throw fail(405, 'طريقة غير مسموحة');
      const name = p === '/' ? 'index.html' : p.slice(1);
      if (!files.has(name)) throw fail(404, 'غير موجود');
      const body = await fs.promises.readFile(path.join(siteDir, name));
      return send(res, 200, req.method === 'HEAD' ? '' : body, MIME[path.extname(name)] || 'application/octet-stream');
    } catch (e) {
      if (res.headersSent) return res.destroy();
      if (!e.code || typeof e.code !== 'number') { log('خطأ داخلي:', e.stack || e.message); return send(res, 500, { error: 'خطأ داخلي' }); }
      send(res, e.code, { error: e.message, ...(e.extra || {}) });
    }
  };
  return { handler, server: http.createServer(handler), linked: () => link };
}

async function main(env = process.env) {
  const log = (...a) => console.log(new Date().toISOString(), ...a);
  const portOf = v => (/^\d{1,5}$/.test(String(v ?? '').trim()) && +v <= 65535 ? +v : 8766);   // 0 = منفذ مؤقت يختاره النظام (للاختبار)
  const cfg = { port: portOf(env.PORT), host: env.HOST || '127.0.0.1', siteDir: path.resolve(env.SITE_DIR || path.join(__dirname, '..')), url: env.DATABASE_URL || '',
    memory: env.STORE === 'memory', token: env.API_TOKEN || '', hosts: csv(env.ALLOWED_HOSTS), origins: csv(env.ALLOWED_ORIGINS), retain: +env.RETAIN_DAYS || 0 };
  if (!cfg.url && !cfg.memory) { console.error('لم يُحدَّد DATABASE_URL (أو STORE=memory للتجربة فقط).'); process.exit(1); }
  const STORES = storesOf(cfg.siteDir);
  let store;
  if (cfg.memory) { store = createMemStore({ STORES }); log('تحذير: السجل في الذاكرة فقط ولن يبقى بعد الإيقاف (STORE=memory).'); }
  else {
    const { Pool } = require('pg');
    const pool = new Pool({ connectionString: cfg.url, max: 8, idleTimeoutMillis: 30000, connectionTimeoutMillis: 5000 });
    pool.on('error', e => log('خطأ اتصال في مجمع PostgreSQL:', e.message));
    for (let i = 0; ; i++) {
      try { await pool.query('SELECT 1'); break; }
      catch (e) { if (i >= 30) throw e; log(`بانتظار PostgreSQL… (${e.code || e.message})`); await sleep(2000); }
    }
    store = await createPgStore({ pool, STORES });
    await store.migrate();
    log('اتصلت قاعدة PostgreSQL وجُهّز المخطط.');
  }
  const engine = await createEngine({ siteDir: cfg.siteDir, store, log, retainDays: cfg.retain, onFatal: e => { log('خطأ قاتل:', e.message); process.exit(1); } });
  let notifier = null;
  if (env.NTFY_TOPIC) {
    try { notifier = createNotifier({ engine, topic: env.NTFY_TOPIC, url: env.NTFY_URL, kinds: csv(env.NTFY_KINDS), log }); }
    catch (e) { console.error('إعداد الإشعارات غير صالح:', e.message); process.exit(1); }
  }
  const app = await createApp({ engine, store, siteDir: cfg.siteDir, token: cfg.token, hosts: cfg.hosts, origins: cfg.origins, log, notifier });
  await new Promise((ok, no) => { app.server.once('error', no); app.server.listen(cfg.port, cfg.host, ok); });
  log(`الخادم يعمل على http://${cfg.host}:${app.server.address().port} (${store.kind}${cfg.token ? '، برمز وصول' : ''})`);

  if (notifier) { notifier.start().catch(e => log('تعذر بدء الإشعارات:', e?.message || e)); log(`إشعارات الهاتف عبر ntfy مفعّلة (الأنواع: ${notifier.status().kinds.join('، ')})`); }
  const beat = setInterval(() => { try { const s = engine.status(); log(`نبضة: ${s.approved} عملة معتمدة، Binance ${s.binance.status}، إشارات نشطة ${s.signals.active}، بانتظار الكتابة ${s.pending}`); } catch {} }, 10 * 60e3);
  beat.unref();
  let closing = false;
  const stop = async sig => {
    if (closing) return; closing = true;
    log(`إيقاف (${sig})…`);
    notifier?.stop();
    app.server.close(); app.server.closeAllConnections?.();
    try { await engine.stop(); await store.close(); } catch (e) { log('خطأ عند الإيقاف:', e.message); }
    process.exit(0);
  };
  process.on('SIGTERM', () => stop('SIGTERM')); process.on('SIGINT', () => stop('SIGINT'));
  process.on('unhandledRejection', e => log('وعد مرفوض غير معالج:', e?.stack || e));
  return { app, engine, store, stop };
}

if (require.main === module) main().catch(e => { console.error('تعذر بدء الخادم:', e.message); process.exit(1); });
module.exports = { createApp, main, hostOf, originHost };
