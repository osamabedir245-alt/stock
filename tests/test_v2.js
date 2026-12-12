// اختبارات منطق الموقع (بلا شبكة): جودة الشموع، محرك التحليل العميق، الدفتر، التنبيهات، النسخ الاحتياطي، الاختبار التاريخي.
const fs = require('fs'), vm = require('vm'), dir = process.argv[2];
const ctx = { console, Date, Math, Number, JSON, Object, Array, String, Set, Map, Promise, Intl, setTimeout, Uint8Array, Float64Array,
  document: { hidden: false }, HALAL: { BTC: { name: 'Bitcoin' }, ETH: { name: 'Ethereum' } }, halalNote: () => '', CU: {}, HALAL_APPROVED: [] };
vm.createContext(ctx);
for (const f of ['views.js', 'binance.js', 'live.js', 'deep.js', 'chart.js', 'cycle.js', 'pages.js', 'journal.js', 'alerts.js', 'replay.js', 'db.js', 'history.js', 'backup.js'])
  vm.runInContext(fs.readFileSync(dir + '/' + f, 'utf8'), ctx, { filename: f });
const G = vm.runInContext('({BN, DEEP, JR, AL, BK, RP, MKT, CYC, CH, LIVE, PDEF, PINFO, V, ACT, FORM, CHG})', ctx);
const { BN, DEEP, JR, AL, BK, RP, MKT, CYC, CH, LIVE, PDEF, V, ACT, FORM, CHG } = G;
let pass = 0, fail = 0;
const J = x => JSON.parse(JSON.stringify(x));
const ok = (name, c, extra) => { if (c) { pass++; console.log('ok   ' + name); } else { fail++; console.log('FAIL ' + name, extra ?? ''); } };
const eq = (name, a, b) => ok(name, JSON.stringify(J(a)) === JSON.stringify(J(b)), JSON.stringify(J(a)) + ' != ' + JSON.stringify(J(b)));
const M15 = 9e5, H1 = 36e5, H4 = 144e5;

// مولد شموع اصطناعي: مشي عشوائي بذرة ثابتة مع اتجاه اختياري
const rnd = RP.rnd;
function candles(n, { t0 = Date.UTC(2026, 0, 1), p0 = 100, drift = 0, vol = 0.004, seed = 7, ms = M15, vbase = 1000 } = {}) {
  const r = rnd(seed), out = []; let p = p0;
  for (let i = 0; i < n; i++) {
    const o = p, c = o * (1 + drift + (r() - 0.5) * 2 * vol), h = Math.max(o, c) * (1 + r() * vol * 0.5), l = Math.min(o, c) * (1 - r() * vol * 0.5), v = vbase * (0.5 + r());
    out.push({ t: t0 + i * ms, ct: t0 + (i + 1) * ms - 1, o, h, l, c, v, qv: v * c, n: Math.round(v / 10), closed: true }); p = c;
  }
  return out;
}

console.log('--- جودة الشموع');
{
  const now = BN.now(), t0 = Math.floor(now / M15) * M15 - 200 * M15;
  const mk = (gapAt) => ({ tf: '15m', rows: candles(200, { t0 }).filter((_, i) => i !== gapAt).map(r => ({ ...r, closed: r.ct < now })) });
  const q1 = BN.quality(mk(-1), 100);
  ok('15m متصلة وصالحة', q1.state === 'Valid' && q1.closed.length >= 190, J({ s: q1.state, n: q1.closed.length, i: q1.issues }));
  const q2 = BN.quality(mk(20), 100);
  ok('فجوة قديمة خارج النافذة المطلوبة تبقى Valid وتُقتطع', q2.state === 'Valid' && q2.closed.length < 190 && q2.closed.length >= 100 && q2.issues.length === 1, J({ s: q2.state, n: q2.closed.length, i: q2.issues }));
  ok('الشموع المتبقية متصلة', q2.closed.every((r, i, a) => !i || r.t - a[i - 1].t === M15));
  const q3 = BN.quality(mk(150), 100);
  ok('فجوة داخل النافذة تعطي Incomplete', q3.state === 'Incomplete', J({ s: q3.state, n: q3.closed.length }));
  const dup = mk(-1); dup.rows.push({ ...dup.rows[5] });
  ok('مكرر لا يُحتسب', BN.quality(dup, 100).issues.some(x => x.includes('مكررة')));
  const bad = mk(-1); bad.rows[50].h = bad.rows[50].l - 1;
  ok('شمعة بقيم غير منطقية تعطي Invalid', BN.quality(bad, 100).state === 'Invalid');
  const few = { tf: '15m', rows: candles(40, { t0: t0 + 160 * M15 }).map(r => ({ ...r, closed: r.ct < now })) };
  ok('قليلة تعطي Insufficient', BN.quality(few, 100).state === 'Insufficient');
}

