'use strict';
// اختبار ذاكرة الشموع (cache.js): الحفظ والقراءة، رفض ما لا يجتاز فحص الجودة (Valid)، حذف الفاسد وغير المطلوب، عدم الكتابة المكررة،
// تجاهل العطل بلا أثر، وربطها بـ index.html وmain.js والحاوية. لا شبكة ولا متصفح: IndexedDB مزيّفة صغيرة في هذا الملف.
// تشغيل: node tests/test_cache.js <مجلد crypto-app>
const fs = require('fs'), path = require('path'), vm = require('vm');
const dir = path.resolve(process.argv[2] || path.join(__dirname, '..'));
let pass = 0, fail = 0;
const ok = (name, c, extra) => { if (c) { pass++; console.log('ok   ' + name); } else { fail++; console.log('FAIL ' + name, extra === undefined ? '' : JSON.stringify(extra)); } };
const read = f => fs.readFileSync(path.join(dir, f), 'utf8');

const ctx = { console, setTimeout, clearTimeout, fetch: () => Promise.reject(new Error('no net')), AbortController, URL, Intl };
vm.createContext(ctx);
const BN = vm.runInContext(read('binance.js') + ';BN', ctx);
const CCmod = vm.runInContext(read('cache.js') + ';CC', ctx);   // بلا indexedDB في هذه البيئة: الوحدة الجاهزة يجب أن تكون خاملة

// IndexedDB مزيّفة تكفي ما يستعمله cache.js: open/upgrade، transaction، getAll/getAllKeys/put/delete/clear.
function fakeIDB({ failOpen = false } = {}) {
  const data = new Map(); let made = false;
  const reqOf = fn => { const r = {}; setTimeout(() => { try { r.result = fn(); r.onsuccess && r.onsuccess(); } catch (e) { r.error = e; r.onerror && r.onerror(); } }, 0); return r; };
  const store = { getAllKeys: () => reqOf(() => [...data.keys()]), getAll: () => reqOf(() => [...data.values()].map(v => structuredClone(v))),
    put: (v, k) => { data.set(k, structuredClone(v)); }, delete: k => { data.delete(k); }, clear: () => { data.clear(); } };
  const db = { objectStoreNames: { contains: () => made }, createObjectStore: () => { made = true; }, transaction: () => { const t = { objectStore: () => store }; setTimeout(() => t.oncomplete && t.oncomplete(), 3); return t; } };
  let opens = 0;
  return { data, get opens() { return opens; }, open: () => { opens++; const r = {}; setTimeout(() => { if (failOpen) { r.error = new Error('denied'); r.onerror && r.onerror(); return; } r.result = db; r.onupgradeneeded && r.onupgradeneeded(); r.onsuccess && r.onsuccess(); }, 0); return r; } };
}

const TF = BN.TF, NOW = Date.now();
// سلسلة شموع متصلة تنتهي آخر شمعة مكتملة فيها قبل `agoBuckets` حدود إطار من الآن.
function series(tf, agoBuckets = 0, n = 200) {
  const end = Math.floor(NOW / TF[tf]) * TF[tf] - agoBuckets * TF[tf], rows = [];
  for (let i = n - 1; i >= 0; i--) {
    const t = end - (i + 1) * TF[tf], o = 100 + (i % 7), c = o + (i % 2 ? 0.4 : -0.3);
    rows.push({ t, ct: t + TF[tf] - 1, o, h: Math.max(o, c) + 0.5, l: Math.min(o, c) - 0.5, c, v: 10 + i, qv: 1000, n: 5, closed: true });
  }
  return { provider: 'binance', market: 'spot', tf, received: NOW - 5000 - agoBuckets, rows };
}
const accept = (ser, tf) => BN.quality(ser, 50, 90e3).state === 'Valid';
const wanted = (...s) => new Set(s);

(async () => {
  console.log('--- الوحدة الجاهزة بلا indexedDB');
  ok('CC خاملة بلا indexedDB: load يرجع 0 بلا خطأ', await CCmod.load({}, wanted('BTC'), accept, NOW) === 0);
  ok('CC خاملة بلا indexedDB: save يرجع 0 بلا خطأ', await CCmod.save({ BTC: { '15m': series('15m') } }) === 0);
  await CCmod.clear(); ok('CC خاملة: clear لا ترمي', true);

  console.log('--- حفظ وقراءة');
  {
    const idb = fakeIDB(), cc = CCmod.make(idb);
    const src = { BTC: { '15m': series('15m'), '1h': series('1h'), '4h': series('4h') }, ETH: { '15m': series('15m') } };
    ok('الجودة المرجعية لسلسلة حديثة Valid (شرط الاختبار)', BN.quality(src.BTC['15m'], 50, 90e3).state === 'Valid');
    ok('save يكتب كل السلاسل الأربع', await cc.save(src) === 4);
    ok('المخزَّن 4 مفاتيح بصيغة SYM|tf', [...idb.data.keys()].sort().join() === 'BTC|15m,BTC|1h,BTC|4h,ETH|15m');
    ok('save مرة ثانية بلا تغيير لا يكتب شيئًا', await cc.save(src) === 0);
    src.BTC['15m'] = { ...series('15m'), received: NOW + 1 };
    ok('تغيّر وقت الاستقبال: تُكتب تلك السلسلة وحدها', await cc.save(src) === 1);

    const cc2 = CCmod.make(idb), live = {};
    const n = await cc2.load(live, wanted('BTC', 'ETH'), accept, NOW);
    ok('load في «صفحة جديدة» يقرأ السلاسل الأربع', n === 4 && live.BTC['15m'] && live.BTC['1h'] && live.BTC['4h'] && live.ETH['15m'], n);
    const r = live.BTC['15m'];
    ok('المقروء بالصيغة نفسها (provider/market/tf/received/rows)', r.provider === 'binance' && r.market === 'spot' && r.tf === '15m' && r.received === NOW + 1 && r.rows.length === 200);
    ok('حقل closed يُعاد حسابه من الوقت الحالي', r.rows.every(x => x.closed === (x.ct < NOW)) && r.rows.at(-1).closed === true);
    ok('المقروء ما زال Valid بفحص الجودة الحقيقي', BN.quality(r, 50, 90e3).state === 'Valid');
    ok('يُحفظ وقت الاستقبال الأصلي لا الوقت الحالي (فلا تبدو القديمة حية)', r.received === NOW + 1);
  }

  console.log('--- ما لا يُقبل');
  {
    const idb = fakeIDB(), cc = CCmod.make(idb);
    await cc.save({ BTC: { '15m': series('15m', 2) }, ETH: { '15m': series('15m') }, DOGE: { '15m': series('15m') } });
    const live = {};
    const n = await cc.load(live, wanted('BTC', 'ETH'), accept, NOW);
    ok('سلسلة متأخرة (تنتهي قبل شمعتين) تُرفض بفحص الجودة، والحديثة تُقبل', n === 1 && !live.BTC && live.ETH?.['15m'], { n, k: Object.keys(live) });
    ok('عملة غير مطلوبة تُحذف من الذاكرة', !idb.data.has('DOGE|15m'));
    ok('المتأخرة لا تُحذف (تُستبدل عند الجلب)', idb.data.has('BTC|15m'));

    const idb2 = fakeIDB(), c2 = CCmod.make(idb2);
    await c2.save({ BTC: { '15m': series('15m') }, ETH: { '15m': series('15m') }, SOL: { '15m': series('15m') }, ADA: { '15m': series('15m') } });
    idb2.data.get('ETH|15m').rows[3].c = NaN;                       // قيمة غير رقمية (تصير null في النسخ لكنها غير رقمية)
    idb2.data.get('SOL|15m').v = 99;                                // إصدار صيغة مختلف
    idb2.data.get('ADA|15m').rows = [];                             // بلا شموع
    idb2.data.set('XRP|1h', { v: 1, s: 'XRP', tf: '15m', received: NOW, rows: series('15m').rows });   // مفتاح لا يطابق محتواه
    idb2.data.set('junk', 'ليس كائنًا');
    const live2 = {}, n2 = await c2.load(live2, wanted('BTC', 'ETH', 'SOL', 'ADA', 'XRP'), accept, NOW);
    ok('الفاسد لا يُقرأ والسليم يُقرأ (BTC فقط)', n2 === 1 && live2.BTC && !live2.ETH && !live2.SOL && !live2.ADA && !live2.XRP, Object.keys(live2));
    ok('الفاسد يُحذف من الذاكرة', ['ETH|15m', 'SOL|15m', 'ADA|15m', 'XRP|1h', 'junk'].every(k => !idb2.data.has(k)) && idb2.data.has('BTC|15m'));

    const idb3 = fakeIDB(), c3 = CCmod.make(idb3);
    await c3.save({ BTC: { '15m': series('15m') } });
    const fresh = series('15m'); fresh.received = NOW + 777;
    const live3 = { BTC: { '15m': fresh } };
    ok('لا تُستبدل بيانات أحدث جُلبت فعلًا', await c3.load(live3, wanted('BTC'), accept, NOW) === 0 && live3.BTC['15m'] === fresh);

    const bad = fakeIDB(), c4 = CCmod.make(bad);
    await c4.save({ BTC: { '15m': series('15m') } });
    const live4 = {};
    ok('accept يرمي استثناء: تُرفض السلسلة ولا ينهار التحميل', await c4.load(live4, wanted('BTC'), () => { throw new Error('x'); }, NOW) === 0 && !live4.BTC);
  }

  console.log('--- العطل لا يؤثر');
  {
    const cc = CCmod.make(fakeIDB({ failOpen: true }));
    ok('فشل فتح القاعدة: load يرجع 0', await cc.load({}, wanted('BTC'), accept, NOW) === 0);
    ok('فشل فتح القاعدة: save يرجع 0', await cc.save({ BTC: { '15m': series('15m') } }) === 0);
    const q = fakeIDB(), c2 = CCmod.make(q);
    await c2.save({ BTC: { '15m': series('15m') } }); await c2.clear();
    ok('clear تمسح كل شيء', q.data.size === 0);
    ok('بعد clear يُكتب من جديد (لا يظن أن ما مُسح محفوظ)', await c2.save({ BTC: { '15m': series('15m') } }) === 1);
    const weird = CCmod.make({ open() { throw new Error('SecurityError'); } });
    ok('استثناء متزامن من indexedDB.open لا يخرج', await weird.load({}, wanted('BTC'), accept, NOW) === 0);
    const sparse = fakeIDB(), c3 = CCmod.make(sparse);
    ok('سلاسل ناقصة أو فارغة لا تُكتب', await c3.save({ BTC: { '15m': { rows: [], received: NOW } }, ETH: {}, SOL: { '1h': { rows: [{ t: 1 }], received: 'x' } } }) === 0);
  }

  console.log('--- الربط بالموقع والخادم والحاوية');
  {
    const html = read('index.html'), tags = [...html.matchAll(/<script\s+src="([^"]+)"/g)].map(m => m[1]);
    ok('cache.js في index.html قبل main.js', tags.includes('cache.js') && tags.indexOf('cache.js') < tags.indexOf('main.js'));
    ok('cache.js ملف متصفح فقط في مضيف الخادم', /BROWSER_ONLY = new Set\(\[[^\]]*'cache\.js'/.test(read('server/host.js')));
    ok('cache.js في قائمة COPY في Dockerfile (الصفحة تُقدَّم من الحاوية)', /COPY [^\n]*\bcache\.js\b/.test(read('Dockerfile')));
    const m = read('main.js');
    ok('main.js يحرس كل استعمال لـ CC بـ typeof (الخادم بلا CC)', (m.match(/\bCC\./g) || []).length === 2 && (m.match(/typeof CC !== 'undefined'/g) || []).length === 2);
    ok('التحميل المبدئي يعمل مرة واحدة بعد نجاح الاتصال (بعد LIVE.status = ok)', /LIVE\.status = 'ok'; LIVE\.err = '';\r?\n\s*if \(!warmed && typeof CC/.test(m));
    ok('التقييم المبكر لا يشمل إلا العملات المكتملة الإطارات الثلاثة', /TFS\.every\(tf => LIVE\.series\[s\]\?\.\[tf\]\)/.test(m));
    ok('زر «مسح بياناتي» يمسح ذاكرة الشموع أيضًا', /CC\.clear\(\)/.test(read('backup.js')));
    ok('cache.js لا يصل إلى الشبكة ولا يلمس localStorage ولا القاعدة الدائمة', !/fetch\(|localStorage|\bDB\./.test(read('cache.js').replace(/\/\/.*$/gm, '')));
  }

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });
