// اختبارات السجل الدائم (db.js) بخلفية الذاكرة: الترحيل، الكتابة التزايدية بلا سقف، القرارات، الإشارات والنتائج، الدورات، الصفقات،
// الاحتفاظ، إعادة التشغيل، التصدير والاستيراد، الفشل، الشموع الناقصة (backfill)، والواجهة. الاستخدام: node test_db.js <مجلد الموقع>
const fs = require('fs'), vm = require('vm'), dir = process.argv[2];
const FILES = ['views.js', 'binance.js', 'live.js', 'deep.js', 'chart.js', 'cycle.js', 'pages.js', 'journal.js', 'alerts.js', 'replay.js', 'db.js', 'history.js', 'backup.js'];
function load(extra = {}) {
  const ctx = { console, Date, Math, Number, JSON, Object, Array, String, Set, Map, Promise, Intl, setTimeout, clearTimeout, Uint8Array, Float64Array,
    document: { hidden: false }, HALAL: { BTC: { name: 'Bitcoin' }, ETH: { name: 'Ethereum' }, SOL: { name: 'Solana' } }, halalNote: () => '', CU: {}, HALAL_APPROVED: [], ...extra };
  vm.createContext(ctx);
  for (const f of FILES) vm.runInContext(fs.readFileSync(dir + '/' + f, 'utf8'), ctx, { filename: f });
  return { ctx, G: vm.runInContext('({BN, DEEP, JR, AL, BK, DB, HV, LIVE, PDEF, V, ACT, CYC, AFTER})', ctx) };
}
let pass = 0, fail = 0;
const J = x => JSON.parse(JSON.stringify(x));
const sortKeys = x => Array.isArray(x) ? x.map(sortKeys) : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort().map(k => [k, sortKeys(x[k])])) : x;
const canon = x => JSON.stringify(sortKeys(J(x)));
const ok = (name, c, extra) => { if (c) { pass++; console.log('ok   ' + name); } else { fail++; console.log('FAIL ' + name, extra === undefined ? '' : (typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 400)); } };
const eq = (name, a, b) => ok(name, canon(a) === canon(b), canon(a).slice(0, 200) + ' != ' + canon(b).slice(0, 200));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const all = (mem, n) => mem.all(n).then(J);
const M15 = 9e5;

function legacy(G, now) {
  const sc = Object.keys(G.DEEP.SCN).find(k => k !== 'none');
  const sig = (id, s, at, ended) => ({ id, s, at, ref: at - 900, px: 100, sl: 98, inv: 98.5, tp: [103, 106], rr: [1.5, 3], rrMix: 2, dur: [4], total: 72, sc: [18, 17, 16, 21], scen: sc, why: 'سبب', ver: 0, rp: 2, mk: 'rising',
    st: ended ? 'ended' : 'active', hi: ended ? 1 : 0, mfe: ended ? 1.6 : 0, mae: -0.2, tpAt: ended ? { 1: at + 36e5 } : {}, r1: ended ? 1.5 : null, ...(ended ? { end: { k: 'tp', at: at + 72e5, px: 106 } } : {}) });
  return { v: 2, mine: { BTC: 'approved', ETH: 'excluded', SOL: 'external', XYZ: 'approved' }, P: { ...G.PDEF },
    log: [{ s: 'BTC', at: now - 5000, data: now - 9e5, reason: 'first', from: null, to: 'candidate', why: 'x', f: { mv: 3, vr: 2, ac: 40, liq: 5e7 } }, { s: 'ETH', at: now - 4000, data: null, reason: 'first', from: null, to: 'notready', why: 'y', f: null }],
    dlog: [{ s: 'BTC', at: now - 3000, from: null, to: 'watch', gate: 0, why: 'w' }],
    sigs: [sig('BTC-100000000', 'BTC', now - 864e5, true), sig('XYZ-100000001', 'XYZ', now - 36e5, false)],
    alog: [{ id: 'a1', k: 'new', s: 'BTC', at: now - 100, text: 'إشارة', r: 0, go: 'trades' }],
    win: { day: '2026-12-12', at: now - 1000, fill: 0, members: [{ s: 'BTC', t: 'f', r: 'cand', st: 'candidate', it: 1.2 }, { s: 'XYZ', t: 'f', r: 'act', st: 'notready', it: 0.5 }], drop: [{ s: 'ETH', r: 'idle' }] },
    pw: { day: '2026-12-11', at: now - 864e5, fill: 0, members: [{ s: 'BTC', t: 'p', r: 'cand', st: 'candidate', it: 1 }], drop: [] },
    hist: [{ d: '2026-12-10', n: 100, f: 50, p: 50, x: 0, c: 12 }, { d: '2026-12-11', n: 100, f: 50, p: 50, x: 0, c: 9 }, { d: '2026-12-12', n: 100, f: 50, p: 50, x: 0, c: 14 }],
    trades: [{ id: 't1', s: 'BTC', plat: 'x', at: now - 72e5, px: 100, usd: 50, fee: 0, sl: 98, tp: [103], note: '', sig: null, st: 'open', chk: now - 72e5, edits: [] }],
    fav: {}, exec: {}, dlast: {}, last: {}, adk: {}, al: G.AL.defaults() };
}
const bare = G => ({ v: 2, mine: {}, P: { ...G.PDEF }, log: [], dlog: [], sigs: [], alog: [], trades: [], fav: {}, exec: {}, dlast: {}, last: {} });

