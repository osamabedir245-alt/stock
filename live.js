// المتابعة الحية: بيانات Binance الحقيقية لقائمتك المعتمدة.
// rt: عدّاد إعادة جلب كل زوج وإطار (المحاولات وموعد التالية)، qs: آخر حالة جودة سُجّلت لكل زوج وإطار، evt: عملات ينتظر تحليلها بحدث سعري، sim: نتيجة التوافق/التشابه التاريخي لكل عملة.
const LIVE = { status: 'idle', err: '', updated: 0, tick: {}, series: {}, fail: {}, q: {}, f: {}, sc: {}, da: {}, mkt: null, px: 0, saveErr: false, rt: {}, qs: {}, evt: {}, lk: {}, sim: {} };
// قيم مبدئية للتجربة فقط، لم تُختبر تاريخيًا، ويمكن تعديلها من الإعدادات.
const PDEF = { nMove: 16, nVol: 16, nRecent: 4, nBase: 96, nActR: 4, nActB: 96, tMove: 2, tVr: 1.5, tAc: 30, tVol: 1.2, tLiq: 1e6, tExt: 15, tExtV: 5, nCtx: 4, nCtxB: 24,
  nFresh: 50, nPrev: 50, nExtra: 20, tDormant: 0.3, tNear: 0.7, tGood: 3, tAuto: 3, nBest: 5,
  ageFast: 90, ageDeep: 90, ageSig: 60, rtBase: 20, rtCap: 600,
  tMkt: 0.5, tSurge: 10, tSurgeShare: 0.2 };
// ترتيب الحقول هنا هو ترتيب صفحة الإعدادات؛ الصفر يعطّل ما يُذكر أنه يُعطَّل بالصفر (حد التذبذب، حد التطرف بالتذبذب، التوسع التلقائي، إعادة التحليل بالحدث).
const PINFO = [
  ['nMove', 'N_move: عدد شموع 15m لقياس الحركة', 'Fast Scan'], ['nVol', 'N_volatility: نافذة التذبذب'],
  ['nRecent', 'N_volume_recent: نافذة الحجم الحديث (شموع)'], ['nBase', 'N_volume_baseline: نافذة خط أساس الحجم (شموع)'],
  ['nActR', 'N_activity_recent: نافذة النشاط الحديث (عدد الصفقات)'], ['nActB', 'N_activity_baseline: نافذة خط أساس النشاط'],
  ['tMove', 'T_movement: الحركة % بالقيمة المطلقة'], ['tVr', 'T_volume_ratio: نسبة الحجم'],
  ['tAc', 'T_activity_change: تغير عدد الصفقات %'], ['tVol', 'T_volatility: وسيط مدى الشمعة % (0 يعطّل هذا الشرط)'],
  ['tLiq', 'T_liquidity: حجم 24 ساعة بالدولار'], ['tExt', 'T_extreme: حركة متطرفة %'], ['tExtV', 'T_extreme (تذبذب): وسيط مدى الشمعة المتطرف % (0 يعطّله)'],
  ['nCtx', 'سياق 1H: عدد شموع 1H لقياس امتداد الحركة (معلومة مساعدة فقط)'], ['nCtxB', 'سياق 1H: نافذة خط أساس حجم 1H'],
  ['nFresh', 'N_fresh: عدد الجديدة من «لم تُحلل» في نافذة اليوم', 'الدورة اليومية'], ['nPrev', 'N_previous: عدد السابقة التي ما زالت تستحق المتابعة'],
  ['nExtra', 'N_extra: حجم الدفعة الإضافية'], ['tDormant', 'T_dormant: قوة نشاط تحتها تُعدّ العملة خاملة'],
  ['tNear', 'T_near: قوة نشاط فوقها تُعدّ العملة قريبة من حد Fast Scan'],
  ['tGood', 'التوسع التلقائي: أقل عدد من أعضاء النافذة في «دخول» أو «تحت المراقبة» يُعدّ نتيجة جيدة (0 يعطّل التوسع التلقائي)'],
  ['tAuto', 'التوسع التلقائي: أقصى عدد دفعات إضافية في اليوم'],
  ['ageFast', 'أقصى تأخر لبيانات Fast Scan (ثوانٍ بعد موعد إغلاق الشمعة)', 'جودة البيانات وإعادة المحاولة'], ['ageDeep', 'أقصى تأخر لبيانات التحليل العميق (ثوانٍ)'],
  ['ageSig', 'أقصى تأخر لبيانات مراقبة الإشارة والصفقة (ثوانٍ)'], ['rtBase', 'أول فاصل لإعادة جلب بيانات فشل جلبها (ثوانٍ، يتضاعف)'], ['rtCap', 'أقصى فاصل بين محاولات إعادة الجلب (ثوانٍ)'],
  ['tMkt', 'حالة السوق: نسبة العملات التي تحدد صعود السوق أو هبوطه على 4H (0 إلى 1)', 'حالة السوق'], ['tSurge', 'علامة الاندفاع الواسع: تغير 24 ساعة % لعد العملة مندفعة'],
  ['tSurgeShare', 'علامة الاندفاع الواسع: نسبة العملات المندفعة التي تُظهر العلامة (0 إلى 1)'],
  ['nBest', 'أقل عدد صفقات مغلقة لعملة قبل دخولها «أفضل العملات أداءً»', 'الإحصائيات'],
];
// طبقة جودة البيانات (المواصفات d5 §8 و§9): سجل تغيرات الحالة، وسياسة إعادة المحاولة المحدودة، وأولوية الإصلاح. منفصلة عن واجهة الموقع لتُختبر وحدها.
const DQ = {
  GIVEUP: 6 * 3600,   // ثوانٍ: رمز رفضته Binance لا يُعاد طلبه قبل ذلك
  // كل تغير في حالة زوج وإطار يُسجَّل (الزوج والإطار والمصدر ووقت الفحص ووقت آخر شمعة ووقت الاستلام ورموز المشكلة والشموع الناقصة وعدد المحاولات والقرار الناتج).
  // فحص لا يغيّر الحالة لا يُكرَّر لأنه لا يضيف معلومة؛ وأول فحص صالح لا يُسجَّل أيضًا. يعيد السجل المضاف أو null.
  log(S, s, tf, q, ser, ps = null, now = Date.now()) {
    const key = s + '|' + tf, prev = LIVE.qs[key];
    LIVE.qs[key] = q.state;
    if (prev === q.state || (prev === undefined && q.state === 'Valid')) return null;
    const e = { s, tf, at: now, from: prev ?? null, to: q.state, mkt: q.last ?? null, rcv: ser?.received ?? null, codes: q.codes || [], miss: q.miss || 0,
      rt: LIVE.rt[key]?.n || 0, dec: q.state === 'Valid' ? 'resumed' : 'blocked', why: String(q.issues?.[0] || '').slice(0, 120), prov: ser?.provider || 'binance', ps };
    S.qlog.push(e); S.qlog = S.qlog.slice(-600);
    return e;
  },
  // الفاصل (بالثواني) يتضاعف من rtBase حتى rtCap فلا حلقة بلا نهاية؛ والرمز المرفوض GIVEUP.
  wait: (P, n, bad) => bad ? DQ.GIVEUP : Math.min(P.rtCap, P.rtBase * 2 ** (Math.max(1, n) - 1)),
  fail(s, tf, e, P, now = Date.now()) {
    const key = s + '|' + tf, n = (LIVE.rt[key]?.n || 0) + 1, bad = !!e?.bad;
    return LIVE.rt[key] = { n, bad, err: String(e?.message || e || '').slice(0, 80), at: now, next: now + DQ.wait(P, n, bad) * 1e3 };
  },
  ok(s, tf) { delete LIVE.rt[s + '|' + tf]; },
  due(s, tf, now = Date.now()) { const r = LIVE.rt[s + '|' + tf]; return !r || now >= r.next; },
  // أولوية الإصلاح: صفقاتك المفتوحة وإشاراتك النشطة (0)، ثم المفضلة والمراقبة (1)، ثم نافذة اليوم (2)، ثم بقية الفحص العام (3).
  prio(S, hot, win, s) { return hot.has(s) ? 0 : S.fav?.[s] || LIVE.da?.[s]?.status === 'watch' ? 1 : win.has(s) ? 2 : 3; },
};
const NEED = { '1h': 48, '4h': 42 };
const QS = { Valid: 'cand', Delayed: 'warn', Incomplete: 'warn', Insufficient: 'warn', Invalid: 'none', Unavailable: 'none' };
const NOTE = { review: 'لا تدخل التحليل حتى تعتمدها', excluded: 'قرارك', external: 'للبحث فقط' };

const price = v => v == null ? '—' : num(v.toLocaleString('en-US', { maximumSignificantDigits: 6 }));
const big = v => v == null ? '—' : num('$' + new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(v));
const signed = (v, d = 1) => v == null ? '—' : `<span class="n ${v > 0 ? 'up' : v < 0 ? 'dn' : ''}">${(v > 0 ? '+' : '') + v.toFixed(d)}%</span>`;
const clock = t => t ? new Date(t).toLocaleTimeString('ar-u-nu-latn', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '—';
const mine = (S, k) => Object.keys(S.mine).filter(s => S.mine[s] === k);
// عند تعطل البيانات تُعرض آخر حالة معروفة مع بيان أنها قديمة (المواصفات d5 §6)، ولا تُمحى.
const scanSt = s => { const x = LIVE.sc[s]; return x ? `<span class="st ${SCAN[x.st][1]}">${SCAN[x.st][0]}</span>${x.last && SCAN[x.last] ? ` <span class="muted">· آخر حالة قديمة: ${SCAN[x.last][0]}</span>` : ''}` : '<span class="muted">جارٍ الفحص</span>'; };
const qSt = q => q ? `<span class="st ${QS[q.state]}">${q.state}</span>` : '—';
const change = s => { const t = LIVE.tick[s]; return t && t.o ? signed(100 * (t.p - t.o) / t.o, 2) : '—'; };
// السعر والتغير داخل عناصر يحدّثها main.js في مكانها كل بضع ثوانٍ دون إعادة رسم الصفحة.
const pxs = s => `<span data-px="${esc(s)}">${price(LIVE.tick[s]?.p)}</span>`;
// data-lchg (وليس data-chg): الأخيرة مفتاح معالج تغيير عناصر الإدخال (الفرز، تبديل التنبيهات)، وتحديث السعر الحي يكتب innerHTML فيفرغ القائمة المنسدلة إن اشتركا.
const chg = s => `<span data-lchg="${esc(s)}">${change(s)}</span>`;
const star = (S, s) => `<button class="star" data-act="fav" data-a="${esc(s)}" aria-pressed="${!!S.fav?.[s]}" aria-label="${S.fav?.[s] ? 'إزالة' : 'إضافة'} ${esc(s)} ${S.fav?.[s] ? 'من' : 'إلى'} المفضلة" title="المفضلة: تُحلَّل تحليلًا عميقًا دائمًا وتصلك تنبيهاتها">★</button>`;
const deepCell = s => { const d = LIVE.da?.[s], g = d?.lastGood;
  return d ? `${st(d.status)}${d.total != null ? ' ' + num(Math.round(d.total)) : ''}${g ? ` <span class="muted">· آخر تحليل صالح (قديم): ${STATUS[g.status]}${g.total != null ? ' ' + Math.round(g.total) : ''}</span>` : ''}` : '<span class="muted">—</span>'; };
const addForm = () => `<form class="row" id="add">
  <input type="text" id="sym-in" name="sym" placeholder="رمز أو أكثر، مثل: ABC XYZ" aria-label="رموز العملات" autocomplete="off" dir="ltr" required>
  <button class="pri">إضافة إلى المعتمدة</button></form>`;
const msg = S => S.msg ? `<p class="note" role="status">${esc(S.msg)}</p>` : '';
const pending = S => Object.keys(HALAL).filter(s => S.mine[s] === 'external');
const review = S => !pending(S).length ? '' : `<div class="note row"><span>عملات من قوائم الفرز الشرعي بانتظار مراجعتك: ${num(pending(S).length)}</span>
  <button class="pri" data-review>راجعها واعتمدها</button></div>`;
const down = () => LIVE.status !== 'down' ? '' : `<p class="note" role="status"><b>تعذر الاتصال بـ Binance.</b> ${esc(LIVE.err)}
  النسخة المنشورة على claude.ai لا تسمح بالاتصال بمواقع خارجية؛ للبيانات الحية افتح ملف index.html من جهازك.</p>`;

// حالة السوق: سياق للقراءة وليست قرارًا (المواصفات d2 §19). الأساس 4H: حصة عملاتك المعتمدة التي في اتجاه صاعد (السعر فوق EMA20 وهي فوق EMA50 وميلها موجب)
// أو هابط (العكس). 1H يُنذر مبكرًا ببداية تحول دون تغيير الحالة المعتمدة فورًا، و15m ليس له دور هنا. وإن غابت شموع 4H عن عدد كافٍ من العملات
// اعتُمد اتساع تغير 24 ساعة بدلًا منها وذُكر ذلك. علامة الاندفاع الواسع: حصة ملحوظة من العملات تتجاوز حركتها حدًا غير اعتيادي في 24 ساعة؛ تُسجَّل ولا تُعدّ
// تعريفًا نهائيًا لـBull Run أو Bear Market (يحتاج اختبارًا). كل الحدود تجريبية في الإعدادات. وتُسجَّل تغيّرات الحالة منذ بدء التشغيل في S.mlog.
const MKT = (() => {
  const LAB = { rising: 'صاعد', falling: 'هابط', mixed: 'جانبي / مختلط' }, MIN_N = 8;
  const share = (a, n) => n ? +(a / n).toFixed(3) : null;
  // اتجاه عملة على إطار من شموعها المكتملة وسعرها الحي: 1 صاعد، -1 هابط، 0 جانبي، null إن لم تكفِ الشموع.
  function trend(c, p) {
    if (!c || c.length < 55) return null;
    const cl = c.map(r => r.c), e20 = DEEP.ema(cl, 20), e50 = DEEP.ema(cl, 50), n = cl.length - 1, px = p > 0 ? p : cl[n], slope = e20[n] - e20[n - 5];
    return px > e20[n] && e20[n] > e50[n] && slope > 0 ? 1 : px < e20[n] && e20[n] < e50[n] && slope < 0 ? -1 : 0;
  }
  const side = (u, d, n, th) => n >= MIN_N && u / n >= th && u > d ? 'rising' : n >= MIN_N && d / n >= th && d > u ? 'falling' : 'mixed';
  const TAG = v => v == null ? null : v > 0 ? 'rising' : v < 0 ? 'falling' : 'mixed';
  function breadth(S, L) {
    const coins = Object.keys(S.mine).filter(s => S.mine[s] === 'approved'), P = S.P || {};
    const th = P.tMkt ?? PDEF.tMkt, sg = P.tSurge ?? PDEF.tSurge, ss = P.tSurgeShare ?? PDEF.tSurgeShare;
    const ch = coins.filter(s => L.tick[s]?.o > 0).map(s => 100 * (L.tick[s].p - L.tick[s].o) / L.tick[s].o);
    const t4 = [], t1 = [], okq = (q, k) => q?.[k] && (q[k].state === 'Valid' || q[k].state === 'Delayed');
    for (const s of coins) {
      const q = L.q?.[s], p = L.tick[s]?.p, a = okq(q, '4h') ? trend(q['4h'].closed, p) : null, b = okq(q, '1h') ? trend(q['1h'].closed, p) : null;
      if (a != null) t4.push(a);
      if (b != null) t1.push(b);
    }
    const n = ch.length, n4 = t4.length, n1 = t1.length;
    if (n < MIN_N && n4 < MIN_N) return null;
    const up4 = t4.filter(v => v > 0).length, dn4 = t4.filter(v => v < 0).length, up1 = t1.filter(v => v > 0).length, dn1 = t1.filter(v => v < 0).length;
    const med = n ? DEEP.median(ch) : 0, sh = n ? ch.filter(c => c > 0).length / n : 0, su = ch.filter(c => c >= sg).length, cr = ch.filter(c => c <= -sg).length;
    const r24 = sh >= 0.6 && med > 0.5 ? 'rising' : sh <= 0.4 && med < -0.5 ? 'falling' : 'mixed', basis = n4 >= MIN_N ? '4h' : '24h';
    return { n, up: ch.filter(c => c > 2).length, dn: ch.filter(c => c < -2).length, med, share: sh, r24, basis, raw: basis === '4h' ? side(up4, dn4, n4, th) : r24,
      n4, up4, dn4, n1, up1, dn1, raw1: n1 >= MIN_N ? side(up1, dn1, n1, th) : null, su, cr, surge: n && su / n >= ss ? 'up' : n && cr / n >= ss ? 'down' : null };
  }
  function btc(L) { const c = L.q?.BTC?.['4h']?.closed; return TAG(trend(c, L.tick?.BTC?.p)); }
  const rec = (b, now, from, to) => ({ at: now, from, to, n: b.basis === '4h' ? b.n4 : b.n, up4: b.basis === '4h' ? share(b.up4, b.n4) : null, dn4: b.basis === '4h' ? share(b.dn4, b.n4) : null,
    up1: share(b.up1, b.n1), dn1: share(b.dn1, b.n1), su: b.su, cr: b.cr });
  const note = (S, r) => { (S.mlog ??= []).push(r); S.mlog = S.mlog.slice(-200); };
  // لا تتغير الحالة المعتمدة إلا بعد 3 تحديثات متتالية تؤيد الجديدة، حتى لا تتذبذب حول الحد. تُسجَّل كل حالة معتمدة وأول حالة منذ بدء التشغيل.
  function tick(S, L, ev, now) {
    const b = breadth(S, L);
    L.mkt = b ? { ...b, btc: btc(L), early: null } : null;
    if (!b) return;
    const m = S.ms;
    if (!m) { S.ms = { st: b.raw, since: now, n: 0, c: b.raw }; note(S, rec(b, now, null, b.raw)); return; }
    L.mkt.early = b.raw1 && b.raw1 !== m.st && b.raw1 !== b.raw ? b.raw1 : null;   // إنذار مبكر من 1H: يخالف الحالة المعتمدة وقراءة 4H معًا، ولا يغيّر الحالة المعتمدة
    if (b.raw === m.st) { m.n = 0; m.c = b.raw; return; }
    m.n = m.c === b.raw ? m.n + 1 : 1; m.c = b.raw;
    if (m.n >= 3) { ev.push({ k: 'mkt', from: m.st, to: b.raw }); note(S, rec(b, now, m.st, b.raw)); S.ms = { st: b.raw, since: now, n: 0, c: b.raw }; }
  }
  return { LAB, breadth, btc, trend, tick };
})();
const mktStrip = S => {
  const m = LIVE.mkt;
  if (!m) return '';
  const cls = { rising: 'up', falling: 'dn', mixed: '' }, s = S.ms?.st || m.raw, h4 = m.basis === '4h', P = S.P || PDEF;
  const log = (S.mlog || []).slice(-12).reverse().map(e => kv(when(e.at), `${e.from ? MKT.LAB[e.from] + ' ← ' : 'أول حالة مسجلة: '}<b>${MKT.LAB[e.to]}</b>${e.up4 != null ? ` <span class="muted">· صاعدة ${pct(e.up4)} / هابطة ${pct(e.dn4)} على 4H</span>` : ''}`)).join('');
  return `<div class="card mkt"><h3>حالة السوق <span class="muted">· سياق للقراءة وليس قرارًا</span></h3>
    <div class="kvs2">${kv(h4 ? 'الحالة (أساسها 4H)' : 'الحالة (اتساع 24 ساعة: شموع 4H غير كافية)', `<span class="${cls[s]}">${MKT.LAB[s]}</span>`)}
      ${h4 ? kv('اتجاه 4H صاعد', `${num(m.up4)} من ${num(m.n4)}`) + kv('اتجاه 4H هابط', `${num(m.dn4)} من ${num(m.n4)}`) : ''}
      ${m.early ? kv('إنذار مبكر من 1H', `<span class="${cls[m.early]}">يتجه إلى «${MKT.LAB[m.early]}»</span> <span class="muted">· لم تتغير الحالة المعتمدة</span>`) : ''}
      ${m.surge ? kv('اندفاع واسع', `<span class="${m.surge === 'up' ? 'up' : 'dn'}">${num(m.surge === 'up' ? m.su : m.cr)} من ${num(m.n)} عملة ${m.surge === 'up' ? 'ارتفعت' : 'انخفضت'} ≥ ${num(P.tSurge)}% في 24 ساعة</span>`) : ''}
      ${kv('ترتفع أكثر من 2% (24 س)', `${num(m.up)} من ${num(m.n)}`)}${kv('تنخفض أكثر من 2% (24 س)', `${num(m.dn)} من ${num(m.n)}`)}
      ${kv('وسيط تغير 24 ساعة', signed(m.med, 2))}${m.btc ? kv('BTC على 4H', `<span class="${cls[m.btc]}">${MKT.LAB[m.btc]}</span>`) : ''}</div>
    <p class="muted" style="margin:8px 0 0">تتغير الحالة بعد 3 تحديثات متتالية تؤيد الجديدة. 1H يُنذر ولا يغيّرها، و15m لا دخل له. علامة الاندفاع تسجيل فقط وليست تعريفًا نهائيًا لـBull Run أو Bear Market، وتحتاج اختبارًا.</p>
    ${log ? `<details><summary>سجل حالات السوق منذ بدء التشغيل · ${num((S.mlog || []).length)}</summary><div class="sub">${log}</div></details>` : ''}</div>`;
};

// ملخص الرئيسية (المواصفات d1 §3 وd2 §33): صفقاتك المفتوحة وإشاراتك النشطة وملخص اليوم وأفضل الفرص الحالية. للقراءة فقط، والتفاصيل داخل صفحة العملة.
const homeDash = S => {
  const open = JR.open(S), act = (S.sigs || []).filter(g => g.st === 'active'), now = Date.now(), day = CYC.dayKey(now), da = LIVE.da || {};
  const w = S.win?.day === day ? S.win : null, ms = w ? w.members.filter(m => S.mine[m.s] === 'approved') : [];
  const today = t => !!t && CYC.dayKey(t) === day, dn = k => ms.filter(m => da[m.s]?.status === k).length;
  const closedToday = (S.trades || []).filter(t => t.st === 'closed' && today(t.exitAt)), netToday = closedToday.reduce((x, t) => x + (JR.final(t)?.usd ?? 0), 0);
  const link = s => `<a href="#pair-${esc(s.toLowerCase())}">${sym(s)}</a>`;
  const tr = open.length ? open.slice(0, 6).map(t => kv(`${link(t.s)}<br><span class="muted">دخول ${price(t.px)} · ${t.sl ? 'وقف ' + price(t.sl) : 'بلا وقف'}</span>`, `<span data-pl="${esc(t.id)}">${JR.plHtml(S, t.id)}</span>`)).join('')
    : '<p class="muted">لا توجد صفقات مفتوحة. تُسجَّل صفقاتك من صفحة الصفقات بما نفذته أنت، والموقع لا ينفذ أي أمر.</p>';
  const sg = act.length ? act.slice(0, 5).map(g => kv(`${link(g.s)}${g.weak ? ' <span class="st watch">🟡 ضعف</span>' : ''}<br><span class="muted">${esc(EXEC[execOf(S, g.id)])}</span>`, num(Math.round(g.total) + ' / 100'))).join('')
    : '<p class="muted">لا توجد إشارات تجريبية نشطة.</p>';
  const cardTr = `<div class="card"><h3>صفقاتي المفتوحة · ${num(open.length)}</h3>${tr}${open.length > 6 ? `<p class="muted">و${num(open.length - 6)} أخرى في <a href="#trades">الصفقات</a>.</p>` : ''}
    <h3 style="margin-top:16px">إشاراتي النشطة · ${num(act.length)} <span class="muted">· تجريبية</span></h3>${sg}<p style="margin:10px 0 0"><a href="#trades">كل الصفقات والإشارات ←</a></p></div>`;
  const nk = t => ms.filter(m => m.t === t).length, un = AL.unread(S);
  const cardDay = `<div class="card"><h3>ملخص اليوم</h3>${w ? kv('نافذة الدورة', `${num(ms.length)} <span class="muted">· ${num(nk('f'))} جديدة · ${num(nk('p'))} سابقة${nk('x') ? ' · ' + num(nk('x')) + ' إضافية' : ''}</span>`)
      + kv('Candidate في النافذة', num(ms.filter(m => LIVE.sc[m.s]?.st === 'candidate').length))
      + kv('التحليل العميق للنافذة', `دخول ${num(dn('enter'))} · مراقبة ${num(dn('watch'))} · لا صفقة ${num(dn('none'))}${dn('na') ? ' · غير مؤهلة ' + num(dn('na')) : ''}`)
      : '<p class="muted">لم تُبنَ نافذة اليوم بعد.</p>'}
    ${kv('إشارات صدرت اليوم', num((S.sigs || []).filter(g => today(g.at)).length))}${kv('إشارات انتهت اليوم', num((S.sigs || []).filter(g => g.end && today(g.end.at)).length))}
    ${kv('صفقاتي المغلقة اليوم', closedToday.length ? `${num(closedToday.length)} · <span class="n ${netToday > 0 ? 'up' : netToday < 0 ? 'dn' : ''}">${(netToday > 0 ? '+' : '') + netToday.toFixed(2)} USDT</span>` : num(0))}
    ${kv('تنبيهات غير مقروءة', un ? `<a href="#alerts">${num(un)}</a>` : num(0))}</div>`;
  const opp = Object.keys(S.mine).filter(s => S.mine[s] === 'approved' && ['enter', 'watch'].includes(da[s]?.status))
    .sort((a, b) => (da[b].status === 'enter') - (da[a].status === 'enter') || (da[b].total ?? 0) - (da[a].total ?? 0) || (a < b ? -1 : 1));
  const cardOpp = `<div class="card"><h3>أفضل الفرص الحالية <span class="muted">· تجريبي، وضع الظل</span></h3>
    ${opp.length ? opp.slice(0, 5).map(s => { const d = da[s]; return kv(`<a href="#coin-${esc(s.toLowerCase())}">${sym(s)}</a> ${st(d.status)}<br><span class="muted">${esc(d.cond || d.reason || '')}</span>`, d.total != null ? num(Math.round(d.total)) : '—'); }).join('')
      + (opp.length > 5 ? `<p class="muted">و${num(opp.length - 5)} أخرى في تصفية «تحليل عميق».</p>` : '')
      : '<p class="muted">لا توجد فرصة الآن. وهذا طبيعي: عدد الفرص نتيجة للسوق ولا يُفرض على النظام.</p>'}
    <p class="muted" style="margin:10px 0 0">الترتيب بالدرجة ضمن المؤهلة فقط، ولا يتجاوز البوابات. لم يثبت تاريخيًا أن التحليل العميق يتفوق على الدخول العشوائي.</p></div>`;
  return `<div class="grid" style="margin-top:16px">${cardOpp}${cardTr}${cardDay}</div>`;
};

const FLT = { all: 'الكل', candidate: 'Candidate', fav: 'المفضلة', win: 'نافذة اليوم', deep: 'تحليل عميق', notready: 'Not Ready' };
const SORT = { rank: 'الأولوية (Candidate أولًا)', chg: '24 ساعة: الأعلى', chgA: '24 ساعة: الأدنى', vr: 'نسبة الحجم', mv: 'الحركة المطلقة', liq: 'السيولة', sym: 'الاسم' };

Object.assign(V, {
  home(S) {
    const list = mine(S, 'approved');
    const welcome = S.welcome ? `<div class="note"><p><b>أهلًا بك.</b> هذه نسختك الخاصة من الموقع: قوائمك وإعداداتك وسجلاتك تُحفظ في هذا المتصفح فقط ولا تُشارك مع أحد.
      لا توجد عملات معتمدة حتى تعتمدها بنفسك؛ قوائم الفرز الشرعي المنشورة تظهر في «مصدر خارجي» للبحث فقط، والتطبيق لا يصدر حكمًا شرعيًا، والاعتماد قرارك بعد مراجعة المصدر.</p>
      <button data-act="welcome">فهمت، أخفِ هذه الرسالة</button></div>` : '';
    const head = `<h1>الرئيسية</h1>
      <p class="lead">أسعار ونشاط عملاتك المعتمدة من بيانات Binance Spot العامة، للقراءة فقط وبلا مفاتيح. Fast Scan يحدد من يستحق التحليل العميق، ولا يصدر إشارة شراء.</p>${welcome}${down()}${review(S)}`;
    if (!list.length) return `${head}<div class="hero"><div class="slab"><div><div class="big">${num(0)}</div><p>عملة معتمدة حتى الآن</p></div></div>
      <div class="card"><h2 style="margin-top:0">ابدأ بقائمتك</h2><p>اكتب رموز العملات التي راجعتها واعتمدتها، وسيتحقق الموقع من وجودها على Binance ثم يتابعها.</p>${addForm()}${msg(S)}</div></div>`;
    const n = k => list.filter(s => LIVE.sc[s]?.st === k).length;
    const winSet = new Set((S.win?.members || []).map(m => m.s));
    const pred = { all: () => true, candidate: s => LIVE.sc[s]?.st === 'candidate', fav: s => S.fav?.[s], win: s => winSet.has(s),
      deep: s => ['enter', 'watch'].includes(LIVE.da?.[s]?.status), notready: s => LIVE.sc[s]?.st === 'notready' };
    const flt = pred[S.flt] ? S.flt : 'all', sort = SORT[S.sort] ? S.sort : 'rank';
    const rank = s => ({ candidate: 0, notready: 1, unavailable: 2 })[LIVE.sc[s]?.st] ?? 3;
    const chv = s => { const t = LIVE.tick[s]; return t?.o ? (t.p - t.o) / t.o : -Infinity; };
    const cmp = { rank: (a, b) => rank(a) - rank(b) || (LIVE.f[b]?.vr ?? 0) - (LIVE.f[a]?.vr ?? 0), chg: (a, b) => chv(b) - chv(a), chgA: (a, b) => chv(a) - chv(b),
      vr: (a, b) => (LIVE.f[b]?.vr ?? -1) - (LIVE.f[a]?.vr ?? -1), mv: (a, b) => Math.abs(LIVE.f[b]?.mv ?? -1) - Math.abs(LIVE.f[a]?.mv ?? -1),
      liq: (a, b) => (LIVE.f[b]?.liq ?? -1) - (LIVE.f[a]?.liq ?? -1), sym: (a, b) => a < b ? -1 : 1 }[sort];
    const shown = list.filter(pred[flt]).sort(cmp);
    const rows = shown.map(s => ({ go: 'pair-' + s.toLowerCase(), cells: [
      star(S, s) + ' ' + sym(s), pxs(s), chg(s), scanSt(s), signed(LIVE.f[s]?.mv, 2),
      LIVE.f[s]?.vr == null ? '—' : num('×' + LIVE.f[s].vr.toFixed(2)), deepCell(s), qSt(LIVE.q[s]?.['15m'])] }));
    const count = k => k === 'all' ? list.length : list.filter(pred[k]).length;
    return `${head}${msg(S)}
        <div class="slab strip"><div><div class="big">${num(n('candidate'))}</div><p>Candidate الآن: تستحق التحليل العميق، وليست إشارة شراء</p></div>
          <div class="kvs">${kv('Not Ready', num(n('notready')))}${kv('Unavailable', num(n('unavailable')))}${kv('آخر تحديث', clock(LIVE.updated))}</div></div>
        ${mktStrip(S)}${homeDash(S)}
        <div class="row" role="group" aria-label="تصفية الجدول" style="margin-top:22px">${Object.entries(FLT).map(([k, v]) =>
          `<button data-act="flt" data-a="${k}" aria-pressed="${k === flt}">${v} · ${num(count(k))}</button>`).join('')}
          <label class="inl" for="sort-in">الترتيب</label><select id="sort-in" data-chg="sort">${Object.entries(SORT).map(([k, v]) => `<option value="${k}"${k === sort ? ' selected' : ''}>${v}</option>`).join('')}</select></div>
        ${table('stack', ['العملة', 'السعر', '24 ساعة', 'Fast Scan', `الحركة ${num(S.P.nMove * 15 / 60)}س`, 'نسبة الحجم', 'التحليل العميق', 'بيانات 15m'], rows,
          flt === 'fav' ? 'لا توجد عملات في مفضلتك: اضغط ★ بجانب أي عملة لتحليلها تحليلًا عميقًا دائمًا وتلقي تنبيهاتها.' : 'لا توجد عملات تطابق هذا التصفية الآن.')}
      <p class="muted" style="margin-top:14px">الحدود المستخدمة تجريبية ويمكنك تعديلها من <a href="#prefs">الإعدادات</a> أو معايرتها بالتاريخ من <a href="#calib">المعايرة</a>. التحليل العميق يعمل في الظل على نافذة اليوم والمفضلة وإشاراتك وصفقاتك المفتوحة، ولم يثبت تاريخيًا أنه يتفوق على الدخول العشوائي.</p>`;
  },

  lists(S) {
    const all = mine(S, S.tab), q = (S.q || '').trim().toLowerCase();
    const shown = all.filter(s => !q || s.toLowerCase().includes(q) || (HALAL[s]?.name || '').toLowerCase().includes(q));
    const rows = shown.map(s => ({ go: S.tab === 'approved' ? 'pair-' + s.toLowerCase() : null, cells: [
      sym(s) + (HALAL[s] ? `<br><span class="muted">${esc(HALAL[s].name)}</span>` : ''),
      S.tab === 'approved' ? pxs(s) : S.tab === 'excluded' ? `<input type="text" data-chg="xr" data-s="${esc(s)}" value="${esc(S.xr?.[s] || '')}" maxlength="120" placeholder="سبب الاستبعاد بكلماتك (اختياري)" aria-label="سبب استبعاد ${esc(s)}">` : halalNote(s) || NOTE[S.tab],
      Object.keys(LISTS).filter(k => k !== S.tab).map(k => `<button data-move="${esc(s)}" data-to="${k}">${LISTS[k]}</button>`).join(' ')] }));
    return `<h1>قوائم العملات</h1>
      <p class="lead">ما تضيفه بنفسك يُعتبر معتمدًا لأنك راجعته. يتحقق الموقع فقط من وجود زوج Spot مقابل USDT على Binance، ولا يحكم على العملة شرعيًا.</p>
      ${addForm()}${msg(S)}
      <div class="row" role="group" aria-label="القوائم">${Object.entries(LISTS).map(([k, v]) =>
        `<button data-tab="${k}" aria-pressed="${k === S.tab}">${v} · ${num(mine(S, k).length)}</button>`).join('')}</div>
      ${S.tab === 'external' && pending(S).length ? `<div class="note" style="margin-bottom:14px">
        <p>التصنيف الشرعي هنا من الجهة المذكورة بجانب كل عملة، وليس من هذا التطبيق. وبين العلماء خلاف في حكم العملات المشفرة، وبعض المصادر مواقع تجارية وليست هيئات شرعية. راجع المصدر ثم اعتمد ما تطمئن إليه.</p>
        <button class="pri" data-approve-all>اعتماد الكل: ${num(pending(S).length)}</button></div>` : ''}
      ${all.length > 8 ? `<div class="row"><input type="search" id="q-in" placeholder="ابحث بالرمز أو الاسم" aria-label="بحث في القائمة" value="${esc(S.q || '')}" dir="ltr" autocomplete="off"></div>` : ''}
      ${table('stack', ['العملة', S.tab === 'approved' ? 'السعر' : S.tab === 'excluded' ? 'سبب الاستبعاد' : 'المصدر', 'نقل إلى'], rows, q ? 'لا توجد نتائج مطابقة.' : 'هذه القائمة فارغة.')}
      ${mine(S, 'approved').length ? '<p style="margin-top:14px"><button data-copy>نسخ رموز القائمة المعتمدة</button></p>' : ''}
      <p class="muted" style="margin-top:10px">أفضل العملات أداءً تُحسب من صفقاتك الحقيقية المغلقة وبعد عدد كافٍ منها لكل عملة: <a href="#stats">الإحصائيات</a>.${S.tab === 'excluded' ? ' سبب الاستبعاد يُحفظ عندك فقط ولا يؤثر في أي حساب.' : ''}</p>`;
  },

  pair(S, s) {
    if (!S.mine[s]) return `<a class="back" href="#lists">→ قوائم العملات</a><h1>هذه العملة ليست في قوائمك</h1>`;
    const t = LIVE.tick[s], f = LIVE.f[s], P = S.P, qs = LIVE.q[s] || {}, tf = ['15m', '1h', '4h'].includes(S.ctf) ? S.ctf : '15m';
    const act = (S.sigs || []).find(x => x.s === s && x.st === 'active'), open = (S.trades || []).filter(x => x.s === s && x.st === 'open');
    const lv = [];
    if (act) lv.push({ p: act.sl, t: 'SL إشارة', c: 'sl' }, ...act.tp.map((p, i) => ({ p, t: 'TP' + (i + 1), c: 'tp' })), { p: act.px, t: 'دخول الإشارة', c: 'en' });
    for (const x of open) { lv.push({ p: x.px, t: 'دخولي', c: 'en' }); if (x.sl) lv.push({ p: x.sl, t: 'وقفي', c: 'sl' }); (x.tp || []).forEach((p, i) => lv.push({ p, t: 'هدفي ' + (i + 1), c: 'tp' })); }
    const rows = LIVE.series[s]?.[tf]?.rows;
    const chart = rows ? CH.candles(rows, { n: tf === '4h' ? 90 : 96, ema: [20, 50], lv, tf, name: s + '/USDT' }) : '<p class="muted">لم تصل شموع هذا الإطار بعد.</p>';
    const feats = f ? [
      ['الحركة الحديثة', signed(f.mv, 2), `آخر ${P.nMove} شمعة 15m · الحد ±${P.tMove}%`],
      ['التذبذب', f.rng == null ? '—' : num(f.rng.toFixed(2) + '%'), `وسيط مدى الشمعة لآخر ${P.nVol} شمعة${P.tVol > 0 ? ` · الحد ${P.tVol}%` : ''}`],
      ['نسبة الحجم', f.vr == null ? '—' : num('×' + f.vr.toFixed(2)), `آخر ${P.nRecent} شموع مقابل ${P.nBase} قبلها · الحد ×${P.tVr}`],
      ['تغير النشاط', signed(f.ac), `عدد الصفقات: آخر ${P.nActR} شموع مقابل ${P.nActB} قبلها · الحد +${P.tAc}%`],
      ['السيولة التقريبية', big(f.liq), `حجم آخر 24 ساعة · الحد ${big(P.tLiq)}`],
      ['حركة متطرفة', f.flag ? 'نعم' : 'لا', `تحذير فقط عند ±${P.tExt}%${P.tExtV > 0 ? ` أو وسيط مدى ≥ ${P.tExtV}%` : ''} · لا ترفض العملة`],
      ['سياق 1H', f.h1 ? (f.h1.x ? 'يمتد' : 'لا يمتد') : '—', f.h1 ? `حركة ${signed(f.h1.mv, 2)} خلال ${P.nCtx} شموع 1H${f.h1.vr == null ? '' : ' · حجم ×' + f.h1.vr.toFixed(2)} · معلومة مساعدة لا تغيّر الحالة` : 'تظهر عندما تصبح بيانات 1H صالحة'],
    ].map(([a, b, c]) => `<div class="card"><h3>${a}</h3><div class="fig">${b}</div><p class="muted">${c}</p></div>`).join('') : '<p class="note">تظهر الميزات عندما تصبح بيانات 15m صالحة.</p>';
    const late = q => q?.late > 0 ? (q.late < 90e3 ? Math.round(q.late / 1e3) + ' ث' : Math.round(q.late / 60e3) + ' د') : '—';
    const tfs = ['15m', '1h', '4h'].map(x => { const q = qs[x], r = LIVE.rt[s + '|' + x];
      return { cells: [num(x), qSt(q), q ? num(q.count + ' / ' + q.need) : '—', clock(q?.last && q.last + 1), late(q), q?.miss ? num(q.miss) : '—',
        r ? `${num(r.n)}${r.bad ? ' (رمز مرفوض)' : ''}` : '—', esc(q?.issues.join('، ') || '—')] }; });
    const qlg = S.qlog.filter(e => e.s === s).slice(-8).reverse().map(e => ({ cells: [when(e.at), num(e.tf), e.from || 'أول فحص', e.to, esc(e.why || '—'), e.rt ? num(e.rt) : '—'] }));
    const log = S.log.filter(e => e.s === s).slice(-20).reverse().map(e => ({ cells: [when(e.at),
      e.from ? SCAN[e.from][0] : 'أول فحص', SCAN[e.to][0], esc(e.why)] }));
    const d = LIVE.da?.[s];
    const deep = d ? `<div class="card"><h3>التحليل العميق <span class="muted">· تجريبي</span></h3><p>${st(d.status)}${d.total != null ? ` <b>${num(Math.round(d.total) + ' / 100')}</b>` : ''}</p>
        <p class="muted">${esc(d.cond || d.reason || '')}</p><p><a href="#coin-${s.toLowerCase()}">تفاصيل الدرجة والبوابات والخطة ←</a></p></div>`
      : `<div class="card"><h3>التحليل العميق</h3><p class="muted">لا يعمل إلا على نافذة اليوم والمفضلة وإشاراتك وصفقاتك المفتوحة. أضف العملة إلى المفضلة بنجمة ★ ليبدأ تحليلها.</p></div>`;
    return `<a class="back" href="#home">→ كل العملات</a><h1>${sym(s)} ${star(S, s)}</h1>
      <p>${scanSt(s)} <span class="muted">${esc(LIVE.sc[s]?.why ?? '')}</span></p>
      ${HALAL[s] ? `<p class="muted">${halalNote(s)}</p>` : ''}${down()}
      <div class="hero">
        <div class="slab"><div><div class="big price">${pxs(s)}</div><p>آخر سعر · ${chg(s)} خلال 24 ساعة</p></div>
          <div>${kv('أعلى 24 ساعة', price(t?.h))}${kv('أدنى 24 ساعة', price(t?.l))}${kv('حجم 24 ساعة', big(t?.qv))}</div></div>
        <div class="card"><div class="row" role="group" aria-label="إطار الشموع">${['15m', '1h', '4h'].map(x => `<button data-act="ctf" data-a="${x}" aria-pressed="${x === tf}">${x}</button>`).join('')}
          <span class="muted">EMA20 متصل · EMA50 متقطع${act || open.length ? ' · خطوط الدخول والوقف والأهداف' : ''}</span></div>${chart}</div>
      </div>
      <div class="row" style="margin-top:14px"><button data-act="tnew" data-a="${esc(s)}">سجّل صفقة على ${esc(s)}</button></div>
      <div class="grid" style="margin-top:6px">${deep}</div>
      <h2>ميزات Fast Scan</h2><div class="grid">${feats}</div>
      <h2>جودة البيانات</h2>${table('stack', ['الإطار', 'الحالة', 'شموع مكتملة', 'آخر إغلاق', 'التأخر', 'ناقصة', 'إعادة الجلب', 'ملاحظات'], tfs, '')}
      <details><summary>تغيرات جودة البيانات لهذه العملة (${num(S.qlog.filter(e => e.s === s).length)})</summary>${table('stack', ['الوقت', 'الإطار', 'من', 'إلى', 'السبب', 'محاولات'], qlg, 'لم تتغير حالة بيانات هذه العملة منذ بدأ التسجيل.')}</details>
      <h2>سجل الفحص</h2>${table('stack', ['الوقت', 'من', 'إلى', 'السبب'], log, 'لا توجد انتقالات مسجلة بعد.')}
      <p><a href="#hist-${s.toLowerCase()}">السجل الدائم لهذه العملة ←</a> <span class="muted">قراراتك وكل انتقالاتها وإشاراتها وصفقاتك، بلا سقف عدد</span></p>`;
  },

  prefs(S) {
    const B = { idle: 'لم يبدأ', connecting: 'جارٍ الاتصال', ok: 'متصل', down: 'غير متصل' };
    return `<h1>الإعدادات</h1>
      <p class="lead">معلمات Fast Scan والدورة اليومية والتحليل العميق. القيم المبدئية للتجربة فقط ولم تُختبر تاريخيًا؛ عدّلها كما تريد، أو اختبرها على التاريخ من <a href="#calib">المعايرة</a>. أرقام الدورة تسري عند بناء النافذة التالية أو بإعادة بناء نافذة اليوم.</p>
      <form id="params" class="card">${PINFO.map(([k, label, group], i) => (group ? `<h3 style="margin:${i ? 20 : 0}px 0 4px">${group}</h3>` : '') +
        `<label class="kv" for="p-${k}"><span>${label}</span><input type="number" id="p-${k}" name="${k}" value="${S.P[k]}" step="any" min="0" required></label>`).join('')}
        <div class="row" style="margin:14px 0 0"><button class="pri">حفظ وإعادة الفحص</button><button type="button" data-pdef>القيم المبدئية</button></div></form>
      <h2>مصدر البيانات</h2>
      <div class="card">${kv('المصدر', 'Binance Spot — بيانات عامة')}${kv('مفاتيح API', 'غير مطلوبة')}${kv('تنفيذ أوامر', 'لا يوجد')}${kv('الحالة', B[LIVE.status])}${kv('آخر تحديث للسعر', clock(LIVE.px || LIVE.updated))}</div>
      ${V.backup(S)}`;
  },
});

Object.assign(ACT, {
  fav(c, d) { const f = c.S.fav; if (f[d.a]) delete f[d.a]; else f[d.a] = true; c.refresh(); },   // المفضلة تُحلَّل تحليلًا عميقًا دائمًا وتصل تنبيهاتها
  flt(c, d) { c.S.flt = FLT[d.a] ? d.a : 'all'; },
  ctf(c, d) { c.S.ctf = ['15m', '1h', '4h'].includes(d.a) ? d.a : '15m'; },
});
CHG.sort = (c, t) => { c.S.sort = SORT[t.value] ? t.value : 'rank'; };
// سبب استبعاد عملة بكلمات المستخدم نفسه: اختياري، يُحفظ فورًا دون إعادة رسم الصفحة.
CHG.xr = (c, t) => { const s = t.dataset.s, v = String(t.value || '').trim().slice(0, 120); if (!/^[A-Z0-9]{1,20}$/.test(s || '') || !c.S.mine[s]) return 'skip'; c.S.xr ??= {}; if (v) c.S.xr[s] = v; else delete c.S.xr[s]; c.save(); return 'skip'; };
