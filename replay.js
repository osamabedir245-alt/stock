// الاختبار التاريخي والمعايرة: يعيد تشغيل Fast Scan والتحليل العميق على تاريخ حقيقي بالتسلسل، فلا يرى كل وقت إلا ما كان معروفًا حتى ذلك الوقت.
// للقراءة والتجربة فقط: لا يغير أي حد تلقائيًا، ولا تُعدّ نتائجه توصية. بيانات العملات المحذوفة من Binance غير موجودة فيه (انحياز البقاء).
const RP = (() => {
  const M15 = 9e5, H1 = 36e5, H4 = 144e5, DAY = 864e5;
  const mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
  const med = a => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
  const share = (a, f) => a.length ? a.filter(f).length / a.length : null;
  const rnd = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const nap = () => new Promise(r => setTimeout(r, 0));
  // ارتباط الرتب (سبيرمان): أمتن من بيرسون مع توزيعات العوائد ذات الذيول الثقيلة. null إن قلّت العينات عن 30 أو انعدم التباين.
  const ranks = a => {
    const ix = a.map((v, i) => [v, i]).sort((p, q) => p[0] - q[0]), r = new Array(a.length);
    for (let i = 0; i < ix.length;) { let j = i; while (j + 1 < ix.length && ix[j + 1][0] === ix[i][0]) j++; const m = (i + j) / 2 + 1; for (let k = i; k <= j; k++) r[ix[k][1]] = m; i = j + 1; }
    return r;
  };
  const spearman = (x, y) => {
    const n = x.length;
    if (n < 30 || y.length !== n) return null;
    const a = ranks(x), b = ranks(y), ma = mean(a), mb = mean(b);
    let sxy = 0, sxx = 0, syy = 0;
    for (let i = 0; i < n; i++) { const dx = a[i] - ma, dy = b[i] - mb; sxy += dx * dy; sxx += dx * dx; syy += dy * dy; }
    return sxx > 0 && syy > 0 ? sxy / Math.sqrt(sxx * syy) : null;
  };

  // آخر شمعة اكتملت قبل الوقت T (ct < T).
  function lastBefore(rows, T) {
    let lo = 0, hi = rows.length - 1, r = -1;
    while (lo <= hi) { const m = (lo + hi) >> 1; if (rows[m].ct < T) { r = m; lo = m + 1; } else hi = m - 1; }
    return r;
  }

  // يسلّم المعالج للمتصفح بين الحين والآخر ليبقى الموقع مستجيبًا، ويوقف التنفيذ عند طلب الإلغاء.
  function pacer(ctl) {
    let t = Date.now();
    return async (msg) => {
      if (ctl?.cancel) throw Object.assign(new Error('أُوقف الاختبار'), { stop: true });
      if (Date.now() - t > 40) { if (msg) ctl?.on?.(msg); await nap(); t = Date.now(); }
    };
  }

  // 1) إعادة تشغيل Fast Scan كل step على شموع 15m المكتملة قبل ذلك الوقت، مع ما حدث بعده كنتيجة للمقارنة.
  async function scanReplay(data, P, t0, t1, step, ctl) {
    const need = BN.need15(P), R = { s: [], T: [], liq: [], mv: [], vr: [], ac: [], rng: [], c1mv: [], c1vr: [], c1x: [], it: [], r1: [], r4: [], r24: [], rg4: [] };
    const syms = Object.keys(data), pace = pacer(ctl), kc = (P.nCtx || 4) + (P.nCtxB || 24) + 2;
    let k = 0;
    for (const s of syms) {
      const rows = data[s], a1 = DEEP.agg(rows, H1);   // سياق 1H يُبنى من شموع 1H المكتملة فقط، كما في الموقع الحي
      for (let T = t0; T < t1; T += step) {
        const i = lastBefore(rows, T);
        if (i < need - 1 || rows[i].ct !== T - 1 || rows[i].t - rows[i - need + 1].t !== (need - 1) * M15) continue;
        const f = BN.features(rows.slice(i - need + 1, i + 1), P), px = rows[i].c;
        const j1 = lastBefore(a1, T), x1 = j1 >= 0 && T - a1[j1].ct <= H1 + 1 ? BN.context1h(DEEP.tail(a1.slice(Math.max(0, j1 - kc), j1 + 1), H1, kc + 1), P) : null;
        const at = j => i + j < rows.length && rows[i + j].t - rows[i].t === j * M15 ? rows[i + j] : null;
        const e1 = at(4), e4 = at(16), e24 = at(96);
        let rg4 = null;
        if (e4) { let hi = -Infinity, lo = Infinity; for (let j = 1; j <= 16; j++) { hi = Math.max(hi, rows[i + j].h); lo = Math.min(lo, rows[i + j].l); } rg4 = 100 * (hi - lo) / px; }
        R.s.push(s); R.T.push(T); R.liq.push(f.liq); R.mv.push(f.mv); R.vr.push(f.vr); R.ac.push(f.ac); R.rng.push(f.rng); R.it.push(CYC.interest(f, P));
        R.c1mv.push(x1 ? x1.mv : null); R.c1vr.push(x1 ? x1.vr : null); R.c1x.push(x1 ? x1.x : null);
        R.r1.push(e1 ? 100 * (e1.c - px) / px : null); R.r4.push(e4 ? 100 * (e4.c - px) / px : null); R.r24.push(e24 ? 100 * (e24.c - px) / px : null); R.rg4.push(rg4);
      }
      await pace(`Fast Scan: ${++k} من ${syms.length}`);
    }
    return R;
  }

  const LIQ = [1e5, 3e5, 1e6, 3e6];
  const EDGES = [0, 0.3, 0.5, 0.7, 1, 2, Infinity];
  const SCALES = [0.5, 0.75, 1, 1.5, 2];

  // 2) جداول المعايرة من سجل الفحص التاريخي.
  function scanTables(R, P, t0, days) {
    const n = R.s.length, liquid = [];
    for (let i = 0; i < n; i++) if (R.liq[i] >= P.tLiq && R.rg4[i] != null) liquid.push(i);
    // أ) كم عملة تجتاز كل حد سيولة في المتوسط، يومًا بيوم
    const byT = new Map();
    for (let i = 0; i < n; i++) { let a = byT.get(R.T[i]); if (!a) byT.set(R.T[i], a = LIQ.map(() => 0)); LIQ.forEach((x, j) => { if (R.liq[i] >= x) a[j]++; }); }
    const per = Array.from({ length: days }, () => []);
    for (const [T, a] of byT) { const d = Math.floor((T - t0) / DAY); if (per[d]) per[d].push(a); }
    const liq = { levels: LIQ, days: per.map((l, d) => ({ d: t0 + d * DAY, avg: LIQ.map((_, j) => l.length ? mean(l.map(a => a[j])) : null) })), mean: LIQ.map((_, j) => mean([...byT.values()].map(a => a[j]))) };
    // ب) النشاط بعد 4 ساعات حسب قوة النشاط وقت الفحص
    const buckets = EDGES.slice(0, -1).map((lo, b) => {
      const idx = liquid.filter(i => R.it[i] >= lo && R.it[i] < EDGES[b + 1]), g = k => idx.map(i => R[k][i]).filter(v => v != null);
      const rg = g('rg4'), r4 = g('r4');
      return { lo, hi: EDGES[b + 1], n: idx.length, rg: mean(rg), rgMed: med(rg), big: share(rg, v => v >= 2), abs: mean(r4.map(Math.abs)), up: share(r4, v => v > 0) };
    });
    // ج) حساسية حدود Fast Scan: كم مرة تُصدر Candidate، وهل النشاط بعدها أعلى من غيرها، وكم من الحركات الكبيرة التقطت (Recall) وكم تحليلًا وفّرت (المواصفات d4 §14).
    // «حركة كبيرة» = مدى الأربع ساعات التالية ≥ BIG% (تعريف تجريبي). لو اختيرت نفس النسبة من العينات عشوائيًا لالتقطت هذه النسبة نفسها من الحركات الكبيرة، فالفائدة هي الفرق عن ذلك.
    const BIG = 2, bigN = liquid.filter(i => R.rg4[i] >= BIG).length;
    const hitOf = (i, k) => Math.abs(R.mv[i]) >= k * P.tMove || (R.vr[i] != null && R.vr[i] >= k * P.tVr) || (R.ac[i] != null && R.ac[i] >= k * P.tAc) || (P.tVol > 0 && R.rng?.[i] != null && R.rng[i] >= k * P.tVol);
    const sweep = SCALES.map(k => {
      const cand = [], rest = [];
      for (const i of liquid) (hitOf(i, k) ? cand : rest).push(i);
      const rg = l => l.map(i => R.rg4[i]), ab = l => l.filter(i => R.r4[i] != null).map(i => Math.abs(R.r4[i]));
      const a = mean(rg(cand)), b = mean(rg(rest)), sh = liquid.length ? cand.length / liquid.length : null;
      const caught = cand.filter(i => R.rg4[i] >= BIG).length, recall = bigN ? caught / bigN : null;
      return { k, n: cand.length, share: sh, saved: sh == null ? null : 1 - sh, caught, bigN, recall, recallLift: recall != null && sh ? recall / sh : null,
        rg: a, rgRest: b, lift: a != null && b ? a / b : null, big: share(rg(cand), v => v >= BIG), bigRest: share(rg(rest), v => v >= BIG), abs: mean(ab(cand)), absRest: mean(ab(rest)) };
    });
    // د) استقلالية 15m و1H (المواصفات d6 §5.3): هل يضيف سياق 1H معلومة غير موجودة في ميزات 15m؟ ارتباط الرتب بين الميزتين،
    // ثم أربع مجموعات حسب (Candidate على 15m؟ × سياق 1H نشط؟) ومدى الأربع ساعات التالية في كل منها.
    const ctx = liquid.filter(i => R.c1x?.[i] != null);
    const pair = (a, b, f = v => v) => { const x = [], y = []; for (const i of ctx) if (R[a][i] != null && R[b][i] != null) { x.push(f(R[a][i])); y.push(f(R[b][i])); } return { r: spearman(x, y), n: x.length }; };
    const cell = (c, x) => { const l = ctx.filter(i => hitOf(i, 1) === c && !!R.c1x[i] === x), g = l.map(i => R.rg4[i]); return { c, x, n: l.length, rg: mean(g), big: share(g, v => v >= BIG) }; };
    const indep = { n: ctx.length, mv: pair('mv', 'c1mv'), amv: pair('mv', 'c1mv', Math.abs), vr: pair('vr', 'c1vr'), cells: [cell(true, true), cell(true, false), cell(false, true), cell(false, false)] };
    const coins = new Set(liquid.map(i => R.s[i])).size;
    return { liq, buckets, sweep, indep, big: BIG, n: liquid.length, coins, steps: byT.size };
  }

  // 3) إعادة تشغيل التحليل العميق: على كل عملة وكل خطوة نمرر الشموع المكتملة فقط، وتتبع الإشارات بالشموع اللاحقة.
  async function deepReplay(data, P, t0, t1, step, ctl) {
    const sigs = [], pool = [], pace = pacer(ctl), syms = Object.keys(data);
    let k = 0, runs = 0, enter = 0, watch = 0;
    for (const s of syms) {
      const rows = data[s], a1 = DEEP.agg(rows, H1), a4 = DEEP.agg(rows, H4);
      let act = null, cool = 0, prev = -1;
      for (let T = t0; T < t1; T += step) {
        const i = lastBefore(rows, T);
        if (i < 0 || rows[i].ct !== T - 1) continue;
        if (act) {
          act = DEEP.track(act, rows.slice(prev + 1, i + 1), P, T);
          if (act.st === 'ended') { cool = act.end.at + 2 * 3600e3; sigs.push(act); act = null; }
        }
        prev = i;
        if ((!act && T < cool) || i < 199) continue;
        const c15 = DEEP.tail(rows.slice(i - 199, i + 1), M15, 200);
        if (c15.length < DEEP.MIN.c15 || c15.at(-1).t - c15[0].t !== (c15.length - 1) * M15) continue;
        const liq = rows.slice(i - 95, i + 1).reduce((x, r) => x + r.qv, 0);
        if (!act && liq < P.tLiq) continue;
        const j1 = lastBefore(a1, T), j4 = lastBefore(a4, T);
        if (j1 < 0 || j4 < 0) continue;
        const c1h = DEEP.tail(a1.slice(Math.max(0, j1 - 119), j1 + 1), H1, 120), c4h = DEEP.tail(a4.slice(Math.max(0, j4 - 119), j4 + 1), H4, 120);
        if (c1h.length < DEEP.MIN.c1 || c4h.length < DEEP.MIN.c4) continue;
        const px = rows[i].c, A1 = DEEP.atr(c1h).at(-1);
        const res = DEEP.analyze({ c15, c1h, c4h, P, price: px, ok: true });
        // إشارة نشطة: القاعدة نفسها المستخدمة في الموقع الحي (المواصفات d2 §26): تغير هيكلي على 4H أو 1H ينهيها، ولا يُحسب تحليل جديد ما دامت قائمة.
        if (act) {
          act = DEEP.applyLife(act, res, T).sig;
          if (act.st === 'ended') { cool = T + 2 * 3600e3; sigs.push(act); act = null; }
          continue;
        }
        if (Number.isFinite(A1) && A1 > 0) pool.push({ s, i, T, px, a1: A1 });
        runs++;
        if (res.status === 'watch') watch++;
        if (res.status === 'enter' && res.plan) { enter++; act = DEEP.signal(s, res, rows[i].ct, T, 'rp'); act.sim = true; }
      }
      if (act) sigs.push(act);   // ما زالت مفتوحة في نهاية الفترة: لا تُحسب نجاحًا ولا فشلًا
      await pace(`التحليل العميق: ${++k} من ${syms.length}`);
    }
    return { sigs, pool, runs, enter, watch };
  }

  // خط أساس عشوائي: دخول في أوقات وعملات مؤهلة عشوائية بوقف 1.5×ATR(1h) وهدف 2.25×ATR(1h)، وبنفس قواعد التتبع.
  function baseline(data, pool, P, n, seed) {
    const r = rnd(seed), out = [], used = new Set();
    for (let g = 0; g < n * 4 && out.length < n && pool.length; g++) {
      const e = pool[Math.floor(r() * pool.length)];
      if (used.has(e)) continue;
      used.add(e);
      const rows = data[e.s], risk = 1.5 * e.a1;
      if (!(risk > 0) || risk / e.px > 0.2) continue;
      const sg = { id: 'b', px: e.px, sl: e.px - risk, inv: -Infinity, tp: [e.px + 1.5 * risk], rr: [1.5], dur: [1e6], hi: 0, mfe: 0, mae: 0, tpAt: {}, r1: null, rp: 100 * risk / e.px, ref: rows[e.i].ct, at: e.T, st: 'active' };
      out.push(DEEP.track(sg, rows.slice(e.i + 1, P.xTrackDays > 0 ? e.i + 1 + P.xTrackDays * 96 : undefined), P, e.T));   // 0 = بلا حد زمني: حتى نهاية البيانات، وما لم يُحسم يبقى مفتوحًا فلا يُحسب (كالإشارات)
    }
    return out;
  }

  const DONE = new Set(['tp', 'sl', 'inv', 'exp', 'struct']);
  // مقاييس المواصفات: عدد، ربح/خسارة، متوسطات، الصافي، أطول خسائر متتالية، أقصى تراجع، مدة، ونسب وصول الأهداف. بوحدة R = مخاطرة الصفقة.
  function metrics(L, fee = 0.1) {
    const open = L.filter(x => x.st === 'active').length, done = L.filter(x => x.st === 'ended' && DONE.has(x.end.k) && x.r1 != null).sort((a, b) => a.end.at - b.end.at);
    const n = done.length;
    if (!n) return { n: 0, open, all: L.length };
    const R = done.map(x => x.r1), F = done.map(x => 2 * fee / (x.rp || 1)), w = R.filter(v => v > 0), l = R.filter(v => v <= 0);
    let cur = 0, peak = 0, dd = 0, run = 0, streak = 0;
    for (const v of R) { cur += v; peak = Math.max(peak, cur); dd = Math.max(dd, peak - cur); run = v <= 0 ? run + 1 : 0; streak = Math.max(streak, run); }
    const three = done.filter(x => x.tp.length >= 3);
    return { n, open, all: L.length, win: w.length / n, avgW: mean(w), avgL: mean(l), net: R.reduce((x, y) => x + y, 0), exp: mean(R), expFee: mean(R.map((v, i) => v - F[i])),
      streak, dd, dur: mean(done.map(x => (x.end.at - x.at) / 36e5)), tp1: share(done, x => x.hi >= 1), tp2: share(done, x => x.hi >= 2), tp3: three.length ? share(three, x => x.hi >= 3) : null,
      sl: share(done, x => x.end.k === 'sl'), inv: share(done, x => x.end.k === 'inv'), exp2: share(done, x => x.end.k === 'exp'), struct: share(done, x => x.end.k === 'struct'), amb: done.filter(x => x.amb).length };
  }

  const brief = x => ({ s: x.s, at: x.at, sc: x.scen, tot: x.total, r1: x.r1 == null ? null : Math.round(x.r1 * 100) / 100, k: x.end?.k ?? 'open', hi: x.hi, rr: x.rr?.[0], rp: x.rp });

  // التشغيل الكامل. load(s, from, to) تعيد شموع 15m؛ ctl: {cancel, on(msg)}.
  async function run(cfg, ctl) {
    const { coins, days, warm = 12, step = H1, P, fee = 0.1, load, now } = cfg;
    const t1 = Math.floor(now / M15) * M15, t0 = t1 - days * DAY, from = t0 - warm * DAY;
    const data = {}, fails = [], q = [...coins];
    let got = 0;
    await Promise.all(Array.from({ length: Math.min(4, q.length) }, async () => {
      while (q.length) {
        if (ctl?.cancel) throw Object.assign(new Error('أُوقف الاختبار'), { stop: true });
        const s = q.shift();
        try { const rows = (await load(s, from, t1)).filter(r => r.ct < now).sort((a, b) => a.t - b.t); if (rows.length > 500) data[s] = rows; else fails.push(s); }
        catch { fails.push(s); }
        ctl?.on?.(`جلب التاريخ: ${++got} من ${coins.length}`);
      }
    }));
    const ok = Object.keys(data);
    if (ok.length < 5) throw new Error('لم يصل تاريخ كافٍ من Binance. جرّب من النسخة المحلية على جهازك.');
    ctl?.on?.('Fast Scan…');
    const sc = await scanReplay(data, P, t0, t1, step, ctl);
    const tables = scanTables(sc, P, t0, days);
    ctl?.on?.('التحليل العميق…');
    const dp = await deepReplay(data, P, t0, t1, step, ctl);
    const cut = t0 + 0.6 * (t1 - t0), done = dp.sigs.filter(x => x.st === 'ended' && DONE.has(x.end.k) && x.r1 != null);
    const bl = baseline(data, dp.pool, P, Math.max(300, 5 * done.length), 12345);
    const dev = x => x.at < cut;
    const deep = { runs: dp.runs, enter: dp.enter, watch: dp.watch, coins: ok.length, cut,
      all: metrics(dp.sigs, fee), dev: metrics(dp.sigs.filter(dev), fee), test: metrics(dp.sigs.filter(x => !dev(x)), fee),
      base: metrics(bl, fee), baseDev: metrics(bl.filter(dev), fee), baseTest: metrics(bl.filter(x => !dev(x)), fee),
      byScore: [[60, 70], [70, 80], [80, 101]].map(([lo, hi]) => ({ lo, hi, m: metrics(dp.sigs.filter(x => x.total >= lo && x.total < hi), fee) })),
      byScen: Object.keys(DEEP.SCN).filter(k => k !== 'none').map(k => ({ k, m: metrics(dp.sigs.filter(x => x.scen === k), fee) })),
      list: dp.sigs.slice(-60).reverse().map(brief) };
    return { at: now, days, warm, step, fee, t0, t1, nCoins: ok.length, fails, P: { ...P }, tables, deep };
  }

  return { run, scanReplay, scanTables, deepReplay, baseline, metrics, lastBefore, rnd, med, mean, spearman, M15, H1, DAY, LIQ, EDGES, SCALES };
})();