console.log('--- المؤشرات والبنية');
{
  const c = candles(120, { drift: 0.001 }), cl = c.map(r => r.c);
  const e = DEEP.ema(cl, 20);
  ok('EMA: أول 19 قيمة NaN وبعدها أرقام', e.slice(0, 19).every(Number.isNaN) && e.slice(19).every(Number.isFinite));
  ok('EMA(20) أول قيمة تساوي المتوسط البسيط', Math.abs(e[19] - cl.slice(0, 20).reduce((x, y) => x + y) / 20) < 1e-9);
  const a = DEEP.atr(c);
  ok('ATR موجب ومنطقي', a.slice(14).every(v => v > 0 && v < cl[0] * 0.05));
  // لا تسرب من المستقبل: القمة لا تُؤكَّد إلا بعد k شموع لاحقة
  const k = 3, base = candles(60, { vol: 0.001 });
  base[30].h = base[30].c * 1.05;   // قمة واضحة عند 30
  const A = DEEP.atr(base);
  const p1 = DEEP.pivots(base.slice(0, 30 + k), k, DEEP.atr(base.slice(0, 30 + k)), 0.5), p2 = DEEP.pivots(base.slice(0, 30 + k + 1), k, DEEP.atr(base.slice(0, 30 + k + 1)), 0.5);
  ok('القمة لا تظهر قبل اكتمال k شموع بعدها', !p1.some(p => p.i === 30 && p.k === 'H'), J(p1.filter(p => p.i === 30)));
  ok('القمة تظهر بعد k شموع', p2.some(p => p.i === 30 && p.k === 'H'), J(p2));
  const full = DEEP.pivots(base, k, A, 0.5), cut = DEEP.pivots(base.slice(0, 45), k, DEEP.atr(base.slice(0, 45)), 0.5);
  ok('إضافة شموع لاحقة لا تغيّر القمم القديمة المؤكدة', J(full.filter(p => p.i < 35)).length > 0 && JSON.stringify(J(full.filter(p => p.i < 35))) === JSON.stringify(J(cut.filter(p => p.i < 35))));
}

console.log('--- التجميع والذيل');
{
  const t0 = Math.floor(Date.UTC(2026, 0, 1) / H4) * H4, c = candles(96, { t0 });
  const h1 = DEEP.agg(c, H1), h4 = DEEP.agg(c, H4);
  ok('تجميع 1h: 24 شمعة من 96', h1.length === 24 && h4.length === 6);
  ok('شمعة 1h: فتح الأولى وإغلاق الأخيرة وأعلى/أدنى صحيحة', h1[0].o === c[0].o && h1[0].c === c[3].c && h1[0].h === Math.max(...c.slice(0, 4).map(r => r.h)) && h1[0].l === Math.min(...c.slice(0, 4).map(r => r.l)));
  ok('حجم 1h مجموع الأربع', Math.abs(h1[1].v - c.slice(4, 8).reduce((x, r) => x + r.v, 0)) < 1e-9);
  const holey = c.filter((_, i) => i !== 6);
  ok('شمعة ناقصة تُسقط الساعة كلها ولا تُخمَّن', DEEP.agg(holey, H1).length === 23 && !DEEP.agg(holey, H1).some(r => r.t === c[4].t));
  const mid = candles(30, { t0: t0 + M15 * 2 });
  ok('لا تجمّع ساعة تبدأ في منتصفها', DEEP.agg(mid, H1)[0].t === t0 + H1);
  const withGap = c.filter((_, i) => i !== 50);
  const tl = DEEP.tail(withGap, M15, 200);
  ok('tail: آخر شموع متصلة بعد الفجوة', tl.length === 45 && tl[0].t === c[51].t, tl.length);
  ok('tail: يحترم الحد الأعلى', DEEP.tail(c, M15, 30).length === 30);
}

console.log('--- تتبع الإشارة');
{
  const P = { ...PDEF, xTrackDays: 7, xDelay: 1.5 };
  const base = () => ({ id: 'X-1', s: 'X', at: 1e12, ref: 1e12, px: 100, sl: 98, inv: 98.5, tp: [103, 106], rr: [1.5, 3], dur: [4], st: 'active', hi: 0, mfe: 0, mae: 0, tpAt: {}, r1: null });
  const mk = (i, o, h, l, c) => ({ t: 1e12 + i * M15, ct: 1e12 + (i + 1) * M15, o, h, l, c, v: 1, qv: 1, n: 1 });
  let s = DEEP.track(base(), [mk(0, 100, 101, 99.5, 100.5)], P, 1e12 + M15);
  ok('لا حدث: تبقى نشطة', s.st === 'active' && s.hi === 0);
  s = DEEP.track(s, [mk(1, 100.5, 103.2, 100, 103)], P, 1e12 + 2 * M15);
  ok('وصول الهدف الأول يسجل hi=1 وr1=rr[0]', s.hi === 1 && s.r1 === 1.5 && s.st === 'active', J(s));
  s = DEEP.track(s, [mk(2, 103, 103.1, 97.5, 98)], P, 1e12 + 3 * M15);
  ok('ثم الوقف: تنتهي sl وr1 تبقى نتيجة أول حسم (TP1)', s.st === 'ended' && s.end.k === 'sl' && s.r1 === 1.5);
  const a = DEEP.track(base(), [mk(0, 100, 104, 97.9, 99)], P, 1e12 + M15);
  ok('شمعة تلمس الوقف والهدف معًا: الوقف أولًا وتُعلَّم amb', a.end.k === 'sl' && a.r1 === -1 && a.amb === true, J(a));
  const iv = DEEP.track(base(), [mk(0, 100, 100.4, 98.6, 98.4)], P, 1e12 + M15);
  ok('إغلاق تحت الإبطال قبل الوقف: تنتهي inv بنتيجة بين -1 و0', iv.end.k === 'inv' && iv.r1 > -1 && iv.r1 < 0, J(iv));
  const tpAll = DEEP.track(base(), [mk(0, 100, 106.5, 100, 106)], P, 1e12 + M15);
  ok('بلوغ كل الأهداف في شمعة واحدة', tpAll.end.k === 'tp' && tpAll.hi === 2);
  const lost = DEEP.track(base(), [mk(10, 100, 101, 99.5, 100)], P, 1e12 + 11 * M15);
  ok('شموع ضاعت (فجوة بعد آخر فحص): تنتهي lost ولا تُخمَّن', lost.st === 'ended' && lost.end.k === 'lost' && lost.gap === true);
  const exp = DEEP.track({ ...base(), at: 1e12 - 8 * 864e5 }, [mk(0, 100, 101, 99.5, 100.2)], P, 1e12 + M15);
  ok('انتهاء مدة التتبع', exp.end.k === 'exp');
  const late = DEEP.track(base(), [mk(0, 100, 101, 99.5, 100.5)], P, 1e12 + 7 * 3600e3);
  ok('تأخر عن 1.5× المدة المتوقعة يرفع late', late.late === true && late.st === 'active');
  const again = DEEP.track(s, [mk(0, 1, 1, 1, 1)], P, 0);
  ok('الإشارة المنتهية لا تتغير', again.end.k === 'sl' && again.r1 === 1.5);
}

console.log('--- التحليل العميق على بيانات اصطناعية');
{
  const t0 = Math.floor(Date.UTC(2026, 0, 1) / H4) * H4, n15 = 4 * 24 * 40;   // 40 يومًا
  const P = { ...PDEF, tLiq: 0 };
  const run = (drift, seed) => {
    const c15 = candles(n15, { t0, drift, vol: 0.003, seed, vbase: 5000 }), c1h = DEEP.agg(c15, H1), c4h = DEEP.agg(c15, H4);
    return DEEP.analyze({ c15: DEEP.tail(c15, M15, 200), c1h: DEEP.tail(c1h, H1, 120), c4h: DEEP.tail(c4h, H4, 120), P, price: c15.at(-1).c, ok: true });
  };
  let bad = 0, n = 0, enter = 0;
  const seen = new Set();
  for (let s = 1; s <= 60; s++) for (const d of [-0.0008, 0, 0.0006, 0.0015]) {
    const r = run(d, s); n++; seen.add(r.status);
    if (r.status === 'enter') enter++;
    if (r.total != null) {
      const secs = [r.s4, r.s1, r.s15, r.q];
      if (!(r.total >= 0 && r.total <= 100.0001) || secs.some(x => !(x.v >= 0 && x.v <= 25.0001)) || secs.some(x => x.parts.some(p => !(p.v >= 0 && p.v <= p.max + 1e-9) || !Number.isFinite(p.v)))) bad++;
      if (r.status === 'enter' && !(r.plan && r.plan.sl < r.plan.entry && r.plan.tp[0] > r.plan.entry && r.plan.rr.every(x => x > 0))) bad++;
      if (!['enter', 'watch', 'none', 'na'].includes(r.status)) bad++;
    }
  }
  ok(`حدود الدرجات تحترم السقف في ${n} تحليلًا`, bad === 0, bad);
  ok('الحالات الأربع المسموحة فقط', [...seen].every(x => ['enter', 'watch', 'none', 'na'].includes(x)), [...seen]);
  console.log('     (إشارات دخول في الاصطناعي: ' + enter + ' من ' + n + ')');
  const dn = Array.from({ length: 20 }, (_, i) => run(-0.0012, 100 + i)), up = Array.from({ length: 20 }, (_, i) => run(0.0012, 200 + i));
  const avg = a => a.reduce((x, r) => x + (r.total ?? 0), 0) / a.length;
  ok('الاتجاه الهابط الواضح لا يعطي دخولًا', dn.every(r => r.status !== 'enter'), dn.map(r => r.status));
  ok('متوسط درجة الصاعد أعلى من الهابط', avg(up) > avg(dn), [avg(up), avg(dn)]);
  ok('الهابط يتوقف عند بوابة 4H (2)', dn.filter(r => r.status === 'none').every(r => r.gate === 2), dn.map(r => r.gate));
  const short = DEEP.analyze({ c15: candles(50), c1h: candles(20, { ms: H1 }), c4h: candles(20, { ms: H4 }), P, ok: true });
  ok('تاريخ قصير: غير مؤهلة بسبب التاريخ', short.status === 'na' && /التاريخ/.test(short.reason));
  const inel = DEEP.analyze({ c15: [], c1h: [], c4h: [], P, ok: false, why: 'السيولة' });
  ok('عملة غير مؤهلة: na عند البوابة 1', inel.status === 'na' && inel.gate === 1);
}

console.log('--- run: إنشاء الإشارات وتتبعها');
{
  // نبحث عن حالة دخول اصطناعية بتخفيف عتبات الدرجات فقط (البوابات الهيكلية تبقى كما هي)، ثم نتحقق من سلوك الإشارة وعدم تكرارها.
  const t0 = Math.floor((Date.now() - 40 * 864e5) / H4) * H4;
  let found = null;
  for (let seed = 1; seed <= 400 && !found; seed++) for (const drift of [0.0004, 0.0008, 0.0012]) {
    const c15 = candles(4 * 24 * 40, { t0, drift, vol: 0.003, seed, vbase: 5000 });
    const P = { ...PDEF, tLiq: 0, gTot: 0, g4: 0, g1: 0, g15: 0 };
    for (let cut = c15.length - 40; cut < c15.length; cut += 3) {
      const a = c15.slice(0, cut), r = DEEP.analyze({ c15: DEEP.tail(a, M15, 200), c1h: DEEP.tail(DEEP.agg(a, H1), H1, 120), c4h: DEEP.tail(DEEP.agg(a, H4), H4, 120), P, price: a.at(-1).c, ok: true });
      if (r.status === 'enter') { found = { c15, cut, P, seed }; break; }
    }
    if (found) break;
  }
  ok('وُجدت حالة دخول اصطناعية للاختبار', !!found);
  if (found) {
    const { c15, cut, P } = found, now0 = c15[cut - 1].ct + 1;
    const toQ = rows => ({ state: 'Valid', closed: rows, issues: [], count: rows.length, need: 1, last: rows.at(-1).ct });
    const mkL = k => { const a = c15.slice(0, k);
      return { q: { XXX: { '15m': toQ(DEEP.tail(a, M15, 200)), '1h': toQ(DEEP.tail(DEEP.agg(a, H1), H1, 120)), '4h': toQ(DEEP.tail(DEEP.agg(a, H4), H4, 120)) } }, f: { XXX: { liq: 1e9 } }, tick: { XXX: { p: a.at(-1).c } }, da: {} }; };
    const S = { P, mine: { XXX: 'approved' }, sigs: [], dlast: {}, dlog: [], exec: {} };
    let L = mkL(cut), ev = DEEP.run(S, L, ['XXX'], now0);
    ok('أول تشغيل ينشئ إشارة واحدة وحدثًا new', S.sigs.length === 1 && ev.filter(e => e.k === 'new').length === 1, J({ n: S.sigs.length, ev: ev.map(e => e.k) }));
    const sg = S.sigs[0];
    ok('الإشارة مكتملة الحقول', sg.st === 'active' && sg.sl < sg.px && sg.tp[0] > sg.px && sg.tp.length >= 1 && sg.rr.length === sg.tp.length && sg.dur.length >= 1 && /^XXX-\d+$/.test(sg.id));
    ev = DEEP.run(S, L, ['XXX'], now0 + 1000);
    ok('نفس الشمعة: لا تحليل جديد ولا إشارة مكررة', S.sigs.length === 1 && ev.length === 0, J(ev));
    let ended = false;
    for (let k = cut + 1; k <= c15.length && !ended; k++) { L = mkL(k); DEEP.run(S, L, ['XXX'], c15[k - 1].ct + 1); ended = S.sigs.some(x => x.st === 'ended'); }
    ok('لا تتكرر الإشارة لنفس العملة وهي نشطة', S.sigs.filter(x => x.st === 'active').length <= 1);
    S.mine.XXX = 'excluded';
    const before = S.sigs.length;
    DEEP.run(S, mkL(c15.length), ['XXX'], Date.now());
    ok('إخراج العملة من المعتمدة يُنهي إشاراتها ولا يُنشئ جديدة', S.sigs.length === before && S.sigs.every(x => x.st === 'ended'), J(S.sigs.map(x => [x.st, x.end?.k])));
  }
}

console.log('--- الدفتر');
{
  const S = { mine: { BTC: 'approved' }, trades: [], exec: {}, sigs: [], fav: {}, P: { ...PDEF } };
  const fd = o => ({ get: k => o[k] ?? null });
  LIVE.tick.BTC = { p: 110, o: 100 };
  const c = { S, refresh() {}, save() {}, render() {} };
  const at = ms => JR.localInput(Date.now() + ms);
  FORM.tform(c, null, fd({ s: 'BTC', px: '100', usd: '1000', fee: '1', sl: '95', tp1: '110', tp2: '120', at: at(-3600e3), plat: 'Binance', note: 'تجربة' }));
  ok('تسجيل صفقة صالحة', S.trades.length === 1 && S.trades[0].st === 'open' && S.trades[0].tp.join() === '110,120' && S.msg.includes('سُجلت'), J(S));
  const t = S.trades[0];
  const l = JR.live(t);
  ok('ربح حي بعد الرسوم: 1000/100*10 - 1 = 99', Math.abs(l.usd - 99) < 1e-9 && Math.abs(l.pct - 9.9) < 1e-9 && Math.abs(l.r - 2) < 1e-9, J(l));
  ok('plHtml يعرض الربح بإشارة', JR.plHtml(S, t.id).includes('+99.00'));
  const bad = (o, why) => { const n = S.trades.length; S.msg = ''; FORM.tform(c, null, fd({ s: 'BTC', px: '100', usd: '1000', at: at(-6e4), ...o })); ok('رفض: ' + why, S.trades.length === n && S.msg); };
  bad({ px: '0' }, 'سعر صفر'); bad({ usd: '-5' }, 'مبلغ سالب'); bad({ sl: '120' }, 'وقف فوق الدخول'); bad({ tp1: '90' }, 'هدف تحت الدخول'); bad({ s: 'ZZZ' }, 'عملة خارج القوائم');
  bad({ at: at(864e5) }, 'وقت في المستقبل');
  FORM.tedit(c, null, fd({ id: t.id, sl: '97', tp1: '110', tp2: '125', note: 'عدلت' }));
  ok('تعديل يسجل أحداثًا ولا يمحو', t.sl === 97 && t.edits.length === 3 && t.edits.some(e => e.f === 'sl' && e.from === 95 && e.to === 97), J(t.edits));
  ok('R يبقى نسبة إلى الوقف الأول بعد تحريك الوقف: (110-100)/(100-95) = 2', Math.abs(JR.live(t).r - 2) < 1e-9 && JR.sl0(t) === 95, J(JR.live(t)));
  FORM.tedit(c, null, fd({ id: t.id, sl: '100', tp1: '110', tp2: '125', note: 'عدلت' }));
  ok('رفع الوقف إلى الدخول مسموح لحماية الربح', t.sl === 100 && S.msg.includes('حُفظ'), J({ sl: t.sl, msg: S.msg }));
  FORM.tedit(c, null, fd({ id: t.id, sl: '111', tp1: '110', note: 'عدلت' }));
  ok('الوقف فوق الهدف الأول مرفوض', t.sl === 100 && S.msg.includes('أقل من الهدف الأول'), S.msg);
  FORM.tedit(c, null, fd({ id: t.id, sl: '97', tp1: '110', tp2: '125', note: 'عدلت' }));
  FORM.tclose(c, null, fd({ id: t.id, px: '110', at: at(0), fee: '1', why: 'tp' }));
  ok('إغلاق: الحالة والسبب', t.st === 'closed' && t.exitPx === 110 && t.why === 'tp', J(t));
  const fin = JR.final(t);
  ok('الصافي بعد رسوم الدخول والخروج = 100 - 2', Math.abs(fin.usd - 98) < 1e-9, J(fin));
  const st = JR.stats(S.trades);
  ok('إحصائيات صفقة واحدة', st.n === 1 && st.wins === 1 && st.win === 1 && st.pf === null && st.streak === 0);
  const mkT = (id, pnl, i) => ({ id, s: 'BTC', st: 'closed', at: 1e12 + i * 1e6, exitAt: 1e12 + i * 1e6 + 5e5, px: 100, usd: 100, fee: 0, exitFee: 0, exitPx: 100 + pnl, sl: 95, tp: [], edits: [] });
  const L = [mkT('a', 10, 0), mkT('b', -5, 1), mkT('c', -5, 2), mkT('d', 20, 3), mkT('e', -5, 4)];
  const s2 = JR.stats(L);
  ok('عامل الربح = 30/15 وأطول خسائر 2 وأقصى تراجع 10', Math.abs(s2.pf - 2) < 1e-9 && s2.streak === 2 && Math.abs(s2.net - 15) < 1e-9 && s2.dd === 10, J(s2));
  ok('نسبة النجاح 40%', Math.abs(s2.win - 0.4) < 1e-9);
  const g = (id, k, r1, hi, total, scen, mk) => ({ id, s: 'BTC', st: 'ended', end: { k, at: 2e12, px: 1 }, r1, hi, tp: [1, 2, 3], total, scen, mk, tpAt: hi ? { 1: 1e12 + 36e5 } : {}, at: 1e12, dur: [2], amb: false });
  const gs = JR.sigStats([g('1', 'tp', 1.5, 3, 72, 'breakout', 'rising'), g('2', 'sl', -1, 0, 65, 'bounce', 'falling'), g('3', 'lost', null, 0, 70, 'bounce', 'mixed'), g('4', 'inv', -0.6, 0, 85, 'retest', 'rising')]);
  ok('إحصائيات الإشارات تستثني lost', gs.n === 3 && gs.lost === 1 && Math.abs(gs.all.net + 0.1) < 1e-9 && gs.tp[0] === 1 && gs.sl === 1 && gs.inv === 1, J(gs.all));
  ok('تجميع الدرجات والوقت', gs.score.find(([k]) => k.startsWith('60'))[1].n === 1 && gs.score.find(([k]) => k.startsWith('80'))[1].n === 1 && gs.time.n === 1 && gs.time.actual === 1 && gs.time.within === 1, J(gs.score));
  S.al = AL.defaults(); S.alog = []; S.tform = { s: 'BTC' };
  ok('صفحة الصفقات تُرسم مع نموذج مفتوح', V.trades(S).includes('id="tform"'));
  delete S.tform; S.tclose = 'zzz';
  ok('إغلاق لصفقة غير موجودة لا ينكسر', typeof V.trades(S) === 'string');
  delete S.tclose;
  ok('صفحة الإحصائيات تُرسم', V.stats(S).includes('الإحصائيات') && !V.stats(S).includes('NaN') && !V.stats(S).includes('undefined'));
  S.del = t.id; ok('تأكيد الحذف ظاهر', V.trades(S).includes('نعم، احذف'));
  ACT.tdelyes(c, { a: t.id }); ok('الحذف بعد التأكيد', S.trades.length === 0);
}

console.log('--- التنبيهات');
{
  const S = { al: AL.defaults(), alog: [], adk: {}, trades: [], sigs: [], exec: {}, mine: { BTC: 'approved' }, fav: {} };
  const L = { tick: { BTC: { p: 100 } }, q: { BTC: { '15m': { state: 'Valid' } } }, series: {} };
  ok('تنبيهات الإشارات متوقفة افتراضيًا وتنبيهات الصفقات مفعلة', !S.al.on.new && !S.al.on.watch && S.al.on.sl && S.al.on.tp && S.al.on.mkt && !S.al.on.sim);
  ok('add يرفض النوع الموقوف', AL.add(S, { k: 'new', key: 'k1', text: 't' }, 1e12) === 0 && S.alog.length === 0);
  ok('add يقبل المفعّل ثم يمنع تكرار المفتاح', AL.add(S, { k: 'sl', key: 'k2', text: 't' }, 1e12) === 1 && AL.add(S, { k: 'sl', key: 'k2', text: 't' }, 1e12 + 1) === 0 && S.alog.length === 1);
  ok('فترة الهدوء: cand يتكرر بعد 6 ساعات فقط', AL.add(S, { k: 'cand', key: 'c|X', text: 't' }, 1e12) === 1 && AL.add(S, { k: 'cand', key: 'c|X', text: 't' }, 1e12 + 5 * 3600e3) === 0 && AL.add(S, { k: 'cand', key: 'c|X', text: 't' }, 1e12 + 7 * 3600e3) === 1);
  ok('unread', AL.unread(S) === 3);
  const t = { id: 'tt', s: 'BTC', st: 'open', at: 1e12, px: 100, usd: 100, sl: 90, tp: [110, 120], chk: 1e12, edits: [] };
  S.trades = [t];
  L.tick.BTC.p = 95; ok('لا تنبيه عند سعر وسط', AL.tickCheck(S, L, 2e12) === 0);
  L.tick.BTC.p = 91; ok('اقتراب من الوقف (داخل ربع المسافة)', AL.tickCheck(S, L, 2e12) === 1 && S.alog[0].k === 'trade', J(S.alog[0]));
  ok('لا يتكرر نفسه', AL.tickCheck(S, L, 2e12 + 5000) === 0);
  L.tick.BTC.p = 89; ok('وصل الوقف', AL.tickCheck(S, L, 2e12 + 6000) === 1 && S.alog[0].k === 'sl');
  L.tick.BTC.p = 111; ok('وصل هدفًا', AL.tickCheck(S, L, 2e12 + 7000) === 1 && S.alog[0].k === 'tp');
  L.tick.BTC.p = 121; ok('هدف ثانٍ ولا يتكرر', AL.tickCheck(S, L, 2e12 + 8000) === 1 && AL.tickCheck(S, L, 2e12 + 9000) === 0);
  const S2 = { al: AL.defaults(), alog: [], adk: {}, trades: [{ id: 'u', s: 'BTC', st: 'open', at: 1e12, px: 100, usd: 100, sl: 90, tp: [110], chk: 1e12, edits: [] }], sigs: [], exec: {}, mine: {}, fav: {} };
  const rows = [{ t: 1e12 - M15, ct: 1e12 - 1, o: 100, h: 200, l: 1, c: 100, closed: true }, { t: 1e12 + M15, ct: 1e12 + 2 * M15 - 1, o: 100, h: 105, l: 95, c: 100, closed: true }, { t: 1e12 + 2 * M15, ct: 1e12 + 3 * M15 - 1, o: 100, h: 111, l: 99, c: 108, closed: true }];
  const L2 = { series: { BTC: { '15m': { rows } } }, tick: {}, q: {} };
  ok('catchup يتجاهل شمعة سبقت الدخول ويلتقط لمس الهدف', AL.catchup(S2, L2, 3e12) === 1 && S2.alog[0].k === 'tp' && S2.trades[0].chk === rows[2].ct, J(S2.alog));
  ok('catchup لا يعيد التنبيه', AL.catchup(S2, L2, 3e12 + 1000) === 0);
  const S3 = { al: { ...AL.defaults(), on: { ...AL.defaults().on, new: true, end: true, mkt: true, cand: true, watch: true, exec: true } }, alog: [], adk: {}, trades: [], sigs: [{ id: 'X-1', s: 'X', st: 'active', at: 1e12 }], exec: {}, mine: {}, fav: {} };
  const n3 = AL.process(S3, { q: {} }, [{ k: 'new', s: 'X', why: 'اختراق', sig: 'X-1' }, { k: 'end', s: 'X', sig: 'X-1', why: 'sl' }, { k: 'mkt', from: 'mixed', to: 'falling' }, { k: 'cand', s: 'ETH' }, { k: 'watch', s: 'ETH', why: 'ش' }], 1e12 + 3600e3);
  ok('process يحول الأحداث إلى تنبيهات + تذكير وضع التنفيذ', n3 === 6 && S3.alog.some(a => a.k === 'exec'), J(S3.alog.map(a => a.k)));
  const html = V.alerts(S3);
  ok('صفحة التنبيهات تُرسم وفيها الصفوف غير المقروءة', html.includes('أنواع التنبيهات') && html.includes('unread') && !html.includes('undefined'));
  ACT.alread({ S: S3 }); ok('تعليم الكل مقروءًا', AL.unread(S3) === 0);
}

console.log('--- النسخ الاحتياطي');
{
  const S = { v: 2, mine: { BTC: 'approved', ETH: 'external', XRP: 'excluded', ADA: 'review' }, P: { ...PDEF, tLiq: 3e5 }, log: [{ s: 'BTC', at: 1, to: 'candidate', from: null, why: 'x', f: { mv: 1, vr: 2, ac: 3, liq: 4 } }], last: { BTC: 'candidate' },
    win: { day: '2026-12-11', at: 5, fill: 0, members: [{ s: 'BTC', t: 'f', r: 'cand', st: 'candidate', it: 1.2 }], drop: [{ s: 'ETH', r: 'idle' }] }, hist: [{ d: '2026-12-11', n: 1, f: 1, p: 0, x: 0, c: 1 }], seen: { BTC: '2026-12-11' }, sp: {},
    fav: { BTC: true }, exec: { 'BTC-1796000000000': [{ st: 'yes', at: 1 }] }, tab: 'external', sort: 'chg', flt: 'fav', ctf: '4h', al: AL.defaults(), alog: [{ id: 'a', k: 'sl', s: 'BTC', at: 5, text: 't', r: 0, go: 'trades' }], adk: { 'sl|a': 5 }, dlast: { BTC: 'watch' },
    dlog: [{ s: 'BTC', at: 3, from: null, to: 'watch', gate: 4, why: 'w' }], ms: { st: 'mixed', since: 1, n: 2, c: 'falling' }, msg: 'مؤقت', imp: { x: 1 }, cal: { big: 'x' },
    trades: [{ id: 't1', s: 'BTC', plat: 'p', at: 10, px: 100, usd: 50, fee: 0.1, sl: 90, tp: [110], note: 'n', sig: 'BTC-1796000000000', st: 'closed', chk: 10, exitPx: 105, exitAt: 20, exitFee: 0.1, why: 'tp', edits: [{ at: 11, f: 'sl', from: 80, to: 90 }] }],
    sigs: [{ id: 'BTC-1796000000000', s: 'BTC', at: 10, ref: 9, px: 100, sl: 95, inv: 96, tp: [105, 110], rr: [1, 2], rrMix: 1.4, dur: [3], total: 70, sc: [1, 2, 3, 4], scen: 'breakout', why: 'w', ver: 0, rp: 5, mk: 'rising', st: 'ended', hi: 1, mfe: 1, mae: -0.5, r1: 1, tpAt: { 1: 20 }, end: { k: 'sl', at: 30, px: 95 } }] };
  const doc = BK.doc(S), back = BK.parse(doc);
  ok('الدورة الكاملة: تصدير ثم استيراد بلا خطأ', !back.err, back.err);
  const T = back.state;
  eq('mine محفوظة', T.mine, S.mine); eq('الإعدادات', T.P, S.P);
  ok('المفضلة والتنفيذ والصفقات والإشارات سليمة', T.fav.BTC && T.exec['BTC-1796000000000'][0].st === 'yes' && T.trades[0].why === 'tp' && T.trades[0].edits[0].to === 90 && T.sigs[0].end.k === 'sl' && T.sigs[0].tpAt[1] === 20 && T.trades[0].sig === 'BTC-1796000000000');
  ok('الحقول المؤقتة والمعايرة لا تُصدَّر', !('msg' in T) && !('imp' in T) && !('cal' in T) && !doc.includes('مؤقت') && !doc.includes('"cal"'));
  ok('الاستيراد يضع welcome=false والأعلام', T.welcome === false && T.halalApproved && T.cuApproved && T.v === 2);
  ok('الملخص', back.sum.approved === 1 && back.sum.external === 1 && back.sum.excluded === 1 && back.sum.review === 1 && back.sum.trades === 1 && back.sum.sigs === 1);
  ok('حالة السوق المستوردة تعيد العداد', T.ms.st === 'mixed' && T.ms.n === 0);
  ok('ليس JSON', BK.parse('not json').err);
  ok('تطبيق آخر', BK.parse(JSON.stringify({ app: 'other', v: 2, state: {} })).err);
  ok('نسخة أحدث', BK.parse(JSON.stringify({ app: 'spot-proto', v: 9, state: {} })).err);
  // مفاتيح __proto__ و constructor تُبنى نصًا لأن القوس المعقوف في JS لا ينشئها خاصية حقيقية
  const raw = '{"app":"spot-proto","v":2,"at":1,"state":{"mine":{"BTC":"approved","__proto__":"approved","ETH":"constructor","XRP":"hacked","bad key":"approved","<img>":"approved"},'
    + '"P":{"nMove":-5,"tMove":"abc","tLiq":1e30,"nBase":3.7,"evil":1},'
    + '"trades":[{"id":1},{"id":"x","s":"BTC","px":-1,"usd":5,"at":1},null,"str",{"id":"__proto__","s":"BTC","px":1,"usd":1,"at":1}],"sigs":[{},{"id":"s","s":"BTC"}],'
    + '"exec":{"__proto__":[{"st":"yes","at":1}],"constructor":[{"st":"yes","at":1}],"BTC-1796000000000":[{"st":"bogus","at":1},{"st":"no","at":2}]},'
    + '"alog":[{"k":"zzz","at":1},{"k":"sl","at":2,"text":"<script>","go":"<x>"}],"win":{"day":"bad","members":[]},"fav":{"a b":true,"SOL":true},"sort":"zzz","flt":5,"ctf":"9m",'
    + '"log":[{"s":"BTC","at":1,"to":"nonsense"},{"s":"BTC","at":1,"to":"constructor"}],"al":{"on":{"sl":"yes","sim":true}},"extra":{"big":1}}}';
  const evil = BK.parse(raw);
  ok('الاستيراد الخبيث لا ينكسر', !evil.err, evil.err);
  const E = evil.state;
  eq('مفاتيح وقيم غير صالحة تُسقط (حتى constructor)', E.mine, { BTC: 'approved' });
  ok('الإعدادات تُقصّ إلى حدود صالحة', E.P.nMove === PDEF.nMove && E.P.tMove === PDEF.tMove && E.P.tLiq === PDEF.tLiq && E.P.nBase === 4 && !('evil' in E.P), J(E.P));
  ok('صفقات وإشارات غير صالحة تُسقط', E.trades.length === 0 && E.sigs.length === 0);
  eq('exec يقبل رقم إشارة صالحًا فقط وبحالات صالحة', E.exec, { 'BTC-1796000000000': [{ st: 'no', at: 2 }] });
  ok('تنبيه بنوع مجهول يُسقط وgo يُنظَّف', E.alog.length === 1 && E.alog[0].go === '', J(E.alog));
  ok('نافذة بيوم فاسد تُسقط ولا يمر حقل غريب', !('win' in E) && !('extra' in E));
  ok('قيم الفرز والتصفية والإطار ترجع للمبدئي', E.sort === 'rank' && E.flt === 'all' && E.ctf === '15m');
  ok('نوع تنبيه مبني يقبل قيمته المنطقية المستوردة، والقيمة النصية الفاسدة ترجع للمبدئي', E.al.on.sim === true && E.al.on.sl === true, J(E.al.on));
  AL.TYPES.push(['zz', 'نوع غير مبني', -1]);
  const E2 = BK.parse(raw.replace('"sim":true', '"sim":true,"zz":true')).state; AL.TYPES.pop();
  ok('تفعيل نوع غير مبني (-1) لا يُقبل', E2.al.on.zz === false && E2.al.on.sim === true, J(E2.al.on));
  ok('سجل بحالة مجهولة يُسقط', E.log.length === 0);
  ok('لا تلويث للنموذج الأولي', ({}).evil === undefined && ({}).ok === undefined && Object.keys(E.mine).join() === 'BTC');
  ok('بطاقة النسخ الاحتياطي تُرسم بتأكيد استيراد ومسح', V.backup({ ...S, imp: back }).includes('استيراد واستبدال') && V.backup({ ...S, imp: undefined, rst: true }).includes('نعم، امسح') && !V.backup({ ...S, imp: { x: 1 } }).includes('استيراد واستبدال'));
}

console.log('--- المعايرة والاختبار التاريخي');
(async () => {
  const days = 14, now = Math.floor(Date.UTC(2026, 5, 1) / H4) * H4, from = now - (days + 12) * 864e5;
  const data = {};
  for (let k = 0; k < 12; k++) data['C' + k] = candles(Math.round((now - from) / M15), { t0: from, drift: (k % 3 - 1) * 0.0002, vol: 0.004, seed: 50 + k, vbase: 20000 });
  const P = { ...PDEF, tLiq: 0 };
  const cfg = { coins: Object.keys(data), days, step: H1, P, fee: 0.1, now, load: async (s, a, b) => data[s].filter(r => r.t >= a && r.t < b) };
  const res = await RP.run(cfg, {});
  ok('run يعيد جداول سيولة ونشاط وحدود', res.tables.liq.days.length === days && res.tables.buckets.length === 6 && res.tables.sweep.length === 5);
  ok('كل العملات الاصطناعية سائلة في الجدول', res.tables.liq.mean.every(v => v > 0), J(res.tables.liq.mean));
  ok('عينات الجداول موجبة ومجموع الشرائح = الكل', res.tables.n > 1000 && res.tables.buckets.reduce((x, b) => x + b.n, 0) === res.tables.n, J({ n: res.tables.n }));
  ok('عدد Candidate ينقص بزيادة الحدود', res.tables.sweep.every((b, i, a) => !i || b.n <= a[i - 1].n), J(res.tables.sweep.map(b => b.n)));
  ok('تقسيم التطوير/الاختبار يجمع الكل', (res.deep.dev.n || 0) + (res.deep.test.n || 0) === (res.deep.all.n || 0), J({ a: res.deep.all.n, d: res.deep.dev.n, t: res.deep.test.n }));
  ok('خط الأساس بعدد كافٍ ونتيجته ضمن الحدود الممكنة', res.deep.base.n > 50 && res.deep.base.exp >= -1 && res.deep.base.exp <= 1.5, J({ n: res.deep.base.n, e: res.deep.base.exp }));
  const html = V.calib({ P, cal: J(res), calcfg: { days, scope: 'all', step: 60, fee: 0.1 }, mine: {}, msg: '' });
  ok('صفحة المعايرة تُرسم من النتيجة بلا NaN', html.includes('التحليل العميق على التاريخ') && !html.includes('undefined') && !html.includes('NaN'));
  const r2 = await RP.run(cfg, {});
  ok('الاختبار حتمي: نتيجتان متطابقتان', JSON.stringify(J(r2.deep.all)) === JSON.stringify(J(res.deep.all)) && JSON.stringify(J(r2.tables.sweep)) === JSON.stringify(J(res.tables.sweep)));
  const ctl = { cancel: false, on: m => { if (/جلب/.test(m)) ctl.cancel = true; } };
  let stopped = false;
  try { await RP.run(cfg, ctl); } catch (e) { stopped = e.stop === true; }
  ok('الإلغاء يوقف الاختبار', stopped);
  const rows = candles(500, { t0: now - 500 * M15 });
  const b = RP.baseline({ A: rows }, [{ s: 'A', i: 499, T: rows[499].ct + 1, px: rows[499].c, a1: 1 }], { ...PDEF }, 1, 1);
  ok('دخول عند آخر شمعة يبقى مفتوحًا ولا يُحسب', b.length === 1 && b[0].st === 'active');
  const m = RP.metrics([{ st: 'ended', end: { k: 'tp', at: 2 }, at: 1, r1: 2, rp: 1, hi: 1, tp: [1] }, { st: 'ended', end: { k: 'sl', at: 3 }, at: 1, r1: -1, rp: 1, hi: 0, tp: [1] }, { st: 'active' }], 0.1);
  ok('metrics: العد والمتوسط والرسوم', m.n === 2 && m.open === 1 && m.net === 1 && Math.abs(m.exp - 0.5) < 1e-9 && Math.abs(m.expFee - 0.3) < 1e-9 && m.win === 0.5, J(m));

  console.log('--- السوق والرسم');
  const S = { mine: Object.fromEntries(Array.from({ length: 12 }, (_, i) => ['C' + i, 'approved'])), ms: null };
  const L = { tick: Object.fromEntries(Array.from({ length: 12 }, (_, i) => ['C' + i, { p: 101 + i * 0.1, o: 100 }])), q: {} };
  const ev = [];
  MKT.tick(S, L, ev, 1);
  ok('أول حالة تُسجل بلا حدث', S.ms.st === 'rising' && ev.length === 0, J(S.ms));
  for (const k of Object.keys(L.tick)) L.tick[k].p = 99.0;
  MKT.tick(S, L, ev, 2); MKT.tick(S, L, ev, 3);
  ok('لا تتغير قبل 3 تحديثات متتالية', S.ms.st === 'rising' && ev.length === 0, J(S.ms));
  MKT.tick(S, L, ev, 4);
  ok('تتغير بعد 3 ومعها حدث', S.ms.st === 'falling' && ev.length === 1 && ev[0].from === 'rising' && ev[0].to === 'falling', J({ ms: S.ms, ev }));
  for (const k of Object.keys(L.tick)) L.tick[k].p = 101.5;
  MKT.tick(S, L, ev, 5); for (const k of Object.keys(L.tick)) L.tick[k].p = 99; MKT.tick(S, L, ev, 6);
  ok('تذبذب لا يغير الحالة', S.ms.st === 'falling' && ev.length === 1);
  const cs = candles(120, { drift: 0.0005 }), last = cs.at(-1).c;
  const svg = CH.candles(cs, { n: 90, ema: [20, 50], lv: [{ p: last * 0.98, t: 'SL', c: 'sl' }, { p: last * 5, t: 'بعيد', c: 'tp' }], tf: '15m', name: 'X/USDT' });
  ok('الرسم: SVG سليم بلا NaN، يتجاهل المستوى البعيد', svg.includes('<svg') && !svg.includes('NaN') && !svg.includes('undefined') && svg.includes('SL') && !svg.includes('بعيد'));
  ok('الرسم يفصل الصاعدة والهابطة ويرسم EMA', svg.includes('class="u') && svg.includes('class="d') && svg.includes('class="e20"') && svg.includes('class="e50"'));
  ok('رسم قليل الشموع يعيد رسالة', CH.candles(candles(3), {}).includes('لا توجد'));
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('ERR', e); process.exit(2); });
