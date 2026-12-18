// اختبارات مراجعة المطابقة للمواصفات: طبقة جودة البيانات (d5) وFast Scan (d4/d6) والدورة (d3) والرئيسية والتنبيهات وحالة السوق والإشارات.
// تشغيل: node test_audit.js <مجلد crypto-app>
const fs = require('fs'), vm = require('vm'), dir = process.argv[2];
const ctx = { console, Date, Math, Number, JSON, Object, Array, String, Set, Map, Promise, Intl, setTimeout, Uint8Array, Float64Array,
  document: { hidden: false }, HALAL: { BTC: { name: 'Bitcoin' }, ETH: { name: 'Ethereum' } }, halalNote: () => '', CU: {}, HALAL_APPROVED: [] };
vm.createContext(ctx);
for (const f of ['views.js', 'binance.js', 'live.js', 'deep.js', 'chart.js', 'cycle.js', 'pages.js', 'journal.js', 'alerts.js', 'replay.js', 'db.js', 'history.js', 'backup.js'])
  vm.runInContext(fs.readFileSync(dir + '/' + f, 'utf8'), ctx, { filename: f });
const G = vm.runInContext('({BN, DEEP, JR, AL, BK, RP, MKT, CYC, CH, LIVE, DQ, DB, PDEF, PINFO, V, ACT, FORM, CHG})', ctx);
const { BN, DEEP, JR, AL, BK, RP, MKT, CYC, CH, LIVE, DQ, DB, PDEF, PINFO, V, ACT, FORM, CHG } = G;
let pass = 0, fail = 0;
const J = x => JSON.parse(JSON.stringify(x));
const JS = x => JSON.stringify(x) ?? 'undefined';
const ok = (name, c, extra) => { if (c) { pass++; console.log('ok   ' + name); } else { fail++; console.log('FAIL ' + name, extra ?? ''); } };
const eq = (name, a, b) => ok(name, JSON.stringify(J(a)) === JSON.stringify(J(b)), JSON.stringify(J(a)) + ' != ' + JSON.stringify(J(b)));
const M15 = 9e5, H1 = 36e5, H4 = 144e5;
const rnd = RP.rnd;
function candles(n, { t0 = Date.UTC(2026, 0, 1), p0 = 100, drift = 0, vol = 0.004, seed = 7, ms = M15, vbase = 1000 } = {}) {
  const r = rnd(seed), out = []; let p = p0;
  for (let i = 0; i < n; i++) {
    const o = p, c = o * (1 + drift + (r() - 0.5) * 2 * vol), h = Math.max(o, c) * (1 + r() * vol * 0.5), l = Math.min(o, c) * (1 - r() * vol * 0.5), v = vbase * (0.5 + r());
    out.push({ t: t0 + i * ms, ct: t0 + (i + 1) * ms - 1, o, h, l, c, v, qv: v * c, n: Math.round(v / 10), closed: true }); p = c;
  }
  return out;
}
// سلسلة تنتهي آخر شمعة مكتملة فيها قبل `ago` مللي ثانية من موعد إغلاقها المتوقع (0 = حديثة تمامًا)
function series(n, { tf = '15m', ago = 0, ms = M15, drop = [], ...o } = {}) {
  const now = BN.now(), end = Math.floor(now / ms) * ms - ago;   // ct الأخير = end - 1
  const rows = candles(n, { ...o, ms, t0: end - n * ms }).filter((_, i) => !drop.includes(i)).map(r => ({ ...r, closed: r.ct < now }));
  return { provider: 'binance', market: 'spot', tf, received: now, rows };
}

console.log('--- جودة البيانات: التأخر والنقص ورموز المشكلة (d5 §4، §9)');
{
  const fresh = BN.quality(series(200), 100);
  ok('سلسلة حديثة: Valid بلا مشاكل', fresh.state === 'Valid' && fresh.codes.length === 0 && fresh.miss === 0, J(fresh.issues));
  ok('quality يعيد late (مللي ثانية) غير سالب', Number.isFinite(fresh.late) && fresh.late >= 0 && fresh.late < M15);
  ok('quality يعيد وقت الاستلام', fresh.rcv != null);
  const old = series(200, { ago: 5 * 60e3 + M15 });
  const dflt = BN.quality(old, 100), wide = BN.quality(old, 100, 20 * 60e3);
  ok('تأخر أكبر من حد الغرض: Delayed ورمز late', dflt.state === 'Delayed' && dflt.codes.includes('late') && dflt.late > 90e3, J({ s: dflt.state, late: dflt.late }));
  ok('الحد الأوسع للغرض نفسه: السلسلة نفسها Valid', wide.state === 'Valid', wide.state);
  const miss = BN.quality(series(200, { drop: [150, 151, 152] }), 100);
  ok('الفجوة تُكشف وتُعدّ شموعها الناقصة (3)', miss.miss === 3 && miss.codes.includes('gap') && miss.gaps.length === 1, J({ m: miss.miss, c: miss.codes, g: miss.gaps }));
  ok('الفجوة لا تُملأ بشمعة مصطنعة', miss.closed.every((r, i, a) => !i || r.t - a[i - 1].t === M15) && miss.closed.length < 150);
  const dup = series(200); dup.rows.push({ ...dup.rows[5] });
  const qd = BN.quality(dup, 100);
  ok('المكرر لا يُحتسب مرتين ورمزه dup', qd.codes.includes('dup') && qd.closed.length === BN.quality(series(200), 100).closed.length);
  const bad = series(200); bad.rows[50].h = bad.rows[50].l - 1;
  const qb = BN.quality(bad, 100);
  ok('OHLC مستحيل: Invalid ولا تُستخدم الشموع (closed فارغة) ورمز ohlc', qb.state === 'Invalid' && qb.closed.length === 0 && qb.codes.includes('ohlc'));
  const few = BN.quality(series(40), 100);
  ok('قليلة: Insufficient ورمز short', few.state === 'Insufficient' && few.codes.includes('short'));
  const open = series(200); open.rows.push({ t: open.rows.at(-1).t + M15, ct: open.rows.at(-1).ct + M15, o: 1, h: 2, l: 0.5, c: 1.5, v: 1, qv: 1, n: 1, closed: false });
  const qo = BN.quality(open, 100);
  ok('الشمعة المفتوحة لا تدخل الشموع المكتملة (لا تؤكد شرط إغلاق)', qo.closed.length === fresh.closed.length && qo.closed.every(r => r.closed));
  ok('usable: Valid ضمن الحد تصلح', BN.usable(fresh, 90e3) && !BN.usable(null, 90e3));
  ok('usable: Delayed ضمن حد الغرض الأوسع تصلح، وخارجه لا', BN.usable(dflt, 20 * 60e3) && !BN.usable(dflt, 60e3));
  ok('usable: Invalid/Insufficient/Unavailable لا تصلح', !BN.usable(qb, 1e12) && !BN.usable(few, 1e12) && !BN.usable({ state: 'Unavailable' }, 1e12));
  ok('usable: Valid بتأخر أكبر من حد غرض أضيق لا تصلح (حدود الأغراض مستقلة)', !BN.usable({ ...fresh, late: 80e3 }, 60e3) && BN.usable({ ...fresh, late: 50e3 }, 60e3));
}

console.log('--- Fast Scan: النقص الجزئي يمنع الحساب المتأثر فقط (d5 §6، §10)');
{
  const P = { ...PDEF, tLiq: 1 };
  const full = BN.features(candles(200), P);
  ok('بيانات كافية: لا نقص جزئي وكل الميزات محسوبة', full.part === false && [full.mv, full.rng, full.vr, full.ac, full.liq].every(v => Number.isFinite(v)), J(full));
  const f60 = BN.features(candles(60), P);
  ok('60 شمعة: الحركة والتذبذب تُحسب، والحجم والنشاط والسيولة لا (null)', Number.isFinite(f60.mv) && Number.isFinite(f60.rng) && f60.vr === null && f60.ac === null && f60.liq === null && f60.part === true, J(f60));
  const f96 = BN.features(candles(96), P);
  ok('96 شمعة: السيولة تُحسب لكن خط أساس الحجم لا', Number.isFinite(f96.liq) && f96.vr === null && f96.part === true);
  ok('شمعة واحدة: لا ميزات', BN.features(candles(1), P) === null);
  const qIns = { state: 'Insufficient', closed: [] };
  ok('Insufficient بلا ميزات: غير متاحة', BN.scan(qIns, null, P).st === 'unavailable');
  ok('نقص جزئي بلا سيولة محسوبة: غير متاحة وليست هادئة', BN.scan(qIns, f60, P).st === 'unavailable' && /السيولة/.test(BN.scan(qIns, f60, P).why));
  const hot = candles(96, { drift: 0.004, vol: 0.0005 });
  const fh = BN.features(hot, P);
  const sh = BN.scan(qIns, fh, { ...P, tMove: 2 });
  ok('نقص جزئي مع تجاوز في ميزة محسوبة: Candidate مع بيان النقص', sh.st === 'candidate' && /نقص الشموع/.test(sh.why), J(sh));
  const calm = candles(96, { vol: 0.0002, seed: 3 });
  const sc = BN.scan(qIns, BN.features(calm, P), { ...P, tMove: 50, tVol: 50, tVr: 50, tAc: 1e9 });
  ok('نقص جزئي بلا تجاوز: لا نحكم بأنها «غير جاهزة» وهي لم تُفحص كاملة', sc.st === 'unavailable', J(sc));
  const lowLiq = BN.scan(qIns, BN.features(calm, { ...P }), { ...P, tLiq: 1e30 });
  ok('السيولة أقل من الحد مع نقص جزئي: Not Ready (سببها محسوب)', lowLiq.st === 'notready');
  ok('بيانات Delayed: غير متاحة (لا قرار جديد قبل التحديث)', BN.scan({ state: 'Delayed', closed: [] }, full, P).st === 'unavailable');
  ok('بيانات Valid كاملة بلا تجاوز: Not Ready', BN.scan({ state: 'Valid', closed: [] }, BN.features(candles(200, { vol: 0.0002, seed: 3 }), P), { ...P, tMove: 50, tVol: 50, tVr: 50, tAc: 1e9 }).st === 'notready');
}

console.log('--- Fast Scan: نافذتا النشاط المستقلتان، حد التذبذب، علامة التطرف، سياق 1H (d4 §5، §6)');
{
  const c = candles(200, { seed: 11 }), P = { ...PDEF };
  const f1 = BN.features(c, P), f2 = BN.features(c, { ...P, nActR: 8, nActB: 50 });
  const man = (aR, aB) => { const base = c.slice(-aR - aB, -aR).reduce((x, r) => x + r.n, 0) / aB, rec = c.slice(-aR).reduce((x, r) => x + r.n, 0) / aR; return 100 * (rec - base) / base; };
  ok('تغير النشاط يحسب بنافذتيه المستقلتين عن نافذتي الحجم', Math.abs(f2.ac - man(8, 50)) < 1e-9 && Math.abs(f1.ac - man(4, 96)) < 1e-9, J([f1.ac, f2.ac]));
  ok('تغيير نافذة النشاط لا يغيّر نسبة الحجم', f1.vr === f2.vr);
  ok('need15 يشمل نافذتي النشاط', BN.need15({ ...P, nActB: 300 }) >= 304);
  const wild = candles(200, { vol: 0.03, seed: 5 });
  const fw = BN.features(wild, P);
  ok('وسيط المدى مرتفع في سوق متذبذب', fw.rng > 1.2, fw.rng);
  const calmC = candles(200, { vol: 0.0008, seed: 5 });
  ok('شرط التذبذب يُرشّح عند تجاوزه فقط', BN.scan({ state: 'Valid' }, fw, { ...P, tMove: 99, tVr: 99, tAc: 1e9, tVol: 1.2, tLiq: 0 }).st === 'candidate' &&
    BN.scan({ state: 'Valid' }, BN.features(calmC, P), { ...P, tMove: 99, tVr: 99, tAc: 1e9, tVol: 1.2, tLiq: 0 }).st === 'notready');
  ok('tVol=0 يعطّل الشرط', BN.scan({ state: 'Valid' }, fw, { ...P, tMove: 99, tVr: 99, tAc: 1e9, tVol: 0, tLiq: 0 }).st === 'notready');
  ok('علامة التطرف بالتذبذب (tExtV) تعمل ولا ترفض العملة', BN.features(wild, { ...P, tExtV: 1.5 }).flag === true && BN.features(wild, { ...P, tExtV: 0, tExt: 999 }).flag === false);
  const h1 = candles(60, { ms: H1, drift: 0.01, vol: 0.001 }), cx = BN.context1h(h1, P);
  ok('سياق 1H: حركة وحجم، ويمتد عند تجاوز حد الحركة', Number.isFinite(cx.mv) && cx.mv > P.tMove && cx.x === true, J(cx));
  ok('سياق 1H لا يغيّر حالة Fast Scan', BN.scan({ state: 'Valid' }, { ...BN.features(calmC, P), h1: cx }, { ...P, tMove: 99, tVr: 99, tAc: 1e9, tVol: 0, tLiq: 0 }).st === 'notready');
  ok('سياق 1H بلا شموع كافية: null', BN.context1h(candles(3, { ms: H1 }), P) === null);
  ok('BN.VERSION رُفع مع تغيير الصيغ', BN.VERSION === 2);
}

console.log('--- سجل جودة البيانات وإعادة المحاولة (d5 §8، §9)');
{
  const S = { qlog: [], P: { ...PDEF } };
  for (const k of Object.keys(LIVE.qs)) delete LIVE.qs[k];
  for (const k of Object.keys(LIVE.rt)) delete LIVE.rt[k];
  const ser = { provider: 'binance', received: 12345 };
  const q = (state, extra = {}) => ({ state, last: 1000, codes: state === 'Valid' ? [] : ['late'], miss: 0, issues: ['سبب'], ...extra });
  ok('أول فحص صالح لا يُسجَّل', DQ.log(S, 'BTC', '15m', q('Valid'), ser, 'ps-a', 5000) === null && S.qlog.length === 0);
  ok('فحص لا يغيّر الحالة لا يُكرَّر', DQ.log(S, 'BTC', '15m', q('Valid'), ser, 'ps-a', 5001) === null && S.qlog.length === 0);
  const e1 = DQ.log(S, 'BTC', '15m', q('Delayed'), ser, 'ps-a', 6000);
  ok('الانتقال إلى Delayed يُسجَّل بكل حقول d5 §9', e1 && e1.s === 'BTC' && e1.tf === '15m' && e1.prov === 'binance' && e1.at === 6000 && e1.mkt === 1000 && e1.rcv === 12345 && e1.to === 'Delayed' && e1.from === 'Valid' &&
    Array.isArray(e1.codes) && 'miss' in e1 && 'rt' in e1 && e1.dec === 'blocked', J(e1));
  DQ.fail('BTC', '15m', new Error('x'), S.P, 6500); DQ.fail('BTC', '15m', new Error('x'), S.P, 6600);
  const e2 = DQ.log(S, 'BTC', '15m', q('Unavailable', { codes: ['nodata'] }), null, 'ps-a', 7000);
  ok('الانتقال إلى Unavailable يحمل عدد المحاولات (2) والمزود الافتراضي', e2.rt === 2 && e2.prov === 'binance' && e2.rcv === null, J(e2));
  const e3 = DQ.log(S, 'BTC', '15m', q('Valid'), ser, 'ps-a', 8000);
  ok('الاستعادة تُسجَّل حدثًا جديدًا resumed ولا تُعدّل السابق', e3.dec === 'resumed' && e3.from === 'Unavailable' && S.qlog.length === 3 && S.qlog[0].to === 'Delayed');
  ok('أطر الزوج مستقلة: 1h Valid لا يتأثر بتأخر 15m', DQ.log(S, 'BTC', '1h', q('Valid'), ser, null, 8100) === null);
  const big = { qlog: [], P: S.P };
  for (let i = 0; i < 700; i++) { DQ.log(big, 'X' + i, '15m', q('Invalid'), ser, null, 9000 + i); }
  ok('السجل محدود (لا ينمو بلا حد)', big.qlog.length === 600 && big.qlog.at(-1).s === 'X699');
  // إعادة المحاولة
  const P = { ...PDEF, rtBase: 20, rtCap: 600 };
  eq('الفواصل تتضاعف حتى الحد', [1, 2, 3, 4, 5, 6, 7, 20].map(n => DQ.wait(P, n, false)), [20, 40, 80, 160, 320, 600, 600, 600]);
  ok('الرمز المرفوض ينتظر ست ساعات', DQ.wait(P, 1, true) === 6 * 3600);
  for (const k of Object.keys(LIVE.rt)) delete LIVE.rt[k];
  const f1 = DQ.fail('ETH', '1h', new Error('boom'), P, 1000);
  ok('أول فشل: محاولة 1 وموعد تالٍ بعد 20 ثانية', f1.n === 1 && f1.next === 1000 + 20e3 && f1.err === 'boom');
  ok('قبل الموعد لا تُعاد المحاولة، وبعده تُعاد', !DQ.due('ETH', '1h', 1000 + 19e3) && DQ.due('ETH', '1h', 1000 + 20e3));
  for (let i = 0; i < 30; i++) DQ.fail('ETH', '1h', new Error('boom'), P, 2000);
  ok('بعد عشرات الإخفاقات: الفاصل لا يتجاوز الحد الأقصى (لا حلقة بلا نهاية ولا إغراق)', LIVE.rt['ETH|1h'].next - 2000 === 600e3 && LIVE.rt['ETH|1h'].n === 31);
  DQ.ok('ETH', '1h');
  ok('النجاح يمسح العدّاد ويُتاح الجلب', DQ.due('ETH', '1h', 0) && !LIVE.rt['ETH|1h']);
  const bad = DQ.fail('ZZZ', '15m', Object.assign(new Error('Invalid symbol'), { bad: true }), P, 5000);
  ok('رمز مرفوض: لا إعادة قبل ست ساعات', bad.bad && !DQ.due('ZZZ', '15m', 5000 + 5 * 3600e3) && DQ.due('ZZZ', '15m', 5000 + 6 * 3600e3));
  // الأولوية
  const Sx = { fav: { FAV: true } }, hot = new Set(['HOT']), win = new Set(['WIN']);
  LIVE.da = { WAT: { status: 'watch' } };
  const order = ['GEN', 'WIN', 'WAT', 'FAV', 'HOT'].sort((a, b) => DQ.prio(Sx, hot, win, a) - DQ.prio(Sx, hot, win, b));
  eq('الأولوية: صفقة/إشارة ثم مفضلة ومراقبة ثم نافذة اليوم ثم العام', order.map(s => DQ.prio(Sx, hot, win, s)), [0, 1, 1, 2, 3]);
  ok('الصفقة المفتوحة أولًا والفحص العام آخرًا', order[0] === 'HOT' && order.at(-1) === 'GEN');
}