// ===== واجهة المعايرة =====
RP.ui = { running: false, msg: '', ctl: null };

FORM.calib = (c, form, fd) => {
  const S = c.S;
  if (RP.ui.running) return 'skip';
  const days = [14, 30, 60].includes(+fd.get('days')) ? +fd.get('days') : 30, scope = ['liq300', 'gate', 'all'].includes(fd.get('scope')) ? fd.get('scope') : 'liq300';
  const stepMin = [15, 30, 60].includes(+fd.get('step')) ? +fd.get('step') : 60, fee = Math.min(2, Math.max(0, Number(fd.get('fee')) || 0));
  if (LIVE.status !== 'ok') { S.msg = 'لا يوجد اتصال ببيانات Binance الآن؛ افتح النسخة المحلية من جهازك ثم أعد المحاولة.'; return; }
  const coins = mine(S, 'approved').filter(s => LIVE.f[s] && (scope === 'all' || LIVE.f[s].liq >= (scope === 'gate' ? S.P.tLiq : 3e5)));
  if (coins.length < 5) { S.msg = 'عدد العملات المؤهلة للاختبار قليل (أقل من 5). اعتمد عملات أكثر أو وسّع النطاق.'; return; }
  S.calcfg = { days, scope, step: stepMin, fee };
  const ctl = { cancel: false, on: m => { RP.ui.msg = m; const el = document.getElementById('rp-msg'); if (el) el.textContent = m; } };
  RP.ui = { running: true, msg: 'يبدأ جلب التاريخ…', ctl };
  RP.run({ coins, days, step: stepMin * 6e4, P: { ...S.P }, fee, now: BN.now(), load: (s, a, b) => BN.history(s, '15m', a, b) }, ctl)
    .then(res => { S.cal = res; RP.ui.running = false; S.msg = ''; c.save(); if (location.hash === '#calib') c.render(); },
      e => { RP.ui.running = false; S.msg = e.stop ? 'أُوقف الاختبار قبل اكتماله.' : 'تعذر الاختبار: ' + e.message; if (location.hash === '#calib') c.render(); });
  c.render();
  return 'skip';
};
ACT.rpstop = () => { if (RP.ui.ctl) RP.ui.ctl.cancel = true; return 'skip'; };

Object.assign(V, {
  calib(S) {
    const cfg = S.calcfg || { days: 30, scope: 'liq300', step: 60, fee: 0.1 }, C = S.cal, u = RP.ui;
    const opt = (v, cur, t) => `<option value="${v}"${+v === +cur || v === cur ? ' selected' : ''}>${t}</option>`;
    const form = `<form id="calib" class="card fg-wrap"><div class="fg">
        <label class="f"><span>مدة الاختبار</span><select name="days">${opt(14, cfg.days, '14 يومًا')}${opt(30, cfg.days, '30 يومًا')}${opt(60, cfg.days, '60 يومًا')}</select></label>
        <label class="f"><span>العملات المشمولة</span><select name="scope">${opt('liq300', cfg.scope, 'سيولتها $300K فأكثر (الأنسب)')}${opt('gate', cfg.scope, 'سيولتها فوق حد الإعدادات')}${opt('all', cfg.scope, 'كل المعتمدة')}</select></label>
        <label class="f"><span>الخطوة بين فحصين</span><select name="step">${opt(60, cfg.step, 'ساعة (أسرع)')}${opt(30, cfg.step, '30 دقيقة')}${opt(15, cfg.step, '15 دقيقة (مثل الموقع الحي)')}</select></label>
        <label class="f"><span>رسوم كل جهة %</span><input type="number" name="fee" value="${cfg.fee}" step="any" min="0" max="2"></label></div>
        <div class="row" style="margin:14px 0 0"><button class="pri"${u.running ? ' disabled' : ''}>ابدأ الاختبار</button></div></form>`;
    const run = u.running ? `<div class="card" role="status"><p><b>الاختبار يعمل…</b> <span id="rp-msg">${esc(u.msg)}</span></p><div class="ind"><i></i></div>
        <p class="muted">يجلب تاريخ كل عملة ثم يعيد التشغيل بالتسلسل؛ قد يستغرق من دقيقة إلى بضع دقائق. يمكنك تصفح الموقع وسيستمر.</p><button data-act="rpstop">إيقاف</button></div>` : '';
    const head = `<h1>المعايرة والاختبار التاريخي</h1>
      <p class="lead">يعيد تشغيل Fast Scan والتحليل العميق على آخر أيام من بيانات Binance الحقيقية، بالتسلسل: في كل لحظة لا يرى إلا ما كان معروفًا حتى تلك اللحظة، ثم يقيس ما حدث بعدها. للقراءة والمعايرة فقط: لا يغيّر أي حد تلقائيًا، وليس توصية بشراء أو بيع.</p>
      <div class="note"><b>اقرأ قبل أن تثق بالأرقام:</b>
        <ul class="plain"><li>فترة قصيرة في سوق واحد: ما نجح في شهر صاعد قد يفشل في شهر هابط، فلا تعمّم نتيجتها.</li>
        <li>العملات المشمولة هي المعتمدة الموجودة اليوم على Binance؛ العملات التي حُذفت أو انهارت غائبة (انحياز البقاء).</li>
        <li>الفحوص المتتالية متداخلة زمنيًا فيقل عدد العينات المستقلة عن العدد الظاهر.</li>
        <li>الحدود الحالية تجريبية، والاختبار يُظهر كيف كانت ستتصرف، ولا يثبت أنها صحيحة.</li></ul></div>
      ${msg(S)}${form}${run}`;
    if (!C) return `${head}<p class="note">لم يُجرَ اختبار بعد. اضغط «ابدأ الاختبار».</p>`;
    const d = x => new Date(x).toLocaleDateString('ar-u-nu-latn', { day: 'numeric', month: 'numeric' }).replace(/[\u200e\u200f\u061c]/g, ''), m = (v, k) => v == null ? '—' : v;
    const T = C.tables, D = C.deep, lv = RP.LIQ.map(x => '≥ ' + big(x).replace(/<[^>]+>/g, ''));
    const info = `<p class="muted">آخر اختبار: ${when(C.at)} · ${num(C.days)} يومًا · ${num(C.nCoins)} عملة · خطوة ${num(C.step / 6e4)} دقيقة · حد السيولة ${big(C.P.tLiq)} · رسوم ${num(C.fee)}% لكل جهة${C.fails.length ? ` · تعذر جلب ${num(C.fails.length)} عملة` : ''}</p>`;
    const liq = table('stack', ['اليوم', ...lv], [...T.liq.days.map(x => ({ cells: [num(d(x.d)), ...x.avg.map(v => v == null ? '—' : num(v.toFixed(1)))] })),
      { cells: [`<b>المتوسط</b>`, ...T.liq.mean.map(v => `<b>${num(v.toFixed(1))}</b>`)] }], '');
    const bk = table('stack', ['قوة النشاط', 'العينات', 'متوسط مدى 4 س التالية', 'الوسيط', 'مدى ≥ 2%', 'متوسط |التغير| بعد 4 س', 'نسبة الصاعدة'],
      T.buckets.map(b => ({ cells: [num(b.hi === Infinity || b.hi == null ? `≥ ${b.lo}` : `${b.lo} – ${b.hi}`), num(b.n), b.rg == null ? '—' : num(b.rg.toFixed(2) + '%'), b.rgMed == null ? '—' : num(b.rgMed.toFixed(2) + '%'), pct(b.big), b.abs == null ? '—' : num(b.abs.toFixed(2) + '%'), pct(b.up)] })), '');
    const P = C.P, sw = table('stack', ['مقياس الحدود', 'الحركة / الحجم / النشاط', 'عينات Candidate', 'من الكل', 'مدى 4 س التالية: Candidate', 'غيرها', 'الرفع', '≥ 2%: Candidate', 'غيرها'],
      T.sweep.map(b => ({ cells: [num('×' + b.k), num(`${+(P.tMove * b.k).toFixed(2)}% / ×${+(P.tVr * b.k).toFixed(2)} / +${+(P.tAc * b.k).toFixed(1)}%`), num(b.n), pct(b.share), b.rg == null ? '—' : num(b.rg.toFixed(2) + '%'),
        b.rgRest == null ? '—' : num(b.rgRest.toFixed(2) + '%'), b.lift == null ? '—' : num('×' + b.lift.toFixed(2)), pct(b.big), pct(b.bigRest)] })), '');
    // فائدة Fast Scan (d4 §14): كم تحليلًا وفّر، وكم من الحركات الكبيرة حافظ على اكتشافها. نتائج الاختبارات القديمة المحفوظة قبل هذه الأعمدة تُعرض بلا هذا الجدول.
    const rcRows = T.sweep.filter(b => b.recall !== undefined), BG = T.big ?? 2;
    const rc = rcRows.length ? table('stack', ['مقياس الحدود', 'تحليلات وُفّرت', 'Recall: الحركات الكبيرة المُلتقطة', 'لو اختيرت عشوائيًا', 'الرفع عن العشوائي', 'Precision: Candidate تلتها حركة كبيرة'],
      rcRows.map(b => ({ cells: [num('×' + b.k), pct(b.saved), `${pct(b.recall)} <span class="muted">(${num(b.caught)} من ${num(b.bigN)})</span>`, pct(b.share), b.recallLift == null ? '—' : num('×' + b.recallLift.toFixed(2)), pct(b.big)] })), '') : '';
    // استقلالية 15m و1H (d6 §5.3): ارتباط الرتب بين الميزتين وأربع مجموعات. لا حكم آليًا: ما يُعرض أرقام تقرأها أنت.
    const I = T.indep, rho = o => o?.r == null ? '—' : num(o.r.toFixed(2)), cn = c => `${c.c ? 'Candidate على 15m' : 'ليست Candidate'} · ${c.x ? 'سياق 1H نشط' : 'سياق 1H هادئ'}`;
    const gC = I?.cells?.[2], gD = I?.cells?.[3];
    const ixRead = gC && gD && gC.n >= 30 && gD.n >= 30 && gC.rg != null && gD.rg ? `حين لا تكون العملة Candidate على 15m: مدى الأربع ساعات التالية ${num(gC.rg.toFixed(2))}% إن كان سياق 1H نشطًا (${num(gC.n)} عينة) مقابل ${num(gD.rg.toFixed(2))}% إن كان هادئًا (${num(gD.n)} عينة)، أي نسبة ${num('×' + (gC.rg / gD.rg).toFixed(2))}. القريب من ×1 يعني أن 1H لا يضيف شيئًا لم تقله ميزات 15m.` : 'عينات المجموعات لا تكفي لقراءة (أقل من 30 في إحداها).';
    const ix = I ? `${kv('ارتباط الرتب: حركة 15m مقابل حركة 1H (بالإشارة)', rho(I.mv))}${kv('ارتباط الرتب: حجم الحركة (مطلقًا)', rho(I.amv))}${kv('ارتباط الرتب: نسبة الحجم', rho(I.vr))}
      ${table('stack', ['المجموعة', 'العينات', 'متوسط مدى 4 س التالية', `مدى ≥ ${num(BG)}%`], I.cells.map(c => ({ cells: [esc(cn(c)), num(c.n), c.rg == null ? '—' : num(c.rg.toFixed(2) + '%'), pct(c.big)] })), '')}
      <p class="note">${ixRead}</p>` : '';
    const cols = [['كل الفترة', D.all], ['تطوير (أول 60%)', D.dev], ['اختبار (آخر 40%)', D.test], ['دخول عشوائي: الكل', D.base], ['دخول عشوائي: اختبار', D.baseTest]];
    const R = (f, g) => cols.map(([, x]) => x.n ? g(f(x)) : '—');
    const rowsM = [['إشارات منتهية', ...cols.map(([, x]) => num(x.n))], ['ما زالت مفتوحة (لا تُحسب)', ...cols.map(([, x]) => num(x.open ?? 0))],
      ['نسبة الرابحة (R > 0)', ...R(x => x.win, pct)], ['متوسط الربح', ...R(x => x.avgW, rr)], ['متوسط الخسارة', ...R(x => x.avgL, rr)], ['الصافي', ...R(x => x.net, rr)],
      ['متوسط الإشارة', ...R(x => x.exp, v => rr(v, 3))], ['متوسط الإشارة بعد الرسوم', ...R(x => x.expFee, v => rr(v, 3))], ['أطول سلسلة خسائر', ...R(x => x.streak, num)], ['أقصى تراجع', ...R(x => x.dd, v => f2(v, 1) + 'R')],
      ['متوسط المدة (ساعات)', ...R(x => x.dur, v => f2(v, 1))], ['وصلت TP1', ...R(x => x.tp1, pct)], ['وصلت TP2', ...R(x => x.tp2, pct)], ['وصلت TP3', ...R(x => x.tp3, pct)],
      ['ضربت SL', ...R(x => x.sl, pct)], ['أُبطلت قبل الوقف', ...R(x => x.inv, pct)], ['انتهت مدة تتبعها', ...R(x => x.exp2, pct)], ['انتهت بتغير هيكلي (4H/1H)', ...R(x => x.struct, pct)], ['لمست الوقف والهدف في شمعة واحدة', ...cols.map(([, x]) => x.n ? num(x.amb) : '—')]];
    const mt = table('stack', ['المقياس', ...cols.map(([t]) => t)], rowsM.map(r => ({ cells: r })), '');
    const grp = (rows, label) => table('stack', [label, 'العدد', 'وصلت TP1', 'متوسط الإشارة', 'الصافي'], rows.filter(([, x]) => x.n).map(([k, x]) => ({ cells: [esc(k), num(x.n), pct(x.tp1), rr(x.exp, 3), rr(x.net)] })), '');
    const bs = grp(D.byScore.map(x => [`${x.lo}–${Math.min(100, x.hi - 1)}`, x.m]), 'درجة الإشارة'), bsc = grp(D.byScen.map(x => [DEEP.SCN[x.k][1], x.m]), 'السيناريو');
    const list = table('stack', ['العملة', 'الوقت', 'السيناريو', 'الدرجة', 'النتيجة', 'بوحدة R'], D.list.slice(0, 20).map(x => ({ cells: [sym(x.s), when(x.at), esc(DEEP.SCN[x.sc]?.[1] || x.sc), num(x.tot), esc(x.k === 'open' ? 'مفتوحة' : JR.END[x.k] || x.k) + (x.hi ? ` · TP${x.hi}` : ''), x.r1 == null ? '—' : rr(x.r1)] })), '');
    const t = D.test, b = D.baseTest, read = t.n && b.n ? `في آخر 40% من الفترة (بيانات لم تُستخدم في أي ضبط): متوسط الإشارة ${t.exp.toFixed(2)}R على ${t.n} إشارة مقابل ${b.exp.toFixed(2)}R للدخول العشوائي على ${b.n} دخولًا. ${t.n < 30 ? 'العينة أقل من 30 إشارة فلا يُستنتج منها شيء.' : ''}` : 'لا توجد إشارات كافية في الفترة لقراءة نتيجة.';
    return `${head}${info}
      <h2>1. كم عملة تجتاز حد السيولة؟</h2><p class="muted">متوسط عدد العملات (من ${num(C.nCoins)} شملها الاختبار) التي يتجاوز حجم تداولها آخر 24 ساعة كل حد. يفيد في معرفة هل تتسع نافذة اليوم لـ${num(S.P.nFresh + S.P.nPrev)} عملة عند حدّ معين.</p>${liq}
      <h2>2. ماذا حدث بعد الفحص حسب قوة النشاط؟</h2><p class="muted">لكل عملة سيولتها فوق الحد الحالي ولكل ساعة: قوة النشاط وقت الفحص (1 = بلوغ حد Fast Scan)، ثم مدى حركة السعر في الساعات الأربع التالية. هذا يعاير حدّي الخمول (${num(S.P.tDormant)}) والقرب (${num(S.P.tNear)}): هل العملات الخاملة فعلًا أهدأ لاحقًا؟ (${num(T.n)} عينة من ${num(T.coins)} عملة)</p>${bk}
      <h2>3. حساسية حدود Fast Scan</h2><p class="muted">نضرب الحدود الحالية في مقياس ونرى كم عينة تصبح Candidate وهل يكون ما بعدها أنشط من غيرها. «الرفع» نسبة متوسط المدى لـCandidate إلى غيرها. تفيد في اختيار حدود أكثر انتقائية؛ والنشاط ليس اتجاهًا ولا ربحًا.</p>${sw}
      ${rc ? `<h3 style="margin-top:20px">هل يوفّر Fast Scan تحليلات دون أن يضيّع الفرص؟</h3><p class="muted">«حركة كبيرة» = مدى الأربع ساعات التالية ${num(BG)}% فأكثر (تعريف تجريبي). الفائدة الحقيقية هي ارتفاع Recall فوق ما يلتقطه الاختيار العشوائي لنفس النسبة من العينات (عمود «الرفع»)؛ إن اقترب الرفع من ×1 فالمرشِّح لا يفضل شيئًا. الاكتشاف هنا للنشاط لا للربح.</p>${rc}` : ''}
      ${ix ? `<h2>3ب. هل يكرر سياق 1H معلومة 15m؟</h2><p class="muted">تشترط المواصفات اختبار استقلالية ميزات 15m و1H حتى لا تُحتسب المعلومة نفسها مرتين. حركة 1H تتداخل زمنيًا مع حركة 15m فيُتوقع ارتباط موجب؛ لذلك يبقى سياق 1H مساعدًا يُعرض بجانب الحالة ولا يغيّرها ولا يدخل في Candidate.</p>${ix}` : ''}
      <h2>4. التحليل العميق على التاريخ</h2>
      <p class="muted">${num(D.runs)} تحليلًا على ${num(D.coins)} عملة؛ ${num(D.enter)} إشارة دخول و${num(D.watch)} حالة مراقبة. الدخول عند إغلاق شمعة 15m التي اجتازت كل البوابات. النتيجة: أول ما يحدث من الهدف الأول أو الوقف أو الإبطال، وإن لمست شمعة واحدة الوقف والهدف نفترض الوقف أولًا. ولا عمر زمني للإشارة إلا إن حدّدته في الإعدادات؛ فتنتهي أيضًا بتغير هيكلي على 4H أو 1H (القاعدة نفسها المطبقة في الموقع الحي) وتُحسب نتيجتها بسعر لحظة الانتهاء. «تطوير» و«اختبار» تقسيم زمني للفترة (60/40). الدخول العشوائي: عملات وأوقات مؤهلة عشوائية بوقف 1.5×ATR وهدف 2.25×ATR (عائد 1.5:1)، دون قاعدة التغير الهيكلي لأنه لا تحليل خلفه، ويُتتبع حتى نهاية الاختبار إن لم تُحدَّد مدة.</p>
      <p class="note">${esc(read)}</p>${mt}
      ${bs ? `<h3 style="margin-top:20px">حسب درجة الإشارة</h3>${bs}` : ''}${bsc ? `<h3 style="margin-top:20px">حسب السيناريو</h3>${bsc}` : ''}
      ${list ? `<h3 style="margin-top:20px">آخر الإشارات في الاختبار</h3>${list}` : ''}
      <p class="muted" style="margin-top:14px">هذه النتائج لا تغيّر أي إعداد تلقائيًا. إن غيّرت حدًّا بناءً عليها فأعد الاختبار على فترة أخرى قبل الاعتماد عليه، وإلا فأنت تضبط على الماضي وحده.</p>`;
  },
});
