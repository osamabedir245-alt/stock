// التحليل العميق (نسخة 0 تجريبية): 4H + 1H + 15m + جودة الصفقة = 100 نقطة، ثم 8 بوابات، ثم القرار وخطة الصفقة.
// المواصفات تصف العوامل وصفًا بلا معادلات نهائية، فكل صيغة هنا فرضية تجريبية صريحة وقابلة للتعديل ولم تُختبر بعد.
// الدوال نقية: لا تقرأ الشاشة ولا الشبكة، وكلها ترى شموعًا مكتملة حتى لحظة التحليل فقط، فيمكن تشغيلها على التاريخ دون رؤية المستقبل.
const DEEP = (() => {
  const VERSION = 0;
  const PD = { nPiv: 3, gSwing: 0.75, g4: 12, g1: 12, g15: 12, gTot: 60, gSlMin: 0.6, gSlMax: 4, gSlPct: 8, gTp1: 1, gRR: 1.3, gChase: 1.5, xTrackDays: 0, xDelay: 1.5, xEvt: 1.5, xRepl: 1, xSim: 1, nSimH: 12, nSimMin: 8, nSimAge: 6, tSimMv: 3, tSimK: 0.5, tSimSkew: 0.65 };
  const PI = [
    ['nPiv', 'N_pivot: شموع تأكيد القمة أو القاع من كل جانب', 'التحليل العميق (تجريبي)'],
    ['gSwing', 'T_swing: أقل حركة تُعدّ قمة أو قاعًا (× ATR)'],
    ['g4', 'حد درجة 4H من 25'], ['g1', 'حد درجة 1H من 25'], ['g15', 'حد درجة 15m من 25'], ['gTot', 'حد الدرجة الكلية من 100'],
    ['gSlMin', 'أقرب وقف خسارة مقبول (× ATR على 1H)'], ['gSlMax', 'أبعد وقف خسارة مقبول (× ATR على 1H)'], ['gSlPct', 'أبعد وقف خسارة بالنسبة المئوية'],
    ['gTp1', 'أقل مساحة للهدف الأول (× المخاطرة)'], ['gRR', 'أقل عائد إلى مخاطرة مركّب'], ['gChase', 'أقصى امتداد عن نقطة الدخول (× ATR على 15m)'],
    ['xTrackDays', 'أيام تتبع الإشارة قبل إنهائها بالمدة (0 = بلا حد زمني: لا عمر ثابت للإشارة، وتنتهي بالهدف أو الوقف أو الإبطال أو تغير هيكلي)'], ['xDelay', 'التأخر: مضاعف المدة المتوقعة للهدف الأول'],
    ['xEvt', 'إعادة التحليل بحدث سعري: انحراف السعر الحي عن آخر تحليل (× ATR على 15m) للعملات المراقبة (0 = معطّل)'],
    ['xRepl', 'استبدال الإشارة النشطة بفرصة جديدة بعد تغير السوق: 1 = مفعّل، 0 = معطّل. تُغلق القديمة بسعر اللحظة وتصدر جديدة، ولا تُعدَّل القديمة لتلائم السعر'],
    ['xSim', 'التوافق/التشابه التاريخي: 1 = يُحسب كمعلومة مساعدة، 0 = معطّل. لا يدخل أي بوابة ولا الدرجة في الحالتين', 'التوافق/التشابه التاريخي (معلومة مساعدة، تجريبي)'],
    ['nSimH', 'أفق النتيجة بعد الحالة المشابهة (ساعات)'], ['nSimMin', 'أقل عدد حالات مشابهة مستقلة قبل أن يُحكم (وإلا ⚪ لا يوجد تشابه كافٍ)'],
    ['nSimAge', 'إعادة حساب التشابه كل كم ساعة'], ['tSimMv', 'حد حركة 24 ساعة القوية (× ATR على 1H)'],
    ['tSimK', 'حد الحركة ذات المعنى بعد الحالة (× √الأفق × ATR على 1H)'], ['tSimSkew', 'نسبة الحالات المتفقة المطلوبة لـ🟢 أو 🔴 (0 إلى 1)'],
  ];
  const TFS = ['15m', '1h', '4h'];
  const GATES = ['الأهلية والبيانات', 'اتجاه 4H', 'تأكيد 1H', 'تأكيد 15m', 'وقف الخسارة', 'مساحة الأهداف', 'المخاطرة مقابل العائد', 'عدم مطاردة السعر'];
  const SEC = [['اتجاه 4H', 's4', 25], ['تأكيد 1H', 's1', 25], ['توقيت 15m', 's15', 25], ['جودة الصفقة والمخاطرة', 'q', 25]];
  const MIN = { c4: 60, c1: 60, c15: 100 };

  const fin = Number.isFinite;
  // مدة مقروءة: دقائق ثم ساعات ثم أيام.
  const since = ms => ms < 5400e3 ? Math.max(1, Math.round(ms / 60e3)) + ' دقيقة' : ms < 48 * 36e5 ? (ms / 36e5).toFixed(1) + ' ساعة' : (ms / 864e5).toFixed(1) + ' يوم';
  const mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN;
  const median = a => { if (!a.length) return NaN; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const r2 = v => fin(v) ? Math.round(v * 100) / 100 : null;
  const fmt = v => fin(v) ? String(+v.toPrecision(5)) : '—';
  // أول عتبة يبلغها القيمة تعطي نقاطها؛ القيم غير الرقمية تعطي صفرًا.
  const tier = (v, t) => { if (!fin(v)) return 0; for (const [th, p] of t) if (v >= th) return p; return 0; };
  const sumV = parts => parts.reduce((x, p) => x + p.v, 0);
  const mk = (name, items) => ({ name, max: items.reduce((x, i) => x + i[2], 0), v: items.reduce((x, i) => x + (fin(i[1]) ? Math.min(i[2], Math.max(0, i[1])) : 0), 0), items });

  function ema(a, n) {
    const out = new Array(a.length).fill(NaN), k = 2 / (n + 1);
    let e = NaN;
    for (let i = 0; i < a.length; i++) {
      if (i < n - 1) continue;
      e = i === n - 1 ? mean(a.slice(0, n)) : a[i] * k + e * (1 - k);
      out[i] = e;
    }
    return out;
  }
  function atr(c, n = 14) {
    const out = new Array(c.length).fill(NaN), tr = c.map((r, i) => i ? Math.max(r.h - r.l, Math.abs(r.h - c[i - 1].c), Math.abs(r.l - c[i - 1].c)) : r.h - r.l);
    let a = NaN;
    for (let i = 0; i < c.length; i++) {
      if (i < n - 1) continue;
      a = i === n - 1 ? mean(tr.slice(0, n)) : (a * (n - 1) + tr[i]) / n;
      out[i] = a;
    }
    return out;
  }

  // قمم وقيعان مؤكدة فقط: تحتاج k شموع بعدها، فلا تتسرب معلومة من المستقبل. الحركات الأصغر من sw × ATR لا تُعدّ قمة أو قاعًا.
  function pivots(c, k, A, sw) {
    const raw = [];
    for (let i = k; i < c.length - k; i++) {
      let H = true, L = true;
      for (let j = 1; j <= k && (H || L); j++) {
        if (!(c[i].h > c[i - j].h && c[i].h >= c[i + j].h)) H = false;
        if (!(c[i].l < c[i - j].l && c[i].l <= c[i + j].l)) L = false;
      }
      if (H && !L) raw.push({ i, p: c[i].h, k: 'H' });
      else if (L && !H) raw.push({ i, p: c[i].l, k: 'L' });
    }
    const out = [];
    for (const q of raw) {
      const last = out.at(-1);
      if (!last) { out.push(q); continue; }
      if (last.k === q.k) { if (q.k === 'H' ? q.p > last.p : q.p < last.p) out[out.length - 1] = q; continue; }
      if (fin(A[q.i]) && Math.abs(q.p - last.p) < sw * A[q.i]) continue;
      out.push(q);
    }
    return out;
  }

  // بنية الحركة: القمم والقيعان، الساقان الصاعدة والهابطة، آخر تصحيح مكتمل والتصحيح الجاري.
  function structure(c, piv) {
    const n = c.length - 1, H = piv.filter(p => p.k === 'H'), L = piv.filter(p => p.k === 'L');
    const hs = H.slice(-3), ls = L.slice(-3);
    const rising = a => { let x = 0; for (let i = 1; i < a.length; i++) if (a[i].p > a[i - 1].p) x++; return x; };
    const legs = [];
    for (let i = 1; i < piv.length; i++) legs.push({ a: piv[i - 1], b: piv[i], up: piv[i].k === 'H', bars: piv[i].i - piv[i - 1].i });
    const pbs = [];
    let pull = null;
    for (let i = 1; i < legs.length; i++) {
      if (legs[i].up || !legs[i - 1].up) continue;
      const up = legs[i - 1], dn = legs[i], size = up.b.p - up.a.p;
      if (size <= 0) continue;
      pull = { ratio: (dn.a.p - dn.b.p) / size, bars: dn.bars, upBars: up.bars, hi: dn.a, lo: dn.b };
      pbs.push(pull.ratio);
    }
    const last = piv.at(-1), prev = piv.at(-2);
    let cur = { active: false, depth: 0, bars: 0, legBars: 0 };
    if (last && last.k === 'H' && prev) {
      const after = c.slice(last.i + 1), lo = after.length ? Math.min(...after.map(r => r.l)) : last.p;
      const hi = after.length ? Math.max(...after.map(r => r.h)) : last.p, leg = last.p - prev.p;
      cur = { active: hi <= last.p, depth: hi > last.p || leg <= 0 ? 0 : Math.max(0, (last.p - lo) / leg), bars: n - last.i, legBars: last.i - prev.i, hi: last, lo };
    }
    return { hs, ls, hhN: rising(hs), hlN: rising(ls), legs, pbs, pull, cur, last, lastH: H.at(-1), lastL: L.at(-1), n };
  }

  // 4H (25): بنية السوق 10 + المتوسطات 5 + قوة الاتجاه 5 + الزخم والحجم 5.
  function score4(c, P) {
    const n = c.length - 1, cl = c.map(r => r.c), A = atr(c), E20 = ema(cl, 20), E50 = ema(cl, 50), a = A[n], px = cl[n];
    const S = structure(c, pivots(c, P.nPiv, A, P.gSwing));
    const frac = (cnt, len) => len < 2 ? 0 : cnt / (len - 1);
    const pbs = S.pbs.slice(-3), okShare = pbs.length ? pbs.filter(r => r <= 0.618).length / pbs.length : 0;
    let integ = 0;
    if (S.lastL && a > 0) {
      const m = (px - S.lastL.p) / a;
      integ = px <= S.lastL.p ? 0 : m >= 1.5 ? 2 : m >= 0.5 ? 1.5 : 1;
      if (S.ls.length >= 2 && S.hlN === 0) integ = Math.min(integ, 1);
    }
    const p1 = mk('بنية السوق', [['القمم', 3 * frac(S.hhN, S.hs.length), 3], ['القيعان', 3 * frac(S.hlN, S.ls.length), 3], ['استمرارية البنية', 2 * okShare, 2], ['سلامة آخر بنية', integ, 2]]);
    const dist = (px - E20[n]) / a;
    const p2 = mk('المتوسطات المتحركة', [['موقع السعر', (px > E20[n] ? 1 : 0) + (px > E50[n] ? 1 : 0), 2], ['ميل المتوسط', tier((E20[n] - E20[n - 5]) / a, [[0.5, 1], [0, 0.5]]), 1],
      ['ترتيب المتوسطات', E20[n] > E50[n] ? 1 : 0, 1], ['بُعد السعر عن المتوسط', dist <= 2 ? 1 : dist <= 3 ? 0.5 : 0, 1]]);
    const w = 20, net = cl[n] - cl[n - w];
    let path = 0; for (let i = n - w + 1; i <= n; i++) path += Math.abs(cl[i] - cl[i - 1]);
    const er = path > 0 ? Math.abs(net) / path : 0;
    const above = cl.slice(-20).filter((x, i) => x > E20[n - 19 + i]).length / 20;
    const rg = c.slice(-20).map(r => r.h - r.l), mr = median(rg), mx = Math.max(...rg.slice(-10));
    const p3 = mk('قوة الاتجاه والاستمرارية', [['قوة الموجات', net > 0 ? tier(er, [[0.4, 2], [0.25, 1]]) : 0, 2], ['جودة التصحيحات', S.pull ? tier(-S.pull.ratio, [[-0.5, 1], [-0.618, 0.5]]) : 0, 1],
      ['الاستمرارية', tier(above, [[0.7, 1], [0.5, 0.5]]), 1], ['تناسق الحركة', mr > 0 ? tier(-(mx / mr), [[-3, 1], [-4, 0.5]]) : 0, 1]]);
    const ups = cl.slice(-5).filter((x, i) => x > cl[n - 5 + i]).length;
    let uv = 0, dv = 0; for (let i = n - 9; i <= n; i++) (c[i].c >= c[i].o ? (uv += c[i].v) : (dv += c[i].v));
    const p4 = mk('الزخم والحجم', [['قوة الدفع السعري', tier((cl[n] - cl[n - 10]) / a, [[2, 2], [1, 1], [0, 0.5]]), 2], ['استمرارية الزخم', ups >= 3 ? 1 : ups === 2 ? 0.5 : 0, 1],
      ['توافق الحجم مع الحركة', tier(dv > 0 ? uv / dv : 9, [[1.3, 2], [1, 1]]), 2]]);
    const parts = [p1, p2, p3, p4];
    return { v: sumV(parts), parts, S, ind: { e20: E20[n], e50: E50[n], a, px } };
  }

  // 1H (25): بنية الحركة 8 + الزخم الحالي 6 + الحجم وتدفق التداول 5 + سلامة الاتجاه والتصحيحات 6.
  function score1(c, P) {
    const n = c.length - 1, cl = c.map(r => r.c), A = atr(c), E20 = ema(cl, 20), E50 = ema(cl, 50), a = A[n], px = cl[n];
    const S = structure(c, pivots(c, P.nPiv, A, P.gSwing));
    const hi = S.hs.length >= 2 && S.hs.at(-1).p > S.hs.at(-2).p ? 1.5 : 0, lo = S.ls.length >= 2 && S.ls.at(-1).p > S.ls.at(-2).p ? 1.5 : 0;
    const ups = S.legs.filter(l => l.up), rhythm = ups.length >= 2 ? ups.at(-1).bars / ups.at(-2).bars : NaN;
    const p1 = mk('بنية الحركة', [['القمم والقيعان الحالية', hi + lo, 3], ['تسلسل الحركة', S.hlN > 0 && S.hhN > 0 ? 2 : S.hlN > 0 || S.hhN > 0 ? 1 : 0, 2],
      ['إيقاع الموجات', tier(rhythm, [[0.7, 2], [0.4, 1]]), 2], ['الكسر الهيكلي الحالي', S.lastL && px > S.lastL.p ? 1 : 0, 1]]);
    const roc = k => (cl[n] - cl[n - k]) / a;
    const upN = k => cl.slice(-k).filter((x, i) => x > cl[n - k + i]).length;
    const accel = (cl[n] - cl[n - 4]) / a > (cl[n - 4] - cl[n - 8]) / a && cl[n] > cl[n - 4];
    const reacted = S.pull && (px - S.pull.lo.p) / (S.pull.hi.p - S.pull.lo.p) >= 0.5;
    const p2 = mk('الزخم الحالي', [['قوة الدفع', tier(roc(8), [[1.5, 2], [0.5, 1]]), 2], ['استمرارية الدفع', tier(upN(6), [[4, 2], [3, 1]]), 2], ['التسارع أو التباطؤ', accel ? 1 : 0, 1], ['التفاعل مع الحركة السابقة', reacted ? 1 : 0, 1]]);
    const v3 = mean(c.slice(-3).map(r => r.v)), vb = mean(c.slice(-23, -3).map(r => r.v)), nb = mean(c.slice(-23, -3).map(r => r.n)), n3 = mean(c.slice(-3).map(r => r.n));
    let uv = 0, dv = 0; for (let i = n - 7; i <= n; i++) (c[i].c >= c[i].o ? (uv += c[i].v) : (dv += c[i].v));
    const p3 = mk('الحجم وتدفق التداول', [['دعم الحجم', tier(vb > 0 ? v3 / vb : NaN, [[1.2, 2], [0.9, 1]]), 2], ['استمرارية النشاط', c.slice(-3).filter(r => r.v >= vb).length >= 2 ? 1 : 0, 1],
      ['علاقة السعر بالحجم', uv > dv ? 1 : 0, 1], ['تغير النشاط قبل الحركة', nb > 0 && n3 / nb >= 1.1 ? 1 : 0, 1]]);
    const cur = S.cur;
    const ratio = cur.active && cur.legBars > 0 ? cur.bars / cur.legBars : 0;
    let pbVol = true;
    if (cur.active && cur.bars > 0 && cur.legBars > 0) {
      const pb = c.slice(cur.hi.i + 1), leg = c.slice(cur.hi.i - cur.legBars, cur.hi.i + 1);
      pbVol = mean(pb.map(r => r.v)) < mean(leg.map(r => r.v));
    }
    const p4 = mk('سلامة الاتجاه والتصحيحات', [['عمق التصحيح', cur.active ? tier(-cur.depth, [[-0.382, 2], [-0.618, 1]]) : 2, 2], ['مدة التصحيح', cur.active ? tier(-ratio, [[-0.6, 2], [-1, 1]]) : 2, 2],
      ['سلوك التصحيح', pbVol ? 1 : 0, 1], ['سلامة مستوى الإبطال', S.lastL && px > S.lastL.p && px > E50[n] ? 1 : 0, 1]]);
    const parts = [p1, p2, p3, p4];
    return { v: sumV(parts), parts, S, ind: { e20: E20[n], e50: E50[n], a, px } };
  }

  // مستويات المقاومة والدعم من قمم وقيعان الأطر الثلاثة (مناطق لا خطوط دقيقة: القريب منها يُدمج).
  function zones(vals, gap) {
    const s = [...vals].sort((x, y) => x - y), out = [];
    for (const v of s) if (!out.length || v - out.at(-1) > gap) out.push(v);
    return out;
  }
  // نفس التجميع بعينه لكن مع تذكّر الإطارات التي جاءت منها قمم كل منطقة (4H وأو 1H وأو 15m)، ليُعرف سبب كل هدف (المواصفات d2 §27).
  // قيمة المنطقة هي أدنى قمة فيها كما في zones تمامًا، فلا تتغير الأرقام.
  function zonesTf(items, gap) {
    const s = [...items].sort((x, y) => x.p - y.p), out = [];
    for (const v of s) if (!out.length || v.p - out.at(-1).p > gap) out.push({ p: v.p, tfs: new Set([v.tf]) }); else out.at(-1).tfs.add(v.tf);
    return out.map(z => ({ p: z.p, tf: ['4H', '1H', '15m'].filter(t => z.tfs.has(t)).join('+') }));
  }
  // نص سبب الهدف من بياناته المسجلة وقت الخطة؛ يُحفظ مع الإشارة نصًّا فلا يتغير بتغير الشيفرة لاحقًا.
  const tpWhy = w => !w ? '' : w.k === 'proj' ? (w.f === 1 ? 'إسقاط حجم آخر موجة صاعدة على 1H كاملًا (لا مقاومة قريبة)' : 'إسقاط نصف حجم آخر موجة صاعدة على 1H (لا مقاومة قريبة)')
    : `مقاومة سابقة على ${String(w.tf || '').split('+').join(' و') || 'الأطر الثلاثة'}`;

  // سيناريو الدخول على 15m: ارتداد من دعم، اختراق، اختراق ثم إعادة اختبار، أو استمرار بعد تصحيح ضحل.
  function scenario(c, E20, E50, A, piv) {
    const n = c.length - 1, a = A[n], px = c[n].c, last = c[n];
    const range = last.h - last.l, bull = last.c > last.o && range > 0 && (last.c - last.l) / range >= 0.6;
    const highs = piv.filter(p => p.k === 'H' && p.i <= n - 4 && p.i >= n - 70), lows = piv.filter(p => p.k === 'L' && p.i <= n - 3 && p.i >= n - 70);
    // اختراق: إغلاق فوق قمة مؤكدة حديثًا
    for (const h of [...highs].reverse()) {
      let bi = -1;
      for (let i = h.i + 1; i <= n; i++) if (c[i].c > h.p + 0.1 * a) { bi = i; break; }
      if (bi < 0 || bi < n - 12) continue;
      const lowSince = Math.min(...c.slice(bi + 1).map(r => r.l), Infinity);
      const heldBelow = c.slice(bi + 1).some(r => r.c < h.p - 0.3 * a);
      if (heldBelow) continue;
      if (bi >= n - 1 && last.c >= h.p) return { k: 'breakout', level: h.p, low: c[bi].l, anchor: h.p, bi };
      if (bi <= n - 3 && lowSince <= h.p + 0.5 * a && lowSince >= h.p - 0.3 * a && px > h.p + 0.2 * a && bull) return { k: 'retest', level: h.p, low: Math.min(lowSince, h.p - 0.3 * a), anchor: h.p, bi };
    }
    // ارتداد: لمس منطقة دعم دون كسرها ثم إغلاق صاعد
    const sup = [...lows].reverse().map(l => l.p).concat([E50[n]]).find(s => fin(s) && Math.min(...c.slice(-6).map(r => r.l)) <= s + 0.3 * a && Math.min(...c.slice(-6).map(r => r.l)) >= s - 0.6 * a && px > s + 0.3 * a);
    if (fin(sup) && bull) return { k: 'bounce', level: sup, low: Math.min(...c.slice(-6).map(r => r.l)), anchor: sup };
    // استمرار: عودة فوق EMA20 بعد تصحيح ضحل
    const pulled = c.slice(-4, -1).some(r => r.l <= E20[n] + 0.5 * a);
    if (px > E20[n] && E20[n] > E50[n] && pulled && last.c > c[n - 1].h && bull) return { k: 'continuation', level: E20[n], low: Math.min(...c.slice(-6).map(r => r.l)), anchor: E20[n] };
    return { k: 'none' };
  }
  const SCN = { retest: [5, 'اختراق ثم إعادة اختبار'], bounce: [4, 'ارتداد من دعم'], breakout: [3, 'اختراق'], continuation: [3, 'استمرار بعد تصحيح ضحل'], none: [0, 'لا يوجد سيناريو مؤكد'] };

  // 15m (25): موقع السعر 6 + سلوك السعر والتأكيد 5 + سيناريو الدخول 5 + الحجم 4 + سلامة الحركة 5.
  function prep15(c, P) {
    const cl = c.map(r => r.c), A = atr(c);
    return { cl, A, E20: ema(cl, 20), E50: ema(cl, 50), piv: pivots(c, P.nPiv, A, P.gSwing) };
  }
  function score15(c, P, lv, pre) {
    const n = c.length - 1, { cl, A, E20, E50, piv } = pre, a = A[n], px = cl[n], last = c[n];
    const sc = scenario(c, E20, E50, A, piv);
    const supP = piv.filter(p => p.k === 'L' && p.p < px).map(p => p.p), sup = supP.length ? Math.max(...supP) : NaN;
    const res = lv.res.length ? lv.res[0] : NaN;
    const risk = px - (fin(sc.low) ? sc.low : fin(sup) ? sup : px - 1.5 * a), room = fin(res) ? res - px : NaN;
    const ext = sc.k === 'none' ? NaN : (px - sc.anchor) / a;
    const range = last.h - last.l, upW = range > 0 ? (last.h - Math.max(last.o, last.c)) / range : 1;
    const bull = last.c > last.o && range > 0 && (last.c - last.l) / range >= 0.6;
    const p1 = mk('موقع السعر', [['المساحة مقابل المخاطرة', tier(risk > 0 && fin(room) ? room / risk : NaN, [[2, 2], [1.2, 1]]), 2], ['عدم التأخر', tier(fin(ext) ? -Math.abs(ext) : NaN, [[-1, 2], [-2, 1]]), 2],
      ['موقعه من المتوسطات', px > E20[n] && px > E50[n] ? 2 : px > E20[n] ? 1 : 0, 2]]);
    const p2 = mk('سلوك السعر والتأكيد', [['إغلاق صاعد قوي', bull ? 2 : 0, 2], ['غياب الرفض', upW <= 0.35 ? 1 : 0, 1], ['قاع أعلى', last.l > c[n - 1].l ? 1 : 0, 1], ['إغلاق فوق EMA20', px > E20[n] ? 1 : 0, 1]]);
    const p3 = mk('سيناريو الدخول', [[SCN[sc.k][1], SCN[sc.k][0], 5]]);
    const vAvg = mean(c.slice(-21, -1).map(r => r.v)), vr = vAvg > 0 ? last.v / vAvg : NaN;
    const acc = c.slice(-3).every((r, i, arr) => !i || r.v >= arr[i - 1].v) && cl[n] > cl[n - 2];
    const p4 = mk('الحجم أثناء التأكيد', [['حجم شمعة التأكيد', tier(vr, [[1.5, 3], [1.1, 2], [0.8, 1]]), 3], ['تصاعد الحجم مع السعر', acc ? 1 : 0, 1]]);
    // سلامة الحركة: تُخصم نقاط من خمسة عند وجود علامات خداع
    let integ = 5;
    const hh = piv.filter(p => p.k === 'H' && p.i <= n - 4 && p.i >= n - 30);
    const falseBO = hh.some(h => { const bi = c.findIndex((r, i) => i > h.i && r.c > h.p); return bi > 0 && bi >= n - 10 && c.slice(bi + 1, bi + 4).some(r => r.c < h.p) && px < h.p; });
    const wicks = c.slice(-5).filter(r => r.h - r.l >= 0.5 * a && (r.h - Math.max(r.o, r.c)) / (r.h - r.l) > 0.5).length >= 2;
    const spike = range > 3 * a;
    const engulf = c.slice(-3).some((r, i, arr) => { const prev = i ? arr[i - 1] : c[n - 3]; return r.c < r.o && Math.abs(r.o - r.c) >= 0.8 * a && r.o >= Math.max(prev.o, prev.c) && r.c <= Math.min(prev.o, prev.c); });
    const mism = cl[n] > cl[n - 3] && c.slice(-3).every((r, i, arr) => (!i || r.v < arr[i - 1].v) && r.v < vAvg);
    const flags = [[falseBO, 2, 'اختراق كاذب حديث'], [wicks, 1, 'ذيول علوية طويلة'], [spike, 1, 'حركة سريعة جدًا'], [engulf, 1, 'انعكاس مفاجئ'], [mism, 1, 'السعر يصعد والحجم يتراجع']];
    const bad = flags.filter(f => f[0]);
    integ = Math.max(0, 5 - bad.reduce((x, f) => x + f[1], 0));
    const p5 = mk('سلامة الحركة', [['خلو من علامات الخداع' + (bad.length ? ': ' + bad.map(f => f[2]).join('، ') : ''), integ, 5]]);
    const parts = [p1, p2, p3, p4, p5];
    return { v: sumV(parts), parts, sc, piv, ind: { e20: E20[n], e50: E50[n], a, px, sup, res, ext, vr } };
  }

  // خطة الصفقة: الدخول، ثم وقف الخسارة عند نقطة إبطال منطقية، ثم أهداف من المقاومات الفعلية (أو إسقاط حركة عند غيابها).
  function makePlan(px, sc, a15, a1, lv, leg1) {
    const invLow = sc.k !== 'none' && fin(sc.low) && sc.low < px ? sc.low : fin(lv.sup) && lv.sup < px ? lv.sup : px - 1.5 * a1;
    const sl = invLow - 0.3 * a1, risk = px - sl;
    if (!(risk > 0)) return null;
    const tps = [], tpw = []; let proj = false;
    for (let i = 0; i < lv.res.length; i++) { const x = lv.res[i]; if (x > px + 0.5 * a1 && x <= px * 1.3 && (!tps.length || x - tps.at(-1) >= 0.5 * a1)) { tps.push(x); tpw.push({ k: 'res', tf: lv.resTf?.[i] ?? '' }); } if (tps.length === 3) break; }
    if (!tps.length && leg1 > 0) { proj = true; tps.push(px + 0.5 * leg1, px + leg1); tpw.push({ k: 'proj', f: 0.5 }, { k: 'proj', f: 1 }); }
    const rr = tps.map(x => (x - px) / risk);
    const rrMix = rr.length >= 2 ? 0.6 * rr[0] + 0.4 * rr[1] : (rr[0] ?? 0);
    return { entry: px, zone: [Math.max(invLow + 0.3 * a1, px - 0.4 * a15), px], sl, inv: invLow, tp: tps, tpw, rr, rrMix, risk, riskPct: 100 * risk / px, riskAtr: risk / a1, dur: tps.slice(0, 2).map(x => clamp(Math.round(((x - px) / a1) ** 2), 1, 72)), proj };
  }

  // جودة الصفقة (25): منطقية الوقف 6 + الوصول للأهداف 5 + العائد/المخاطرة 5 + كفاءة المخاطرة 4 + جودة الخطة 5.
  function scoreQ(pl, P, a15, ext, sc) {
    if (!pl) return { v: 0, parts: [mk('جودة الصفقة والمخاطرة', [['لا توجد خطة قابلة للتنفيذ', 0, 25]])], none: true };
    const d = pl.riskAtr;
    const slPts = d < 0.4 ? 1 : d < P.gSlMin ? 3 : d <= P.gSlMax ? (d >= 1 && d <= 3 ? 6 : 4.5) : 2;
    const p1 = mk('منطقية وقف الخسارة', [['مسافة الوقف مقابل التقلب' + (pl.riskPct > P.gSlPct ? ' (أبعد من الحد المئوي)' : ''), pl.riskPct > P.gSlPct ? Math.min(slPts, 1) : slPts, 6]]);
    const p2 = mk('قابلية الوصول للأهداف', [['وجود الأهداف', (pl.tp[0] ? 2 : 0) + (pl.tp[1] ? 2 : 0) + (pl.tp[2] ? 1 : 0) - (pl.proj ? 1 : 0), 5]]);
    const p3 = mk('المخاطرة مقابل العائد', [['العائد المركّب إلى المخاطرة', tier(pl.rrMix, [[2.5, 5], [2, 4], [1.5, 3], [1.2, 2], [1, 1]]), 5]]);
    const nz = pl.risk / a15;
    const p4 = mk('كفاءة المخاطرة', [['الوقف مقابل ضوضاء 15m', nz >= 2 && nz <= 6 ? 2 : nz > 6 ? 1 : 0, 2], ['حجم المخاطرة المئوية', pl.riskPct <= 3 ? 2 : pl.riskPct <= 5 ? 1 : 0, 2]]);
    const p5 = mk('جودة خطة الصفقة', [['دخول ووقف', 1, 1], ['هدفان فأكثر', pl.tp.length >= 2 ? 1 : 0, 1], ['سبب واضح', sc.k !== 'none' ? 1 : 0, 1], ['مدة وإبطال', pl.dur.length ? 1 : 0, 1], ['عدم مطاردة السعر', fin(ext) && Math.abs(ext) <= P.gChase ? 1 : 0, 1]]);
    const parts = [p1, p2, p3, p4, p5];
    return { v: sumV(parts), parts };
  }

  // الفحص الأولي: أهلية العملة وجودة البيانات والسيولة، ثم تاريخ كافٍ على الأطر الثلاثة.
  function analyze({ c15, c1h, c4h, P, price, ok = true, why = '' }) {
    try {
      if (!ok) return { v: VERSION, status: 'na', gate: 1, reason: why || 'العملة غير مؤهلة للتحليل الآن' };
      if (c4h.length < MIN.c4 || c1h.length < MIN.c1 || c15.length < MIN.c15) return { v: VERSION, status: 'na', gate: 1, reason: 'التاريخ المتاح لا يكفي للتحليل العميق' };
      const px = fin(price) ? price : c15.at(-1).c;
      const a4 = score4(c4h, P), a1 = score1(c1h, P), pre = prep15(c15, P);
      // مقاومات وداعمات من آخر قمم وقيعان على 4H و1H و15m
      const highs = [...a4.S.hs.map(p => ({ p: p.p, tf: '4H' })), ...a1.S.hs.map(p => ({ p: p.p, tf: '1H' })), ...pre.piv.filter(p => p.k === 'H').map(p => ({ p: p.p, tf: '15m' }))];
      const lows = [...a4.S.ls, ...a1.S.ls].map(p => p.p).concat(pre.piv.filter(p => p.k === 'L').map(p => p.p));
      const a15v = pre.A.at(-1), a1v = a1.ind.a, a4v = a4.ind.a;
      const rz = zonesTf(highs.filter(h => h.p > px * 1.001), 0.4 * a1v), sup = lows.filter(l => l < px);
      const lv = { res: rz.map(z => z.p), resTf: rz.map(z => z.tf), sup: sup.length ? Math.max(...sup) : NaN };
      const a15 = score15(c15, P, lv, pre);
      const sc = a15.sc;
      const leg1 = a1.S.legs.filter(l => l.up).slice(-1).map(l => l.b.p - l.a.p)[0] || 0;
      const pl = makePlan(px, sc, a15v, a1v, lv, leg1);
      const ext = a15.ind.ext;
      const q = scoreQ(pl, P, a15v, ext, sc);
      const total = a4.v + a1.v + a15.v + q.v;
      const out = { v: VERSION, price: px, total, s4: a4, s1: a1, s15: a15, q, sc, lv, plan: pl, ind: { a4: a4v, a1: a1v, a15: a15v, e20_1: a1.ind.e20, e50_1: a1.ind.e50, e50_4: a4.ind.e50 }, gate: 0, status: 'enter', reason: '', cond: '' };
      const stop = (status, gate, reason, cond = '') => Object.assign(out, { status, gate, reason, cond });
      const S4 = a4.S, S1 = a1.S;
      // البوابة 2: اتجاه 4H
      if (a4.v < P.g4 || (S4.lastL && px < S4.lastL.p)) {
        const down = (S4.lastL && px < S4.lastL.p) || (px < a4.ind.e50 && a4.v < P.g4 * 0.7);
        return down ? stop('none', 2, 'اتجاه 4H هابط أو مكسور') : stop('watch', 2, 'اتجاه 4H ضعيف أو جانبي', 'تحسن بنية 4H: قاع أعلى وإغلاق فوق EMA20');
      }
      // البوابة 3: تأكيد 1H
      if (a1.v < P.g1 || (S1.lastL && px < S1.lastL.p)) {
        const rev = S1.lastL && px < S1.lastL.p && px < a1.ind.e20;
        return rev ? stop('none', 3, 'انعكاس واضح على 1H') : stop('watch', 3, '4H صاعد و1H في تصحيح أو ضعف', `انتهاء تصحيح 1H مع بقاء السعر فوق القاع الهيكلي ${fmt(S1.lastL?.p)}`);
      }
      // البوابة 4: تأكيد 15m (بوابة صلبة)
      if (sc.k === 'none' || a15.v < P.g15) {
        const r = lv.res.find(x => x > px), s = a15.ind.sup;
        const cond = fin(r) && r - px <= 2 * a15v ? `اختراق 15m فوق ${fmt(r)} مع ارتفاع الحجم` : fin(s) && px - s <= 1.5 * a15v ? `تأكيد ارتداد 15m من ${fmt(s)} بشمعة صاعدة` : 'تأكيد 15m: إغلاق فوق EMA20 مع حجم أعلى من المتوسط';
        return stop('watch', 4, '4H و1H مناسبان، و15m لم يؤكد الدخول بعد', cond);
      }
      // البوابة 5: وقف الخسارة
      if (!pl) return stop('none', 5, 'لا توجد نقطة إبطال منطقية');
      if (pl.riskAtr < P.gSlMin) return stop('watch', 5, 'وقف الخسارة قريب من ضوضاء السوق', 'انتظار دخول يسمح بوقف أبعد قليلًا عن الضوضاء');
      if (pl.riskAtr > P.gSlMax || pl.riskPct > P.gSlPct) return stop('none', 5, 'وقف الخسارة بعيد عن الدخول');
      // البوابة 6: مساحة الأهداف
      if (!pl.tp.length || pl.rr[0] < P.gTp1) return stop('none', 6, 'المساحة إلى الهدف الأول لا تكفي مقابل المخاطرة');
      // البوابة 7: المخاطرة مقابل العائد
      if (pl.rrMix < P.gRR) return stop('none', 7, 'العائد إلى المخاطرة أقل من الحد التجريبي');
      // البوابة 8: مطاردة السعر
      if (fin(ext) && Math.abs(ext) > P.gChase) return Math.abs(ext) > 2 * P.gChase ? stop('none', 8, 'السعر ممتد كثيرًا عن نقطة الدخول') : stop('watch', 8, 'السعر امتد قليلًا عن نقطة الدخول', `انتظار تراجع السعر نحو ${fmt(sc.anchor)}`);
      if (px - a1.ind.e20 > 3 * a1v) return stop('watch', 8, 'السعر بعيد عن متوسط 1H', 'انتظار تراجع السعر نحو EMA20 على 1H');
      if (total < P.gTot) return stop('watch', 0, `الدرجة ${Math.round(total)} أقل من الحد التجريبي ${P.gTot}`, 'ارتفاع الدرجة الكلية');
      out.reason = SCN[sc.k][1] + ' مع اجتياز البوابات كلها';
      return out;
    } catch (e) {
      return { v: VERSION, status: 'na', gate: 1, reason: 'تعذر التحليل: ' + e.message };
    }
  }

  // تتبع إشارة بعد صدورها: يفحص الشموع المكتملة اللاحقة بالترتيب. إن لمست الشمعة نفسها الوقف والهدف نفترض الوقف أولًا (تحفظ).
  // r1: نتيجة قاعدة «الخروج عند أول حسم»: الهدف الأول أو الوقف أو إغلاق تحت الإبطال.
  function track(sig, cs, P, now) {
    const s = { ...sig, tpAt: { ...(sig.tpAt || {}) } };
    if (s.st !== 'active') return s;
    const risk = s.px - s.sl, from = s.tchk ?? s.ref, lim = P.xTrackDays > 0 ? P.xTrackDays * 864e5 : Infinity;   // 0 = لا حد زمني (المواصفات d2 §26)
    // إن لم تغطِّ الشموع المتاحة الفترة منذ آخر فحص فهناك شموع ضاعت (الموقع كان مغلقًا طويلًا)، فلا نخمّن نتيجتها.
    const nx = cs.find(c => c.ct > from);
    if (nx && nx.ct - from > 9e5 + 2e3) { s.st = 'ended'; s.end = { k: 'lost', at: nx.ct, px: nx.o }; s.gap = true; return s; }
    for (const c of cs) {
      if (c.ct <= from) continue;
      s.tchk = c.ct;
      s.mfe = Math.max(s.mfe || 0, (c.h - s.px) / risk); s.mae = Math.min(s.mae || 0, (c.l - s.px) / risk);
      const end = (k, px) => { s.st = 'ended'; s.end = { k, at: c.ct, px }; if (s.r1 == null) s.r1 = (px - s.px) / risk; };
      if (c.l <= s.sl) {
        if (s.hi === 0 && c.h >= s.tp[0]) s.amb = true;
        end('sl', s.sl); break;
      }
      if (c.c < s.inv) { if (s.hi === 0 && c.h >= s.tp[0]) s.amb = true; end('inv', c.c); break; }
      for (let k = s.hi; k < s.tp.length; k++) if (c.h >= s.tp[k]) { s.hi = k + 1; s.tpAt[k + 1] = c.ct; if (k === 0 && s.r1 == null) s.r1 = s.rr[0]; } else break;
      if (s.hi === s.tp.length) { end('tp', s.tp[s.tp.length - 1]); break; }
      if (c.ct - s.at > lim) { end('exp', c.c); break; }
    }
    if (s.st === 'active' && !s.late && s.hi === 0 && now - s.at > P.xDelay * (s.dur[0] || 1) * 3600e3) s.late = true;
    return s;
  }

  // إشارة جديدة من تحليل قرر «دخول». at: وقت صدورها، ref: إغلاق آخر شمعة 15m استُخدمت.
  function signal(s, res, ref, now, mk) {
    const p = res.plan;
    return { id: `${s}-${ref}`, s, at: now, ref, px: p.entry, sl: p.sl, inv: p.inv, tp: p.tp, rr: p.rr.map(r2), rrMix: r2(p.rrMix), dur: p.dur, total: Math.round(res.total), sc: [res.s4.v, res.s1.v, res.s15.v, res.q.v].map(v => Math.round(v * 10) / 10),
      tpw: (p.tpw || []).map(tpWhy), scen: res.sc.k, why: res.reason, ver: VERSION, rp: r2(p.riskPct), mk: mk || null, st: 'active', hi: 0, mfe: 0, mae: 0, tpAt: {}, r1: null };
  }

  // لتشغيله على التاريخ: يأخذ شموع 15m المكتملة حتى لحظة معينة ويجمّع 1H و4H منها دون استخدام شمعة غير مكتملة.
  function agg(c15, ms) {
    const out = [], per = ms / 9e5;
    let i = 0;
    while (i < c15.length) {
      const t0 = Math.floor(c15[i].t / ms) * ms;
      let j = i; while (j < c15.length && c15[j].t < t0 + ms) j++;
      const g = c15.slice(i, j);
      if (g.length === per && g[0].t === t0 && g.every((r, k) => !k || r.t - g[k - 1].t === 9e5)) {
        out.push({ t: t0, ct: t0 + ms - 1, o: g[0].o, h: Math.max(...g.map(r => r.h)), l: Math.min(...g.map(r => r.l)), c: g[per - 1].c, v: g.reduce((x, r) => x + r.v, 0), qv: g.reduce((x, r) => x + r.qv, 0), n: g.reduce((x, r) => x + r.n, 0) });
      }
      i = j;
    }
    return out;
  }

  // آخر شموع متصلة بلا فجوة (حتى max)، لأن أي فجوة تقطع صلاحية التحليل قبلها.
  function tail(rows, ms, max) {
    let i = rows.length - 1;
    while (i > 0 && rows[i].t - rows[i - 1].t === ms && rows.length - i < max) i--;
    return rows.slice(Math.max(i, rows.length - max));
  }

  // التوافق/التشابه التاريخي (المواصفات d2 §20 و§37): معلومة مساعدة فقط، ليست بوابة ولا جزءًا من الدرجة ولا تحوّل Not Ready إلى Candidate (d4 §10).
  // تقارن حالة العملة الآن (آخر إغلاق 1H) بحالاتها السابقة هي نفسها على شموع 1H طويلة بثلاث سمات متقطعة: اتجاه 4H (من إغلاقات 4H المبنية من 1H)،
  // واتجاه 1H، وحركة 24 ساعة (قوية صاعدة / هادئة / قوية هابطة بوحدات ATR). ثم تعدّ ما حدث بعد كل حالة مشابهة خلال nSimH ساعة (حركة ذات معنى صعودًا أو هبوطًا أو لا).
  // الساعات المتجاورة في الحالة نفسها تُعدّ حالة واحدة ويُحسب أثر أولها، فلا يتضخم العدد بتكرار متصل. لا تُستخدم إلا شموع مكتملة حتى كل نقطة، فلا تسرب من المستقبل.
  // كل حد هنا تجريبي ولم يُختبر، وقيمة هذا العامل نفسها لم تثبت (d2 §37)؛ لذلك يُخزَّن ويُعرض ولا يؤثر في أي قرار.
  const SIMLAB = { up: '🟢 توافق تاريخي صاعد', down: '🔴 توافق تاريخي هابط', mixed: '🟡 توافق مختلط', na: '⚪ لا يوجد تشابه كافٍ' };
  function similar(rows, P = PD) {
    const H = Math.max(1, Math.round(P.nSimH ?? PD.nSimH)), min = P.nSimMin ?? PD.nSimMin, skew = P.tSimSkew ?? PD.tSimSkew, K = P.tSimK ?? PD.tSimK, MV = P.tSimMv ?? PD.tSimMv;
    const c = tail((rows || []).filter(r => r && r.closed !== false), 36e5, 1500), n = c.length - 1;
    const none = why => ({ st: 'na', n: 0, up: 0, dn: 0, flat: 0, H, hours: c.length, why });
    if (c.length < 260 + H) return none('تاريخ 1H المتصل غير كافٍ (' + c.length + ' ساعة من ' + (260 + H) + ')');
    const cl = c.map(r => r.c), E20 = ema(cl, 20), E50 = ema(cl, 50), A = atr(c, 14), b4 = [];
    for (let i = 0; i < c.length; i++) if (c[i].t % 144e5 === 108e5) b4.push({ i, c: c[i].c });   // آخر ساعة في كل نافذة 4H: إغلاقها هو إغلاق 4H
    const c4 = b4.map(x => x.c), F20 = ema(c4, 20), F50 = ema(c4, 50);
    const dir = (px, a, b, a5) => px > a && a > b && a > a5 ? 1 : px < a && a < b && a < a5 ? -1 : 0;
    const state = new Array(c.length).fill(null);
    for (let i = 54, k = -1; i < c.length; i++) {
      while (k + 1 < b4.length && b4[k + 1].i <= i) k++;
      if (k < 5 || !fin(F50[k]) || !fin(F20[k - 5]) || !fin(E50[i]) || !fin(E20[i - 5]) || !(A[i] > 0)) continue;
      const mv = (cl[i] - cl[i - 24]) / A[i];
      state[i] = { t4: dir(cl[i], F20[k], F50[k], F20[k - 5]), t1: dir(cl[i], E20[i], E50[i], E20[i - 5]), m: mv >= MV ? 1 : mv <= -MV ? -1 : 0 };
    }
    const cur = state[n];
    if (!cur) return none('حالة العملة الحالية غير محسوبة (شموع غير كافية)');
    const th = K * Math.sqrt(H), out = [];
    let last = -1e9;
    for (let i = 0; i <= n - H; i++) {
      const s = state[i];
      if (!s || s.t4 !== cur.t4 || s.t1 !== cur.t1 || s.m !== cur.m) continue;
      if (i - last > H) { const f = (cl[i + H] - cl[i]) / A[i]; out.push(f >= th ? 1 : f <= -th ? -1 : 0); }
      last = i;
    }
    const up = out.filter(v => v > 0).length, dn = out.filter(v => v < 0).length, m = out.length, res = { st: 'na', n: m, up, dn, flat: m - up - dn, H, hours: c.length, cur };
    if (m < min) res.why = 'حالات مشابهة مستقلة قليلة (' + m + ' من ' + min + ')';
    else res.st = up / m >= skew ? 'up' : dn / m >= skew ? 'down' : 'mixed';
    return res;
  }

  // هل تراجع التحليل عند بوابة 4H أو 1H؟ was: آخر حالة محفوظة، prev: آخر نتيجة في الذاكرة (قد تغيب بعد إعادة التحميل)، res: النتيجة الجديدة.
  // من دخول إلى مراقبة/لا صفقة، أو من مراقبة إلى لا صفقة، أو من مراقبة ببوابة متقدمة إلى مراقبة عند بوابة 2 أو 3. تحسّن البوابة أو بقاؤها لا يُعدّ ضعفًا.
  const weakened = (was, prev, res) => ['enter', 'watch'].includes(was) && ['none', 'watch'].includes(res.status) && [2, 3].includes(res.gate)
    && (was === 'enter' || res.status === 'none' || (prev?.status === 'watch' && (prev.gate ?? 0) > res.gate));

  // دورة حياة الإشارة النشطة (المواصفات d2 §26): لا عمر زمني ثابت. تبقى 🟢 فعالة ما دامت بنية 4H و1H سليمة، وتصير 🟡 تحت المراقبة عند ضعف جزئي فيهما،
  // وتنتهي 🔴 عند تغير هيكلي: 4H هابط أو مكسور، أو انعكاس واضح على 1H. تعطل البيانات (na) لا يغيّر شيئًا، ولا تُنهي إشارةً قائمة نتيجةُ 15m أو مساحة الهدف
  // (هذه شروط دخول جديد لا شروط بقاء). نفس القاعدة تُستعمل في الاختبار التاريخي، فيبقى القياس متسقًا مع الموقع الحي.
  function lifecycle(sig, res) {
    if (!sig || sig.st !== 'active' || !res || res.status === 'na') return null;
    if (res.status === 'none' && [2, 3].includes(res.gate)) return { act: 'end', k: 'struct', gate: res.gate, why: res.reason };
    if (res.status === 'watch' && [2, 3].includes(res.gate)) return { act: 'weak', gate: res.gate, why: res.cond ? `${res.reason} — المطلوب: ${res.cond}` : res.reason };
    return { act: 'ok' };
  }
  // إنهاء إشارة بقرار من التحليل (تغير هيكلي أو استبدال) بالسعر اللحظي. إن كان السعر قد بلغ وقف الخسارة (داخل شمعة لم تكتمل بعد فلم يحسمها التتبع)
  // فالنهاية «وقف» بسعر الوقف كما يفعل التتبع، ويُحفظ السعر المرصود (seen) حتى لا يضيع أثر تجاوز الوقف؛ التنفيذ الحقيقي قد يكون أسوأ من −1R.
  function close(sg, k, px, now, extra) {
    const { weak, ...rest } = sg, risk = sg.px - sg.sl;
    if (risk > 0 && px <= sg.sl) return { ...rest, st: 'ended', end: { k: 'sl', at: now, px: sg.sl, seen: px }, r1: rest.r1 ?? -1 };
    return { ...rest, st: 'ended', end: { k, at: now, px, ...extra }, r1: rest.r1 ?? (risk > 0 ? (px - sg.px) / risk : null) };
  }
  // يطبّق القرار على الإشارة ويعيدها جديدة (لا يعدّل الأصل). المركز الأصلي المسجل لا يُمس: يُضاف عليه علم الضعف أو نهاية.
  function applyLife(sg, res, now) {
    const lc = lifecycle(sg, res);
    if (!lc) return { sig: sg, lc: null };
    if (lc.act === 'ok') { if (!sg.weak) return { sig: sg, lc }; const { weak, ...rest } = sg; return { sig: rest, lc }; }
    if (lc.act === 'weak') return { sig: { ...sg, weak: { at: sg.weak?.at ?? now, gate: lc.gate, why: lc.why } }, lc: { ...lc, fresh: !sg.weak } };
    return { sig: close(sg, 'struct', Number.isFinite(res.price) ? res.price : sg.px, now), lc };
  }

  // العملات التي يجب إعادة تحليلها الآن بحدث سعري (المواصفات d2 §22 «تغير هيكلي: إعادة التحليل الكامل»): مراقبة مشددة (صفقة مفتوحة، إشارة نشطة، مفضلة،
  // أو «مراقبة» بشرط ناقص)، وانحرف سعرها الحي عن سعر آخر تحليل بمقدار xEvt × ATR(15m). بينهما فاصل أدنى لكل عملة. الصفر يعطّل. قيمة تجريبية.
  function eventDue(S, LIVE, now, gap = 60e3) {
    const k = S.P?.xEvt;
    if (!(k > 0)) return [];
    const hot = new Set([...(S.trades || []).filter(t => t.st === 'open').map(t => t.s), ...(S.sigs || []).filter(g => g.st === 'active').map(g => g.s), ...Object.keys(S.fav || {}).filter(s => S.fav[s])]);
    for (const s in S.dlast || {}) if (S.dlast[s] === 'watch') hot.add(s);
    LIVE.evtAt ??= {};
    const out = [];
    for (const s of hot) {
      const d = LIVE.da?.[s], p = LIVE.tick?.[s]?.p, a = d?.ind?.a15;
      if (S.mine?.[s] !== 'approved' || !d || d.status === 'na' || !(p > 0) || !(d.price > 0) || !(a > 0) || now - (LIVE.evtAt[s] || 0) < gap) continue;
      if (Math.abs(p - d.price) >= k * a) out.push(s);
    }
    return out;
  }

  // تشغيل التحليل على عملات النطاق: يعيد التحليل عند إغلاق شمعة 15m جديدة فقط، وينشئ الإشارات ويتتبعها. يعيد أحداثًا للتنبيهات.
  function run(S, LIVE, scope, now = Date.now()) {
    const P = S.P, ev = [];
    LIVE.da ??= {}; S.sigs ??= []; S.dlast ??= {}; S.dlog ??= [];
    const pk = JSON.stringify(PI.map(([k]) => P[k])) + P.tLiq;
    const lim = (P.ageDeep ?? 90) * 1e3;
    LIVE.evt ??= {};
    const nw = {};   // فرص دخول على عملات لها إشارة نشطة: تُفحص للاستبدال بعد حسم تتبع القديمة (المواصفات d2 §26)
    for (const s of scope) {
      if (S.mine[s] !== 'approved') continue;
      const q = LIVE.q[s], f = LIVE.f[s];
      // حداثة التحليل العميق حدّها مستقل (ageDeep). أول إطار لا يصلح هو الحالة المانعة وسببها، ولا يُحكم على بقية الأطر بسببه (المواصفات d5 §7).
      const badTf = q ? TFS.find(tf => !BN.usable(q[tf], lim)) : null, okData = !!q && !badTf;
      const liqOk = !!f && f.liq >= P.tLiq;
      const ok = okData && liqOk;
      const bq = badTf && q[badTf];
      const why = !q ? 'لم تصل البيانات بعد' : !okData ? `بيانات ${badTf}: ${bq?.state ?? 'Unavailable'}${bq?.issues?.[0] ? ' — ' + bq.issues[0] : ''}${bq?.last ? ` (آخر شمعة مكتملة قبل ${since(now - bq.last)})` : ''}` : !f ? 'لا توجد ميزات Fast Scan' : !liqOk ? 'السيولة أقل من الحد التجريبي' : '';
      const key = okData ? q['15m'].closed.at(-1).ct : 0, prev = LIVE.da[s], evt = !!LIVE.evt[s];
      if (prev && prev.key === key && prev.pk === pk && prev.ok === ok && !evt) { if (prev.status === 'na' && !okData) prev.reason = why; continue; }
      const res = okData ? analyze({ c15: q['15m'].closed, c1h: q['1h'].closed, c4h: q['4h'].closed, P, price: LIVE.tick[s]?.p, ok, why }) : { v: VERSION, status: 'na', gate: 1, reason: why };
      // تعطل البيانات لا يمحو آخر تحليل صالح: يبقى معروضًا كقديم بوضوح (المواصفات d5 §6)، ولا يُعدَّل سجله.
      if (!okData && prev) { const g = prev.status !== 'na' ? prev : prev.lastGood; if (g) res.lastGood = { status: g.status, total: g.total ?? null, at: g.at, price: g.price ?? null, reason: g.reason || '', cond: g.cond || '', gate: g.gate ?? 0 }; }
      Object.assign(res, { key, pk, ok, at: now });
      delete LIVE.evt[s];
      LIVE.da[s] = res;
      const was = S.dlast[s];
      if (was !== res.status) {
        S.dlast[s] = res.status;
        // ps: نسخة المعلمات التي أنتجت هذا الانتقال، وv: إصدار صيغ التحليل، وtot: الدرجة وقتها، وr: سبب إعادة التحليل (إغلاق شمعة أو حدث سعري) (المواصفات §6).
        S.dlog.push({ s, at: now, from: was || null, to: res.status, gate: res.gate, why: res.cond || res.reason, tot: Number.isFinite(res.total) ? Math.round(res.total) : null, ps: LIVE.ps, v: VERSION, r: evt ? 'event' : 'close', ...(LIVE.sim?.[s] && !LIVE.sim[s].err ? { sm: LIVE.sim[s].st } : {}) }); S.dlog = S.dlog.slice(-800);
        if (was && res.status === 'watch') ev.push({ k: 'watch', s, why: res.cond || res.reason, status: 'watch' });
      }
      // ضعف في صفقة مفتوحة (المواصفات d2 §30): تراجع التحليل عند بوابة 4H أو 1H دون أن يتحقق وقف صفقتك: من دخول إلى مراقبة/لا صفقة،
      // أو من مراقبة إلى لا صفقة، أو من مراقبة عند بوابة متقدمة إلى مراقبة عند بوابة 2 أو 3 (لا تغيّر في الحالة هنا فلا يُسجَّل انتقال). تنبيه مراجعة لا أمر خروج.
      const pos = (S.trades || []).some(t => t.s === s && t.st === 'open') ? 'trade' : (S.sigs || []).some(g => g.s === s && g.st === 'active' && ['yes', 'nodetail'].includes(execOf(S, g.id))) ? 'sig' : null;
      if (okData && pos && weakened(was, prev, res))
        ev.push({ k: 'weak', s, pos, why: res.cond ? `${res.reason} — المطلوب: ${res.cond}` : res.reason, status: res.status, gate: res.gate });
      const act = S.sigs.find(x => x.s === s && x.st === 'active');
      const cool = S.sigs.some(x => x.s === s && x.end && now - x.end.at < 2 * 3600e3);
      if (res.status === 'enter' && !act && !cool && okData) {
        const sg = signal(s, res, key, now, S.ms?.st);
        if (LIVE.ps) sg.ps = LIVE.ps;
        S.sigs.push(sg);
        ev.push({ k: 'new', s, why: sg.why, sig: sg.id, status: 'enter' });
      } else if (res.status === 'enter' && act && okData && res.plan && P.xRepl > 0) nw[s] = { res, key, weak: !!act.weak };
    }
    // تتبع الإشارات النشطة، وتُحسم دائمًا حتى لو خرجت عملتها من النطاق
    // نسخة المعلمات التي حسمت الإشارة تُحفظ مع نهايتها، فنتيجتها تُنسب لما أنتجها.
    // وحالة السوق وقت تسجيل النهاية (mk) تُحفظ أيضًا لتفسير النتيجة بحقيقة مسجلة (المواصفات d2 §31)، ولا تُعدَّل بعد ذلك.
    const stamp = g => {
      if (g.st === 'ended' && g.end) {
        if (LIVE.ps && !g.end.ps) g.end = { ...g.end, ps: LIVE.ps };
        if (!('mk' in g.end)) g.end = { ...g.end, mk: S.ms?.st ?? null };
      }
      return g;
    };
    S.sigs = S.sigs.map(sg => {
      if (sg.st !== 'active') return sg;
      if (S.mine[sg.s] !== 'approved') return stamp({ ...sg, st: 'ended', end: { k: 'rm', at: now, px: sg.px } });
      if (LIVE.bfWait?.[sg.s]) return sg;   // الشموع الناقصة لم تصل (انقطاع): نبقيها نشطة ونعيد المحاولة، ولا نحسمها بتخمين
      const cs = LIVE.bf?.[sg.s] || LIVE.q[sg.s]?.['15m']?.closed;
      if (!cs) return sg;
      const nx = stamp(track(sg, cs, P, now));
      if (nx.st === 'ended') ev.push({ k: 'end', s: sg.s, sig: sg.id, why: nx.end.k, sigObj: nx });
      else if (nx.hi > sg.hi) ev.push({ k: 'chg', s: sg.s, sig: sg.id, why: 'tp' + nx.hi, sigObj: nx });
      else if (nx.late && !sg.late) ev.push({ k: 'late', s: sg.s, sig: sg.id, why: 'late', sigObj: nx });
      return nx;
    });
    // دورة الحياة بعد حسم الشموع: SL أو هدف على شمعة مكتملة هو النتيجة الأصلية ويسبق تقدير البنية (المواصفات d2 §26).
    S.sigs = S.sigs.map(sg => {
      if (sg.st !== 'active' || S.mine[sg.s] !== 'approved') return sg;
      const { sig, lc } = applyLife(sg, LIVE.da?.[sg.s], now);
      if (!lc) return sg;
      if (sig.st === 'ended') { stamp(sig); ev.push({ k: 'end', s: sg.s, sig: sg.id, why: sig.end.k, sigObj: sig }); }
      else if (lc.act === 'weak' && lc.fresh && ['yes', 'nodetail'].includes(execOf(S, sg.id))) ev.push({ k: 'weak', s: sg.s, pos: 'sig', why: lc.why, status: 'watch', gate: lc.gate });
      return sig;
    });
    // فرصة جديدة بعد تغير السوق (المواصفات d2 §26): إشارة قائمة ضعفت أو تغير السوق منذ صدورها، والتحليل الحالي يعطي دخولًا بسيناريو مختلف.
    // تُغلق القديمة بسعر اللحظة (إن لم يحسمها هدف أو وقف أو إبطال أو تغير هيكلي قبل ذلك) وتصدر الجديدة من قراءة الوضع الحالي؛ لا تُعدَّل القديمة لتلائم السعر.
    // تغير السيناريو وحده لا يكفي (وإلا تقلبت الإشارات مع كل شمعة): لا بد من ضعف سابق أو تغير في حالة السوق عن لحظة الإصدار، وبعد الاستبدال تحمل الجديدة حالة السوق الحالية.
    for (const s in nw) {
      const { res, key, weak } = nw[s], old = S.sigs.find(x => x.s === s && x.st === 'active'), id = `${s}-${key}`;
      if (!old || old.ref === key || S.sigs.some(x => x.id === id) || !res.sc || res.sc.k === old.scen) continue;
      if (!weak && !(old.mk && S.ms?.st && old.mk !== S.ms.st)) continue;
      const sg = signal(s, res, key, now, S.ms?.st);
      if (LIVE.ps) sg.ps = LIVE.ps;
      const ended = stamp(close(old, 'repl', Number.isFinite(res.price) ? res.price : old.px, now, { nx: sg.id }));
      S.sigs = S.sigs.map(x => x.id === old.id ? ended : x);
      // السعر تحت وقف القديمة: انتهت بالوقف لا بالاستبدال، ولا تصدر جديدة الآن (تسري مهلة ما بعد الانتهاء كأي وقف).
      if (ended.end.k === 'sl') { ev.push({ k: 'end', s, sig: old.id, why: 'sl', sigObj: ended }); continue; }
      S.sigs.push(sg);
      ev.push({ k: 'end', s, sig: old.id, why: 'repl', sigObj: ended });
      ev.push({ k: 'new', s, why: sg.why, sig: sg.id, status: 'enter' });
    }
    S.sigs = S.sigs.slice(-400);
    return ev;
  }

  // إشارة نشطة غابت عنها شموع لأن الصفحة بقيت مغلقة أطول من نافذة الشموع المجلوبة (نحو 50 ساعة): نجلب الناقص من تاريخ Binance العام
  // بدل إنهائها «ضائعة» بلا نتيجة. إن انقطعت الشبكة تبقى نشطة وتُعاد المحاولة في التحديث التالي. وإن رفض Binance الرمز (محذوف) أو كانت الشموع غير متصلة،
  // يبقى المنطق القديم: ضاعت. تضع النتيجة في LIVE.bf (شموع كاملة لكل رمز) وLIVE.bfWait (رموز تنتظر عودة الشبكة)، ويقرؤهما run.
  async function backfill(S, LIVE, now = Date.now()) {
    const M15 = 9e5, lim = S.P.xTrackDays > 0 ? S.P.xTrackDays * 864e5 : Infinity;
    LIVE.bf = {}; LIVE.bfWait = {};
    for (const g of S.sigs || []) {
      if (g.st !== 'active' || S.mine[g.s] !== 'approved') continue;
      const cs = LIVE.q[g.s]?.['15m']?.closed;
      if (!cs || !cs.length) continue;
      const from = g.tchk ?? g.ref, nx = cs.find(c => c.ct > from);
      if (!nx || nx.ct - from <= M15 + 2e3) continue;                   // لا فجوة: المنطق العادي يكفي
      const until = Math.min(cs[0].t, g.at + lim + 2 * M15);            // لا حاجة لما بعد انتهاء مدة التتبع
      if (until <= from + 1) continue;
      try {
        const part = (await BN.history(g.s, '15m', from + 1, until)).filter(r => r.ct > from && r.ct < now && r.t < cs[0].t);   // endTime شاملة فقد تكرّر أول شمعة في النافذة
        const all = until === cs[0].t ? part.concat(cs) : part;
        const ok = all.length && all[0].ct - from <= M15 + 2e3 && all.every((c, i) => !i || c.t - all[i - 1].t === M15);
        if (ok) LIVE.bf[g.s] = all;
      } catch (e) { if (!e.bad) LIVE.bfWait[g.s] = true; }
    }
  }

  Object.assign(PDEF, PD);
  PINFO.push(...PI);
  return { VERSION, MIN, GATES, SEC, PD, PI, ema, atr, pivots, structure, score4, score1, score15, makePlan, analyze, track, signal, agg, tail, run, backfill, weakened, lifecycle, applyLife, eventDue, tpWhy, zonesTf, similar, SIMLAB, median, mean, SCN, fmt };
})();
