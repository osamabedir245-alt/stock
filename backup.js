// النسخ الاحتياطي والاستيراد وبدء نسخة جديدة. كل بياناتك في هذا المتصفح فقط، فلا حساب ولا خادم.
// الاستيراد لا يقبل إلا مفاتيح معروفة بقيم تُفحص واحدة واحدة، وما لا يصح يُسقَط بدل أن يعطّل الموقع. وتأكيده خطوتان.
const BK = (() => {
  const APP = 'spot-proto', SYM = /^[A-Z0-9]{1,20}$/, DAY = /^\d{4}-\d{2}-\d{2}$/;
  const obj = v => v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  const arr = v => Array.isArray(v) ? v : [];
  const fn = v => Number.isFinite(v) ? v : null;
  const str = (v, n) => String(v ?? '').slice(0, n);
  const pick = (v, set, d) => set.includes(v) ? v : d;
  const has = (o, k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k);
  const SIGID = /^[A-Z0-9]{1,20}-\d{8,16}$/, TID = /^[A-Za-z0-9]{1,20}$/, PSID = /^ps-[0-9a-z]{1,13}$/;
  const nums = (a, n) => arr(a).slice(0, n).filter(Number.isFinite);
  const psid = v => typeof v === 'string' && PSID.test(v) ? v : null;   // رمز نسخة المعلمات المحفوظة مع السجل
  const TFK = ['15m', '1h', '4h'], QST = ['Valid', 'Delayed', 'Incomplete', 'Insufficient', 'Invalid', 'Unavailable'], MST = ['rising', 'falling', 'mixed'];
  // لقطة ميزات Fast Scan المحفوظة مع كل انتقال: الحركة والحجم والنشاط والسيولة والتذبذب وعلامة التطرف وسياق 1H. ما لم يُسجَّل في نسخ أقدم يبقى null لا صفرًا.
  // الحقول التي لم يسجّلها الإصدار القديم تبقى غائبة (لا تُملأ بـ null) فيعيد الاستيراد السجل كما كُتب بالضبط.
  const fsnap = f => {
    if (!f || typeof f !== 'object') return null;
    const o = { mv: fn(f.mv), vr: fn(f.vr), ac: fn(f.ac), liq: fn(f.liq) };
    if (f.rng !== undefined) o.rng = fn(f.rng);
    if (f.ex !== undefined) o.ex = f.ex ? 1 : 0;
    if (f.h1 !== undefined) o.h1 = f.h1 && typeof f.h1 === 'object' ? { mv: fn(f.h1.mv), vr: fn(f.h1.vr), x: f.h1.x ? 1 : 0 } : null;
    return o;
  };
  const qrec = e => e && SYM.test(e.s) && TFK.includes(e.tf) && Number.isFinite(e.at) && QST.includes(e.to) && (e.from == null || QST.includes(e.from))
    ? { s: e.s, tf: e.tf, at: e.at, from: e.from ?? null, to: e.to, mkt: fn(e.mkt), rcv: fn(e.rcv), codes: arr(e.codes).slice(0, 6).map(c => str(c, 16)), miss: Math.max(0, Math.round(fn(e.miss) ?? 0)),
      rt: Math.max(0, Math.round(fn(e.rt) ?? 0)), dec: pick(e.dec, ['blocked', 'resumed'], null), why: str(e.why, 120), prov: str(e.prov, 20) || 'binance', ps: psid(e.ps) } : null;
  const mrec = e => e && Number.isFinite(e.at) && MST.includes(e.to) && (e.from == null || MST.includes(e.from))
    ? { at: e.at, from: e.from ?? null, to: e.to, n: Math.max(0, Math.round(fn(e.n) ?? 0)), up4: fn(e.up4), dn4: fn(e.dn4), up1: fn(e.up1), dn1: fn(e.dn1), su: fn(e.su), cr: fn(e.cr) } : null;

  const ok = {
    mine: m => Object.fromEntries(Object.entries(obj(m)).slice(0, 3000).filter(([k, v]) => SYM.test(k) && has(LISTS, v))),
    P: p => Object.fromEntries(Object.keys(PDEF).map(k => { const v = Number(obj(p)[k]); return [k, Number.isFinite(v) && v >= 0 && v < 1e13 ? (k[0] === 'n' ? Math.max(1, Math.round(v)) : v) : PDEF[k]]; })),
    log: l => arr(l).slice(-1500).filter(e => e && SYM.test(e.s) && Number.isFinite(e.at) && has(SCAN, e.to) && (e.from == null || has(SCAN, e.from)))
      .map(e => ({ s: e.s, at: e.at, data: fn(e.data), reason: str(e.reason, 12), from: e.from ?? null, to: e.to, why: str(e.why, 140), f: fsnap(e.f), ps: psid(e.ps) ?? undefined })),
    last: m => Object.fromEntries(Object.entries(obj(m)).slice(0, 3000).filter(([k, v]) => SYM.test(k) && has(SCAN, v))),
    win: w => {
      if (!w || !DAY.test(w.day) || !Array.isArray(w.members)) return null;
      return { day: w.day, at: fn(w.at) ?? 0, fill: fn(w.fill) ?? 0,
        auto: arr(w.auto).slice(0, 12).filter(a => a && Number.isFinite(a.at)).map(a => ({ at: a.at, n: Math.max(0, Math.round(fn(a.n) ?? 0)), good: Math.max(0, Math.round(fn(a.good) ?? 0)), before: Math.max(0, Math.round(fn(a.before) ?? 0)) })),
        members: w.members.slice(0, 400).filter(m => m && SYM.test(m.s) && ['f', 'p', 'x'].includes(m.t) && has(CYC.WHY[m.t], m.r) && has(SCAN, m.st)).map(m => ({ s: m.s, t: m.t, r: m.r, st: m.st, it: fn(m.it) ?? 0 })),
        drop: arr(w.drop).slice(0, 400).filter(d => d && SYM.test(d.s) && has(CYC.DROP, d.r)).map(d => ({ s: d.s, r: d.r })) };
    },
    days: m => Object.fromEntries(Object.entries(obj(m)).slice(0, 3000).filter(([k, v]) => SYM.test(k) && DAY.test(v))),
    hist: h => arr(h).slice(-90).filter(x => x && DAY.test(x.d)).map(x => ({ d: x.d, n: fn(x.n) ?? 0, f: fn(x.f) ?? 0, p: fn(x.p) ?? 0, x: fn(x.x) ?? 0, c: fn(x.c) ?? 0 })),
    fav: m => Object.fromEntries(Object.keys(obj(m)).slice(0, 500).filter(k => SYM.test(k) && m[k]).map(k => [k, true])),
    exec: m => Object.fromEntries(Object.entries(obj(m)).slice(0, 1000).filter(([k]) => SIGID.test(k)).map(([k, l]) => [k, arr(l).slice(-30).filter(e => e && has(EXEC, e.st) && Number.isFinite(e.at)).map(e => ({ st: e.st, at: e.at }))]).filter(([, l]) => l.length)),
    trade: t => {
      if (!t || typeof t.id !== 'string' || !TID.test(t.id) || !SYM.test(t.s) || !(t.px > 0) || !(t.usd > 0) || !Number.isFinite(t.at)) return null;
      const o = { id: t.id.slice(0, 20), s: t.s, plat: str(t.plat, 40), at: t.at, px: t.px, usd: t.usd, fee: fn(t.fee) > 0 ? t.fee : 0, sl: t.sl > 0 && t.sl < t.px ? t.sl : null, tp: nums(t.tp, 3).filter(v => v > t.px),
        note: str(t.note, 200), sig: SIGID.test(t.sig) ? t.sig : null, st: t.st === 'closed' ? 'closed' : 'open', chk: fn(t.chk) ?? t.at,
        edits: arr(t.edits).slice(-50).filter(e => e && ['sl', 'tp', 'note'].includes(e.f) && Number.isFinite(e.at))
          .map(e => ({ at: e.at, f: e.f, from: e.f === 'tp' ? nums(e.from, 3) : e.f === 'note' ? str(e.from, 200) : fn(e.from), to: e.f === 'tp' ? nums(e.to, 3) : e.f === 'note' ? str(e.to, 200) : fn(e.to) })) };
      if (o.st === 'closed') { if (!(t.exitPx > 0) || !Number.isFinite(t.exitAt)) return null; Object.assign(o, { exitPx: t.exitPx, exitAt: t.exitAt, exitFee: fn(t.exitFee) > 0 ? t.exitFee : 0, why: pick(t.why, Object.keys(JR.WHY), 'other') }); }
      return o;
    },
    sig: g => {
      if (!g || typeof g.id !== 'string' || !SIGID.test(g.id) || !SYM.test(g.s) || !(g.px > 0) || !(g.sl > 0) || !Number.isFinite(g.at) || !Number.isFinite(g.ref)) return null;
      const tp = nums(g.tp, 3), o = { id: g.id.slice(0, 60), s: g.s, at: g.at, ref: g.ref, px: g.px, sl: g.sl, inv: fn(g.inv) ?? g.sl, tp, rr: nums(g.rr, 3), rrMix: fn(g.rrMix), dur: nums(g.dur, 2), total: fn(g.total) ?? 0,
        sc: nums(g.sc, 4), scen: pick(g.scen, Object.keys(DEEP.SCN), 'none'), why: str(g.why, 160), ver: fn(g.ver) ?? 0, rp: fn(g.rp), mk: pick(g.mk, ['rising', 'falling', 'mixed'], null), ...(g.tpw !== undefined ? { tpw: arr(g.tpw).slice(0, 3).map(t => str(t, 90)) } : {}),
        st: g.st === 'ended' ? 'ended' : 'active', hi: Math.min(tp.length, Math.max(0, fn(g.hi) ?? 0)), mfe: fn(g.mfe) ?? 0, mae: fn(g.mae) ?? 0, r1: fn(g.r1), tchk: fn(g.tchk) ?? undefined,
        tpAt: Object.fromEntries(Object.entries(obj(g.tpAt)).filter(([k, v]) => /^[123]$/.test(k) && Number.isFinite(v))), late: !!g.late, amb: !!g.amb, ps: psid(g.ps) ?? undefined, gap: g.gap ? true : undefined };
      if (o.st === 'active' && g.weak && Number.isFinite(g.weak.at)) o.weak = { at: g.weak.at, gate: [2, 3].includes(g.weak.gate) ? g.weak.gate : 3, why: str(g.weak.why, 200) };
      if (!o.tp.length || !o.dur.length || o.rr.length !== o.tp.length) return null;
      if (o.st === 'ended') { if (!g.end || !has(JR.END, g.end.k) || !Number.isFinite(g.end.at)) return null; o.end = { k: g.end.k, at: g.end.at, px: fn(g.end.px) ?? g.px, ps: psid(g.end.ps) ?? undefined, ...('mk' in g.end ? { mk: pick(g.end.mk, MST, null) } : {}), ...(g.end.k === 'repl' && SIGID.test(g.end.nx) ? { nx: g.end.nx } : {}), ...(Number.isFinite(g.end.seen) ? { seen: g.end.seen } : {}) }; }
      return o;
    },
    dlog: l => arr(l).slice(-800).filter(e => e && SYM.test(e.s) && Number.isFinite(e.at) && has(STATUS, e.to) && (e.from == null || has(STATUS, e.from))).map(e => ({ s: e.s, at: e.at, from: e.from ?? null, to: e.to, gate: fn(e.gate) ?? 0, why: str(e.why, 160), tot: fn(e.tot) ?? undefined, ps: psid(e.ps) ?? undefined, v: fn(e.v) ?? undefined, r: pick(e.r, ['close', 'event'], undefined), sm: pick(e.sm, ['up', 'down', 'mixed', 'na'], undefined) })),
    dlast: m => Object.fromEntries(Object.entries(obj(m)).slice(0, 3000).filter(([k, v]) => SYM.test(k) && has(STATUS, v))),
    al: a => { const d = AL.defaults(); return { on: Object.fromEntries(AL.TYPES.map(([k, , df]) => [k, typeof obj(obj(a).on)[k] === 'boolean' && df !== -1 ? a.on[k] : d.on[k]])), sys: false }; },
    alog: l => arr(l).slice(0, 300).filter(a => a && AL.TYPES.some(([k]) => k === a.k) && Number.isFinite(a.at)).map(a => ({ id: str(a.id, 24), k: a.k, s: SYM.test(a.s) ? a.s : '', at: a.at, text: str(a.text, 300), r: a.r ? 1 : 0, go: /^[a-z0-9-]{0,30}$/.test(a.go) ? a.go : '' })),
    adk: m => Object.fromEntries(Object.entries(obj(m)).slice(0, 2000).filter(([k, v]) => k.length <= 80 && Number.isFinite(v))),
    ms: m => m && ['rising', 'falling', 'mixed'].includes(m.st) ? { st: m.st, since: fn(m.since) ?? 0, n: 0, c: m.st } : undefined,
    qlog: l => arr(l).slice(-600).map(qrec).filter(Boolean),
    mlog: l => arr(l).slice(-200).map(mrec).filter(Boolean),
    // سبب استبعاد العملة بكلمات المستخدم (المواصفات d1 §اختيار العملات): اختياري ويُحفظ نصًا قصيرًا.
    xr: m => Object.fromEntries(Object.entries(obj(m)).slice(0, 3000).filter(([k, v]) => SYM.test(k) && typeof v === 'string' && v.trim()).map(([k, v]) => [k, str(v.trim(), 120)])),
  };

  // السجل الدائم (قاعدة IndexedDB): كل سجل يُفحص بحقوله ومفتاحه يُعاد بناؤه من محتواه، وما لا يصح يُسقَط. الحد الأقصى لكل مخزن يمنع ملفًا ضخمًا من تعطيل المتصفح.
  const HNAMES = ['paramsets', 'decisions', 'scans', 'analyses', 'signals', 'outcomes', 'cycles', 'alerts', 'quality', 'market'];
  const LIM = { paramsets: 5000, decisions: 100000, scans: 400000, analyses: 400000, signals: 50000, outcomes: 50000, cycles: 5000, alerts: 100000, quality: 400000, market: 20000 };
  const HC = {
    paramsets: r => {
      if (!r || !PSID.test(r.id) || !Number.isFinite(r.at)) return null;
      const P = Object.fromEntries(Object.entries(obj(r.P)).slice(0, 80).filter(([k, v]) => /^[A-Za-z0-9]{1,16}$/.test(k) && Number.isFinite(v)));
      return { id: r.id, at: r.at, P, scan: fn(r.scan) ?? 0, deep: fn(r.deep) ?? 0, prov: str(r.prov, 30) };
    },
    decisions: r => r && SYM.test(r.s) && Number.isFinite(r.at) && has(LISTS, r.to) && (r.from == null || has(LISTS, r.from))
      ? { id: r.s + '@' + r.at, s: r.s, at: r.at, from: r.from ?? null, to: r.to, how: pick(r.how, ['baseline', 'user', 'bulk', 'import'], 'user') } : null,
    scans: r => r && SYM.test(r.s) && Number.isFinite(r.at) && has(SCAN, r.to) && (r.from == null || has(SCAN, r.from))
      ? { id: r.s + '@' + r.at, s: r.s, at: r.at, data: fn(r.data), reason: str(r.reason, 12) || null, from: r.from ?? null, to: r.to, why: str(r.why, 140),
        f: fsnap(r.f), ps: psid(r.ps) } : null,
    analyses: r => r && SYM.test(r.s) && Number.isFinite(r.at) && has(STATUS, r.to) && (r.from == null || has(STATUS, r.from))
      ? { id: r.s + '@' + r.at, s: r.s, at: r.at, from: r.from ?? null, to: r.to, gate: fn(r.gate) ?? 0, why: str(r.why, 160), tot: fn(r.tot), ps: psid(r.ps), v: fn(r.v), r: pick(r.r, ['close', 'event'], null), sm: pick(r.sm, ['up', 'down', 'mixed', 'na'], null) } : null,
    signals: g => {
      if (!g || typeof g.id !== 'string' || !SIGID.test(g.id) || !SYM.test(g.s) || !(g.px > 0) || !(g.sl > 0) || !Number.isFinite(g.at) || !Number.isFinite(g.ref)) return null;
      const tp = nums(g.tp, 3);
      if (!tp.length) return null;
      return { id: g.id.slice(0, 60), s: g.s, at: g.at, ref: g.ref, px: g.px, sl: g.sl, inv: fn(g.inv) ?? g.sl, tp, rr: nums(g.rr, 3), rrMix: fn(g.rrMix), dur: nums(g.dur, 2), total: fn(g.total) ?? 0, sc: nums(g.sc, 4),
        scen: pick(g.scen, Object.keys(DEEP.SCN), 'none'), why: str(g.why, 160), ver: fn(g.ver) ?? 0, rp: fn(g.rp), mk: pick(g.mk, ['rising', 'falling', 'mixed'], null), ps: psid(g.ps), ...(g.tpw !== undefined ? { tpw: arr(g.tpw).slice(0, 3).map(t => str(t, 90)) } : {}) };
    },
    outcomes: o => o && typeof o.sig === 'string' && SIGID.test(o.sig) && SYM.test(o.s) && Number.isFinite(o.at) && has(JR.END, o.k)
      ? { sig: o.sig.slice(0, 60), s: o.s, at: o.at, k: o.k, px: fn(o.px), r1: fn(o.r1), mfe: fn(o.mfe) ?? 0, mae: fn(o.mae) ?? 0, hi: Math.min(3, Math.max(0, Math.round(fn(o.hi) ?? 0))),
        tpAt: Object.fromEntries(Object.entries(obj(o.tpAt)).filter(([k, v]) => /^[123]$/.test(k) && Number.isFinite(v))), amb: !!o.amb, gap: !!o.gap, late: !!o.late, tchk: fn(o.tchk), rec: fn(o.rec) ?? o.at, ps: psid(o.ps), ...(o.mk !== undefined ? { mk: pick(o.mk, MST, null) } : {}), ...(o.k === 'repl' && SIGID.test(o.nx) ? { nx: o.nx } : {}), ...(Number.isFinite(o.seen) ? { seen: o.seen } : {}) } : null,
    cycles: c => {
      if (!c || !DAY.test(c.d)) return null;
      const o = { d: c.d, at: fn(c.at) ?? 0, fill: fn(c.fill) ?? 0, members: null, drop: null, ps: psid(c.ps) };
      if (Array.isArray(c.members)) {
        o.members = c.members.slice(0, 400).filter(m => m && SYM.test(m.s) && ['f', 'p', 'x'].includes(m.t) && has(CYC.WHY[m.t], m.r) && has(SCAN, m.st)).map(m => ({ s: m.s, t: m.t, r: m.r, st: m.st, it: fn(m.it) ?? 0 }));
        o.drop = arr(c.drop).slice(0, 400).filter(d => d && SYM.test(d.s) && has(CYC.DROP, d.r)).map(d => ({ s: d.s, r: d.r }));
        if (c.auto !== undefined) o.auto = arr(c.auto).slice(0, 12).filter(a => a && Number.isFinite(a.at)).map(a => ({ at: a.at, n: Math.max(0, Math.round(fn(a.n) ?? 0)), good: Math.max(0, Math.round(fn(a.good) ?? 0)), before: Math.max(0, Math.round(fn(a.before) ?? 0)) }));
      } else for (const k of ['n', 'f', 'p', 'x', 'c']) o[k] = Math.max(0, Math.round(fn(c[k]) ?? 0));
      return o;
    },
    quality: r => { const o = qrec(r); return o && { id: o.s + '|' + o.tf + '@' + o.at, ...o }; },
    market: r => { const o = mrec(r); return o && { id: 'm@' + o.at, ...o }; },
    alerts: a => a && typeof a.id === 'string' && a.id && a.id.length <= 24 && AL.TYPES.some(([k]) => k === a.k) && Number.isFinite(a.at)
      ? { id: a.id, k: a.k, s: SYM.test(a.s) ? a.s : '', at: a.at, text: str(a.text, 300), go: /^[a-z0-9-]{0,30}$/.test(a.go) ? a.go : '' } : null,
  };
  const hist = h => {
    if (!h || typeof h !== 'object' || Array.isArray(h)) return null;
    const o = {};
    for (const n of HNAMES) o[n] = arr(h[n]).slice(0, LIM[n]).map(HC[n]).filter(Boolean);
    return o;
  };

  // الحالة المحفوظة فقط (بلا الحقول المؤقتة ولا نتائج المعايرة، فهذه تُعاد).
  const SKIP = ['msg', 'q', 'qshow', 'imp', 'rst', 'tform', 'tclose', 'tedit', 'del', 'cal'];
  const pack = S => { const o = {}; for (const k in S) if (!SKIP.includes(k)) o[k] = S[k]; return o; };
  // مع السجل الدائم تصبح النسخة v:3 (موقع أقدم يرفضها بدل أن يُسقط سجلها بصمت)، وبدونه تبقى v:2.
  const doc = (S, H) => JSON.stringify({ app: APP, v: H ? 3 : 2, at: Date.now(), state: pack(S), ...(H ? { history: H } : {}) });

  function parse(text) {
    let j;
    try { j = JSON.parse(text); } catch { return { err: 'الملف ليس نسخة احتياطية صالحة (JSON غير مقروء).' }; }
    if (!j || j.app !== APP || !obj(j.state) || !Number.isFinite(j.v)) return { err: 'هذا الملف ليس نسخة احتياطية من هذا الموقع.' };
    if (j.v > 3) return { err: 'النسخة أحدث من هذا الموقع؛ حدّث الموقع أولًا.' };
    const s = j.state, st = {};
    const set = (k, v) => { if (v !== undefined && v !== null) st[k] = v; };
    set('mine', ok.mine(s.mine)); set('P', ok.P(s.P)); set('log', ok.log(s.log)); set('last', ok.last(s.last));
    set('win', ok.win(s.win)); set('pw', ok.win(s.pw)); set('seen', ok.days(s.seen)); set('sp', ok.days(s.sp)); set('hist', ok.hist(s.hist));
    set('fav', ok.fav(s.fav)); set('exec', ok.exec(s.exec));
    set('trades', arr(s.trades).slice(0, 2000).map(ok.trade).filter(Boolean));
    set('sigs', arr(s.sigs).slice(-400).map(ok.sig).filter(Boolean));
    set('dlog', ok.dlog(s.dlog)); set('dlast', ok.dlast(s.dlast)); set('al', ok.al(s.al)); set('alog', ok.alog(s.alog)); set('adk', ok.adk(s.adk)); set('ms', ok.ms(s.ms));
    set('qlog', ok.qlog(s.qlog)); set('mlog', ok.mlog(s.mlog)); set('xr', ok.xr(s.xr));
    set('tab', pick(s.tab, Object.keys(LISTS), 'approved')); set('sort', pick(s.sort, Object.keys(SORT), 'rank')); set('flt', pick(s.flt, Object.keys(FLT), 'all')); set('ctf', pick(s.ctf, ['15m', '1h', '4h'], '15m'));
    st.v = 2; st.pv = fn(s.pv) ?? 1; st.halalApproved = true; st.cuApproved = true; st.welcome = false;
    const n = k => Object.keys(st.mine).filter(x => st.mine[x] === k).length;
    const h = j.v >= 3 ? hist(j.history) : null, hs = h && Object.fromEntries(HNAMES.map(k => [k, h[k].length]));
    return { state: st, history: h, at: j.at, sum: { approved: n('approved'), external: n('external'), excluded: n('excluded'), review: n('review'), trades: st.trades.length, sigs: st.sigs.length, fav: Object.keys(st.fav).length, alerts: st.alog.length, hist: hs } };
  }
  return { APP, doc, pack, parse, HNAMES };
})();

function download(name, text) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

Object.assign(ACT, {
  welcome(c) { c.S.welcome = false; },
  // التنزيل يضم السجل الدائم كله. إن تعذرت قراءته نُزّلت الحالة وحدها مع بيان ذلك.
  bkexp(c) {
    (async () => {
      let H = null;
      try { H = await DB.dump(); } catch {}
      download(`spot-backup-${new Date().toISOString().slice(0, 10)}.json`, BK.doc(c.S, H));
      c.S.msg = H ? 'نُزّلت النسخة الاحتياطية وفيها السجل الدائم. احفظها في مكان آمن؛ فيها قوائمك وصفقاتك وإعداداتك وسجلاتك.' : 'نُزّلت نسخة الحالة وحدها لأن السجل الدائم تعذرت قراءته الآن. احفظها في مكان آمن.';
      c.render();
    })();
    return 'skip';
  },
  // الحافظة للحالة وحدها (قد يبلغ السجل الدائم ملايين الأحرف)؛ لنقل السجل الدائم استخدم التنزيل.
  bkcopy(c) {
    (navigator.clipboard?.writeText(BK.doc(c.S)) ?? Promise.reject()).then(() => { c.S.msg = 'نُسخت الحالة إلى الحافظة بلا السجل الدائم. الصقها في ملف نصي واحفظه بامتداد .json. ولنقل السجل الدائم استخدم التنزيل.'; c.render(); }, () => { c.S.msg = 'تعذر النسخ إلى الحافظة؛ استخدم التنزيل.'; c.render(); });
    return 'skip';
  },
  // نسخة فيها سجل دائم تستبدل سجلك الحالي في معاملة واحدة (فإن فشلت بقي سجلك كما هو)، ثم تُستبدل الحالة.
  bkimp(c) {
    const imp = c.S.imp;
    if (!imp?.state) return;
    (async () => {
      if (imp.history) {
        try { await DB.restore(imp.history); }
        catch (e) { DB.resume(); c.S.msg = 'تعذر استيراد السجل الدائم فلم يتغير شيء: ' + (e?.message || e); delete c.S.imp; c.render(); return; }
      }
      c.replace(imp.state);
      c.save(); DB.resume(c.S);
      c.S.msg = 'استُوردت النسخة الاحتياطية. راجع قائمة المعتمدة قبل الاعتماد عليها، فاعتماد العملات قرارك أنت.';
      c.refresh(); c.render();
    })();
    return 'skip';
  },
  bkcancel(c) { delete c.S.imp; },
  bkrst(c) { c.S.rst = true; },
  bkrstno(c) { delete c.S.rst; },
  bkrstyes(c) { (async () => { try { await DB.wipe(); } catch {} try { await CC.clear(); } catch {} try { localStorage.removeItem(c.KEY); } catch {} location.reload(); })(); return 'skip'; },
});
CHG.impfile = (c, t) => {
  const f = t.files?.[0];
  if (!f) return 'skip';
  if (f.size > 80e6) { c.S.msg = 'الملف كبير جدًا ليكون نسخة احتياطية من هذا الموقع.'; c.render(); return 'skip'; }
  const r = new FileReader();
  r.onload = () => { const res = BK.parse(String(r.result)); if (res.err) { c.S.msg = res.err; delete c.S.imp; } else { c.S.imp = res; c.S.msg = ''; } c.render(); };
  r.onerror = () => { c.S.msg = 'تعذرت قراءة الملف.'; c.render(); };
  r.readAsText(f);
  return 'skip';
};

Object.assign(V, {
  backup(S) {
    const i = S.imp?.sum ? S.imp : null;
    const h = i?.sum.hist;
    const confirm = i ? `<div class="note" role="alert"><p><b>نسخة من ${when(i.at)}</b> فيها ${num(i.sum.approved)} عملة معتمدة و${num(i.sum.external)} من المصادر الخارجية و${num(i.sum.excluded)} مستبعدة، و${num(i.sum.trades)} صفقة و${num(i.sum.sigs)} إشارة و${num(i.sum.fav)} في المفضلة.
        ${h ? `وسجل دائم فيه ${num(h.scans)} انتقال Fast Scan و${num(h.analyses)} انتقال تحليل و${num(h.signals)} إشارة مسجلة و${num(h.decisions)} قرارًا.` : ''}</p>
      <p>الاستيراد <b>يستبدل</b> كل ما في هذا المتصفح الآن${h ? '، <b>بما فيه السجل الدائم</b>' : ''}. ${h ? '' : 'هذه النسخة بلا سجل دائم، فيبقى سجلك الدائم الحالي كما هو. '}وإن كانت النسخة من شخص آخر فقوائمه ليست قرارك: راجع المعتمدة قبل الاعتماد عليها.</p>
      <div class="row" style="margin:0"><button class="pri" data-act="bkimp">استيراد واستبدال</button><button data-act="bkcancel">إلغاء</button></div></div>` : '';
    return `<h2>النسخ الاحتياطي والبيانات</h2>${msg(S)}
      <div class="card"><p>كل بياناتك في هذا المتصفح فقط: قوائمك واعتماداتك والإعدادات والمفضلة وصفقاتك وإشاراتك وتنبيهاتك وسجلك الدائم. لا يوجد حساب، ولا خادم إلا إن شغّلت خادم السجل الاختياري أدناه، فمسح بيانات المتصفح يمسح هنا كل شيء. نزّل نسخة بين حين وآخر، أو انقلها إلى جهاز آخر؛ والتنزيل يضم السجل الدائم.</p>
        <div class="row"><button data-act="bkexp">تنزيل نسخة احتياطية</button><button data-act="bkcopy">نسخها إلى الحافظة</button></div>
        <label class="f"><span>استيراد نسخة احتياطية (ملف .json)</span><input type="file" id="imp-file" accept=".json,application/json" data-chg="impfile"></label>${confirm}
        <p class="muted" style="margin-top:14px">أصدقاؤك يبدأون بنسخة نظيفة: لا عملات معتمدة، وقوائم الفرز الشرعي المنشورة تظهر لهم في «مصدر خارجي» للبحث فقط، والاعتماد قرار كل شخص بنفسه.</p></div>
      <div class="card" style="margin-top:14px" data-dbcard>${HV.cached()}</div>
      <div class="card" style="margin-top:14px" data-srvcard>${typeof RM !== 'undefined' ? RM.cached() : ''}</div>
      <div class="card" style="margin-top:14px"><h3>مسح بياناتي من هذا المتصفح</h3>
        ${S.rst ? `<p role="alert">سيُمسح كل شيء هنا ولا يمكن التراجع: قوائمك وصفقاتك وإعداداتك وسجلاتك، <b>والسجل الدائم كله</b>. نزّل نسخة احتياطية أولًا إن كنت تريدها.</p>
          <div class="row" style="margin:0"><button class="pri" data-act="bkrstyes">نعم، امسح كل شيء</button><button data-act="bkrstno">إلغاء</button></div>`
        : '<p class="muted">يعيد الموقع كأنك فتحته أول مرة، ويمسح معه السجل الدائم في هذا المتصفح. لا يمسح قاعدة الخادم إن كنت قد ربطته. يطلب منك تأكيدًا قبل المسح.</p><button data-act="bkrst">مسح بياناتي…</button>'}</div>`;
  },
});
