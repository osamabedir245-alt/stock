// اختبار منطق الدورة اليومية الصرف (بدون متصفح) على سيناريوهات اصطناعية.
const fs = require('fs'), vm = require('vm'), assert = require('assert');
const code = fs.readFileSync(process.argv[2], 'utf8');
const ctx = { V: {}, console };
vm.createContext(ctx);
vm.runInContext(code, ctx);
const CYC = vm.runInContext('CYC', ctx);

const J = x => JSON.parse(JSON.stringify(x));
const eq = (a, b) => assert.deepStrictEqual(J(a), J(b));
let passed = 0;
const t = (name, fn) => { try { fn(); passed++; console.log('ok   ', name); } catch (e) { console.log('FAIL ', name, '\n     ', e.message.split('\n')[0]); process.exitCode = 1; } };

const P = { tMove: 2, tVr: 1.5, tAc: 30, tLiq: 1e6, nFresh: 50, nPrev: 50, nExtra: 20, tDormant: 0.3, tNear: 0.7 };
const mk = (s, st, it, o = {}) => ({ s, st, it, data: true, liq: true, ok: true, ...o });
const names = (arr, p) => arr.filter(m => m.t === p).map(m => m.s);

// ---------- قوة النشاط
t('interest: null -> 0', () => assert.strictEqual(CYC.interest(null, P), 0));
t('interest: أقوى نسبة', () => assert.strictEqual(CYC.interest({ mv: -4, vr: 0.5, ac: -10 }, P), 2));
t('interest: الحجم يغلب', () => assert.strictEqual(CYC.interest({ mv: 0.2, vr: 3, ac: null }, P), 2));
t('interest: النشاط يغلب', () => assert.strictEqual(CYC.interest({ mv: 0, vr: null, ac: 60 }, P), 2));
t('interest: حدود صفرية لا تنتج NaN', () => assert.ok(Number.isFinite(CYC.interest({ mv: 1, vr: 1, ac: 1 }, { tMove: 0, tVr: 0, tAc: 0 }))));

// ---------- اليوم الأول
const day1 = () => {
  const c = [];
  for (let i = 0; i < 30; i++) c.push(mk('C' + String(i).padStart(2, '0'), 'candidate', 1 + i / 15));          // 1.0 .. 2.93
  for (let i = 0; i < 90; i++) c.push(mk('N' + String(i).padStart(2, '0'), 'notready', 0.31 + i * 0.007));     // 0.31 .. 0.93
  for (let i = 0; i < 10; i++) c.push(mk('D' + i, 'notready', 0.1));                                          // خاملة
  for (let i = 0; i < 5; i++) c.push(mk('B' + i, 'unavailable', 0, { data: false, ok: false }));              // بيانات غير جاهزة
  for (let i = 0; i < 4; i++) c.push(mk('L' + i, 'notready', 1.4, { liq: false, ok: false }));                // سيولة قليلة
  return c;
};
t('اليوم الأول: 100 عملة كلها جديدة والخانات الشاغرة 50', () => {
  const w = CYC.build({ coins: day1(), P, pw: null, seen: {}, day: '2026-12-11' });
  assert.strictEqual(w.members.length, 100);
  assert.ok(w.members.every(m => m.t === 'f'));
  assert.strictEqual(w.fill, 50);
  eq(w.drop, []);
});
t('اليوم الأول: كل الـ30 Candidate أولًا ثم الأقوى نشاطًا', () => {
  const w = CYC.build({ coins: day1(), P, pw: null, seen: {}, day: '2026-12-11' });
  assert.ok(w.members.slice(0, 30).every(m => m.st === 'candidate' && m.r === 'cand'));
  assert.ok(w.members.slice(30).every(m => m.st === 'notready' && m.r === 'act'));
  const it = w.members.slice(30).map(m => m.it);
  eq(it, [...it].sort((a, b) => b - a));
});
t('اليوم الأول: لا خاملة ولا بيانات ناقصة ولا سيولة قليلة', () => {
  const w = CYC.build({ coins: day1(), P, pw: null, seen: {}, day: '2026-12-11' });
  assert.ok(!w.members.some(m => /^[DBL]/.test(m.s)));
});
t('اليوم الأول: لا تتكرر عملة', () => {
  const w = CYC.build({ coins: day1(), P, pw: null, seen: {}, day: '2026-12-11' });
  assert.strictEqual(new Set(w.members.map(m => m.s)).size, w.members.length);
});

// ---------- السوق الهادئ: لا نُجبر النظام
t('سوق هادئ: كل العملات خاملة -> نافذة فارغة', () => {
  const quiet = Array.from({ length: 60 }, (_, i) => mk('Q' + i, 'notready', 0.05));
  const w = CYC.build({ coins: quiet, P, pw: null, seen: {}, day: '2026-12-11' });
  assert.strictEqual(w.members.length, 0);
});
t('عدد المؤهلين أقل من 100: النافذة بقدرهم فقط', () => {
  const few = Array.from({ length: 37 }, (_, i) => mk('F' + i, 'candidate', 1.2));
  const w = CYC.build({ coins: few, P, pw: null, seen: {}, day: '2026-12-11' });
  assert.strictEqual(w.members.length, 37);
});

// ---------- يوم جديد: مستويات الأولوية للسابقة
const pwOf = (list) => ({ day: '2026-12-10', members: list.map(([s, st]) => ({ s, t: 'f', r: 'act', st, it: 1 })) });
t('يوم جديد: ترتيب up ثم cand ثم near ثم rest، والسقوط', () => {
  const pw = pwOf([['A1', 'notready'], ['A2', 'notready'], ['B1', 'candidate'], ['B2', 'candidate'], ['C1', 'candidate'], ['C2', 'candidate'],
    ['D1', 'candidate'], ['E1', 'candidate'], ['G1', 'notready'], ['H1', 'candidate']]);
  const coins = [
    mk('A1', 'candidate', 1.5), mk('A2', 'candidate', 2.5),            // كانتا Not Ready وصارتا Candidate -> up
    mk('B1', 'candidate', 1.1), mk('B2', 'candidate', 1.9),            // ما زالتا Candidate -> cand
    mk('C1', 'notready', 0.8), mk('C2', 'notready', 0.75),             // هدأتا لكن قريبتان -> near
    mk('D1', 'notready', 0.5),                                          // rest
    mk('E1', 'notready', 0.1),                                          // خاملة -> تسقط idle
    mk('G1', 'unavailable', 0, { data: false, ok: false }),            // بياناتها غير جاهزة -> تسقط na
    // H1 لم تعد معتمدة: غائبة عن coins
  ];
  const w = CYC.build({ coins, P, pw, seen: {}, day: '2026-12-11' });
  const prev = w.members.filter(m => m.t === 'p');
  eq(prev.map(m => [m.s, m.r]), [['A2', 'up'], ['A1', 'up'], ['B2', 'cand'], ['B1', 'cand'], ['C1', 'near'], ['C2', 'near'], ['D1', 'rest']]);
  eq(w.drop.map(d => [d.s, d.r]), [['E1', 'idle'], ['G1', 'na']]);
  assert.ok(!w.members.some(m => m.s === 'H1'), 'غير المعتمدة لا تدخل');
  assert.strictEqual(w.fill, P.nPrev - 7);
});
t('يوم جديد: سقف السابقة، والفائض يعود «من خارج الخانات» فقط إذا اختير', () => {
  const small = { ...P, nPrev: 5, nFresh: 3 };
  const ids = Array.from({ length: 8 }, (_, i) => 'P' + i);
  const pw = pwOf(ids.map(s => [s, 'candidate']));
  const coins = [...ids.map((s, i) => mk(s, 'candidate', 3 - i * 0.1)), mk('N1', 'candidate', 1.2), mk('N2', 'notready', 0.9), mk('N3', 'notready', 0.8), mk('N4', 'notready', 0.7)];
  const w = CYC.build({ coins, P: small, pw, seen: {}, day: '2026-12-11' });
  eq(names(w.members, 'p'), ['P0', 'P1', 'P2', 'P3', 'P4']);
  assert.strictEqual(w.fill, 0);
  const fresh = w.members.filter(m => m.t === 'f');
  assert.strictEqual(fresh.length, 3);
  // Candidate أولًا: N1 (جديدة) ثم الفائض P5 (Candidate من خارج الخانات) ثم P6
  eq(fresh.map(m => [m.s, m.r]), [['N1', 'cand'], ['P5', 'back'], ['P6', 'back']]);
});
t('يوم جديد: الخانات الشاغرة للسابقة تُكمَل من الجديدة', () => {
  const pw = pwOf([['P0', 'candidate'], ['P1', 'candidate']]);
  const coins = [mk('P0', 'candidate', 2), mk('P1', 'candidate', 1.5), ...Array.from({ length: 120 }, (_, i) => mk('X' + String(i).padStart(3, '0'), 'notready', 0.5))];
  const w = CYC.build({ coins, P, pw, seen: {}, day: '2026-12-11' });
  assert.strictEqual(names(w.members, 'p').length, 2);
  assert.strictEqual(w.fill, 48);
  assert.strictEqual(names(w.members, 'f').length, 98);       // 50 + 48
  assert.strictEqual(w.members.length, 100);
});

// ---------- الجدد: الفحص الأولي والترتيب
t('Candidate لا تدخل إن كانت سيولتها أقل من الحد (ok=false)', () => {
  const coins = [mk('Z1', 'candidate', 5, { liq: false, ok: false }), mk('Z2', 'candidate', 1.1)];
  const w = CYC.build({ coins, P, pw: null, seen: {}, day: '2026-12-11' });
  eq(w.members.map(m => m.s), ['Z2']);
});
t('تعادل القوة: الأقدم غيابًا ثم من لم تُرَ قط أولًا', () => {
  const coins = [mk('S1', 'notready', 0.5), mk('S2', 'notready', 0.5), mk('S3', 'notready', 0.5)];
  const seen = { S1: '2026-12-10', S2: '2026-12-01' };      // S3 لم تُرَ قط
  const w = CYC.build({ coins, P: { ...P, nFresh: 3, nPrev: 0 }, pw: null, seen, day: '2026-12-11' });
  eq(w.members.map(m => m.s), ['S3', 'S2', 'S1']);
});
t('الحتمية: ترتيب المدخلات لا يغير النتيجة', () => {
  const a = day1(), b = [...a].reverse();
  const w1 = CYC.build({ coins: a, P, pw: null, seen: {}, day: '2026-12-11' });
  const w2 = CYC.build({ coins: b, P, pw: null, seen: {}, day: '2026-12-11' });
  eq(w1.members, w2.members);
});

// ---------- الدفعة الإضافية
t('more: تسحب nExtra من «لم تُحلل» بلا تكرار ولا خاملة', () => {
  const coins = day1();
  const win = CYC.build({ coins, P, pw: null, seen: {}, day: '2026-12-11' });
  const add = CYC.more({ coins, P, win, pw: null, seen: {}, day: '2026-12-11' });
  assert.strictEqual(add.length, 20);
  const inWin = new Set(win.members.map(m => m.s));
  assert.ok(add.every(m => m.t === 'x' && !inWin.has(m.s) && !/^[DBL]/.test(m.s)));
});
t('more: لا شيء إن لم يبقَ مؤهلون', () => {
  const coins = Array.from({ length: 10 }, (_, i) => mk('K' + i, 'candidate', 1.3));
  const win = CYC.build({ coins, P, pw: null, seen: {}, day: '2026-12-11' });
  assert.strictEqual(CYC.more({ coins, P, win, pw: null, seen: {}, day: '2026-12-11' }).length, 0);
});

// ---------- لم تُحلل
t('queue: أسباب الانتظار', () => {
  const coins = [mk('R', 'notready', 0.5), mk('I', 'notready', 0.1), mk('LQ', 'notready', 2, { liq: false, ok: false }), mk('DT', 'unavailable', 0, { data: false, ok: false }), mk('W', 'candidate', 2)];
  const q = CYC.queue(coins, new Set(['W']), P);
  eq(q.map(c => [c.s, c.w]), [['R', 'ready'], ['I', 'idle'], ['LQ', 'liq'], ['DT', 'data']]);
});

// ---------- التاريخ
t('dayKey/dayNum/label', () => {
  assert.strictEqual(CYC.dayKey(new Date(2026, 11, 11, 23, 59).getTime()), '2026-12-11');
  assert.strictEqual(CYC.dayKey(new Date(2026, 11, 12, 0, 1).getTime()), '2026-12-12');
  assert.strictEqual(CYC.dayNum('2026-12-12') - CYC.dayNum('2026-12-11'), 1);
  assert.strictEqual(CYC.dayNum('2026-03-30') - CYC.dayNum('2026-03-29'), 1);
  assert.strictEqual(CYC.label('2026-12-05'), '5/12/2026');
});

// ---------- الحالة الكاملة: tick / act
const mkLive = (coins) => {
  const LIVE = { q: {}, f: {}, sc: {} };
  for (const c of coins) {
    const v = c.data ? { state: 'Valid' } : { state: 'Insufficient' };
    LIVE.q[c.s] = { '15m': v, '1h': c.data ? { state: 'Valid' } : { state: 'Valid' }, '4h': v };
    LIVE.sc[c.s] = { st: c.st };
    LIVE.f[c.s] = c.st === 'unavailable' ? null : { mv: c.it * P.tMove, vr: 0.1, ac: -5, liq: c.liq ? 5e6 : 1e5 };
  }
  return LIVE;
};
const mkS = (coins, extra = {}) => ({ P: { ...P }, mine: Object.fromEntries(coins.map(c => [c.s, 'approved'])), ...extra });

t('tick: يبني مرة واحدة في اليوم ويسجل التاريخ', () => {
  const coins = day1(), S = mkS(coins), LIVE = mkLive(coins), now = new Date(2026, 11, 11, 9, 0).getTime();
  assert.strictEqual(CYC.tick(S, LIVE, now), true);
  assert.strictEqual(S.win.day, '2026-12-11');
  assert.strictEqual(S.win.members.length, 100);
  assert.strictEqual(S.hist.length, 1);
  eq({ d: S.hist[0].d, n: S.hist[0].n, f: S.hist[0].f, p: S.hist[0].p }, { d: '2026-12-11', n: 100, f: 100, p: 0 });
  assert.strictEqual(CYC.tick(S, LIVE, now + 3600e3), false);              // الساعة التالية: لا إعادة بناء
  assert.strictEqual(S.hist.length, 1);
  assert.ok(Object.keys(S.seen).length === 100 && S.seen.C00 === '2026-12-11');
});
t('tick: لا يبني قبل وصول نتائج Fast Scan', () => {
  const coins = day1(), S = mkS(coins);
  assert.strictEqual(CYC.tick(S, { q: {}, f: {}, sc: {} }, Date.now()), false);
  assert.strictEqual(S.win, undefined);
});
t('tick: اليوم التالي يجعل نافذة الأمس هي السابقة ويحفظ «آخر دخول»', () => {
  const coins = day1(), S = mkS(coins), LIVE = mkLive(coins);
  CYC.tick(S, LIVE, new Date(2026, 11, 11, 9, 0).getTime());
  const first = S.win;
  assert.strictEqual(CYC.tick(S, LIVE, new Date(2026, 11, 12, 8, 0).getTime()), true);
  assert.strictEqual(S.pw, first);
  assert.strictEqual(S.win.day, '2026-12-12');
  assert.strictEqual(S.sp.C00, '2026-12-11');
  const prev = S.win.members.filter(m => m.t === 'p');
  assert.ok(prev.length > 0 && prev.length <= 50);
  assert.strictEqual(S.hist.length, 2);
  assert.strictEqual(S.hist[1].p, prev.length);
});
t('tick: خروج من السابقة عند الخمول وعودتها إلى «لم تُحلل»', () => {
  const coins = day1(), S = mkS(coins), LIVE = mkLive(coins);
  CYC.tick(S, LIVE, new Date(2026, 11, 11, 9, 0).getTime());
  LIVE.sc.C00 = { st: 'notready' }; LIVE.f.C00 = { mv: 0.01, vr: 0.1, ac: -9, liq: 5e6 };   // C00 هدأت تمامًا
  CYC.tick(S, LIVE, new Date(2026, 11, 12, 8, 0).getTime());
  assert.ok(S.win.drop.some(d => d.s === 'C00' && d.r === 'idle'));
  assert.ok(!S.win.members.some(m => m.s === 'C00'));
});
t('act: queue يبدّل العرض', () => {
  const S = mkS([]);
  CYC.act(S, { q: {}, f: {}, sc: {} }, 'queue'); assert.strictEqual(S.qshow, true);
  CYC.act(S, { q: {}, f: {}, sc: {} }, 'queue'); assert.strictEqual(S.qshow, false);
});
t('act: extra يضيف ويحدّث السجل ثم يُنفد', () => {
  const coins = day1(), S = mkS(coins), LIVE = mkLive(coins);
  CYC.tick(S, LIVE, Date.now());
  const before = S.win.members.length;
  const m = CYC.act(S, LIVE, 'extra');
  assert.ok(/سُحبت 20/.test(m), m);
  assert.strictEqual(S.win.members.length, before + 20);
  assert.strictEqual(S.hist.at(-1).x, 20);
  assert.strictEqual(S.hist.length, 1);
  let guard = 0; while (/سُحبت/.test(CYC.act(S, LIVE, 'extra')) && guard++ < 20);
  assert.ok(/لا يوجد مرشحون/.test(CYC.act(S, LIVE, 'extra')));
  const ids = S.win.members.map(x => x.s); assert.strictEqual(new Set(ids).size, ids.length);
  assert.ok(!ids.some(s => /^[DBL]/.test(s)));
});
t('act: rebuild في اليوم نفسه حتمي ولا يضاعف السجل', () => {
  const coins = day1(), S = mkS(coins), LIVE = mkLive(coins);
  CYC.tick(S, LIVE, Date.now());
  const a = JSON.stringify(S.win.members);
  CYC.act(S, LIVE, 'extra');
  assert.ok(/أُعيد بناء/.test(CYC.act(S, LIVE, 'rebuild')));
  assert.strictEqual(JSON.stringify(S.win.members), a);
  assert.strictEqual(S.hist.length, 1);
  assert.strictEqual(S.hist[0].x, 0);
});
t('rebuild بعد يوم سابق يحافظ على السابقة نفسها', () => {
  const coins = day1(), S = mkS(coins), LIVE = mkLive(coins);
  CYC.tick(S, LIVE, new Date(2026, 11, 10, 9, 0).getTime());
  const pw = S.win;
  CYC.tick(S, LIVE, new Date(2026, 11, 11, 9, 0).getTime());
  const a = JSON.stringify(S.win.members);
  S.win.day = CYC.dayKey(Date.now());                         // نحاكي أن «اليوم» هو يوم النافذة
  CYC.act(S, LIVE, 'rebuild');
  assert.strictEqual(S.pw.day, '2026-12-10');
  assert.strictEqual(S.pw, pw);
});
t('السجل لا يتجاوز 90 يومًا', () => {
  const coins = day1(), S = mkS(coins), LIVE = mkLive(coins);
  for (let i = 0; i < 100; i++) CYC.tick(S, LIVE, new Date(2026, 0, 1 + i, 9, 0).getTime());
  assert.strictEqual(S.hist.length, 90);
});

console.log(`\n${passed} passed`);