console.log('--- التحليل العميق: حداثة مستقلة وحفظ آخر تحليل صالح (d5 §5، §6، §7)');
{
  const t0 = Math.floor((Date.now() - 40 * 864e5) / H4) * H4, c15 = candles(4 * 24 * 40, { t0, drift: 0.0004, vol: 0.003, seed: 21, vbase: 5000 });
  const toQ = (rows, extra = {}) => ({ state: 'Valid', closed: rows, issues: [], codes: [], count: rows.length, need: 1, last: rows.at(-1).ct, late: 10e3, miss: 0, ...extra });
  const mkL = (q15x = {}, q1x = {}, q4x = {}) => ({ q: { XXX: { '15m': toQ(DEEP.tail(c15, M15, 200), q15x), '1h': toQ(DEEP.tail(DEEP.agg(c15, H1), H1, 120), q1x), '4h': toQ(DEEP.tail(DEEP.agg(c15, H4), H4, 120), q4x) } },
    f: { XXX: { liq: 1e9 } }, tick: { XXX: { p: c15.at(-1).c } }, da: {} });
  const P = { ...PDEF, tLiq: 0 }, now0 = c15.at(-1).ct + 1;
  const S = { P, mine: { XXX: 'approved' }, sigs: [], dlast: {}, dlog: [], exec: {} };
  const L = mkL();
  DEEP.run(S, L, ['XXX'], now0);
  const first = L.da.XXX;
  ok('بيانات صالحة: يُحلَّل (ليس na)', first && first.status !== 'na', first && first.status);
  // 15m تأخرت 5 دقائق (أكبر من ageDeep=90ث) فتصبح Delayed
  const L2 = mkL({ state: 'Delayed', late: 300e3, issues: ['آخر شمعة مكتملة أقدم من المتوقع'], codes: ['late'] });
  L2.da = L.da;
  DEEP.run(S, L2, ['XXX'], now0 + 20 * 60e3);
  const stale = L2.da.XXX;
  ok('بيانات قديمة: يتوقف القرار (na) وسببه يذكر الإطار والحالة وعمر الشمعة', stale.status === 'na' && /15m/.test(stale.reason) && /Delayed/.test(stale.reason) && /قبل/.test(stale.reason), stale.reason);
  ok('آخر تحليل صالح لا يُحذف: يبقى معروضًا كقديم', stale.lastGood && stale.lastGood.status === first.status && stale.lastGood.total === (first.total ?? null), J(stale.lastGood));
  const prevLog = S.dlog.length;
  const L3 = mkL({ state: 'Delayed', late: 300e3, issues: ['x'], codes: ['late'] });
  L3.da = L2.da;
  DEEP.run(S, L3, ['XXX'], now0 + 21 * 60e3);
  ok('استمرار التعطل: لا تحليل جديد ولا سجل مكرر، وlastGood باقٍ', S.dlog.length === prevLog && L3.da.XXX.lastGood?.status === first.status);
  // حد ageDeep مستقل: تأخر 200ث مقبول إن وُسّع الحد إلى 300ث
  const S2 = { ...S, P: { ...P, ageDeep: 300 }, sigs: [], dlast: {}, dlog: [] };
  const L4 = mkL({ state: 'Delayed', late: 200e3, issues: ['x'], codes: ['late'] });
  DEEP.run(S2, L4, ['XXX'], now0);
  ok('ageDeep أوسع: Delayed ضمن الحد يُحلَّل', L4.da.XXX.status !== 'na', L4.da.XXX.reason);
  const S3 = { ...S, P: { ...P, ageDeep: 30 }, sigs: [], dlast: {}, dlog: [] };
  const L5 = mkL({ late: 60e3 });
  DEEP.run(S3, L5, ['XXX'], now0);
  ok('ageDeep أضيق من تأخر Valid: يتوقف القرار', L5.da.XXX.status === 'na');
  // إطار واحد معطّل لا يُحكم به على الأطر الأخرى (يذكر 4h فقط)
  const L6 = mkL({}, {}, { state: 'Insufficient', issues: ['12 شمعة مكتملة من 42 مطلوبة'], codes: ['short'] });
  DEEP.run({ ...S, sigs: [], dlast: {}, dlog: [] }, L6, ['XXX'], now0);
  ok('إطار 4h ناقص: السبب يسمي 4h وحده، والحالة na لا «ضعيفة»', L6.da.XXX.status === 'na' && /4h/.test(L6.da.XXX.reason) && !/15m|1h/.test(L6.da.XXX.reason), L6.da.XXX.reason);
  const L7 = mkL({ state: 'Unavailable', issues: ['تعذر جلب الشموع'], closed: [], last: null, late: null });
  DEEP.run({ ...S, sigs: [], dlast: {}, dlog: [] }, L7, ['XXX'], now0);
  ok('مصدر معطل (Unavailable): na وليس ضعيفًا (لا none)', L7.da.XXX.status === 'na');
}

console.log('--- تنبيه تعطل بيانات ما أراقبه (d5 §8)');
{
  const now = Date.now();
  const mkS = () => ({ P: { ...PDEF }, mine: { BTC: 'approved', ETH: 'approved' }, trades: [], sigs: [], exec: {}, alog: [], adk: {}, al: AL.defaults(), fav: {}, dlast: {}, last: {} });
  const S = mkS(); S.sigs.push({ id: 'ETH-1700000000000', s: 'ETH', st: 'active', at: now - 3600e3, px: 100, sl: 95, tp: [110], rr: [2], inv: 95, dur: [1, 2], ref: now - 3600e3, total: 80, sc: [20, 20, 20, 20], scen: 'none', why: '', ver: 0, tpAt: {}, ps: null });
  S.trades.push({ id: 'T1', s: 'BTC', st: 'open', px: 100, usd: 100, fee: 0, at: now - 7200e3, sl: 90, tp: [], edits: [] });
  const L = { q: { BTC: { '15m': { state: 'Delayed', last: now - 40 * 60e3, late: 25 * 60e3, issues: ['آخر شمعة مكتملة أقدم من المتوقع'], codes: ['late'] } }, ETH: { '15m': { state: 'Unavailable', last: null, late: null, issues: ['تعذر جلب الشموع'], codes: ['nodata'] } } }, tick: { BTC: { p: 100 }, ETH: { p: 100 } }, f: {}, da: {} };
  AL.process(S, L, [], now);
  const al = S.alog.filter(a => a.k === 'data');
  ok('تنبيه لصفقة مفتوحة وإشارة نشطة معًا (2)', al.length === 2, J(al.map(a => a.text)));
  const btc = al.find(a => a.s === 'BTC'), eth = al.find(a => a.s === 'ETH');
  ok('نص تنبيه الصفقة: الزوج والإطار وآخر وقت بيانات والسبب', /BTC\/USDT/.test(btc.text) && /15m/.test(btc.text) && /قبل/.test(btc.text) && /السبب/.test(btc.text) && /صفقتك/.test(btc.text), btc.text);
  ok('نص تنبيه الإشارة النشطة: «إشارتك النشطة» والسبب', /إشارتك النشطة/.test(eth.text) && /تعذر جلب/.test(eth.text) && /لا توجد شمعة/.test(eth.text), eth.text);
  const n0 = S.alog.length;
  AL.process(S, L, [], now + 60e3);
  ok('فترة هدوء: لا يتكرر التنبيه فورًا', S.alog.length === n0);
  AL.process(S, L, [], now + 3.1 * 3600e3);
  ok('يُعاد بعد فترة الهدوء إن لم تُستعد البيانات', S.alog.filter(a => a.k === 'data').length === 4);
  const S2 = mkS(); S2.trades.push({ id: 'T2', s: 'BTC', st: 'open', px: 100, usd: 100, fee: 0, at: now, edits: [] });
  const Lok = { q: { BTC: { '15m': { state: 'Valid', last: now - 5e3, late: 10e3, issues: [], codes: [] } } }, tick: { BTC: { p: 100 } }, f: {}, da: {} };
  AL.process(S2, Lok, [], now);
  ok('بيانات صالحة: لا تنبيه', S2.alog.filter(a => a.k === 'data').length === 0);
  const Lslow = { q: { BTC: { '15m': { state: 'Valid', last: now - 5e3, late: 80e3, issues: [], codes: [] } } }, tick: { BTC: { p: 100 } }, f: {}, da: {} };
  AL.process(S2, Lslow, [], now);
  ok('تأخر Valid أكبر من ageSig (60ث): ينبّه لمراقبة الإشارة والصفقة', S2.alog.filter(a => a.k === 'data').length === 1);
}

console.log('--- النسخ الاحتياطي: سجلات الجودة والحقول الجديدة (d5 §9، d4 §9)');
{
  const st = { mine: { BTC: 'approved' }, P: { ...PDEF }, v: 2, welcome: false, halalApproved: true, cuApproved: true, pv: 2,
    qlog: [{ s: 'BTC', tf: '15m', at: 1e12, from: 'Valid', to: 'Delayed', mkt: 99, rcv: 100, codes: ['late', 'x'.repeat(40)], miss: 2.4, rt: 3, dec: 'blocked', why: 'سبب', prov: 'binance', ps: 'ps-abc' },
      { s: 'bad', tf: '15m', at: 1, to: 'Valid' }, { s: 'BTC', tf: '9m', at: 1, to: 'Valid' }, { s: 'BTC', tf: '1h', at: 1, to: 'غريب' }],
    mlog: [{ at: 1e12, from: 'mixed', to: 'rising', n: 120, up4: 0.6, dn4: 0.1, up1: 0.7, dn1: 0.1, su: 0, cr: 0 }, { at: 'x', to: 'rising' }, { at: 1, to: 'نص' }],
    xr: { BTC: '  سبب شخصي  ', eth: 'x', DOGE: '' },
    log: [{ s: 'BTC', at: 1e12, data: 1, reason: 'event', from: null, to: 'candidate', why: 'x', f: { mv: 1, vr: 2, ac: 3, liq: 4, rng: 5, ex: 1, h1: { mv: 1, vr: null, x: 1 } }, ps: 'ps-abc' }] };
  const text = BK.doc(st);
  const r = BK.parse(text);
  ok('الاستيراد يقبل الملف', !r.err, r.err);
  ok('سجل الجودة: سجل صالح واحد فقط يمرّ، والرموز تُقصّ، والعدّ يُقرَّب', r.state.qlog.length === 1 && r.state.qlog[0].codes[1].length === 16 && r.state.qlog[0].miss === 2 && r.state.qlog[0].dec === 'blocked', J(r.state.qlog));
  ok('سجل السوق: صالح واحد فقط', r.state.mlog.length === 1 && r.state.mlog[0].to === 'rising' && r.state.mlog[0].up4 === 0.6, J(r.state.mlog));
  eq('سبب الاستبعاد: رمز صالح ونص غير فارغ فقط ويُقصّ', r.state.xr, { BTC: 'سبب شخصي' });
  ok('لقطة Fast Scan تحمل الحقول الجديدة (تذبذب، تطرف، سياق 1H)', r.state.log[0].f.rng === 5 && r.state.log[0].f.ex === 1 && r.state.log[0].f.h1.x === 1, J(r.state.log[0].f));
  ok('pv يُحفظ', r.state.pv === 2);
  const old = BK.parse(JSON.stringify({ app: 'spot-proto', v: 2, at: 1, state: { mine: { BTC: 'approved' }, log: [{ s: 'BTC', at: 1e12, to: 'candidate', from: null, f: { mv: 1, vr: 2, ac: 3, liq: 4 } }] } }));
  ok('نسخة قديمة بلا الحقول الجديدة تُقبل ولا تُملأ بأصفار', !old.err && !('rng' in old.state.log[0].f) && old.state.pv === 1, J(old.state.log && old.state.log[0]));
  const H = { paramsets: [], decisions: [], scans: [], analyses: [], signals: [], outcomes: [], cycles: [], alerts: [],
    quality: [{ id: 'x', s: 'BTC', tf: '15m', at: 5, from: null, to: 'Unavailable', codes: ['nodata'], miss: 0, rt: 4, dec: 'blocked', why: 'تعذر', prov: 'binance' }, { s: 'BTC', tf: 'zz', at: 1, to: 'Valid' }],
    market: [{ at: 7, from: null, to: 'falling', n: 50 }, { at: 8, to: 'bogus' }] };
  const r3 = BK.parse(JSON.stringify({ app: 'spot-proto', v: 3, at: 1, state: { mine: {} }, history: H }));
  ok('v:3 يحمل مخزني الجودة والسوق بعد الفحص', !r3.err && r3.history.quality.length === 1 && r3.history.quality[0].id === 'BTC|15m@5' && r3.history.market.length === 1 && r3.history.market[0].id === 'm@7', J(r3.history));
  ok('الملخص يعدّ المخزنين', r3.sum.hist.quality === 1 && r3.sum.hist.market === 1);
  ok('v:3 قديمة بلا المخزنين الجديدين تُقبل (فارغان)', (() => { const o = BK.parse(JSON.stringify({ app: 'spot-proto', v: 3, at: 1, state: { mine: {} }, history: { scans: [] } })); return !o.err && o.history.quality.length === 0 && o.history.market.length === 0; })());
  ok('معلمات جديدة تدخل ok.P بقيم افتراضية آمنة وتُصحَّح', (() => { const o = BK.parse(JSON.stringify({ app: 'spot-proto', v: 2, at: 1, state: { mine: {}, P: { ageFast: -5, rtBase: 'x', nActR: 0 } } })); return o.state.P.ageFast === PDEF.ageFast && o.state.P.rtBase === PDEF.rtBase && o.state.P.nActR === 1 && o.state.P.tGood === PDEF.tGood; })());
}

console.log('--- الدورة اليومية: أولوية السابقة والتوسع التلقائي (v0.3 §4، §5، §6)');
{
  const P = { ...PDEF };
  const mk = (s, st, it, o = {}) => ({ s, st, it, data: true, liq: true, ok: true, sig: false, watch: false, wg: 0, ...o });
  const day2 = '2026-12-12', pw = (list) => ({ day: '2026-12-11', at: 1, fill: 0, members: list.map(([s, st]) => ({ s, t: 'p', r: 'rest', st, it: 1 })), drop: [] });
  // مجموعة سابقة متنوعة
  const coins = [
    mk('SIG1', 'notready', 0.05, { sig: true, ok: false, data: false }),     // إشارة نشطة، خاملة وبياناتها غير جاهزة: تبقى
    mk('WCH1', 'notready', 0.1, { watch: true, wg: 3 }), mk('WCH2', 'notready', 0.2, { watch: true, wg: 6 }),
    mk('UP1', 'candidate', 1.2), mk('CD1', 'candidate', 1.5), mk('NR1', 'notready', 0.8), mk('RS1', 'notready', 0.4), mk('ID1', 'notready', 0.1),
  ];
  const prev = pw([['SIG1', 'notready'], ['WCH1', 'notready'], ['WCH2', 'notready'], ['UP1', 'notready'], ['CD1', 'candidate'], ['NR1', 'notready'], ['RS1', 'notready'], ['ID1', 'notready']]);
  const w = CYC.build({ coins, P: { ...P, nPrev: 50, nFresh: 0 }, pw: prev, seen: {}, day: day2 });
  const order = w.members.map(m => m.s + ':' + m.r);
  eq('ترتيب السابقة: إشارة ثم مراقبة (الأقرب اكتمالًا أولًا) ثم تغير مهم ثم Candidate ثم القريبة ثم المتبقي', order, ['SIG1:sig', 'WCH2:watch', 'WCH1:watch', 'UP1:up', 'CD1:cand', 'NR1:near', 'RS1:rest']);
  ok('الخاملة التي لا مبرر لبقائها تخرج بسبب idle', w.drop.some(d => d.s === 'ID1' && d.r === 'idle'));
  ok('إشارة نشطة لا تخرج بالخمول ولا بنقص البيانات', w.members.some(m => m.s === 'SIG1') && !w.drop.some(d => d.s === 'SIG1'));
  ok('كل الأسباب الجديدة معرّفة في CYC.WHY.p', w.members.filter(m => m.t === 'p').every(m => CYC.WHY.p[m.r]));
  // السقف لا يقصّ الإشارات النشطة
  const many = [...Array.from({ length: 6 }, (_, i) => mk('SG' + i, 'notready', 0.01, { sig: true })), ...Array.from({ length: 10 }, (_, i) => mk('C' + i, 'candidate', 1 + i / 10))];
  const w2 = CYC.build({ coins: many, P: { ...P, nPrev: 4, nFresh: 0 }, pw: pw(many.map(c => [c.s, c.st])), seen: {}, day: day2 });
  ok('سقف السابقة (4) لا يقصّ الإشارات النشطة الست، ويحدّ غيرها بالسقف', w2.members.filter(m => m.r === 'sig').length === 6 && w2.members.filter(m => m.t === 'p' && m.r !== 'sig').length === 4, J(w2.members.map(m => m.s + ':' + m.r)));
  ok('عملة بإشارة نشطة تدخل ولو لم تكن في نافذة الأمس', CYC.build({ coins: [mk('NEW', 'notready', 0.0, { sig: true })], P, pw: null, seen: {}, day: day2 }).members.some(m => m.s === 'NEW' && m.r === 'sig'));
  ok('عملة غير معتمدة (غير موجودة في coins) لا تدخل', !CYC.build({ coins: [], P, pw: prev, seen: {}, day: day2 }).members.length);
  ok('لا تتكرر عملة في النافذة', (() => { const m = CYC.build({ coins, P, pw: prev, seen: {}, day: day2 }).members; return new Set(m.map(x => x.s)).size === m.length; })());
  // snap: الأعلام من الإشارات والصفقات والتحليل العميق
  const now = Date.now();
  const S = { P, mine: { AAA: 'approved', BBB: 'approved', CCC: 'approved', DDD: 'approved', EEE: 'excluded' }, sigs: [{ s: 'AAA', st: 'active' }, { s: 'EEE', st: 'active' }], trades: [{ s: 'BBB', st: 'open' }, { s: 'DDD', st: 'closed' }],
    dlog: [{ s: 'CCC', at: now - 3600e3, to: 'watch', gate: 5 }, { s: 'CCC', at: now - 600e3, to: 'na', gate: 1 }, { s: 'DDD', at: now - 10 * 864e5, to: 'watch', gate: 4 }] };
  const L = { q: {}, f: {}, sc: {}, da: {} };
  const sn = Object.fromEntries(CYC.snap(S, L, now).map(c => [c.s, c]));
  ok('snap: إشارة نشطة وصفقة مفتوحة تُعلَّمان sig، والمغلقة والمستبعدة لا', sn.AAA.sig && sn.BBB.sig && !sn.DDD.sig && !sn.EEE);
  ok('snap: تحت المراقبة من آخر حالة غير na في السجل (ولو تلاها na لتعطل بيانات) ببوابتها', sn.CCC.watch && sn.CCC.wg === 5, J(sn.CCC));
  ok('snap: مراقبة قديمة (10 أيام) لا تُعدّ', !sn.DDD.watch);
  L.da.DDD = { status: 'watch', gate: 7, at: now };
  ok('snap: التحليل الحي يتقدم على السجل', CYC.snap(S, L, now).find(c => c.s === 'DDD').wg === 7);
  // التوسع التلقائي
  const mkLive = (members, status) => ({ q: {}, f: {}, sc: {}, da: Object.fromEntries(members.map(m => [m.s, { status: typeof status === 'function' ? status(m) : status, gate: 1 }])) });
  const base = (n) => Array.from({ length: n }, (_, i) => mk('M' + String(i).padStart(2, '0'), 'candidate', 2 - i / 100));
  const pool_ = Array.from({ length: 60 }, (_, i) => mk('Z' + String(i).padStart(2, '0'), 'candidate', 1.5 - i / 100));
  const setup = (members, extra = {}) => {
    const S = { P: { ...PDEF, nExtra: 5, tGood: 3, tAuto: 2, ...extra }, mine: {}, sigs: [], trades: [], dlog: [], win: { day: CYC.dayKey(Date.now()), at: 1, fill: 0, members: members.map(c => ({ s: c.s, t: 'f', r: 'cand', st: 'candidate', it: 1 })), drop: [] }, seen: {}, sp: {}, hist: [] };
    for (const c of [...members, ...pool_]) S.mine[c.s] = 'approved';
    const L = { q: {}, f: {}, sc: {}, da: {} };
    for (const c of [...members, ...pool_]) { L.q[c.s] = { '15m': { state: 'Valid' }, '1h': { state: 'Valid' }, '4h': { state: 'Valid' } }; L.f[c.s] = { mv: c.it * 2, vr: 1, ac: 0, liq: 1e9 }; L.sc[c.s] = { st: c.st }; }
    return { S, L };
  };
  const mem = base(10);
  let { S: S1, L: L1 } = setup(mem);
  Object.assign(L1.da, mkLive(mem, 'none').da);
  let r1 = CYC.auto(S1, L1);
  ok('نتائج ضعيفة (لا دخول ولا مراقبة) بعد تحليل الجميع: تُسحب دفعة إضافية', r1 && r1.n === 5 && r1.good === 0 && S1.win.members.length === 15 && S1.win.members.filter(m => m.t === 'x').length === 5, J(r1));
  ok('الدفعة تُسجَّل في نافذة اليوم وفي سجل الأيام وتُعلَّم seen', S1.win.auto.length === 1 && S1.win.auto[0].before === 10 && S1.hist.at(-1).x === 5 && S1.win.members.filter(m => m.t === 'x').every(m => S1.seen[m.s] === S1.win.day));
  ok('الدفعة تأتي من «لم تُحلل» لا من أعضاء النافذة', S1.win.members.filter(m => m.t === 'x').every(m => m.s.startsWith('Z')));
  Object.assign(L1.da, mkLive(S1.win.members, 'none').da);
  let r2 = CYC.auto(S1, L1);
  ok('دفعة ثانية بعد تحليل الجديدة إن بقيت النتائج ضعيفة', r2 && S1.win.auto.length === 2 && S1.win.members.length === 20);
  Object.assign(L1.da, mkLive(S1.win.members, 'none').da);
  ok('حد الدفعات اليومية (tAuto=2): لا ثالثة', CYC.auto(S1, L1) === null && S1.win.members.length === 20);
  // لم يُحلَّل الجميع بعد
  let { S: S2, L: L2 } = setup(mem); Object.assign(L2.da, mkLive(mem.slice(0, 9), 'none').da);
  ok('عضو واحد لم يُحلَّل بعد: لا حكم ولا سحب', CYC.auto(S2, L2) === null && S2.win.members.length === 10);
  // نتائج جيدة تُوقف التوسع
  let { S: S3, L: L3 } = setup(mem); Object.assign(L3.da, mkLive(mem, m => ['M00', 'M01', 'M02'].includes(m.s) ? (m.s === 'M00' ? 'enter' : 'watch') : 'none').da);
  ok('نتائج جيدة (3 بين دخول ومراقبة): لا توسع', CYC.auto(S3, L3) === null);
  // الإيقاف بالصفر
  let { S: S4, L: L4 } = setup(mem, { tGood: 0 }); Object.assign(L4.da, mkLive(mem, 'none').da);
  ok('tGood=0 يعطّل التوسع التلقائي', CYC.auto(S4, L4) === null);
  let { S: S4b, L: L4b } = setup(mem, { tAuto: 0 }); Object.assign(L4b.da, mkLive(mem, 'none').da);
  ok('tAuto=0 يعطّل التوسع التلقائي', CYC.auto(S4b, L4b) === null);
  // لا مرشحات مؤهلة: لا إجبار
  let { S: S5, L: L5 } = setup(mem); for (const c of pool_) { L5.f[c.s].mv = 0; L5.sc[c.s] = { st: 'notready' }; L5.f[c.s].vr = 0; L5.f[c.s].ac = 0; } Object.assign(L5.da, mkLive(mem, 'none').da);
  ok('كل ما في «لم تُحلل» خامل: لا تُسحب عملات لإجبار النتائج', CYC.auto(S5, L5) === null && S5.win.members.length === 10);
  // يوم قديم
  let { S: S6, L: L6 } = setup(mem); S6.win.day = '2020-01-01'; Object.assign(L6.da, mkLive(mem, 'none').da);
  ok('نافذة يوم سابق لا تتوسع', CYC.auto(S6, L6) === null);
  // الأعضاء غير المعتمدين لا يُحسبون
  let { S: S7, L: L7 } = setup(mem); S7.mine.M09 = 'excluded'; Object.assign(L7.da, mkLive(mem.slice(0, 9), 'none').da);
  ok('عضو أُخرج من المعتمدة لا يمنع الحكم', CYC.auto(S7, L7) !== null);
  ok('صفحة الدورة تُرسم مع سجل الدفعات التلقائية بلا أخطاء', (() => { S1.pw = null; const html = V.cycle(S1); return /سُحبت تلقائيًا/.test(html) && !/undefined|NaN/.test(html); })());
  const bk = BK.parse(BK.doc({ ...S1, v: 2, welcome: false, qlog: [], mlog: [] }));
  ok('النسخة الاحتياطية تحفظ سجل الدفعات التلقائية', !bk.err && bk.state.win.auto.length === 2 && bk.state.win.auto[0].n === 5, bk.err);
}

console.log('--- الرئيسية، أفضل العملات، الانزلاق، وسوم النتائج، ضعف الصفقة (d1 §3، d2 §30، §31)');
{
  const now = Date.now(), day = CYC.dayKey(now);
  const T = (id, s, px, exit, extra = {}) => ({ id, s, st: 'closed', px, usd: 100, fee: 0, exitFee: 0, at: now - 5 * 864e5, exitAt: now - 864e5, exitPx: exit, sl: px * 0.95, edits: [], ...extra });
  // أفضل العملات
  const S0 = { trades: [T('1', 'BTC', 100, 110), T('2', 'BTC', 100, 104), T('3', 'BTC', 100, 98), T('4', 'ETH', 100, 130), T('5', 'ETH', 100, 120), T('6', 'XRP', 100, 90), T('7', 'XRP', 100, 95), T('8', 'XRP', 100, 99),
    { id: '9', s: 'SOL', st: 'open', px: 1, usd: 10, fee: 0, at: now, edits: [] }] };
  const b3 = JR.best(S0, 3);
  ok('أفضل العملات: لا تدخل عملة بأقل من الحد الأدنى (ETH صفقتان) ولا المفتوحة', b3.rows.map(r => r.s).join() === 'BTC,XRP' && b3.below === 1, J(b3));
  ok('الترتيب بالصافي وأرقام BTC صحيحة (10+4-2=12، نجاح 2/3)', b3.rows[0].s === 'BTC' && Math.abs(b3.rows[0].net - 12) < 1e-9 && b3.rows[0].n === 3 && Math.abs(b3.rows[0].win - 2 / 3) < 1e-9, J(b3.rows[0]));
  ok('الحد 2 يُدخل ETH ويقدّمها بالصافي', JR.best(S0, 2).rows[0].s === 'ETH', J(JR.best(S0, 2).rows.map(r => r.s)));
  ok('لا صفقات: قائمة فارغة بلا انهيار', JR.best({ trades: [] }, 5).rows.length === 0 && JR.best({}, 5).rows.length === 0);

  // وسوم النتائج: من أحداث مسجلة فقط
  const g = (o = {}) => ({ id: 'BTC-1', s: 'BTC', st: 'ended', at: now - 7200e3, hi: 0, scen: 'bounce', mk: 'rising', end: { k: 'sl', at: now - 3600e3, mk: 'rising' }, ...o });
  eq('SL بلا أي حدث إضافي: وسم SL فقط', JR.tags({ dlog: [] }, g()), ['sl']);
  eq('SL مع تغير السوق بين الإصدار والنهاية', JR.tags({ dlog: [] }, g({ end: { k: 'sl', at: now - 3600e3, mk: 'falling' } })), ['sl', 'mkt']);
  eq('SL مع انعكاس 1H مسجل في سجل التحليل بعد الإصدار', JR.tags({ dlog: [{ s: 'BTC', at: now - 5000e3, to: 'none', gate: 3 }] }, g()), ['sl', 'rev1h']);
  eq('انعكاس 1H لعملة أخرى أو قبل الإصدار أو ببوابة أخرى لا يُنسب', JR.tags({ dlog: [{ s: 'ETH', at: now - 5000e3, to: 'none', gate: 3 }, { s: 'BTC', at: now - 9000e3, to: 'none', gate: 3 }, { s: 'BTC', at: now - 5000e3, to: 'none', gate: 2 }] }, g()), ['sl']);
  eq('بلغت TP2 ثم SL: وسم SL وTP2 وسيناريو النجاح', JR.tags({ dlog: [] }, g({ hi: 2 })), ['sl', 'tp2', 'scn:bounce']);
  eq('إشارة بلغت TP3 وانتهت tp: نجاح وبسيناريو', JR.tags({ dlog: [] }, g({ hi: 3, end: { k: 'tp', at: now - 3600e3, mk: 'rising' } })), ['tp3', 'scn:bounce']);
  eq('انتهت مدة التتبع وتأخرت', JR.tags({ dlog: [] }, g({ late: true, end: { k: 'exp', at: now - 3600e3, mk: 'rising' } })), ['exp', 'late']);
  eq('ضائعة أو مُخرجة أو نشطة: لا وسوم', [JR.tags({}, g({ end: { k: 'lost', at: 1 } })), JR.tags({}, g({ end: { k: 'rm', at: 1 } })), JR.tags({}, g({ st: 'active', end: undefined }))], [[], [], []]);
  ok('سيناريو none لا يُنسب نجاحًا', !JR.tags({ dlog: [] }, g({ hi: 1, scen: 'none' })).some(t => t.startsWith('scn:')));
  ok('كل وسم له نص عربي ونوع', ['sl', 'inv', 'rev1h', 'mkt', 'tp1', 'tp2', 'tp3', 'late', 'exp', 'scn:retest'].every(t => JR.tagLabel(t) && /[؀-ۿ]/.test(JR.tagLabel(t)) && ['f', 's', 'd'].includes(JR.tagKind(t))));
  ok('الوسوم المحظورة (اختراق كاذب، ضعف الزخم، تقلب خادع، فشل 15m) لا تُنسب أبدًا', !Object.values(JR.TAG).some(([t]) => /اختراق كاذب|ضعف الزخم|تقلب خادع|فشل 15m/.test(t)));

  // صفحة الإحصائيات: أفضل العملات والوسوم والانزلاق
  const sigE = g({ id: 'BTC-7', hi: 1, total: 75, tp: [110], r1: 1.2, rp: 3, end: { k: 'sl', at: now - 3600e3, px: 99, mk: 'falling' }, px: 100 });
  const S1 = { P: { ...PDEF }, trades: [T('1', 'BTC', 101, 110, { sig: 'BTC-7' }), T('2', 'BTC', 100, 104), T('3', 'BTC', 100, 98), T('4', 'BTC', 100, 103), T('5', 'BTC', 100, 101)], sigs: [sigE, g({ id: 'BTC-8', end: { k: 'sl', at: now - 3000e3, mk: 'rising' }, hi: 0, total: 70, r1: -1, tp: [110] })], exec: {}, mine: {} };
  const html = V.stats(S1);
  ok('الإحصائيات: قسم أفضل العملات يعرض BTC (5 صفقات ≥ الحد 5)', /أفضل العملات أداءً/.test(html) && html.includes('BTC/USDT'));
  ok('الإحصائيات: الانزلاق = (دخولي − دخول الإشارة)/دخول الإشارة = +1.00% وبمتوسطه', /الانزلاق عند الدخول/.test(html) && html.includes('+1.00%'), (html.match(/الانزلاق[^<]*</g) || []).join('|'));
  const cardPart = html.split('الأسباب تُشتق من أحداث')[0];
  ok('الإحصائيات: بطاقة الأسباب تعرض وسم SL وتغير السوق ولا تخترع غيرها', /أسباب الفشل المحتملة/.test(html) && html.includes('وصول SL') && html.includes('تغير السوق') && !/اختراق كاذب|ضعف الزخم|تقلب خادع|فشل 15m/.test(cardPart) && /اختراق كاذب وضعف الزخم وتقلب خادع لا تُنسب/.test(html));
  ok('الإحصائيات: بلا NaN أو undefined', !/NaN|undefined/.test(html), (html.match(/.{20}(NaN|undefined).{20}/) || [])[0]);
  const S1b = { ...S1, trades: S1.trades.slice(0, 2), P: { ...PDEF, nBest: 5 } };
  ok('أقل من الحد: يُشرح سبب غياب الترتيب بدل جدول فارغ', /لا تدخل عملة هذا الترتيب قبل أن تُغلق/.test(V.stats(S1b)));
  const html2 = V.trades({ ...S1, tab: 'sigs' });
  ok('جدول الإشارات المنتهية يحمل عمود الأسباب', /الأسباب \(من أحداث مسجلة\)/.test(V.trades(S1)) || /الأسباب \(من أحداث مسجلة\)/.test(html2), '');

  // الرئيسية
  const saved = { da: LIVE.da, sc: LIVE.sc, tick: LIVE.tick, f: LIVE.f, q: LIVE.q };
  LIVE.tick = { BTC: { p: 105, o: 100 }, ETH: { p: 50, o: 50 }, ADA: { p: 1, o: 1 } }; LIVE.f = {}; LIVE.q = {};
  LIVE.da = { ETH: { status: 'enter', total: 82, reason: '', cond: '', gate: 0, at: now }, ADA: { status: 'watch', total: 64, reason: 'x', cond: 'انتظار تراجع السعر', gate: 8, at: now }, BTC: { status: 'none', total: 40, reason: 'y', gate: 5, at: now } };
  LIVE.sc = { ETH: { st: 'candidate' }, ADA: { st: 'candidate' }, BTC: { st: 'notready' } };
  const H = { P: { ...PDEF }, mine: { BTC: 'approved', ETH: 'approved', ADA: 'approved' }, fav: {}, welcome: false, exec: {}, alog: [{ id: 'a', k: 'sl', s: 'BTC', at: now, text: 't', r: 0, go: '' }],
    trades: [{ id: 'o1', s: 'BTC', st: 'open', px: 100, usd: 100, fee: 0, at: now - 3600e3, sl: 95, tp: [], edits: [] }, T('c1', 'ETH', 100, 112, { exitAt: now - 60e3 })],
    sigs: [{ id: 'ETH-9', s: 'ETH', st: 'active', at: now - 1800e3, px: 50, total: 82, sl: 48, tp: [55], rr: [2], ref: now, scen: 'bounce', mk: 'rising', hi: 0, tpAt: {} }],
    win: { day, at: now, fill: 0, members: [{ s: 'ETH', t: 'f', r: 'cand', st: 'candidate', it: 1 }, { s: 'ADA', t: 'p', r: 'cand', st: 'candidate', it: 1 }, { s: 'BTC', t: 'x', r: 'cand', st: 'notready', it: 0.5 }], drop: [] } };
  const hh = V.home(H);
  ok('الرئيسية: بطاقات أفضل الفرص وصفقاتي المفتوحة وملخص اليوم', /أفضل الفرص الحالية/.test(hh) && /صفقاتي المفتوحة · /.test(hh) && /ملخص اليوم/.test(hh), '');
  ok('الرئيسية: الصفقة المفتوحة بربحها الحي (+5.00 USDT) وسعر الدخول والوقف', hh.includes('+5.00 USDT') && hh.includes('وقف'), '');
  ok('الرئيسية: الإشارة النشطة بوضع تنفيذها ودرجتها', /إشاراتي النشطة · /.test(hh) && hh.includes('غير محدد') && hh.includes('82 / 100'));
  ok('الرئيسية: أفضل الفرص تُرتب دخول ثم مراقبة (ETH قبل ADA) وتستبعد «لا صفقة»', hh.indexOf('#coin-eth') > 0 && hh.indexOf('#coin-eth') < hh.indexOf('#coin-ada') && !hh.includes('#coin-btc'), '');
  const hTxt = hh.replace(/<[^>]+>/g, '');
  ok('الرئيسية: ملخص اليوم: حجم النافذة وتوزيعها وعدد الإغلاقات والتنبيهات', hTxt.includes('نافذة الدورة') && /3 · 1 جديدة · 1 سابقة · 1 إضافية/.test(hTxt) && /تنبيهات غير مقروءة1/.test(hTxt), (hTxt.match(/نافذة الدورة.{0,60}/) || [])[0]);
  ok('الرئيسية: صفقة أغلقت اليوم تُحسب (+12.00 USDT)', hh.includes('+12.00 USDT'), '');
  ok('الرئيسية: بلا NaN أو undefined', !/NaN|undefined/.test(hh), (hh.match(/.{25}(NaN|undefined).{25}/) || [])[0]);
  const hEmpty = V.home({ ...H, trades: [], sigs: [], win: null, alog: [] });
  ok('الرئيسية بلا صفقات ولا إشارات ولا نافذة: رسائل فارغة مفهومة بلا انهيار', /لا توجد صفقات مفتوحة/.test(hEmpty) && /لا توجد إشارات تجريبية نشطة/.test(hEmpty) && /لم تُبنَ نافذة اليوم بعد/.test(hEmpty) && !/NaN|undefined/.test(hEmpty));
  LIVE.da = {}; LIVE.sc = {};
  ok('الرئيسية بلا أي تحليل عميق: لا فرصة والسبب أنها نتيجة للسوق', /لا توجد فرصة الآن/.test(V.home({ ...H, trades: [], sigs: [], win: null })));
  Object.assign(LIVE, saved);
  ok('الاسم في القائمة «الرئيسية» والتسمية القديمة زالت من الصفحة', /<h1>الرئيسية<\/h1>/.test(hh) && !/متابعة عملاتك/.test(hh));

  // سبب الاستبعاد
  const X = { P: { ...PDEF }, mine: { AAA: 'excluded', BBB: 'excluded', CCC: 'approved' }, xr: { AAA: 'قرار شخصي' }, tab: 'excluded', q: '', msg: '' };
  const xh = V.lists(X);
  ok('قائمة المستبعدة: حقل سبب لكل عملة وقيمته المحفوظة', /سبب الاستبعاد/.test(xh) && xh.includes('value="قرار شخصي"') && (xh.match(/data-chg="xr"/g) || []).length === 2);
  const cx = { S: X, save() { this.saved = 1; } };
  ok('حفظ سبب الاستبعاد يتم بلا إعادة رسم (skip) ويقصّ الطول ويقبل الرمز الصالح فقط', CHG.xr(cx, { dataset: { s: 'BBB' }, value: '  ' + 'ي'.repeat(200) + '  ' }) === 'skip' && X.xr.BBB.length === 120 && cx.saved === 1);
  CHG.xr(cx, { dataset: { s: 'AAA' }, value: '   ' });
  ok('تفريغ الحقل يحذف السبب', !('AAA' in X.xr));
  CHG.xr(cx, { dataset: { s: '__proto__' }, value: 'x' }); CHG.xr(cx, { dataset: { s: 'ZZZ' }, value: 'x' });
  ok('رمز غير صالح أو غير موجود في القوائم لا يُحفظ', !('ZZZ' in X.xr) && Object.keys(X.xr).join() === 'BBB' && ({}).x === undefined);

  // data-lchg: تحديث السعر الحي لا يلمس عنصر الفرز
  const hh2 = V.home({ ...H, trades: [], sigs: [] });
  ok('عناصر السعر الحي data-lchg والقائمة المنسدلة وحدها data-chg (لا تعارض)', /<span data-lchg="BTC">/.test(hh2) && /<select id="sort-in" data-chg="sort">/.test(hh2) && !/<span data-chg=/.test(hh2));
}

console.log('--- تنبيه ضعف صفقة مفتوحة (d2 §30)');
{
  const now = Date.now(), mkS = (o = {}) => ({ P: { ...PDEF }, mine: { BTC: 'approved' }, trades: [{ id: 'T1', s: 'BTC', st: 'open', px: 100, usd: 100, fee: 0, at: now - 7200e3, sl: 90, tp: [], edits: [] }], sigs: [], dlast: {}, dlog: [], exec: {}, alog: [], adk: {}, al: AL.defaults(), fav: {}, ...o });
  const S = mkS();
  ok('النوع مبني ومفعّل افتراضيًا', AL.TYPES.some(([k, , d]) => k === 'weak' && d === 1) && S.al.on.weak === true);
  AL.process(S, { q: {}, tick: {}, f: {}, da: {} }, [{ k: 'weak', s: 'BTC', why: 'اتجاه 4H ضعيف أو جانبي', status: 'watch', gate: 2 }], now);
  const a = S.alog.find(x => x.k === 'weak');
  ok('نص التنبيه: العملة والسبب وأن الوقف لم يتحقق وأن القرار لك', a && /BTC\/USDT/.test(a.text) && /اتجاه 4H/.test(a.text) && /لم يتحقق وقفك/.test(a.text) && /قرار الخروج لك/.test(a.text) && a.go === 'pair-btc', a && a.text);
  AL.process(S, { q: {}, tick: {}, f: {}, da: {} }, [{ k: 'weak', s: 'BTC', why: 'x', gate: 3 }], now + 60e3);
  ok('فترة هدوء 6 ساعات: لا يتكرر', S.alog.filter(x => x.k === 'weak').length === 1);
  AL.process(S, { q: {}, tick: {}, f: {}, da: {} }, [{ k: 'weak', s: 'BTC', why: 'x', gate: 3 }], now + 6.1 * 3600e3);
  ok('يُعاد بعدها', S.alog.filter(x => x.k === 'weak').length === 2);
  ok('أولوية التنبيه: صفقاتي المفتوحة', AL.PRIO ? AL.PRIO.weak === 0 : true);
  const S2 = mkS(); S2.al.on.weak = false;
  AL.process(S2, { q: {}, tick: {}, f: {}, da: {} }, [{ k: 'weak', s: 'BTC', why: 'x', gate: 2 }], now);
  ok('إيقاف النوع من الإعدادات يمنعه', S2.alog.length === 0);

  // القاعدة نفسها (دالة حقيقية مصدَّرة من deep.js)
  const W = (was, prev, res) => DEEP.weakened(was, prev, res);
  ok('قاعدة الضعف: دخول ← مراقبة عند 1H', W('enter', null, { status: 'watch', gate: 3 }));
  ok('قاعدة الضعف: مراقبة ← لا صفقة عند 4H', W('watch', { status: 'watch', gate: 5 }, { status: 'none', gate: 2 }));
  ok('قاعدة الضعف: مراقبة بوابة 6 ← مراقبة بوابة 3 (تراجع داخل الحالة)', W('watch', { status: 'watch', gate: 6 }, { status: 'watch', gate: 3 }));
  ok('بوابة 15m أو ما بعدها (4..8): ليس ضعف 4H/1H', !W('enter', null, { status: 'watch', gate: 4 }) && !W('enter', null, { status: 'none', gate: 5 }));
  ok('تحسن (مراقبة عند 3 ← مراقبة عند 6) أو بقاء: لا ضعف', !W('watch', { status: 'watch', gate: 3 }, { status: 'watch', gate: 6 }) && !W('watch', { status: 'watch', gate: 3 }, { status: 'watch', gate: 3 }));
  ok('من لا صفقة أو غير مؤهلة أو بلا حالة سابقة: لا ضعف', !W('none', null, { status: 'none', gate: 2 }) && !W('na', null, { status: 'none', gate: 2 }) && !W(undefined, null, { status: 'none', gate: 2 }));
  ok('إلى دخول أو إلى غير مؤهلة: ليس ضعفًا (تعطل البيانات له تنبيهه)', !W('watch', null, { status: 'enter', gate: 0 }) && !W('enter', null, { status: 'na', gate: 1 }));

  // تكامل حقيقي: سوق هابط (بوابة 4H) وآخر حالة محفوظة «دخول»
  const t0 = Math.floor((Date.now() - 40 * 864e5) / H4) * H4, c15 = candles(4 * 24 * 40, { t0, drift: -0.0005, vol: 0.003, seed: 31, vbase: 5000 });
  const toQ = rows => ({ state: 'Valid', closed: rows, issues: [], codes: [], count: rows.length, need: 1, last: rows.at(-1).ct, late: 10e3, miss: 0 });
  const mkL = () => ({ q: { BTC: { '15m': toQ(DEEP.tail(c15, M15, 200)), '1h': toQ(DEEP.tail(DEEP.agg(c15, H1), H1, 120)), '4h': toQ(DEEP.tail(DEEP.agg(c15, H4), H4, 120)) } }, f: { BTC: { liq: 1e9 } }, tick: { BTC: { p: c15.at(-1).c } }, da: {} });
  const nowI = c15.at(-1).ct + 1, Pi = { ...PDEF, tLiq: 0 };
  const run1 = (S2, prevStatus) => { S2.dlast.BTC = prevStatus; return DEEP.run(S2, mkL(), ['BTC'], nowI); };
  const Sa = { P: Pi, mine: { BTC: 'approved' }, sigs: [], dlast: {}, dlog: [], exec: {}, trades: mkS().trades };
  const evA = run1(Sa, 'enter');
  const resA = Sa.dlog.at(-1);
  ok('تكامل: التحليل الحقيقي لسوق هابط يتوقف عند بوابة 4H بلا صفقة', resA && resA.to === 'none' && resA.gate === 2, J(resA));
  ok('تكامل: صفقة مفتوحة + تراجع من «دخول»: يصدر حدث weak واحد بالبوابة وسببها', evA.filter(e => e.k === 'weak').length === 1 && evA.find(e => e.k === 'weak').gate === 2 && /4H/.test(evA.find(e => e.k === 'weak').why), J(evA));
  const Sb = { P: Pi, mine: { BTC: 'approved' }, sigs: [], dlast: {}, dlog: [], exec: {}, trades: [] };
  ok('تكامل: بلا صفقة مفتوحة لا يصدر weak', !run1(Sb, 'enter').some(e => e.k === 'weak'));
  const Sc = { P: Pi, mine: { BTC: 'approved' }, sigs: [], dlast: {}, dlog: [], exec: {}, trades: mkS().trades.map(t => ({ ...t, st: 'closed' })) };
  ok('تكامل: صفقة مغلقة لا تُعدّ', !run1(Sc, 'enter').some(e => e.k === 'weak'));
  const Sd = { P: Pi, mine: { BTC: 'approved' }, sigs: [], dlast: {}, dlog: [], exec: {}, trades: mkS().trades };
  ok('تكامل: كانت «لا صفقة» أصلًا: لا weak', !run1(Sd, 'none').some(e => e.k === 'weak'));
  // الحدث يصل إلى التنبيهات بنص الصفقة
  const Se = mkS(); AL.process(Se, { q: {}, tick: {}, f: {}, da: {} }, evA, now);
  ok('من المحرك إلى التنبيه: يظهر تنبيه ضعف لـBTC', Se.alog.some(x => x.k === 'weak' && x.s === 'BTC'));
}

console.log('--- أسباب الأهداف (d2 §27)');
{
  const z = DEEP.zonesTf([{ p: 100, tf: '1H' }, { p: 100.1, tf: '4H' }, { p: 105, tf: '15m' }, { p: 105.2, tf: '15m' }, { p: 110, tf: '1H' }], 0.5);
  eq('تجميع المناطق يحفظ إطارات كل منطقة بترتيب 4H ثم 1H ثم 15m وقيمة المنطقة أدنى قمة فيها', z, [{ p: 100, tf: '4H+1H' }, { p: 105, tf: '15m' }, { p: 110, tf: '1H' }]);
  ok('نص السبب: مقاومة بإطارها أو إسقاط حركة', /مقاومة سابقة على 4H و1H/.test(DEEP.tpWhy({ k: 'res', tf: '4H+1H' })) && /إسقاط نصف/.test(DEEP.tpWhy({ k: 'proj', f: 0.5 })) && /كاملًا/.test(DEEP.tpWhy({ k: 'proj', f: 1 })) && DEEP.tpWhy(null) === '');
  // تحليل حقيقي على بيانات اصطناعية صاعدة
  const t0 = Math.floor((Date.now() - 40 * 864e5) / H4) * H4, c15 = candles(4 * 24 * 40, { t0, drift: 0.0004, vol: 0.003, seed: 21, vbase: 5000 });
  let plan = null, res = null, planP = null;
  for (let cut = 4 * 24 * 12; cut < c15.length && !(plan && planP); cut += 3) {
    const c = c15.slice(0, cut), r = DEEP.analyze({ c15: DEEP.tail(c, M15, 200), c1h: DEEP.tail(DEEP.agg(c, H1), H1, 120), c4h: DEEP.tail(DEEP.agg(c, H4), H4, 120), P: { ...PDEF, tLiq: 0 }, price: c.at(-1).c, ok: true });
    if (r.plan && r.plan.tp?.length) { if (!plan && r.plan.tpw.some(w => w.k === 'res')) { plan = r.plan; res = r; } if (!planP && r.plan.proj) planP = r.plan; }
  }
  ok('وُجدت خطة بهدف من مقاومة وأخرى بهدف إسقاط في البيانات الاصطناعية', !!plan && !!planP);
  ok('الخطة تحمل سببًا لكل هدف بنفس العدد والترتيب', plan.tpw.length === plan.tp.length && planP.tpw.length === planP.tp.length && plan.tpw.every(w => w.k === 'res' || w.k === 'proj'), JS(plan.tpw));
  ok('أسباب المقاومة تذكر الإطار (4H/1H/15m أو مجمّعة)، والإسقاط يُعلَّم مع proj', plan.tpw.every(w => w.k === 'proj' ? plan.proj : /^(4H|1H|15m)(\+(4H|1H|15m))*$/.test(w.tf)) && planP.proj && planP.tpw.every(w => w.k === 'proj' || w.k === 'res'), JS({ a: plan.tpw, b: planP.tpw }));
  const g = DEEP.signal('BTC', { ...res, plan, reason: 'x', sc: { k: 'bounce' } }, 1, 2, 'rising');
  ok('الإشارة تحفظ أسباب أهدافها نصًا عربيًا (لا يتغير بتغير الشيفرة)', g.tpw.length === plan.tp.length && g.tpw.every(x => typeof x === 'string' && /[؀-ۿ]/.test(x)), JS(g.tpw));
  const bk = BK.parse(BK.doc({ mine: { BTC: 'approved' }, P: { ...PDEF }, v: 2, welcome: false, sigs: [{ ...g, id: 'BTC-1700000000001', px: 100, sl: 95, tp: [105, 110], rr: [1, 2], dur: [2, 5], tpw: ['مقاومة سابقة على 4H', 'x'.repeat(200), 'ثالث', 'رابع'] }] }));
  ok('النسخة الاحتياطية تحفظ أسباب الأهداف مقصوصة (3 أهداف، 90 حرفًا)', !bk.err && bk.state.sigs[0].tpw.length === 3 && bk.state.sigs[0].tpw[1].length === 90 && bk.state.sigs[0].tpw[0] === 'مقاومة سابقة على 4H', bk.err || JS(bk.state.sigs[0].tpw));
  const bk2 = BK.parse(BK.doc({ mine: { BTC: 'approved' }, P: { ...PDEF }, v: 2, welcome: false, sigs: [{ ...g, id: 'BTC-1700000000002', px: 100, sl: 95, tp: [105], rr: [1], dur: [2], tpw: undefined }] }));
  ok('إشارة قديمة بلا الحقل تُقبل ولا يُخترع لها سبب', !bk2.err && !('tpw' in bk2.state.sigs[0]));
  const html = V.trades({ P: { ...PDEF }, trades: [], exec: {}, mine: {}, sigs: [{ ...g, id: 'BTC-1700000000001', st: 'active', at: Date.now() - 3600e3, px: 100, sl: 95, tp: [105, 110], rr: [1, 2], dur: [2, 5], hi: 0, tpAt: {}, tpw: ['مقاومة سابقة على 4H', 'إسقاط نصف حجم آخر موجة صاعدة على 1H (لا مقاومة قريبة)'] }] });
  ok('صفحة الصفقات تعرض سبب كل هدف تحته', html.includes('مقاومة سابقة على 4H') && html.includes('إسقاط نصف حجم آخر موجة'), '');
  const pairHtml = (() => { const S = { P: { ...PDEF }, mine: { BTC: 'approved' }, fav: {}, sigs: [], trades: [], exec: {}, ms: null }; LIVE.da = { BTC: { ...res, plan, status: 'enter', total: 80, reason: 'x', cond: '', gate: 0, at: Date.now(), key: 1, ok: true } }; LIVE.tick = { BTC: { p: plan.entry, o: plan.entry } }; LIVE.q = {}; LIVE.f = {}; LIVE.sc = {}; try { return V.coin(S, 'BTC'); } catch (e) { return 'ERR ' + e.message; } finally { LIVE.da = {}; LIVE.tick = {}; } })();
  ok('صفحة التحليل تعرض سبب الهدف 1', /مقاومة سابقة على|إسقاط/.test(pairHtml) && !/^ERR/.test(pairHtml), pairHtml.slice(0, 80));
}

console.log('--- صلاحية الإشارة: لا عمر ثابت، ضعف، وإنهاء بتغير هيكلي (d2 §26)');
{
  const now = Date.now(), M = 15 * 60e3;
  const mkSig = (o = {}) => ({ id: 'BTC-1700000000001', s: 'BTC', at: now - 6 * 3600e3, ref: now - 6 * 3600e3, px: 100, sl: 95, inv: 95, tp: [105, 110], rr: [1, 2], rrMix: 1.4, dur: [4, 8], total: 75, sc: [20, 20, 20, 15], scen: 'bounce', why: 'x', ver: 0, rp: 5, mk: 'rising', st: 'active', hi: 0, mfe: 0, mae: 0, tpAt: {}, r1: null, ...o });
  const R = (status, gate, o = {}) => ({ status, gate, reason: 'سبب ' + gate, cond: status === 'watch' ? 'شرط' : '', price: 98, ...o });
  ok('لا تحليل أو بيانات معطلة (na): لا قرار', DEEP.lifecycle(mkSig(), null) === null && DEEP.lifecycle(mkSig(), R('na', 1)) === null && DEEP.lifecycle(mkSig({ st: 'ended' }), R('none', 2)) === null);
  ok('4H هابط أو مكسور (none عند 2): انتهاء بنيوي', DEEP.lifecycle(mkSig(), R('none', 2)).act === 'end' && DEEP.lifecycle(mkSig(), R('none', 2)).k === 'struct');
  ok('انعكاس 1H (none عند 3): انتهاء بنيوي', DEEP.lifecycle(mkSig(), R('none', 3)).act === 'end');
  ok('ضعف جزئي على 4H أو 1H (watch عند 2 أو 3): تحت المراقبة', DEEP.lifecycle(mkSig(), R('watch', 2)).act === 'weak' && DEEP.lifecycle(mkSig(), R('watch', 3)).act === 'weak' && /شرط/.test(DEEP.lifecycle(mkSig(), R('watch', 3)).why));
  ok('15m أو الوقف أو مساحة الهدف أو المطاردة لا تُنهي إشارة قائمة (شروط دخول لا بقاء)', [4, 5, 6, 7, 8].every(g => DEEP.lifecycle(mkSig(), R('none', g)).act === 'ok' && DEEP.lifecycle(mkSig(), R('watch', g)).act === 'ok'));
  ok('بقاء «دخول» أو ضعف الدرجة (gate 0): فعالة', DEEP.lifecycle(mkSig(), R('enter', 0)).act === 'ok' && DEEP.lifecycle(mkSig(), R('watch', 0)).act === 'ok');
  // التطبيق
  const g0 = mkSig(), snap = JSON.stringify(g0);
  const e1 = DEEP.applyLife(g0, R('none', 3, { price: 97 }), now);
  ok('الانتهاء البنيوي: حالة ended ونوع struct وسعر التحليل ووقته', e1.sig.st === 'ended' && e1.sig.end.k === 'struct' && e1.sig.end.px === 97 && e1.sig.end.at === now);
  ok('نتيجة R بسعر الانتهاء: (97−100)/(100−95) = −0.6', Math.abs(e1.sig.r1 + 0.6) < 1e-9, e1.sig.r1);
  ok('الأصل لا يُعدَّل (لا يُكتب فوق التحليل الأصلي)', JSON.stringify(g0) === snap && g0.st === 'active');
  const e2 = DEEP.applyLife(mkSig({ hi: 1, r1: 1, tpAt: { 1: now - 3600e3 } }), R('none', 2, { price: 103 }), now);
  ok('بعد بلوغ الهدف الأول: تنتهي بنيويًا وتحتفظ بنتيجتها (+1R) لا بسعر الانتهاء', e2.sig.end.k === 'struct' && e2.sig.r1 === 1 && e2.sig.hi === 1);
  // السعر اللحظي تحت الوقف (95) قبل اكتمال الشمعة: لا تتجاوز الخسارة −1R، وتُسجَّل «وقف» مع السعر المرصود
  const b1 = DEEP.applyLife(mkSig(), R('none', 2, { price: 82.5 }), now).sig;
  ok('تغير هيكلي والسعر تحت الوقف: النهاية وقف بـ−1R وسعر الوقف، لا −3.5R', b1.end.k === 'sl' && b1.r1 === -1 && b1.end.px === 95 && b1.end.seen === 82.5, JS(b1.end) + ' ' + b1.r1);
  const b2 = DEEP.applyLife(mkSig(), R('none', 2, { price: 95 }), now).sig;
  ok('السعر على الوقف تمامًا يُعد وقفًا', b2.end.k === 'sl' && b2.r1 === -1);
  const b3 = DEEP.applyLife(mkSig({ hi: 1, r1: 1, tpAt: { 1: now - 3600e3 } }), R('none', 3, { price: 90 }), now).sig;
  ok('بعد الهدف الأول ثم هبوط تحت الوقف: تبقى نتيجة أول حسم +1R', b3.end.k === 'sl' && b3.r1 === 1);
  const w1 = DEEP.applyLife(mkSig(), R('watch', 3), now), w2 = DEEP.applyLife(w1.sig, R('watch', 2), now + M);
  ok('الضعف: علم بالوقت والبوابة والسبب، حدث جديد مرة واحدة فقط', w1.sig.weak.gate === 3 && w1.lc.fresh === true && w2.sig.weak.at === now && w2.sig.weak.gate === 2 && w2.lc.fresh === false, JS({ a: w1.sig.weak, b: w2.sig.weak }));
  const ok1 = DEEP.applyLife(w2.sig, R('enter', 0), now + 2 * M);
  ok('زوال الضعف: يُرفع العلم وتبقى الإشارة فعالة', ok1.sig.st === 'active' && !('weak' in ok1.sig));
  // المدة: 0 = بلا حد، وإلا تنتهي
  const cs = candles(96 * 30, { t0: now - 31 * 864e5, p0: 100, drift: 0, vol: 0.0001, seed: 3 }).map(c => ({ ...c, h: 101, l: 99.5 }));
  const sgLong = mkSig({ at: cs[0].t, ref: cs[0].t - 1, tchk: undefined });
  const t0r = DEEP.track(sgLong, cs, { ...PDEF, xTrackDays: 0 }, now);
  ok('xTrackDays = 0: بعد 30 يومًا بلا هدف ولا وقف تبقى نشطة (لا تنتهي بالمدة)', t0r.st === 'active', JS(t0r.end));
  const t7r = DEEP.track(sgLong, cs, { ...PDEF, xTrackDays: 7 }, now);
  ok('xTrackDays = 7: تنتهي بالمدة (exp) بسعر الإغلاق وR عندها', t7r.st === 'ended' && t7r.end.k === 'exp' && t7r.r1 != null);
  ok('الإعداد الافتراضي بلا حد زمني', PDEF.xTrackDays === 0 && PDEF.xEvt === 1.5 && PINFO.some(([k]) => k === 'xEvt') && PINFO.some(([k]) => k === 'xTrackDays'));

  // run: الترتيب: SL على الشموع يسبق الانتهاء البنيوي
  const base = now - now % M, mkL = (da, closed) => ({ q: { BTC: { '15m': { state: 'Valid', closed, issues: [], last: closed.at(-1)?.ct, late: 1 } } }, f: {}, tick: { BTC: { p: da.price } }, da: { BTC: da } });
  const S1 = { P: { ...PDEF }, mine: { BTC: 'approved' }, trades: [], sigs: [mkSig({ at: base - 3600e3, ref: base - M - 1, tchk: base - M - 1 })], dlast: {}, dlog: [], exec: {}, ms: { st: 'falling' } };
  const hit = { t: base - M, ct: base - 1, o: 99, h: 99.5, l: 94, c: 95, v: 1, qv: 1, n: 1, closed: true };
  const ev1 = DEEP.run(S1, mkL(R('none', 3, { price: 95 }), [hit]), [], base);
  ok('شمعة لمست الوقف + تحليل بنيوي هابط: النتيجة SL (الحدث الفعلي أولًا) لا struct', S1.sigs[0].end.k === 'sl' && ev1.filter(e => e.k === 'end').length === 1 && ev1.find(e => e.k === 'end').why === 'sl', JS(S1.sigs[0].end));
  const calm = { t: base - M, ct: base - 1, o: 99, h: 99.5, l: 98.5, c: 99, v: 1, qv: 1, n: 1, closed: true };
  const S2 = { P: { ...PDEF }, mine: { BTC: 'approved' }, trades: [], sigs: [mkSig({ at: base - 3600e3, ref: base - M - 1, tchk: base - M - 1 })], dlast: {}, dlog: [], exec: {}, ms: { st: 'falling' } };
  const ev2 = DEEP.run(S2, mkL(R('none', 3, { price: 98 }), [calm]), [], base);
  ok('بلا لمس وقف + انعكاس 1H: تنتهي struct بحدث end وبحالة السوق عند النهاية', S2.sigs[0].st === 'ended' && S2.sigs[0].end.k === 'struct' && S2.sigs[0].end.mk === 'falling' && ev2.some(e => e.k === 'end' && e.why === 'struct' && e.sigObj.id === 'BTC-1700000000001'), JS(S2.sigs[0]));
  ok('نتيجة struct تُحسب في أداء الإشارات (مع R) وتظهر في الإحصاء', (() => { const st = JR.sigStats(S2.sigs); return st.n === 1 && st.struct === 1 && Math.abs(S2.sigs[0].r1 + 0.4) < 1e-9; })(), JS(S2.sigs[0].r1));
  const S3 = { P: { ...PDEF }, mine: { BTC: 'approved' }, trades: [], sigs: [mkSig({ at: base - 3600e3, ref: base - M - 1, tchk: base - M - 1 })], dlast: {}, dlog: [], exec: { 'BTC-1700000000001': [{ st: 'yes', at: now }] }, ms: { st: 'rising' } };
  const ev3 = DEEP.run(S3, mkL(R('watch', 2, { price: 99 }), [calm]), [], base);
  ok('ضعف على إشارة أعلنت دخولها: علم + حدث weak (pos=sig)', S3.sigs[0].st === 'active' && S3.sigs[0].weak?.gate === 2 && ev3.filter(e => e.k === 'weak' && e.pos === 'sig').length === 1, JS({ w: S3.sigs[0].weak, ev: ev3 }));
  const ev3b = DEEP.run(S3, mkL(R('watch', 2, { price: 99 }), [calm]), [], base + 1);
  ok('الضعف نفسه لا يكرر الحدث', ev3b.filter(e => e.k === 'weak').length === 0 && S3.sigs[0].weak.at === base);
  const S4 = { ...S3, sigs: [mkSig({ at: base - 3600e3, ref: base - M - 1, tchk: base - M - 1 })], exec: {} };
  const ev4 = DEEP.run(S4, mkL(R('watch', 3, { price: 99 }), [calm]), [], base);
  ok('ضعف على إشارة لم تعلن دخولها: يُعلَّم فقط بلا تنبيه', S4.sigs[0].weak && ev4.filter(e => e.k === 'weak').length === 0);
  const Sn = { ...S3, sigs: [mkSig({ at: base - 3600e3, ref: base - M - 1, tchk: base - M - 1 })], exec: {} };
  DEEP.run(Sn, mkL({ status: 'na', gate: 1, reason: 'بيانات', price: 99 }, [calm]), [], base);
  ok('تعطل البيانات (na): لا ضعف ولا إنهاء', Sn.sigs[0].st === 'active' && !Sn.sigs[0].weak);
  // الوسوم والعرض
  ok('وسوم: struct قبل أي هدف = سبب فشل، وبعد هدف = تأخر/إنهاء محايد', JR.tags({}, { ...S2.sigs[0], hi: 0 }).includes('struct') && JR.tags({}, { ...S2.sigs[0], hi: 1 }).includes('struct2') && JR.tagKind('struct') === 'f' && JR.tagKind('struct2') === 'd');
  ok('تسميات النهاية البنيوية موجودة في الدفتر والتنبيهات', /هيكلي/.test(JR.END.struct) && JR.DONE.has('struct'));
  const bk = BK.parse(BK.doc({ mine: { BTC: 'approved' }, P: { ...PDEF }, v: 2, welcome: false, sigs: [S2.sigs[0], S3.sigs[0]] }));
  ok('النسخة الاحتياطية تقبل نهاية struct وعلم الضعف وتحفظهما', !bk.err && bk.state.sigs[0].end.k === 'struct' && bk.state.sigs[1].weak.gate === 2 && bk.state.sigs[1].weak.at === base, bk.err);
  const bk3 = BK.parse(BK.doc({ mine: { BTC: 'approved' }, P: { ...PDEF }, v: 2, welcome: false, sigs: [{ ...S3.sigs[0], weak: { at: 'x', gate: 9, why: 1 } }, { ...S2.sigs[0], st: 'ended', end: { ...S2.sigs[0].end, k: 'bogus' } }] }));
  ok('علم ضعف فاسد يُسقط ونهاية مجهولة تُسقط الإشارة', !bk3.err && bk3.state.sigs.length === 1 && !('weak' in bk3.state.sigs[0]), JS(bk3.state.sigs));
  const htmlW = V.trades({ P: { ...PDEF }, trades: [], exec: {}, mine: {}, sigs: [S3.sigs[0], mkSig({ id: 'ETH-1700000000001', s: 'ETH' })] });
  ok('صفحة الصفقات: بطاقة الضعيفة 🟡 مع سببها، والسليمة 🟢 فعالة', /🟡 ضعف/.test(htmlW) && /🟢 فعالة/.test(htmlW) && /الإشارة لا تنتهي بالوقت وحده/.test(htmlW));
  LIVE.da = {}; LIVE.sc = {}; LIVE.tick = {};
  const hh = V.home({ P: { ...PDEF }, mine: { BTC: 'approved' }, fav: {}, welcome: false, exec: {}, alog: [], trades: [], sigs: [S3.sigs[0]], win: null });
  ok('الرئيسية: الإشارة الضعيفة تحمل علم 🟡', /🟡 ضعف/.test(hh));
  ok('العرض الإلكتروني للنهاية البنيوية في جدول المنتهية', /انتهت بتغير هيكلي/.test(V.trades({ P: { ...PDEF }, trades: [], exec: {}, mine: {}, sigs: [S2.sigs[0]] })));
  // تنبيه النهاية
  const Sa = { P: { ...PDEF }, mine: { BTC: 'approved' }, trades: [], sigs: [], exec: {}, alog: [], adk: {}, al: { ...AL.defaults(), on: { ...AL.defaults().on, end: true } }, fav: {} };
  AL.process(Sa, { q: {}, tick: {}, f: {}, da: {} }, ev2, now);
  ok('تنبيه نهاية الإشارة بنص التغير الهيكلي', Sa.alog.some(a => a.k === 'end' && /هيكلي/.test(a.text)), JS(Sa.alog.map(a => a.text)));
  const Sb = { ...Sa, alog: [], adk: {}, al: AL.defaults() };
  AL.process(Sb, { q: {}, tick: {}, f: {}, da: {} }, ev3, now);
  ok('تنبيه الضعف لإشارة أعلنت دخولها بنص الإشارة', Sb.alog.some(a => a.k === 'weak' && /إشارة BTC\/USDT التي أعلنت دخولها/.test(a.text) && /لم يتحقق وقفها/.test(a.text)), JS(Sb.alog.map(a => a.text)));
  // التاريخي: القاعدة نفسها
  ok('الاختبار التاريخي: struct ضمن المنتهية المحسوبة وتظهر نسبتها في المقاييس', (() => { const m = RP.metrics([{ st: 'ended', end: { k: 'struct', at: 3 }, at: 1, r1: -0.4, rp: 1, hi: 0, tp: [1] }, { st: 'ended', end: { k: 'tp', at: 3 }, at: 1, r1: 2, rp: 1, hi: 1, tp: [1] }], 0.1); return m.n === 2 && m.struct === 0.5; })());
}

console.log('--- حالة السوق: الأساس 4H، إنذار 1H، الاندفاع الواسع، سجل الأنظمة (d2 §19، §22)');
{
  const mktStrip = vm.runInContext('mktStrip', ctx), now = Date.now();
  const coins = Array.from({ length: 12 }, (_, i) => 'C' + i);
  const mk4 = (drift, seed) => candles(120, { t0: Math.floor(now / H4) * H4 - 120 * H4, ms: H4, drift, vol: 0.004, seed, p0: 100 });
  const mk1 = (drift, seed) => candles(120, { t0: Math.floor(now / H1) * H1 - 120 * H1, ms: H1, drift, vol: 0.004, seed, p0: 100 });
  const toQ = rows => ({ state: 'Valid', closed: rows, issues: [], codes: [], count: rows.length, need: 1, last: rows.at(-1).ct, late: 0, miss: 0 });
  const build = (d4, d1, chg = () => 0.5) => {
    const q = {}, tick = {};
    coins.forEach((s, i) => { const c4 = mk4(d4, 10 + i), c1r = mk1(d1, 40 + i), k = c4.at(-1).c / c1r.at(-1).c, c1 = c1r.map(r => ({ ...r, o: r.o * k, h: r.h * k, l: r.l * k, c: r.c * k })), p = c4.at(-1).c; q[s] = { '4h': toQ(c4), '1h': toQ(c1) }; tick[s] = { p, o: p / (1 + chg(i) / 100) }; });
    return { q, tick, f: {}, da: {} };
  };
  const S = { P: { ...PDEF }, mine: Object.fromEntries(coins.map(s => [s, 'approved'])), ms: null, mlog: [] };
  const L = build(0.01, 0.01);
  const b = MKT.breadth(S, L);
  ok('الأساس 4H حين تتوفر الشموع: n4 كامل والحالة صاعد', b.basis === '4h' && b.n4 === 12 && b.up4 >= 10 && b.raw === 'rising', JS(b));
  ok('الاتجاه الفردي: صاعد=1 وهابط=−1 وقليل الشموع null', MKT.trend(L.q.C0['4h'].closed, null) === 1 && MKT.trend(mk4(-0.01, 5), null) === -1 && MKT.trend(mk4(0, 5).slice(0, 30), null) === null);
  const ev = [];
  MKT.tick(S, L, ev, now);
  ok('أول حالة تُسجل في السجل منذ بدء التشغيل (من null) بنسب 4H', S.ms.st === 'rising' && S.mlog.length === 1 && S.mlog[0].from === null && S.mlog[0].to === 'rising' && S.mlog[0].up4 >= 0.8 && S.mlog[0].n === 12 && ev.length === 0, JS(S.mlog));
  // إنذار 1H: 1H هابط بينما 4H صاعد
  const L2 = build(0.01, -0.01);
  MKT.tick(S, L2, ev, now + 1);
  ok('1H هابط مع 4H صاعد: إنذار مبكر دون تغيير الحالة المعتمدة', L2.mkt.raw === 'rising' && L2.mkt.raw1 === 'falling' && L2.mkt.early === 'falling' && S.ms.st === 'rising' && ev.length === 0, JS({ raw: L2.mkt.raw, raw1: L2.mkt.raw1, early: L2.mkt.early }));
  ok('لا إنذار حين يتفق 1H مع الحالة', (MKT.tick(S, L, ev, now + 2), L.mkt.early === null && L.mkt.raw1 === 'rising'), JS(L.mkt && { raw1: L.mkt.raw1, early: L.mkt.early }));
  { const Lm = build(0.01, -0.01), Sm = { ...S, ms: { st: 'falling', since: 1, n: 0, c: 'falling' }, mlog: [] }; MKT.tick(Sm, Lm, [], now + 2);
    ok('1H يوافق الحالة المعتمدة أو يوافق قراءة 4H الجارية: لا إنذار (تأكيد وليس مبكرًا)', Lm.mkt.raw === 'rising' && Lm.mkt.raw1 === 'falling' && Lm.mkt.early === null, JS({ raw: Lm.mkt.raw, raw1: Lm.mkt.raw1, early: Lm.mkt.early })); }
  // الاندفاع الواسع
  const L3 = build(0.01, 0.01, i => i < 4 ? 14 : 0.2);
  MKT.tick(S, L3, ev, now + 3);
  ok('اندفاع واسع: 4 من 12 (33%) ≥ 10% و≥ حصة 20%', L3.mkt.surge === 'up' && L3.mkt.su === 4 && L3.mkt.cr === 0, JS({ su: L3.mkt.su, s: L3.mkt.surge }));
  const L3b = build(0.01, 0.01, i => i < 4 ? -14 : 0.2);
  MKT.tick(S, L3b, ev, now + 4);
  ok('انهيار واسع: علامة down', L3b.mkt.surge === 'down' && L3b.mkt.cr === 4);
  const L3c = build(0.01, 0.01, i => i < 2 ? 14 : 0.2);
  MKT.tick(S, L3c, ev, now + 5);
  ok('اندفاع 2 من 12 (17%) أقل من الحصة: لا علامة', L3c.mkt.surge === null && L3c.mkt.su === 2);
  const S5 = { ...S, P: { ...PDEF, tSurgeShare: 0.1 } };
  ok('الحد قابل للتعديل: حصة 10% تُظهرها', MKT.breadth(S5, L3c).surge === 'up');
  // تغير النظام بعد 3 تحديثات يُسجَّل
  const Ld = build(-0.01, -0.01, () => -1);
  MKT.tick(S, Ld, ev, now + 10); MKT.tick(S, Ld, ev, now + 11);
  ok('قبل 3 تحديثات: لا تغيير ولا سجل ولا حدث', S.ms.st === 'rising' && S.mlog.length === 1 && ev.length === 0);
  MKT.tick(S, Ld, ev, now + 12);
  ok('بعد 3: الحالة هابط، سجل ثانٍ من «صاعد» ببيانات 4H و1H، وحدث mkt', S.ms.st === 'falling' && S.mlog.length === 2 && S.mlog[1].from === 'rising' && S.mlog[1].to === 'falling' && S.mlog[1].dn4 >= 0.8 && S.mlog[1].dn1 >= 0.8 && ev.length === 1 && ev[0].to === 'falling', JS({ mlog: S.mlog[1], ev }));
  // الاحتياطي: بلا شموع 4H
  const Lf = { q: {}, tick: Object.fromEntries(coins.map((s, i) => [s, { p: 101 + i * 0.1, o: 100 }])), f: {}, da: {} };
  const bf = MKT.breadth({ ...S, mine: S.mine }, Lf);
  ok('بلا شموع 4H لعدد كافٍ: يعتمد اتساع 24 ساعة ويذكر الأساس', bf.basis === '24h' && bf.raw === 'rising' && bf.n4 === 0, JS({ basis: bf.basis, raw: bf.raw }));
  ok('بلا أي بيانات كافية: لا حالة', MKT.breadth({ P: { ...PDEF }, mine: { A: 'approved' } }, { q: {}, tick: {} }) === null);
  ok('عملة بشموع 4H معطلة (Unavailable) لا تدخل الحساب', (() => { const Lx = build(0.01, 0.01); Lx.q.C0['4h'].state = 'Unavailable'; Lx.q.C1['4h'].state = 'Delayed'; return MKT.breadth(S, Lx).n4 === 11; })());
  // سجل وصفحة
  LIVE.mkt = L3.mkt; const strip = mktStrip({ ...S, P: { ...PDEF } });
  ok('بطاقة السوق: الأساس 4H وعدّ الاتجاهين والاندفاع وسجل الأنظمة', /الحالة \(أساسها 4H\)/.test(strip) && /اتجاه 4H صاعد/.test(strip) && /اندفاع واسع/.test(strip) && /سجل حالات السوق منذ بدء التشغيل/.test(strip) && /تعريفًا نهائيًا لـBull Run/.test(strip) && !/NaN|undefined/.test(strip), strip.slice(0, 120));
  const Le = build(0.01, -0.01); MKT.tick({ ...S, ms: { st: 'rising', since: 1, n: 0, c: 'rising' }, mlog: [] }, Le, [], now); LIVE.mkt = Le.mkt;
  ok('بطاقة السوق: الإنذار المبكر يُعرض مع بقاء الحالة', /إنذار مبكر من 1H/.test(mktStrip({ ...S, ms: { st: 'rising', since: 1, n: 0, c: 'rising' }, mlog: [] })));
  LIVE.mkt = Lf.mkt = bf; ok('بطاقة السوق عند الاحتياطي تذكر أن 4H غير كافية', /شموع 4H غير كافية/.test(mktStrip({ ...S, ms: null })));
  LIVE.mkt = null;
  ok('المسمى «جانبي / مختلط» للحالة المحايدة', MKT.LAB.mixed === 'جانبي / مختلط');
  // نسخة احتياطية وسجل دائم
  const bkp = BK.parse(BK.doc({ mine: {}, P: { ...PDEF }, v: 2, welcome: false, mlog: S.mlog, ms: S.ms }));
  ok('النسخة الاحتياطية تحفظ سجل الأنظمة', !bkp.err && bkp.state.mlog.length === 2 && bkp.state.mlog[1].dn4 >= 0.8 && bkp.state.mlog[0].from === null, bkp.err);
  const Sm = { P: { ...PDEF }, mine: { BTC: 'approved' }, qlog: [], mlog: [], log: [], dlog: [], alog: [], sigs: [], trades: [], hist: [] };
  ok('تغيير الأساس لا يكسر الحقول القديمة التي تقرأها الصفحات (up/dn/med/n/raw/btc)', ['up', 'dn', 'med', 'n', 'raw', 'btc', 'share'].every(k => k in L3.mkt), JS(Object.keys(L3.mkt)));
}

console.log('--- إعادة التحليل بحدث سعري (d2 §22)');
{
  const now = Date.now();
  const mkS = (o = {}) => ({ P: { ...PDEF }, mine: { BTC: 'approved', ETH: 'approved', ADA: 'approved' }, fav: { BTC: true }, trades: [], sigs: [], dlast: {}, ...o });
  const mkL = (p = 102, o = {}) => ({ da: { BTC: { status: 'watch', price: 100, ind: { a15: 1 } }, ETH: { status: 'watch', price: 100, ind: { a15: 1 } }, ADA: { status: 'watch', price: 100, ind: { a15: 1 } } }, tick: { BTC: { p }, ETH: { p }, ADA: { p } }, evt: {}, ...o });
  eq('مفضلة انحرف سعرها 2 ≥ 1.5×ATR(1): مستحقة، وغير المراقبة لا', DEEP.eventDue(mkS(), mkL(102), now), ['BTC']);
  eq('انحراف أقل من الحد: لا', DEEP.eventDue(mkS(), mkL(101), now), []);
  eq('الانحراف نحو الأسفل يُعدّ أيضًا', DEEP.eventDue(mkS(), mkL(98), now), ['BTC']);
  eq('xEvt = 0 يعطّل', DEEP.eventDue(mkS({ P: { ...PDEF, xEvt: 0 } }), mkL(110), now), []);
  eq('صفقة مفتوحة وإشارة نشطة وحالة مراقبة تُراقب أيضًا', DEEP.eventDue(mkS({ fav: {}, trades: [{ s: 'ETH', st: 'open' }], sigs: [{ s: 'ADA', st: 'active' }], dlast: { BTC: 'watch' } }), mkL(102), now).sort(), ['ADA', 'BTC', 'ETH']);
  eq('صفقة مغلقة وإشارة منتهية ومفضلة محذوفة لا تُراقب', DEEP.eventDue(mkS({ fav: { BTC: false }, trades: [{ s: 'ETH', st: 'closed' }], sigs: [{ s: 'ADA', st: 'ended' }] }), mkL(102), now), []);
  eq('عملة غير معتمدة لا تُحلَّل', DEEP.eventDue(mkS({ mine: { BTC: 'excluded' } }), mkL(102), now), []);
  eq('نتيجة غير صالحة (na) أو بلا ATR أو بلا سعر سابق: لا', [DEEP.eventDue(mkS(), mkL(102, { da: { BTC: { status: 'na' } } }), now), DEEP.eventDue(mkS(), mkL(102, { da: { BTC: { status: 'watch', price: 100, ind: { a15: 0 } } } }), now), DEEP.eventDue(mkS(), mkL(102, { da: { BTC: { status: 'watch', ind: { a15: 1 } } } }), now)], [[], [], []]);
  const L = mkL(102); L.evtAt = { BTC: now - 30e3 };
  eq('فاصل أدنى بين حدثين لنفس العملة (60 ثانية)', DEEP.eventDue(mkS(), L, now), []);
  L.evtAt = { BTC: now - 61e3 };
  eq('بعد الفاصل تُستحق من جديد', DEEP.eventDue(mkS(), L, now), ['BTC']);
  // التحليل يحدّث سعر المرجع فلا حلقة: بعد إعادة التحليل بسعر جديد لا يتكرر الحدث بلا انحراف جديد
  const t0 = Math.floor((Date.now() - 40 * 864e5) / H4) * H4, c15 = candles(4 * 24 * 40, { t0, drift: 0.0004, vol: 0.003, seed: 21, vbase: 5000 });
  const toQ = rows => ({ state: 'Valid', closed: rows, issues: [], codes: [], count: rows.length, need: 1, last: rows.at(-1).ct, late: 10e3, miss: 0 });
  const LL = { q: { XXX: { '15m': toQ(DEEP.tail(c15, M15, 200)), '1h': toQ(DEEP.tail(DEEP.agg(c15, H1), H1, 120)), '4h': toQ(DEEP.tail(DEEP.agg(c15, H4), H4, 120)) } }, f: { XXX: { liq: 1e9 } }, tick: { XXX: { p: c15.at(-1).c } }, da: {}, evt: {} };
  const SS = { P: { ...PDEF, tLiq: 0 }, mine: { XXX: 'approved' }, fav: { XXX: true }, sigs: [], dlast: {}, dlog: [], exec: {}, trades: [] }, n0 = c15.at(-1).ct + 1;
  DEEP.run(SS, LL, ['XXX'], n0);
  const first = LL.da.XXX, a15 = first.ind.a15;
  ok('التحليل يسجل سعره وATR15 لتُقاس الانحرافات عنهما', first.price > 0 && a15 > 0, JS({ p: first.price, a: a15 }));
  ok('بلا انحراف: لا حدث', DEEP.eventDue(SS, LL, n0 + 5e3).length === 0);
  LL.tick.XXX.p = first.price + 2 * a15;
  ok('بانحراف 2×ATR15: حدث مستحق', DEEP.eventDue(SS, LL, n0 + 5e3).join() === 'XXX');
  const lenBefore = SS.dlog.length; LL.evt.XXX = true;
  DEEP.run(SS, LL, ['XXX'], n0 + 5e3);
  ok('الحدث يتجاوز تخطي «نفس الشمعة» ويُحدّث سعر المرجع ويمسح العلم', LL.da.XXX.price === first.price + 2 * a15 && !LL.evt.XXX && LL.da.XXX.at === n0 + 5e3);
  ok('بعد إعادة التحليل بالسعر الجديد لا يتكرر الحدث بلا انحراف جديد', DEEP.eventDue(SS, { ...LL, evtAt: {} }, n0 + 9e4).length === 0);
  ok('عند تغير الحالة بسبب الحدث يُسجَّل في سجل التحليل بسبب «event»', SS.dlog.length === lenBefore || SS.dlog.at(-1).r === 'event', JS(SS.dlog.at(-1)));
  ok('بلا حدث لا تُعاد تحليلات نفس الشمعة (سلوك قديم باقٍ)', (() => { const a = LL.da.XXX.at; DEEP.run(SS, LL, ['XXX'], n0 + 20e3); return LL.da.XXX.at === a; })());
}


console.log('--- التوافق/التشابه التاريخي: معلومة مساعدة لا بوابة (d2 §20 و§37، d4 §10)');
{
  const H1_ = 36e5, t0s = Math.floor((Date.now() - 1000 * H1_) / (4 * H1_)) * 4 * H1_;
  // سلسلة دورية: 50 ساعة صعود (+0.3%) ثم 30 ساعة هبوط (−0.5%) فوق ميل بطيء، فتتكرر الحالات في كل دورة بالنتيجة نفسها
  const cyc = len => { const out = []; let p = 100; for (let i = 0; i < len; i++) { const ph = i % 80, r = (ph < 50 ? 0.003 : -0.005) + 0.0008, o = p, c = o * (1 + r); out.push({ t: t0s + i * H1_, ct: t0s + (i + 1) * H1_ - 1, o, h: Math.max(o, c) * 1.001, l: Math.min(o, c) * 0.999, c, v: 100, qv: 100 * c, n: 10, closed: true }); p = c; } return out; };
  const PS = { ...DEEP.PD, nSimMin: 5 };
  const up = DEEP.similar(cyc(996), PS), dn = DEEP.similar(cyc(941), PS), mx = DEEP.similar(cyc(961), PS);
  ok('حالات سابقة كلها تلتها حركة صاعدة: 🟢 توافق صاعد بأرقامه', up.st === 'up' && up.n >= 9 && up.up === up.n && up.dn === 0 && up.H === 12 && up.cur.t4 === 1 && up.cur.m === 1, JS(up));
  ok('حالات سابقة كلها تلتها حركة هابطة: 🔴 توافق هابط', dn.st === 'down' && dn.dn === dn.n && dn.n >= 5, JS(dn));
  ok('حالات كافية لكن بلا حركة ذات معنى: 🟡 مختلط', mx.st === 'mixed' && mx.n >= 5 && mx.flat === mx.n, JS(mx));
  ok('العد متسق: الصاعدة + الهابطة + الهادئة = المستقلة', [up, dn, mx].every(r => r.up + r.dn + r.flat === r.n));
  const few = DEEP.similar(cyc(996), { ...DEEP.PD, nSimMin: 99 });
  ok('حالات مستقلة أقل من الحد: ⚪ لا يوجد تشابه كافٍ مع السبب والعدد', few.st === 'na' && few.n > 0 && /قليلة/.test(few.why), JS(few));
  const sh = DEEP.similar(cyc(100));
  ok('تاريخ قصير: ⚪ مع ذكر النقص ولا استثناء', sh.st === 'na' && sh.n === 0 && /غير كافٍ/.test(sh.why) && DEEP.similar([]).st === 'na' && DEEP.similar(null).st === 'na');
  ok('الحد الأعلى للنسبة قابل للتعديل: نسبة 100% لا يبلغها الصاعد إلا بكل الحالات', DEEP.similar(cyc(996), { ...PS, tSimSkew: 1 }).st === 'up' && DEEP.similar(cyc(996), { ...PS, tSimSkew: 1.01 }).st === 'mixed');
  // فجوة في الشموع تقطع الاتصال: تُستخدم الشموع بعدها فقط
  const gap = cyc(996).filter((r, i) => i !== 300);
  const g = DEEP.similar(gap, PS);
  ok('فجوة وسط التاريخ: تُستعمل الشموع المتصلة بعدها فقط (hours < المتاح)', g.hours === 695 && g.st !== undefined, g.hours);
  ok('شمعة غير مكتملة في الآخر لا تدخل', DEEP.similar([...cyc(996), { ...cyc(997)[996], closed: false }], PS).hours === 996);
  ok('تسميات الحالات الأربع كما في المواصفات', DEEP.SIMLAB.up.startsWith('🟢') && DEEP.SIMLAB.down.startsWith('🔴') && DEEP.SIMLAB.mixed.startsWith('🟡') && DEEP.SIMLAB.na.startsWith('⚪'));
  // لا تأثير على القرار: التحليل لا يقرأ LIVE.sim أصلًا، ونتيجته نفسها مع وجود التشابه وغيابه
  const t0 = Math.floor((Date.now() - 40 * 864e5) / H4) * H4, c15 = candles(4 * 24 * 40, { t0, drift: 0.0004, vol: 0.003, seed: 21, vbase: 5000 });
  const toQ = rows => ({ state: 'Valid', closed: rows, issues: [], codes: [], count: rows.length, need: 1, last: rows.at(-1).ct, late: 10e3, miss: 0 });
  const mkL = sim => ({ q: { XXX: { '15m': toQ(DEEP.tail(c15, M15, 200)), '1h': toQ(DEEP.tail(DEEP.agg(c15, H1), H1, 120)), '4h': toQ(DEEP.tail(DEEP.agg(c15, H4), H4, 120)) } }, f: { XXX: { liq: 1e9 } }, tick: { XXX: { p: c15.at(-1).c } }, da: {}, evt: {}, sim });
  const mkS = () => ({ P: { ...PDEF, tLiq: 0 }, mine: { XXX: 'approved' }, fav: { XXX: true }, sigs: [], dlast: {}, dlog: [], exec: {}, trades: [] });
  const nowT = c15.at(-1).ct + 1, S0 = mkS(), S1 = mkS(), S2 = mkS(), L0 = mkL(undefined), L1 = mkL({ XXX: { st: 'up', n: 12, up: 11, dn: 0, flat: 1, H: 12, at: nowT } }), L2 = mkL({ XXX: { st: 'down', err: 1, at: nowT } });
  DEEP.run(S0, L0, ['XXX'], nowT); DEEP.run(S1, L1, ['XXX'], nowT); DEEP.run(S2, L2, ['XXX'], nowT);
  const strip = r => ({ status: r.status, gate: r.gate, total: r.total, reason: r.reason });
  eq('نتيجة التحليل واحدة بوجود التشابه الصاعد وغيابه (لا بوابة ولا وزن)', strip(L1.da.XXX), strip(L0.da.XXX));
  ok('سجل التحليل يخزن التشابه مع الانتقال ليُختبر أثره لاحقًا (d2 §37)', S1.dlog.length === 1 && S1.dlog[0].sm === 'up' && !('sm' in S0.dlog[0]) && !('sm' in S2.dlog[0]), JS([S0.dlog[0], S1.dlog[0], S2.dlog[0]]));
  const bk = BK.parse(JSON.stringify({ app: 'spot-proto', v: 3, at: 1, state: { mine: { XXX: 'approved' }, dlog: [{ s: 'XXX', at: 1e12, from: null, to: 'watch', gate: 3, why: 'x', sm: 'down' }, { s: 'XXX', at: 1e12 + 1, from: 'watch', to: 'none', gate: 2, why: 'x', sm: '<b>' }] },
    history: { analyses: [{ s: 'XXX', at: 1e12, from: null, to: 'watch', gate: 3, sm: 'mixed' }, { s: 'XXX', at: 1e12 + 1, from: 'watch', to: 'none', gate: 2, sm: 'zzz' }, { s: 'XXX', at: 1e12 + 2, from: 'none', to: 'watch', gate: 2 }] } }));
  ok('النسخة الاحتياطية: sm صالحة فقط (state وhistory)', !bk.err && bk.state.dlog[0].sm === 'down' && bk.state.dlog[1].sm === undefined && bk.history.analyses[0].sm === 'mixed' && bk.history.analyses[1].sm === null && bk.history.analyses[2].sm === null, bk.err || JS([bk.state.dlog, bk.history.analyses]));
  // إعدادات
  ok('المعلمات الجديدة في الإعدادات الافتراضية وصفحة الإعدادات بمجموعة خاصة', ['xSim', 'nSimH', 'nSimMin', 'nSimAge', 'tSimMv', 'tSimK', 'tSimSkew'].every(k => k in PDEF && PINFO.some(([x]) => x === k)) && PINFO.some(([, , gr]) => /التوافق\/التشابه التاريخي/.test(gr || '')) && PDEF.xSim === 1);
  const bp = BK.parse(JSON.stringify({ app: 'spot-proto', v: 2, at: 1, state: { mine: {}, P: { nSimH: 0, nSimMin: -3, tSimSkew: 'x', xSim: 0, tSimK: 0.7 } } }));
  ok('استيراد المعلمات الجديدة: الصحيح يُقبل (0 يعطّل)، والفاسد يعود للافتراضي، والعدد صحيح ≥ 1', bp.state.P.xSim === 0 && bp.state.P.tSimK === 0.7 && bp.state.P.nSimH === 1 && bp.state.P.nSimMin === PDEF.nSimMin && bp.state.P.tSimSkew === PDEF.tSimSkew, JS(bp.state.P));
  // التنبيه
  const TY = AL.TYPES.find(([k]) => k === 'sim');
  ok('نوع التنبيه «تشابه تاريخي» صار مبنيًا ومعطّلًا افتراضيًا', TY && TY[2] === 0 && !AL.defaults().on.sim);
  const Sa = { P: { ...PDEF }, mine: { XXX: 'approved' }, trades: [], sigs: [], exec: {}, alog: [], adk: {}, al: { ...AL.defaults(), on: { ...AL.defaults().on, sim: true } }, fav: {} };
  const e = { k: 'sim', s: 'XXX', st: 'up', n: 12, up: 10, dn: 0, H: 12 };
  AL.process(Sa, { q: {}, tick: {}, f: {}, da: {} }, [e], nowT);
  ok('تنبيه التشابه: نص بالأرقام وتنبيه أنه معلومة غير مختبرة وليست توصية، ورابط الصفحة', Sa.alog.length === 1 && /توافق تاريخي صاعد/.test(Sa.alog[0].text) && /10 منها|في 10/.test(Sa.alog[0].text) && /غير مختبرة وليست توصية/.test(Sa.alog[0].text) && Sa.alog[0].go === 'coin-xxx', JS(Sa.alog));
  AL.process(Sa, { q: {}, tick: {}, f: {}, da: {} }, [e], nowT + 3600e3);
  ok('فترة هدوء 12 ساعة: لا تكرار قبلها', Sa.alog.length === 1);
  AL.process(Sa, { q: {}, tick: {}, f: {}, da: {} }, [e], nowT + 13 * 3600e3);
  ok('وبعدها يُسمح من جديد', Sa.alog.length === 2);
  const Sb = { ...Sa, alog: [], adk: {}, al: AL.defaults() };
  AL.process(Sb, { q: {}, tick: {}, f: {}, da: {} }, [e], nowT);
  ok('مع الإعداد الافتراضي (معطّل) لا يصدر تنبيه', Sb.alog.length === 0);
  // الصفحة
  const SP = { P: { ...PDEF }, mine: { XXX: 'approved' }, fav: {}, sigs: [], trades: [], exec: {}, ms: null, dlog: [] };
  LIVE.sim = {};
  const h0 = V.simCard(SP, 'XXX');
  ok('بطاقة التشابه قبل الحساب: تقول إنه لم يُحسب بعد وتذكر أنه معلومة مساعدة', /لم يُحسب بعد/.test(h0) && /معلومة مساعدة فقط/.test(h0) && /لا تفتح بوابة/.test(h0));
  LIVE.sim = { XXX: { ...up, at: Date.now() } };
  const h1 = V.simCard(SP, 'XXX').replace(/<[^>]+>/g, '');
  ok('بطاقة التشابه: الحكم والحالة الحالية والأعداد والتاريخ المستعمل', /🟢 توافق تاريخي صاعد/.test(h1) && /4H صاعد · 1H صاعد · حركة 24 س قوية صاعدة/.test(h1) && new RegExp('بعد 12 ساعة').test(h1) && /صعدت حركة ذات معنى في/.test(h1) && /41 يومًا|42 يومًا/.test(h1) && !/NaN|undefined/.test(h1), h1.slice(0, 300));
  LIVE.sim = { XXX: { st: 'na', n: 0, up: 0, dn: 0, flat: 0, err: 1, why: 'تعذر جلب تاريخ 1H', at: Date.now() } };
  ok('بطاقة التشابه عند فشل الجلب: رسالة وإعادة تلقائية بلا انهيار', /تعذر جلب تاريخ 1H/.test(V.simCard(SP, 'XXX')) && !/NaN|undefined/.test(V.simCard(SP, 'XXX')));
  LIVE.sim = { XXX: { ...few, at: Date.now() } };
  ok('بطاقة التشابه ⚪: تذكر السبب والعدد', /⚪ لا يوجد تشابه كافٍ/.test(V.simCard(SP, 'XXX')) && /قليلة/.test(V.simCard(SP, 'XXX')));
  LIVE.sim = {};
}


console.log('--- عرض التاريخ داخل نطاق LTR');
{
  const w = vm.runInContext('when', ctx), s = w(1797052100000), plain = s.replace(/<[^>]+>/g, '');
  ok('تنسيق التاريخ بلا علامات اتجاه تقلب العرض (RLM) ويحتفظ بالأرقام', !/[\u200e\u200f\u061c]/.test(s) && /\d{1,2}\/\d{1,2}\/2026/.test(plain) && /\d{1,2}:\d{2}/.test(plain), plain);
  ok('بلا وقت: شرطة', w(0) === '—' && w(null) === '—');
}

console.log('--- استبدال الإشارة بفرصة جديدة بعد تغير السوق (d2 §26)');
{
  const M15 = 9e5, t0 = Math.floor((Date.now() - 40 * 864e5) / H4) * H4;
  let found = null;
  for (let seed = 1; seed <= 400 && !found; seed++) for (const drift of [0.0004, 0.0008, 0.0012]) {
    const c15 = candles(4 * 24 * 40, { t0, drift, vol: 0.003, seed, vbase: 5000 });
    const P = { ...PDEF, tLiq: 0, gTot: 0, g4: 0, g1: 0, g15: 0 };
    for (let cut = c15.length - 40; cut < c15.length; cut += 3) {
      const a = c15.slice(0, cut), r = DEEP.analyze({ c15: DEEP.tail(a, M15, 200), c1h: DEEP.tail(DEEP.agg(a, H1), H1, 120), c4h: DEEP.tail(DEEP.agg(a, H4), H4, 120), P, price: a.at(-1).c, ok: true });
      if (r.status === 'enter') { found = { c15, cut, P, r }; break; }
    }
    if (found) break;
  }
  ok('وُجدت حالة دخول اصطناعية لاختبار الاستبدال', !!found);
  if (found) {
    const { c15, cut, P, r } = found, now = c15[cut - 1].ct + 1, last = c15[cut - 1], prevCt = c15[cut - 2].ct;
    const toQ = rows => ({ state: 'Valid', closed: rows, issues: [], count: rows.length, need: 1, last: rows.at(-1).ct });
    const L = () => { const a = c15.slice(0, cut); return { q: { XXX: { '15m': toQ(DEEP.tail(a, M15, 200)), '1h': toQ(DEEP.tail(DEEP.agg(a, H1), H1, 120)), '4h': toQ(DEEP.tail(DEEP.agg(a, H4), H4, 120)) } }, f: { XXX: { liq: 1e9 } }, tick: { XXX: { p: a.at(-1).c } }, da: {} }; };
    const px0 = last.c, otherScen = Object.keys(DEEP.SCN).find(k => k !== r.sc.k && k !== 'none');
    const old = (o = {}) => ({ id: 'XXX-1700000000001', s: 'XXX', at: prevCt - 36e5, ref: prevCt, tchk: prevCt, px: px0, sl: px0 * 0.5, inv: px0 * 0.5, tp: [px0 * 1.5, px0 * 1.8], rr: [1, 1.6], rrMix: 1.3, dur: [4, 8], total: 70, sc: [18, 18, 18, 16], scen: otherScen, why: 'قديمة', ver: 0, rp: 50, mk: 'rising', st: 'active', hi: 0, mfe: 0, mae: 0, tpAt: {}, r1: null, ...o });
    const mkS = (sg, ms, p = P) => ({ P: p, mine: { XXX: 'approved' }, sigs: [sg], dlast: {}, dlog: [], exec: {}, ms });
    ok('السيناريو القديم يختلف عن الحالي (شرط الاختبار)', otherScen && otherScen !== r.sc.k, otherScen);

    // 1) تغير السوق منذ الإصدار + سيناريو مختلف: تُغلق القديمة وتصدر جديدة
    const g1 = old(), snap1 = JSON.stringify(g1), S1 = mkS(g1, { st: 'falling' });
    const ev1 = DEEP.run(S1, L(), ['XXX'], now);
    const o1 = S1.sigs.find(x => x.id === g1.id), n1 = S1.sigs.find(x => x.id !== g1.id);
    ok('تغير السوق (صاعد→هابط) وفرصة بسيناريو مختلف: القديمة تنتهي repl والجديدة نشطة', S1.sigs.length === 2 && o1.st === 'ended' && o1.end.k === 'repl' && n1?.st === 'active', JS(S1.sigs.map(x => [x.id, x.st, x.end?.k])));
    ok('القديمة تحمل رابط الجديدة، وسعر التحليل ووقته، وحالة السوق عند النهاية', o1.end.nx === n1.id && o1.end.px === px0 && o1.end.at === now && o1.end.mk === 'falling', JS(o1.end));
    ok('نتيجة القديمة بسعر اللحظة: (px−px0)/المخاطرة = 0 هنا وليست null', o1.r1 != null && Math.abs(o1.r1) < 1e-9, o1.r1);
    ok('الجديدة من قراءة الوضع الحالي: سيناريو الحالي وحالة السوق الهابطة وخطة كاملة', n1.scen === r.sc.k && n1.mk === 'falling' && n1.sl < n1.px && n1.tp[0] > n1.px && n1.id === 'XXX-' + last.ct, JS({ scen: n1.scen, mk: n1.mk, id: n1.id }));
    ok('لا تُعدَّل القديمة لتلائم السعر: خطتها الأصلية كما هي (بلا الحقول المنتهية)', ['px', 'sl', 'inv', 'tp', 'rr', 'scen', 'total', 'why', 'mk', 'at', 'ref'].every(k => JSON.stringify(o1[k]) === JSON.stringify(JSON.parse(snap1)[k])), JS(o1));
    ok('أحداث: end (repl) ثم new، وللنهاية الكائن المنتهي', ev1.map(e => e.k + ':' + (e.why && e.k === 'end' ? e.why : '')).join() === 'end:repl,new:' && ev1[0].sigObj.id === g1.id && ev1[1].sig === n1.id, JS(ev1.map(e => e.k)));
    ok('الأصل في الذاكرة لا يتغير (نسخة جديدة للمنتهية)', JSON.stringify(g1) === snap1 && g1.st === 'active');
    // لا استبدال ثانٍ في التحديث نفسه ولا في الشمعة نفسها
    const ev1b = DEEP.run(S1, L(), ['XXX'], now + 1000);
    ok('نفس الشمعة: لا استبدال ثانٍ ولا إشارة مكررة', S1.sigs.length === 2 && ev1b.length === 0, JS(ev1b.map(e => e.k)));

    // 2) بلا تغير في السوق ولا ضعف: السيناريو المختلف وحده لا يستبدل
    const S2 = mkS(old(), { st: 'rising' }), ev2 = DEEP.run(S2, L(), ['XXX'], now);
    ok('السوق كما كان وبلا ضعف: القديمة تبقى نشطة ولا إشارة جديدة', S2.sigs.length === 1 && S2.sigs[0].st === 'active' && !ev2.some(e => e.k === 'new' || e.k === 'end'), JS(ev2.map(e => e.k)));
    // 3) ضعف سابق يكفي ولو لم يتغير السوق
    const S3 = mkS(old({ weak: { at: now - 3 * M15, gate: 3, why: 'ضعف' } }), { st: 'rising' }), ev3 = DEEP.run(S3, L(), ['XXX'], now);
    ok('إشارة كانت ضعيفة ثم ظهرت فرصة بسيناريو مختلف: تُستبدل', S3.sigs.length === 2 && S3.sigs[0].end?.k === 'repl' && !('weak' in S3.sigs[0]) && S3.sigs[1].st === 'active' && ev3.some(e => e.k === 'new'), JS(S3.sigs.map(x => [x.st, x.end?.k])));
    // 4) السيناريو نفسه: لا استبدال حتى مع تغير السوق
    const S4 = mkS(old({ scen: r.sc.k }), { st: 'falling' }), ev4 = DEEP.run(S4, L(), ['XXX'], now);
    ok('السيناريو نفسه مع تغير السوق: القديمة صالحة وتبقى', S4.sigs.length === 1 && S4.sigs[0].st === 'active' && ev4.length === 0, JS(ev4.map(e => e.k)));
    // 5) معطّل
    const S5 = mkS(old(), { st: 'falling' }, { ...P, xRepl: 0 }), ev5 = DEEP.run(S5, L(), ['XXX'], now);
    ok('xRepl = 0: لا استبدال أبدًا', S5.sigs.length === 1 && S5.sigs[0].st === 'active' && ev5.length === 0);
    // 6) حالة السوق عند الإصدار مجهولة: لا يمكن الحكم بتغير السوق
    const S6 = mkS(old({ mk: null }), { st: 'falling' }), ev6 = DEEP.run(S6, L(), ['XXX'], now);
    ok('حالة السوق وقت الإصدار مجهولة وبلا ضعف: لا استبدال', S6.sigs.length === 1 && S6.sigs[0].st === 'active' && ev6.length === 0);
    // 7) الحسم بالشموع يسبق الاستبدال: وقف على الشمعة الأخيرة
    const hitSl = old({ px: last.c * 1.02, sl: (last.l + last.c) / 2, inv: (last.l + last.c) / 2 }), S7 = mkS(hitSl, { st: 'falling' }), ev7 = DEEP.run(S7, L(), ['XXX'], now);
    ok('لمس الوقف على شمعة مكتملة يحسم SL ولا يُحسب استبدالًا', S7.sigs[0].st === 'ended' && S7.sigs[0].end.k === 'sl' && !S7.sigs.some(x => x.end?.k === 'repl') && ev7.filter(e => e.k === 'end').every(e => e.why === 'sl'), JS(S7.sigs.map(x => [x.st, x.end?.k])));
    // 7ب) السعر اللحظي تحت وقف القديمة داخل شمعة لم تكتمل: وقف بـ−1R لا استبدال، ولا إشارة جديدة
    // الشموع حتى الأخيرة محسوبة سلفًا (tchk)، والسعر الحالي px0 تحت وقف القديمة: لا يحسمها التتبع، ويصلها قرار الاستبدال بسعر تحت وقفها.
    const S10 = mkS(old({ tchk: last.ct, px: px0 * 1.02, sl: px0 * 1.001, inv: px0 * 0.5 }), { st: 'falling' }), ev10 = DEEP.run(S10, L(), ['XXX'], now);
    ok('السعر اللحظي تحت الوقف عند الاستبدال: وقف −1R مع السعر المرصود، ولا جديدة', S10.sigs.length === 1 && S10.sigs[0].end?.k === 'sl' && S10.sigs[0].r1 === -1 && S10.sigs[0].end.seen < S10.sigs[0].sl && ev10.map(e => e.k + ':' + (e.why || '')).join() === 'end:sl', JS([S10.sigs.map(x => [x.st, x.end, x.r1]), ev10.map(e => e.k)]));
    // 8) عملة خارج المعتمدة أو بيانات معطلة: لا استبدال
    const S8 = mkS(old(), { st: 'falling' }); S8.mine.XXX = 'excluded';
    DEEP.run(S8, L(), ['XXX'], now);
    ok('عملة أُخرجت من المعتمدة: تنتهي rm ولا استبدال', S8.sigs.length === 1 && S8.sigs[0].end?.k === 'rm');
    const S9 = mkS(old(), { st: 'falling' }), L9 = L(); L9.q.XXX['1h'].state = 'Delayed'; L9.q.XXX['1h'].late = 1e9;
    DEEP.run(S9, L9, ['XXX'], now);
    ok('بيانات 1H متأخرة: لا تحليل صالح فلا استبدال', S9.sigs.length === 1 && S9.sigs[0].st === 'active');

    // الدفتر والوسوم والإحصاء والعرض والتنبيه والنسخة الاحتياطية
    ok('وسم repl محايد (d)، وبعد هدف تُضاف وسوم النجاح، ولا يُعدّ فشلًا', JR.tags({}, o1).join() === 'repl' && JR.tagKind('repl') === 'd' && (g => g.includes('repl') && g.includes('tp1'))(JR.tags({}, { ...o1, hi: 1 })) && !JR.tags({}, o1).includes('struct'), JS(JR.tags({}, o1)));
    ok('تسمية النهاية والانضمام إلى المنتهية المحسوبة وعدّ repl في الإحصاء', /استُبدلت بإشارة جديدة/.test(JR.END.repl) && JR.DONE.has('repl') && (() => { const st = JR.sigStats([o1]); return st.n === 1 && st.repl === 1; })());
    const html = V.trades({ P: { ...PDEF }, trades: [], exec: {}, mine: {}, sigs: [o1, n1] });
    ok('صفحة الصفقات: صف المنتهية يذكر الاستبدال، والجديدة بطاقة فعالة', /استُبدلت بإشارة جديدة بعد تغير السوق/.test(html) && /🟢 فعالة/.test(html) && !/NaN|undefined/.test(html));
    const Sa = { P: { ...PDEF }, mine: { XXX: 'approved' }, trades: [], sigs: [], exec: {}, alog: [], adk: {}, al: { ...AL.defaults(), on: { ...AL.defaults().on, end: true, new: true } }, fav: {} };
    AL.process(Sa, { q: {}, tick: {}, f: {}, da: {} }, ev1, now);
    ok('تنبيهات: انتهاء بنص الاستبدال وإشارة جديدة', Sa.alog.some(a => a.k === 'end' && /استُبدلت/.test(a.text)) && Sa.alog.some(a => a.k === 'new'), JS(Sa.alog.map(a => [a.k, a.text])));
    const bk = BK.parse(BK.doc({ mine: { XXX: 'approved' }, P: { ...PDEF }, v: 2, welcome: false, sigs: [o1, n1] }));
    ok('النسخة الاحتياطية تحفظ نهاية repl ورابط الجديدة', !bk.err && bk.state.sigs.length === 2 && bk.state.sigs[0].end.k === 'repl' && bk.state.sigs[0].end.nx === n1.id, bk.err || JS(bk.state.sigs[0]?.end));
    const bk2 = BK.parse(BK.doc({ mine: { XXX: 'approved' }, P: { ...PDEF }, v: 2, welcome: false, sigs: [{ ...o1, end: { ...o1.end, nx: '<b>x</b>' } }, { ...o1, id: 'XXX-1700000000002', end: { ...o1.end, k: 'struct', nx: n1.id } }] }));
    ok('رابط فاسد يُحذف والإشارة تبقى، وnx لا يُقبل على غير repl', !bk2.err && bk2.state.sigs.length === 2 && !('nx' in bk2.state.sigs[0].end) && !('nx' in bk2.state.sigs[1].end), JS(bk2.state.sigs.map(x => x.end)));
    ok('الإعداد موجود بقيمة افتراضية مفعّلة ووصف في الإعدادات', PDEF.xRepl === 1 && PINFO.some(([k, t]) => k === 'xRepl' && /استبدال/.test(t)));
    const hp = V.prefs({ P: { ...PDEF }, mine: {}, tabs: {}, welcome: false, sigs: [], trades: [], exec: {}, hist: [] });
    ok('الإعداد يظهر في صفحة الإعدادات', /name="xRepl"|data-p="xRepl"|xRepl/.test(hp), hp.slice(0, 80));
  }
}

console.log('--- المعايرة: فائدة Fast Scan (Recall) واستقلالية 15m و1H (d4 §14، d6 §5.3)');
const calibDone = (async () => {
  const days = 14, now = Math.floor(Date.UTC(2026, 5, 1) / H4) * H4, from = now - (days + 12) * 864e5;
  const data = {};
  for (let k = 0; k < 10; k++) data['C' + k] = candles(Math.round((now - from) / M15), { t0: from, drift: (k % 3 - 1) * 0.0002, vol: 0.004 + (k % 4) * 0.0015, seed: 80 + k, vbase: 20000 });
  const P = { ...PDEF, tLiq: 0 };
  const t1 = Math.floor(now / M15) * M15, t0 = t1 - days * 864e5;
  const sc = await RP.scanReplay(data, P, t0, t1, H1, {});
  ok('scanReplay يسجل التذبذب وسياق 1H لكل عينة', sc.rng.length === sc.s.length && sc.c1mv.length === sc.s.length && sc.c1x.length === sc.s.length && sc.c1mv.filter(v => v != null).length > 0.9 * sc.s.length, J({ n: sc.s.length, c1: sc.c1mv.filter(v => v != null).length }));
  const tb = RP.scanTables(sc, P, t0, days);
  ok('sweep يحمل التوفير وRecall والرفع وPrecision', tb.sweep.every(b => 'saved' in b && 'recall' in b && 'recallLift' in b && 'caught' in b && 'bigN' in b), J(tb.sweep[0]));
  ok('التوفير = 1 − نسبة Candidate', tb.sweep.every(b => b.share == null || Math.abs(b.saved - (1 - b.share)) < 1e-12));
  ok('Recall ضمن [0,1] ويقل أو يثبت بزيادة الحدود (Candidate أقل)', tb.sweep.every((b, i, a) => b.recall >= 0 && b.recall <= 1 && (!i || b.recall <= a[i - 1].recall + 1e-12)), J(tb.sweep.map(b => b.recall)));
  ok('Recall عند أقل الحدود يساوي caught/bigN بالضبط', tb.sweep.every(b => b.bigN === 0 || Math.abs(b.recall - b.caught / b.bigN) < 1e-12));
  ok('الرفع = Recall ÷ نسبة Candidate', tb.sweep.every(b => b.recallLift == null || Math.abs(b.recallLift - b.recall / b.share) < 1e-9));
  const all = RP.scanTables({ ...sc, rng: sc.rng.map(() => 0) }, { ...P, tMove: 1e9, tVr: 1e9, tAc: 1e9, tVol: 0 }, t0, days);
  ok('حدود لا يجتازها شيء: لا Candidate، Recall صفر، التوفير 100%', all.sweep.every(b => b.n === 0 && b.recall === 0 && b.saved === 1));
  const every = RP.scanTables(sc, { ...P, tMove: 0, tVr: 0, tAc: -1e9, tVol: 0 }, t0, days);
  ok('حدود يجتازها كل شيء: كل العينات Candidate، Recall = 1، التوفير صفر', every.sweep[2].n === every.n && Math.abs(every.sweep[2].recall - 1) < 1e-12 && every.sweep[2].saved === 0, J(every.sweep[2]));
  ok('حد التذبذب يدخل في Candidate في الاختبار كما في الموقع الحي', RP.scanTables(sc, { ...P, tMove: 1e9, tVr: 1e9, tAc: 1e9, tVol: 1e-9 }, t0, days).sweep[2].n === tb.n);
  const I = tb.indep;
  ok('الاستقلالية: ارتباطات ضمن [-1,1] وعدد عينات كافٍ', I.n > 100 && [I.mv, I.amv, I.vr].every(o => o.r != null && o.r >= -1 && o.r <= 1 && o.n > 100), J(I));
  ok('الاستقلالية: حركة 1H تتداخل مع حركة 15m فالارتباط موجب', I.mv.r > 0.2, I.mv.r);
  ok('الاستقلالية: المجموعات الأربع تجمع كل العينات ذات السياق', I.cells.length === 4 && I.cells.reduce((x, c) => x + c.n, 0) === I.n, J(I.cells.map(c => c.n)));
  ok('الاستقلالية: كل مجموعة مدى متوسط وشريحة كبيرة ضمن [0,1] أو null', I.cells.every(c => (c.rg == null || c.rg >= 0) && (c.big == null || (c.big >= 0 && c.big <= 1))));
  ok('سبيرمان: ارتباط تام 1 وعكسي -1 ولا حساب بأقل من 30 عينة ولا تباين', (() => { const x = Array.from({ length: 40 }, (_, i) => i); return Math.abs(RP.spearman(x, x.map(v => v * v)) - 1) < 1e-12 && Math.abs(RP.spearman(x, x.map(v => -v)) + 1) < 1e-12 && RP.spearman(x.slice(0, 10), x.slice(0, 10)) === null && RP.spearman(x, x.map(() => 5)) === null; })());
  ok('سبيرمان يعالج التعادلات (متوسط الرتب) ولا ينهار', (() => { const x = Array.from({ length: 60 }, (_, i) => i % 3), y = Array.from({ length: 60 }, (_, i) => i % 3); const r = RP.spearman(x, y); return Math.abs(r - 1) < 1e-12; })());
  // الصفحة
  const html = V.calib({ P, cal: J({ at: now, days, warm: 12, step: H1, fee: 0.1, t0, t1, nCoins: 10, fails: [], P, tables: tb, deep: { runs: 0, enter: 0, watch: 0, coins: 10, cut: t0, all: { n: 0 }, dev: { n: 0 }, test: { n: 0 }, base: { n: 0 }, baseDev: { n: 0 }, baseTest: { n: 0 }, byScore: [], byScen: [], list: [] } }), calcfg: { days, scope: 'all', step: 60, fee: 0.1 }, mine: {}, msg: '' });
  ok('صفحة المعايرة: جدول فائدة Fast Scan وقسم استقلالية 1H', /هل يوفّر Fast Scan تحليلات دون أن يضيّع الفرص/.test(html) && /هل يكرر سياق 1H معلومة 15m/.test(html) && /Recall/.test(html) && /ارتباط الرتب/.test(html));
  ok('صفحة المعايرة بلا NaN/undefined/Infinity', !/NaN|undefined|Infinity/.test(html), (html.match(/.{25}(NaN|undefined|Infinity).{25}/) || [])[0]);
  const oldT = J(tb); delete oldT.indep; delete oldT.big; oldT.sweep.forEach(b => { for (const k of ['saved', 'caught', 'bigN', 'recall', 'recallLift']) delete b[k]; });
  const htmlOld = V.calib({ P, cal: J({ at: now, days, warm: 12, step: H1, fee: 0.1, t0, t1, nCoins: 10, fails: [], P, tables: oldT, deep: { runs: 0, enter: 0, watch: 0, coins: 10, cut: t0, all: { n: 0 }, dev: { n: 0 }, test: { n: 0 }, base: { n: 0 }, baseDev: { n: 0 }, baseTest: { n: 0 }, byScore: [], byScen: [], list: [] } }), calcfg: { days, scope: 'all', step: 60, fee: 0.1 }, mine: {}, msg: '' });
  ok('نتيجة معايرة قديمة محفوظة قبل الأعمدة الجديدة تُعرض بلا انهيار وبلا الأقسام الجديدة', !/NaN|undefined/.test(htmlOld) && !/هل يكرر سياق 1H/.test(htmlOld) && /حساسية حدود Fast Scan/.test(htmlOld));
})();

console.log('--- السجل الدائم: مخزنا الجودة والسوق (d5 §9، d2 §22)');
(async () => {
  await calibDone;
  const mem = DB.mem();
  const S = { P: { ...PDEF }, mine: { BTC: 'approved' }, qlog: [], mlog: [], log: [], dlog: [], alog: [], sigs: [], trades: [], hist: [] };
  await DB.init(S, { backend: mem });
  ok('DB: المخزنان الجديدان معرّفان ويُصدَّران', DB.STORES.quality && DB.STORES.market && DB.HIST.includes('quality') && DB.HIST.includes('market'));
  S.qlog.push({ s: 'BTC', tf: '15m', at: Date.now(), from: 'Valid', to: 'Delayed', mkt: 1, rcv: 2, codes: ['late'], miss: 0, rt: 0, dec: 'blocked', why: 'x', prov: 'binance', ps: null });
  S.mlog.push({ at: Date.now(), from: null, to: 'rising', n: 10, up4: 0.6, dn4: 0.1, up1: null, dn1: null, su: 0, cr: 0 });
  DB.sync(S); await DB.flush();
  const info = await DB.info();
  ok('DB: سجل الجودة وسجل السوق يُكتبان تزايديًا', info.counts.quality === 1 && info.counts.market === 1, J(info.counts));
  DB.sync(S); await DB.flush();
  ok('DB: إعادة المزامنة لا تكرر السجلات', (await DB.info()).counts.quality === 1);
  const c = await DB.coin('BTC');
  ok('DB: سجل العملة يتضمن الجودة', c.quality.length === 1 && c.quality[0].to === 'Delayed');
  const d = await DB.dump();
  ok('DB: التصدير يضم المخزنين', d.quality.length === 1 && d.market.length === 1);
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.log('CRASH', e); process.exit(1); });
