// اختبار مهلة الطلبات والتحويل بين مضيفي Binance (بمحاكاة fetch، بلا شبكة حقيقية).
const fs = require('fs'), vm = require('vm'), dir = process.argv[2];
const calls = [];
let mode = 'hang0';   // hang0: المضيف الأول يعلّق، ok: كلاهما سليم، bad400: رمز غير صالح، http500: الأول يعطي 500
const mockFetch = (url, { signal } = {}) => {
  const host = url.includes('data-api') ? 0 : 1; calls.push({ host, at: Date.now() });
  const ok = body => Promise.resolve({ status: 200, ok: true, json: async () => body });
  const body = url.includes('/klines') ? [[1e12, '1', '2', '0.5', '1.5', '10', 1e12 + 899999, '15', 5]] : { serverTime: Date.now() };
  if (mode === 'bad400') return Promise.resolve({ status: 400, ok: false, json: async () => ({}) });
  if (host === 0 && mode === 'hang0') return new Promise((_, rej) => signal.addEventListener('abort', () => rej(Object.assign(new Error('aborted'), { name: 'AbortError' }))));
  if (host === 0 && mode === 'http500') return Promise.resolve({ status: 500, ok: false, json: async () => ({}) });
  return ok(body);
};
const ctx = { console, Date, Math, Number, JSON, Object, Array, String, Set, Map, Promise, setTimeout, clearTimeout, AbortController, fetch: mockFetch, encodeURIComponent };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(dir + '/binance.js', 'utf8'), ctx, { filename: 'binance.js' });
const BN = vm.runInContext('BN', ctx);
let pass = 0, fail = 0; const ok = (n, c, x) => { c ? pass++ : fail++; console.log((c ? 'ok   ' : 'FAIL ') + n, c ? '' : (x ?? '')); };
(async () => {
  mode = 'hang0';
  let t0 = Date.now(), k = await BN.klines('BTC', '15m'), d1 = Date.now() - t0;
  ok('مضيف معلّق: نتيجة من المضيف الثاني بعد المهلة (~10 ث)', k.rows.length === 1 && d1 >= 9500 && d1 < 12500, d1);
  ok('الطلب الأول جرّب المضيف 0 ثم 1', calls[0].host === 0 && calls[1].host === 1, calls.map(c => c.host));
  calls.length = 0; t0 = Date.now(); await BN.klines('ETH', '15m'); const d2 = Date.now() - t0;
  ok('الطلب التالي يذهب مباشرة للمضيف السليم بلا انتظار', d2 < 300 && calls.length === 1 && calls[0].host === 1, { d2, calls: calls.map(c => c.host) });
  mode = 'ok'; calls.length = 0; await BN.klines('SOL', '15m');
  ok('المضيف المعلّق يبقى مؤجلًا (لا يُجرَّب أولًا) خلال دقيقة', calls[0].host === 1, calls.map(c => c.host));
  mode = 'bad400';
  let bad = null; try { await BN.klines('ZZZ', '15m'); } catch (e) { bad = e; }
  ok('رمز غير صالح 400 يُرمى كخطأ bad ولا يُجرَّب المضيف الآخر', bad && bad.bad === true, bad && bad.message);
  mode = 'http500'; calls.length = 0; ctx.__x = 1;
  // مضيف جديد: نعيد تحميل الوحدة لإعادة ضبط التأجيل
  const ctx2 = { ...ctx }; vm.createContext(ctx2); vm.runInContext(fs.readFileSync(dir + '/binance.js', 'utf8'), ctx2, { filename: 'binance.js' });
  const BN2 = vm.runInContext('BN', ctx2); calls.length = 0;
  const k2 = await BN2.klines('BTC', '15m');
  ok('HTTP 500 من المضيف الأول يحوّل فورًا للثاني', k2.rows.length === 1 && calls.length === 2 && calls[1].host === 1, calls.map(c => c.host));
  mode = 'ok'; calls.length = 0; await BN2.klines('BTC', '15m');
  ok('وبعد الفشل يبدأ بالثاني خلال فترة التأجيل', calls.length === 1 && calls[0].host === 1, calls.map(c => c.host));
  console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