async function tParams() {
  console.log('--- نسخة المعلمات');
  const { G } = load(), { DB, PDEF, BN } = G, P = { ...PDEF };
  const a = DB.ps(P), rev = {}; for (const k of Object.keys(P).reverse()) rev[k] = P[k];
  ok('بصمة ثابتة لنفس المعلمات وبصيغتها', a === DB.ps({ ...P }) && /^ps-[0-9a-z]{1,13}$/.test(a), a);
  ok('لا تتأثر بترتيب المفاتيح', DB.ps(rev) === a);
  ok('تغيير معلمة ينتج بصمة جديدة', DB.ps({ ...P, tMove: P.tMove + 1 }) !== a);
  const v0 = BN.VERSION; BN.VERSION = v0 + 1; const c = DB.ps(P); BN.VERSION = v0;
  ok('تغيير إصدار Fast Scan ينتج بصمة جديدة', c !== a);
  ok('الرجوع للإصدار يعيد البصمة نفسها', DB.ps(P) === a);
  const mem = DB.mem(); await DB.init({ ...bare(G), P }, { backend: mem }); await DB.flush();
  const mrows = Object.fromEntries((await all(mem, 'meta')).map(r => [r.k, r.v]));
  ok('متصفح فارغ: يُنشأ السجل بلا بيان ترحيل (لا شيء رُحّل)', Number.isFinite(mrows.created) && mrows.schema === 2 && !('migrated' in mrows), mrows);
  const rows = await all(mem, 'paramsets');
  ok('كل بصمة مستخدمة محفوظة مرة واحدة', rows.length === 3 && new Set(rows.map(r => r.id)).size === 3, rows.map(r => r.id));
  const r = rows.find(x => x.id === a);
  ok('السجل يحمل المعلمات والإصدارات والمصدر', r && r.P.tMove === P.tMove && r.scan === BN.VERSION && r.deep === G.DEEP.VERSION && r.prov === 'binance-spot', r);
}

async function tMain() {
  console.log('--- الترحيل من الحالة القديمة');
  const { G } = load(), { DB } = G, mem = DB.mem(), now = Date.now(), S = legacy(G, now);
  await DB.init(S, { backend: mem });
  const cnt = async () => Object.fromEntries(await Promise.all(Object.keys(DB.STORES).map(async n => [n, await mem.count(n)])));
  let c = await cnt();
  eq('أعداد الترحيل', { decisions: c.decisions, scans: c.scans, analyses: c.analyses, signals: c.signals, outcomes: c.outcomes, alerts: c.alerts, trades: c.trades, cycles: c.cycles, paramsets: c.paramsets },
    { decisions: 3, scans: 2, analyses: 1, signals: 2, outcomes: 1, alerts: 1, trades: 1, cycles: 3, paramsets: 1 });
  const meta = Object.fromEntries((await all(mem, 'meta')).map(r => [r.k, r.v]));
  ok('meta: created وschema وmigrated', Number.isFinite(meta.created) && meta.schema === 2 && meta.migrated?.from === 'localStorage v2', meta);
  const dec = await all(mem, 'decisions');
  ok('قرارات أول تسجيل: غير الخارجية فقط، بلا تاريخ أصلي', dec.every(d => d.how === 'baseline' && d.from === null && d.at === meta.created) && !dec.some(d => d.s === 'SOL'), dec);
  ok('سجلات الحالة القديمة بلا نسخة معلمات (null)', (await all(mem, 'scans')).every(r => r.ps === null) && (await all(mem, 'analyses')).every(r => r.ps === null));
  const cy = await all(mem, 'cycles');
  ok('الدورات: اليوم والأمس كاملان واليوم الأقدم أعداد فقط', cy.find(x => x.d === '2026-12-12').members.length === 2 && cy.find(x => x.d === '2026-12-11').members.length === 1 && cy.find(x => x.d === '2026-12-10').members === null && cy.find(x => x.d === '2026-12-10').c === 12, cy);
  ok('الإشارة المنتهية لها نتيجة منفصلة والنشطة بلا نتيجة', (await all(mem, 'outcomes'))[0].sig === 'BTC-100000000' && (await all(mem, 'outcomes'))[0].k === 'tp');
  ok('سجل الإشارة لا يحمل حقول النتيجة', (await all(mem, 'signals')).every(g => !('st' in g) && !('end' in g) && !('hi' in g) && !('mfe' in g)));

  console.log('--- الكتابة التزايدية بلا سقف');
  const pid = DB.ps(S.P);
  for (let i = 0; i < 2000; i++) { S.log.push({ s: 'BTC', at: now + i + 1, data: null, reason: 'scheduled', from: i % 2 ? 'candidate' : 'notready', to: i % 2 ? 'notready' : 'candidate', why: 'w', f: null, ps: pid }); S.log = S.log.slice(-1500); DB.sync(S); }
  S.dlog.push({ s: 'ETH', at: now + 5, from: null, to: 'na', gate: 1, why: 'q', tot: null, ps: pid, v: 0 }); DB.sync(S);
  await DB.flush();
  ok('2000 انتقال بعد سقف 1500 كلها في القاعدة', (await mem.count('scans')) === 2002 && S.log.length === 1500, await mem.count('scans'));
  const last = (await all(mem, 'scans')).find(r => r.id === 'BTC@' + (now + 2000));
  ok('السجل الجديد يحمل نسخة المعلمات', last && last.ps === pid, last);
  ok('انتقال التحليل يحمل الدرجة والنسخة والإصدار', (await all(mem, 'analyses')).find(r => r.id === 'ETH@' + (now + 5))?.ps === pid);
  DB.sync(S); DB.sync(S);
  ok('لا كتابات زائدة عند عدم وجود جديد', DB.pending() === 0, DB.pending());

  console.log('--- قراراتك');
  S.mine.SOL = 'approved'; DB.sync(S);
  DB.hint('bulk'); S.mine.ETH = 'approved'; S.mine.XYZ = 'review'; DB.sync(S);
  S.mine.BTC = 'external'; DB.sync(S);
  S.mine.NEW1 = 'approved'; DB.sync(S);
  S.mine.QQQ = 'external'; DB.sync(S);
  await DB.flush();
  const d2 = await all(mem, 'decisions'), by = (s, to) => d2.find(d => d.s === s && d.to === to && d.how !== 'baseline');
  ok('اعتماد عملة من مصدر خارجي: from=external', by('SOL', 'approved')?.from === 'external' && by('SOL', 'approved')?.how === 'user', by('SOL', 'approved'));
  ok('الاعتماد الجماعي موسوم bulk', by('ETH', 'approved')?.how === 'bulk' && by('ETH', 'approved')?.from === 'excluded' && by('XYZ', 'review')?.how === 'bulk' && by('XYZ', 'review')?.from === 'approved');
  ok('الوسم مرة واحدة: القرار التالي user', by('BTC', 'external')?.how === 'user' && by('BTC', 'external')?.from === 'approved');
  ok('عملة أضفتها بنفسك: from=null', by('NEW1', 'approved')?.from === null);
  ok('«مصدر خارجي» الافتراضي ليس قرارًا', !d2.some(d => d.s === 'QQQ'));
  S.mine.SOL = 'excluded'; DB.sync(S); S.mine.SOL = 'approved'; DB.sync(S); S.mine.SOL = 'excluded'; DB.sync(S); await DB.flush();
  const sol = (await all(mem, 'decisions')).filter(d => d.s === 'SOL').sort((a, b) => a.at - b.at);
  ok('تتالي القرارات لنفس العملة (حتى في اللحظة نفسها) بمفاتيح فريدة ومتسلسلة', sol.length === 4 && new Set(sol.map(d => d.id)).size === 4 && sol.map(d => d.to).join() === 'approved,excluded,approved,excluded' && sol.every((d, i) => i === 0 || d.from === sol[i - 1].to), sol);

  console.log('--- الإشارات ونتائجها');
  const sg = { ...S.sigs[1], id: 'SOL-100000002', s: 'SOL', at: now + 10, ref: now + 9, ps: pid };
  S.sigs.push(sg); DB.sync(S); await DB.flush();
  ok('إشارة جديدة: سجل إصدار فقط', (await mem.count('signals')) === 3 && (await mem.count('outcomes')) === 1 && (await all(mem, 'signals')).find(g => g.id === sg.id).ps === pid);
  S.sigs[2] = { ...sg, px: 999, st: 'ended', end: { k: 'sl', at: now + 20, px: 98, ps: pid }, r1: -1, gap: false };
  DB.sync(S); await DB.flush();
  const oc = (await all(mem, 'outcomes')).find(o => o.sig === sg.id);
  ok('انتهاؤها يكتب نتيجة منفصلة بنسخة المعلمات', oc && oc.k === 'sl' && oc.r1 === -1 && oc.ps === pid && Number.isFinite(oc.rec), oc);
  ok('سجل الإصدار لم يتغير رغم تغيير الحالة (px=999 يُهمل)', (await all(mem, 'signals')).find(g => g.id === sg.id).px === 100);
  S.sigs[2].end.k = 'tp'; S.sigs[2].r1 = 5; DB.sync(S); await DB.flush();
  ok('النتيجة لا تُعدَّل بعد كتابتها', (await all(mem, 'outcomes')).find(o => o.sig === sg.id).k === 'sl' && (await mem.count('outcomes')) === 2);

  console.log('--- الدورة والصفقات والتنبيهات');
  const before = await mem.count('cycles');
  S.win.members.push({ s: 'SOL', t: 'x', r: 'act', st: 'notready', it: 0.4 }); DB.sync(S); await DB.flush();
  ok('دفعة إضافية تكتب فوق سجل اليوم لا سجلًا جديدًا', (await mem.count('cycles')) === before && (await all(mem, 'cycles')).find(x => x.d === '2026-12-12').members.length === 3);
  S.pw = J(S.win); S.win = { day: '2026-12-13', at: now + 99, fill: 0, members: [{ s: 'BTC', t: 'f', r: 'cand', st: 'candidate', it: 1 }], drop: [] }; DB.sync(S); await DB.flush();
  ok('يوم جديد: سجل جديد، ولا يُستبدل سجل الأمس', (await mem.count('cycles')) === before + 1 && (await all(mem, 'cycles')).find(x => x.d === '2026-12-12').members.length === 3);
  S.trades[0].sl = 99; DB.sync(S); await DB.flush();
  ok('تعديل صفقة يُحدّث مرآتها', (await all(mem, 'trades'))[0].sl === 99);
  S.trades.push({ ...S.trades[0], id: 't2', st: 'closed', exitPx: 103, exitAt: now + 1, exitFee: 0, why: 'tp' }); DB.sync(S); await DB.flush();
  ok('صفقة جديدة مغلقة تُضاف', (await mem.count('trades')) === 2);
  S.trades = S.trades.filter(t => t.id !== 't1'); DB.sync(S); await DB.flush();
  ok('حذف صفقة يحذفها من القاعدة (دفترك أنت)', (await all(mem, 'trades')).map(t => t.id).join() === 't2');
  S.alog.unshift({ id: 'a2', k: 'end', s: 'SOL', at: now + 30, text: 'انتهت', r: 0, go: 'trades' }); DB.sync(S); await DB.flush();
  ok('تنبيه جديد يُضاف', (await mem.count('alerts')) === 2);
  S.alog = []; DB.sync(S); await DB.flush();
  ok('مسح التنبيهات من الواجهة لا يمسح سجلها الدائم', (await mem.count('alerts')) === 2);

  console.log('--- الاحتفاظ');
  const old = now - 400 * 864e5;
  S.log.push({ s: 'OLD', at: old, data: null, reason: 'first', from: null, to: 'candidate', why: 'قديم', f: null }); DB.sync(S); await DB.flush();
  ok('سجل أقدم من مدة الاحتفاظ لا يُضاف', !(await all(mem, 'scans')).some(r => r.s === 'OLD'));
  const oldSig = { id: 'OLD-100000009', s: 'OLD', at: old, ref: old - 900, px: 100, sl: 98, inv: 98.5, tp: [103], rr: [1.5], rrMix: 1.5, dur: [4], total: 70, sc: [18, 17, 16, 19], scen: 'none', why: 'قديمة', ver: 0, rp: 2, mk: 'rising', ps: null };
  const oldOut = { sig: 'OLD-100000009', s: 'OLD', at: old, k: 'tp', px: 103, r1: 1.5, mfe: 1.6, mae: -0.2, hi: 1, tpAt: { 1: old + 1 }, amb: false, gap: false, late: false, tchk: null, rec: old, ps: null };
  await mem.batch([{ st: 'scans', op: 'add', rec: { id: 'OLD@' + old, s: 'OLD', at: old, data: null, reason: 'first', from: null, to: 'candidate', why: '', f: null, ps: null } },
    { st: 'analyses', op: 'add', rec: { id: 'OLD@' + old, s: 'OLD', at: old, from: null, to: 'na', gate: 1, why: '', tot: null, ps: null, v: 0 } },
    { st: 'alerts', op: 'add', rec: { id: 'oldal', k: 'end', s: 'OLD', at: old, text: 't', go: '' } }, { st: 'decisions', op: 'add', rec: { id: 'OLD@' + old, s: 'OLD', at: old, from: null, to: 'approved', how: 'user' } },
    { st: 'signals', op: 'add', rec: oldSig }, { st: 'outcomes', op: 'add', rec: oldOut }]);
  const pr = J(await DB.prune());
  eq('الاحتفاظ يحذف الفحوص والتحليلات والتنبيهات الأقدم فقط', pr, { scans: 1, analyses: 1, alerts: 1, quality: 0 });
  ok('القرارات والإشارات والنتائج لا تُحذف أبدًا', (await mem.count('decisions')) > 0 && (await all(mem, 'decisions')).some(d => d.s === 'OLD') && (await all(mem, 'signals')).some(g => g.s === 'OLD') && (await all(mem, 'outcomes')).some(o => o.s === 'OLD'));
  S.log = S.log.filter(e => e.s !== 'OLD');

  console.log('--- إعادة التشغيل');
  const snap = await cnt();
  const S2 = J(S);
  S2.log.push({ s: 'ETH', at: now + 777, data: null, reason: 'scheduled', from: 'notready', to: 'candidate', why: 'لم يُكتب قبل الإغلاق', f: null, ps: pid });
  const { G: G2 } = load();
  await G2.DB.init(S2, { backend: mem }); await G2.DB.flush();
  const snap2 = await cnt();
  ok('إعادة فتح الموقع لا تكرر شيئًا إلا ما فات كتابته', snap2.scans === snap.scans + 1 && snap2.decisions === snap.decisions && snap2.signals === snap.signals && snap2.outcomes === snap.outcomes && snap2.alerts === snap.alerts && snap2.trades === snap.trades, [snap, snap2]);
  ok('ما فات كتابته قبل الإغلاق كُتب', (await all(mem, 'scans')).some(r => r.id === 'ETH@' + (now + 777)));
  const meta2 = Object.fromEntries((await all(mem, 'meta')).map(r => [r.k, r.v]));
  ok('القاعدة الموجودة لا تُعاد تهيئتها (created ثابت)', meta2.created === meta.created);
  S2.mine.BTC = 'approved'; G2.DB.sync(S2); await G2.DB.flush();
  const nb = (await all(mem, 'decisions')).filter(d => d.s === 'BTC').sort((a, b) => a.at - b.at).at(-1);
  ok('القرار بعد إعادة التشغيل يعرف السابق من القاعدة', nb.from === 'external' && nb.to === 'approved' && nb.how === 'user', nb);

  console.log('--- التصدير والاستيراد');
  const H = await DB.dump();
  ok('التصدير لا يضم الصفقات (مرآة) ولا meta', !('trades' in H) && !('meta' in H) && G.BK.HNAMES.every(n => n in H));
  const txt = G.BK.doc(S2, H), res = G.BK.parse(txt);
  ok('وثيقة بسجل دائم هي v3 وتُقرأ', J(JSON.parse(txt)).v === 3 && !res.err && res.history, res.err);
  ok('الفحص لا يُسقط شيئًا من سجلات صحيحة', G.BK.HNAMES.every(n => res.history[n].length === H[n].length), G.BK.HNAMES.map(n => [n, res.history[n].length, H[n].length]));
  for (const n of G.BK.HNAMES) eq('الفحص يحفظ محتوى ' + n, res.history[n], H[n]);
  ok('وثيقة بلا سجل هي v2 وتُقرأ بلا سجل', JSON.parse(G.BK.doc(S)).v === 2 && G.BK.parse(G.BK.doc(S)).history === null);
  ok('نسخة أحدث من 3 تُرفض', !!G.BK.parse(JSON.stringify({ app: 'spot-proto', v: 4, state: {} })).err);
  const { G: G3 } = load(), mem3 = G3.DB.mem(), S3 = bare(G3);
  await G3.DB.init(S3, { backend: mem3 }); await G3.DB.flush();
  await G3.DB.restore(G3.BK.parse(txt).history);
  G3.DB.sync(S3);
  ok('أثناء الاستيراد تتوقف الكتابة من الحالة القديمة', G3.DB.pending() === 0);
  const H3 = await G3.DB.dump();
  for (const n of G3.BK.HNAMES) eq('بعد الاستيراد ' + n + ' مطابق', H3[n], H[n]);
  Object.assign(S3, J(S2)); G3.DB.hint('import'); G3.DB.resume(S3); await G3.DB.flush();
  const cn = {}; for (const n of G.BK.HNAMES) cn[n] = [await mem3.count(n), H[n].length];
  ok('بعد الاستئناف لا تتضاعف السجلات (مفاتيحها معروفة)', G.BK.HNAMES.every(n => cn[n][0] === cn[n][1]), cn);
  const nDec = await mem3.count('decisions');
  S3.mine.BTC = 'external'; G3.DB.hint('import'); G3.DB.sync(S3); await G3.DB.flush();
  const dv = (await all(mem3, 'decisions')).sort((x, y) => x.at - y.at).at(-1);
  ok('تباين الحالة عن آخر قرار مسجل يُسجَّل قرارًا واحدًا موسومًا import', (await mem3.count('decisions')) === nDec + 1 && dv.s === 'BTC' && dv.from === 'approved' && dv.to === 'external' && dv.how === 'import', dv);
  S3.mine.BTC = 'approved'; G3.DB.sync(S3); await G3.DB.flush();
  const dv2 = (await all(mem3, 'decisions')).sort((x, y) => x.at - y.at).at(-1);
  ok('والوسم لا يبقى معلقًا: القرار التالي user', dv2.how === 'user' && dv2.to === 'approved', dv2);
  const bad = await G3.DB.restore({ scans: [{ id: undefined, s: 'X', at: 1 }] }).then(() => 'ok', () => 'err');
  ok('استيراد فاسد يفشل كاملًا ويبقى السجل كما كان', bad === 'err' && (await mem3.count('scans')) === H.scans.length, bad);
}

async function tHarden() {
  console.log('--- تحصين الاستيراد');
  const { G } = load(), { BK } = G, now = Date.now();
  const doc = h => JSON.stringify({ app: 'spot-proto', v: 3, at: now, state: {}, history: h });
  const long = 'س'.repeat(5000);
  const h = BK.parse(doc({
    decisions: [{ s: 'BTC', at: now, from: null, to: 'approved', how: 'hack' }, { s: '../x', at: now, to: 'approved' }, { s: 'ETH', at: 'x', to: 'approved' }, { s: 'ETH', at: now, to: 'constructor' }, { s: 'ETH', at: now, from: '__proto__', to: 'approved' }, null, 5],
    scans: [{ s: 'BTC', at: now, to: 'candidate', why: long, reason: long, f: { mv: 'x', vr: 1, ac: null, liq: Infinity, evil: 1 }, ps: 'ps-ok1', extra: 'zzz' }, { s: 'BTC', at: now + 1, to: 'bogus' }, { s: 'btc', at: now, to: 'candidate' }],
    analyses: [{ s: 'BTC', at: now, to: 'watch', gate: 'x', why: long, tot: 70, ps: '<script>', v: 0 }],
    signals: [{ id: 'BTC-100000000', s: 'BTC', at: now, ref: now, px: 100, sl: 98, tp: [103, 'x', 106], rr: [1, 2], dur: [4], total: 70, sc: [1, 2], scen: 'constructor', why: long, st: 'ended', end: { k: 'tp' }, hi: 99 }, { id: 'bad id', s: 'BTC', at: now, ref: now, px: 100, sl: 98, tp: [103] }, { id: 'BTC-100000001', s: 'BTC', at: now, ref: now, px: -1, sl: 98, tp: [103] }],
    outcomes: [{ sig: 'BTC-100000000', s: 'BTC', at: now, k: 'tp', hi: 99, tpAt: { 1: 5, 9: 5, x: 1 }, ps: 'nope' }, { sig: 'BTC-100000000', s: 'BTC', at: now, k: 'hack' }],
    cycles: [{ d: '2026-12-12', at: now, members: [{ s: 'BTC', t: 'f', r: 'cand', st: 'candidate', it: 1 }, { s: 'BTC', t: 'q', r: 'cand', st: 'candidate' }], drop: [{ s: 'BTC', r: 'idle' }, { s: 'BTC', r: 'x' }] }, { d: 'bad', at: 1 }, { d: '2026-12-11', n: 5, f: -3, c: 1.6 }],
    alerts: [{ id: 'a'.repeat(30), k: 'new', at: now }, { id: 'ok1', k: 'zzz', at: now }, { id: 'ok2', k: 'new', s: 'BTC', at: now, text: long, go: '../../x' }],
    paramsets: [{ id: 'ps-abc', at: now, P: { tMove: 2, '__proto__': 5, bad: 'x', 'a b': 1 }, scan: 1, deep: 0, prov: long }, { id: 'xx', at: now }],
    evil: [{ s: 'BTC' }], __proto__: { polluted: 1 },
  })).history;
  ok('القرارات: الصحيحة فقط بوسم معروف ومفتاح معاد بناؤه', h.decisions.length === 1 && h.decisions[0].id === 'BTC@' + now && h.decisions[0].how === 'user', h.decisions);
  ok('الفحوص: رمز وحالة صحيحان فقط، نص مقصوص، حقول ميزات منقّاة، بلا حقول زائدة', h.scans.length === 1 && h.scans[0].why.length === 140 && h.scans[0].reason.length === 12 && h.scans[0].f.mv === null && h.scans[0].f.liq === null && !('evil' in h.scans[0].f) && !('extra' in h.scans[0]) && h.scans[0].ps === 'ps-ok1', h.scans);
  ok('التحليل: بوابة غير رقمية تصير 0، ونسخة غير صالحة null', h.analyses.length === 1 && h.analyses[0].gate === 0 && h.analyses[0].ps === null && h.analyses[0].why.length === 160, h.analyses);
  ok('الإشارات: إصدار فقط، أهداف رقمية، سيناريو غير معروف none، بلا حقول نتيجة', h.signals.length === 1 && h.signals[0].tp.join() === '103,106' && h.signals[0].scen === 'none' && !('st' in h.signals[0]) && !('end' in h.signals[0]) && h.signals[0].why.length === 160, h.signals);
  ok('النتائج: نوع صحيح فقط وhi مقيّد ومفاتيح tpAt', h.outcomes.length === 1 && h.outcomes[0].hi === 3 && Object.keys(h.outcomes[0].tpAt).join() === '1' && h.outcomes[0].ps === null, h.outcomes);
  ok('الدورات: أعضاء وأسباب صحيحة فقط، وأيام تلخيصية بأعداد غير سالبة', h.cycles.length === 2 && h.cycles.find(c => c.d === '2026-12-12').members.length === 1 && h.cycles.find(c => c.d === '2026-12-12').drop.length === 1 && h.cycles.find(c => c.d === '2026-12-11').f === 0, h.cycles);
  ok('التنبيهات: معرّف طويل ونوع مجهول يسقطان، ومسار go غير صالح يفرغ', h.alerts.length === 1 && h.alerts[0].go === '' && h.alerts[0].text.length === 300, h.alerts);
  ok('نسخ المعلمات: مفاتيح آمنة فقط ورمز صالح', h.paramsets.length === 1 && Object.keys(h.paramsets[0].P).join() === 'tMove' && h.paramsets[0].prov.length === 30, h.paramsets);
  ok('مفتاح غير معروف لا يدخل ولا تلوّث الكائنات', !('evil' in h) && ({}).polluted === undefined);
  ok('history مصفوفة أو نص تُهمل', BK.parse(doc([1, 2])).history === null && BK.parse(doc('x')).history === null);
  const big = BK.parse(doc({ scans: Array.from({ length: 5 }, (_, i) => ({ s: 'BTC', at: now + i, to: 'candidate' })) })).history;
  ok('ملخص الاستيراد يعدّ ما بقي', BK.parse(doc({ scans: big.scans })).sum.hist.scans === 5);
}

async function tFail() {
  console.log('--- الفشل والتعافي');
  {
    const { G } = load(), { DB } = G, mem = DB.mem(), S = { ...bare(G), mine: { BTC: 'approved' } };
    await DB.init(S, { backend: mem }); await DB.flush();
    const real = mem.batch.bind(mem); let n = 0;
    mem.batch = async ops => { n++; throw new Error('quota'); };
    S.log.push({ s: 'BTC', at: Date.now(), data: null, reason: 'first', from: null, to: 'candidate', why: 'a', f: null }); DB.sync(S);
    await DB.flush();
    const st = J(DB.state());
    ok('فشل الكتابة: تبقى في الطابور ويظهر الخطأ', DB.pending() >= 1 && st.err === 'quota' && DB.problem() === 'تعذر حفظ السجل الدائم', [DB.pending(), st]);
    mem.batch = real;
    await DB.flush();
    ok('بعد زوال العطل تُكتب وتُمسح الرسالة', DB.pending() === 0 && !J(DB.state()).err && (await mem.count('scans')) === 1 && DB.problem() === '');
  }
  {
    const { G } = load(), { DB } = G, mem = DB.mem(), S = bare(G);
    await DB.init(S, { backend: mem }); await DB.flush();
    const real = mem.batch.bind(mem);
    mem.batch = async ops => { if (ops.some(o => o.rec && o.rec.poison)) throw new Error('poison'); return real(ops); };
    S.trades = [{ id: 'g1', s: 'BTC', at: 1, px: 1, usd: 1, st: 'open' }, { id: 'bad', s: 'BTC', at: 2, px: 1, usd: 1, st: 'open', poison: true }, { id: 'g2', s: 'BTC', at: 3, px: 1, usd: 1, st: 'open' }];
    DB.sync(S); await DB.flush();
    ok('سجل فاسد واحد لا يوقف الباقي: يُعزل ويُسقط', (await all(mem, 'trades')).map(t => t.id).join() === 'g1,g2' && J(DB.state()).dropped === 1 && DB.pending() === 0 && !J(DB.state()).err, [await all(mem, 'trades'), J(DB.state())]);
  }
  {
    const { G } = load(), { DB } = G, mem = DB.mem(), S = bare(G);
    await DB.init(S, { backend: mem }); await DB.flush();
    mem.batch = async () => { throw new Error('closed'); };
    for (let i = 0; i < 52000; i++) S.log.push({ s: 'BTC', at: 2e12 + i, data: null, reason: 'r', from: null, to: 'candidate', why: '', f: null });
    DB.sync(S);
    ok('الطابور لا ينمو بلا حد عند العطل الطويل', DB.pending() <= 50000, DB.pending());
  }
  {
    const { G } = load(), { DB } = G, S = { ...bare(G), mine: { BTC: 'approved' } };
    await DB.init(S);   // بلا indexedDB في هذا السياق
    const st = J(DB.state());
    ok('بلا IndexedDB: خلفية ذاكرة مع تنبيه ظاهر', st.mode === 'memory' && /IndexedDB/.test(st.why) && DB.problem() === 'السجل الدائم غير متاح في هذا المتصفح', st);
    S.log.push({ s: 'BTC', at: Date.now(), data: null, reason: 'first', from: null, to: 'candidate', why: 'a', f: null }); DB.sync(S); await DB.flush();
    ok('ويعمل بالذاكرة في الجلسة', (await DB.coin('BTC')).scans.length === 1 && (await DB.coin('BTC')).decisions.length === 1);
  }
}

async function tDeep() {
  console.log('--- الوسم والشموع الناقصة');
  const { G } = load(), { DEEP, PDEF, BN } = G;
  {
    const S = { P: { ...PDEF }, mine: { XXX: 'approved' }, sigs: [], dlast: {}, dlog: [], exec: {} }, L = { q: {}, f: {}, tick: {}, da: {}, ps: 'ps-test1' };
    DEEP.run(S, L, ['XXX'], Date.now());
    ok('انتقال التحليل يحمل ps وv وtot', S.dlog.length === 1 && S.dlog[0].ps === 'ps-test1' && S.dlog[0].v === DEEP.VERSION && S.dlog[0].tot === null, S.dlog);
    const S2 = { P: { ...PDEF }, mine: { XXX: 'approved' }, sigs: [], dlast: {}, dlog: [], exec: {} };
    DEEP.run(S2, { q: {}, f: {}, tick: {}, da: {} }, ['XXX'], Date.now());
    ok('بلا ps (بلا سجل دائم) لا يتعطل التحليل', S2.dlog.length === 1 && S2.dlog[0].ps === undefined);
  }
  const now = Date.UTC(2026, 11, 12, 12, 0, 0), top = Math.floor(now / M15) * M15;
  const flat = (t, c = 100) => ({ t, ct: t + M15 - 1, o: c, h: c + 0.2, l: c - 0.2, c, v: 1, qv: 1, n: 1 });
  const win = Array.from({ length: 200 }, (_, i) => flat(top - (200 - i) * M15));
  const t0 = top - 400 * M15;
  const mk = (t = t0, o = {}) => ({ id: 'XXX-1', s: 'XXX', at: t + M15 + 1000, ref: t + M15 - 1, px: 100, sl: 98, inv: 98.5, tp: [103, 106], rr: [1.5, 3], dur: [4], st: 'active', hi: 0, mfe: 0, mae: 0, tpAt: {}, r1: null, ...o });
  const setup = (sg, price = {}) => {
    const S = { P: { ...PDEF }, mine: { XXX: 'approved' }, sigs: [sg], dlast: {}, dlog: [], exec: {} };
    const L = { q: { XXX: { '15m': { state: 'Valid', closed: win } } }, f: { XXX: { liq: 1e9 } }, tick: { XXX: { p: 100 } }, da: {}, ps: 'ps-bf1' };
    let calls = [];
    BN.history = async (base, tf, from, to) => {
      calls.push({ base, tf, from, to });
      if (price.fail) throw price.fail;
      const out = [];
      for (let t = Math.ceil(from / M15) * M15; t <= to; t += M15) { if (price.skip === t) continue; out.push(price.at?.(t) || flat(t)); }
      return out;
    };
    return { S, L, calls };
  };
  const spike = t => ({ t, ct: t + M15 - 1, o: 100, h: 107, l: 99.9, c: 106.5, v: 1, qv: 1, n: 1 });
  {
    const { S, L, calls } = setup(mk(), { at: t => t === t0 + 60 * M15 ? spike(t) : null });
    await DEEP.backfill(S, L, now);
    ok('فجوة: جُلبت الشموع الناقصة متصلة (199 + 200)', calls.length === 1 && calls[0].base === 'XXX' && calls[0].tf === '15m' && L.bf.XXX?.length === 399, [calls, L.bf.XXX?.length]);
    ok('الشموع المجلوبة متصلة بلا تكرار', L.bf.XXX.every((c, i, a) => !i || c.t - a[i - 1].t === M15));
    DEEP.run(S, L, ['XXX'], now);
    ok('الإشارة تُحسم بما حدث فعلًا في الفجوة (الأهداف) لا «ضائعة»', S.sigs[0].st === 'ended' && S.sigs[0].end.k === 'tp' && S.sigs[0].hi === 2, J(S.sigs[0]));
    ok('نهاية الإشارة تحمل نسخة المعلمات التي حسمتها', S.sigs[0].end.ps === 'ps-bf1', S.sigs[0].end);
  }
  {
    const { S, L } = setup(mk(), { at: t => t === t0 + 60 * M15 ? spike(t) : null });
    DEEP.run(S, L, ['XXX'], now);
    ok('بدون الجلب (السلوك القديم): تنتهي ضائعة', S.sigs[0].end.k === 'lost' && S.sigs[0].gap === true, J(S.sigs[0]));
  }
  {
    const { S, L } = setup(mk(), { fail: new Error('net') });
    await DEEP.backfill(S, L, now);
    ok('انقطاع الشبكة: تنتظر ولا تُحسم', L.bfWait.XXX === true && !L.bf.XXX);
    DEEP.run(S, L, ['XXX'], now);
    ok('وتبقى نشطة بلا تخمين', S.sigs[0].st === 'active' && !S.sigs[0].gap, J(S.sigs[0]));
    const again = setup(S.sigs[0], { at: t => t === t0 + 60 * M15 ? spike(t) : null });
    await DEEP.backfill(again.S, again.L, now); DEEP.run(again.S, again.L, ['XXX'], now);
    ok('عند عودة الشبكة في التحديث التالي تُحسم صحيحة', again.S.sigs[0].end?.k === 'tp', J(again.S.sigs[0]));
  }
  {
    const e = new Error('bad'); e.bad = true;
    const { S, L } = setup(mk(), { fail: e });
    await DEEP.backfill(S, L, now); DEEP.run(S, L, ['XXX'], now);
    ok('رمز مرفوض (محذوف): لا انتظار، وتنتهي ضائعة كما كان', !L.bfWait.XXX && S.sigs[0].end.k === 'lost');
  }
  {
    const { S, L } = setup(mk(), { skip: t0 + 100 * M15 });
    await DEEP.backfill(S, L, now); DEEP.run(S, L, ['XXX'], now);
    ok('شموع تاريخية غير متصلة: لا نخمّن، ضائعة', !L.bf.XXX && S.sigs[0].end.k === 'lost');
  }
  {
    const { S, L, calls } = setup(mk(top - 201 * M15, {}));
    await DEEP.backfill(S, L, now);
    ok('لا فجوة: لا طلب شبكة', calls.length === 0 && !L.bf.XXX && !L.bfWait.XXX, calls);
  }
  {
    const old = top - 1200 * M15, { S, L, calls } = setup(mk(old));
    S.P.xTrackDays = 7;   // مدة حدّدها المستخدم (الافتراضي الآن بلا حد زمني)
    await DEEP.backfill(S, L, now);
    const lim = S.P.xTrackDays * 864e5;
    ok('الجلب لا يتجاوز نهاية مدة التتبع', calls.length === 1 && calls[0].to <= S.sigs[0].at + lim + 2 * M15, [calls[0].to, S.sigs[0].at + lim + 2 * M15]);
    DEEP.run(S, L, ['XXX'], now);
    ok('انقضت مدة التتبع أثناء الغياب: تنتهي exp وليس ضائعة', S.sigs[0].end.k === 'exp', J(S.sigs[0]));
  }
  {
    const old = top - 1200 * M15, { S, L, calls } = setup(mk(old));
    ok('الافتراضي: بلا حد زمني لتتبع الإشارة (0)', S.P.xTrackDays === 0, S.P.xTrackDays);
    await DEEP.backfill(S, L, now);
    ok('بلا حد زمني: الجلب يمتد إلى بداية الشموع المتاحة لا إلى نهاية مدة', calls.length === 1 && calls[0].to >= S.sigs[0].at + 7 * 864e5, calls[0]);
    DEEP.run(S, L, ['XXX'], now);
    ok('بلا حد زمني: لا تنتهي بالمدة (exp) مهما طال الغياب', S.sigs[0].end?.k !== 'exp', J(S.sigs[0]));
  }
  {
    const { S, L, calls } = setup(mk()); S.mine.XXX = 'excluded';
    await DEEP.backfill(S, L, now);
    ok('عملة لم تعد معتمدة: لا جلب', calls.length === 0);
  }
}

async function tUI() {
  console.log('--- الواجهة');
  const { G } = load(), { DB, HV, V, BK, AFTER } = G, mem = DB.mem(), now = Date.now(), S = legacy(G, now), pid = DB.ps(S.P);
  S.log.push({ s: 'BTC', at: now + 1, data: null, reason: 'scheduled', from: 'candidate', to: 'notready', why: '<img src=x onerror=alert(1)>', f: { mv: 1.5, vr: 2.1, ac: 3, liq: 1e7 }, ps: pid });
  S.mine.BTC = 'approved';
  await DB.init(S, { backend: mem }); await DB.flush();
  const info = await DB.info(), card = HV.card(info);
  ok('البطاقة تعرض الأعداد والاحتفاظ ونسخ المعلمات', card.includes('السجل الدائم') && card.includes('نسخ المعلمات') && card.includes('365') && !/undefined|NaN/.test(card), card.slice(0, 300));
  const body = HV.body('BTC', await DB.coin('BTC'));
  ok('صفحة العملة تُرسم بأقسامها', ['قراراتك', 'الإشارات ونتائجها', 'صفقاتك', 'انتقالات Fast Scan', 'انتقالات التحليل العميق'].every(t => body.includes(t)) && !/undefined|NaN/.test(body), body.slice(0, 300));
  ok('نص السجل يُهرَّب (لا وسوم خام)', !body.includes('<img') && body.includes('&#60;img'));
  const empty = HV.body('ZZZ', await DB.coin('ZZZ'));
  ok('عملة بلا سجل: رسائل فارغة بلا أخطاء', empty.includes('لا توجد قرارات مسجلة') && !/undefined|NaN/.test(empty));
  ok('V.hist: حاضنة، ورمز غير صالح يُرفض', V.hist(S, 'BTC').includes('data-hist="BTC"') && V.hist(S, '<X>').includes('رمز غير صالح') && !V.hist(S, '<X>').includes('<X>'));
  ok('إعدادات: بطاقة السجل داخل النسخ الاحتياطي', V.backup({ ...S, imp: null }).includes('data-dbcard'));
  const el = { dataset: { hist: 'BTC' }, isConnected: true, innerHTML: '' }, view = { querySelector: s => s === '[data-hist]' ? el : null };
  AFTER.forEach(f => f(view)); await sleep(40);
  ok('الحاضنة تُملأ بعد الرسم من القاعدة', el.innerHTML.includes('قراراتك'), el.innerHTML.slice(0, 100));
  const el2 = { dataset: { hist: 'BTC' }, isConnected: false, innerHTML: 'x' };
  AFTER.forEach(f => f({ querySelector: s => s === '[data-hist]' ? el2 : null })); await sleep(40);
  ok('حاضنة غادرتها الصفحة لا تُلمس', el2.innerHTML === 'x');
  const imp = BK.parse(BK.doc(S, await DB.dump()));
  const html = V.backup({ ...S, imp });
  ok('نافذة تأكيد الاستيراد تذكر السجل الدائم وأنه يُستبدل', html.includes('بما فيه السجل الدائم') && html.includes('انتقال Fast Scan'));
  const html2 = V.backup({ ...S, imp: BK.parse(BK.doc(S)) });
  ok('نسخة بلا سجل: تذكر أن سجلك الحالي يبقى', html2.includes('بلا سجل دائم') && !html2.includes('بما فيه السجل الدائم'));
}

(async () => {
  await tParams(); await tMain(); await tHarden(); await tFail(); await tDeep(); await tUI();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });
