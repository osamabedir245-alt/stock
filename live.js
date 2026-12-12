// المتابعة الحية: بيانات Binance الحقيقية لقائمتك المعتمدة.
const LIVE = { status: 'idle', err: '', updated: 0, tick: {}, series: {}, fail: {}, q: {}, f: {}, sc: {}, da: {}, mkt: null, px: 0, saveErr: false };
// قيم مبدئية للتجربة فقط، لم تُختبر تاريخيًا، ويمكن تعديلها من الإعدادات.
const PDEF = { nMove: 16, nVol: 16, nRecent: 4, nBase: 96, tMove: 2, tVr: 1.5, tAc: 30, tLiq: 1e6, tExt: 15,
  nFresh: 50, nPrev: 50, nExtra: 20, tDormant: 0.3, tNear: 0.7 };
const PINFO = [
  ['nMove', 'N_move: عدد شموع 15m لقياس الحركة', 'Fast Scan'], ['nVol', 'N_volatility: نافذة التذبذب'],
  ['nRecent', 'نافذة النشاط الحديث (شموع)'], ['nBase', 'N_volume_baseline: نافذة خط الأساس (شموع)'],
  ['tMove', 'T_movement: الحركة % بالقيمة المطلقة'], ['tVr', 'T_volume_ratio: نسبة الحجم'],
  ['tAc', 'T_activity_change: تغير عدد الصفقات %'], ['tLiq', 'T_liquidity: حجم 24 ساعة بالدولار'], ['tExt', 'T_extreme: حركة متطرفة %'],
  ['nFresh', 'N_fresh: عدد الجديدة من «لم تُحلل» في نافذة اليوم', 'الدورة اليومية'], ['nPrev', 'N_previous: عدد السابقة التي ما زالت تستحق المتابعة'],
  ['nExtra', 'N_extra: حجم الدفعة الإضافية'], ['tDormant', 'T_dormant: قوة نشاط تحتها تُعدّ العملة خاملة'],
  ['tNear', 'T_near: قوة نشاط فوقها تُعدّ العملة قريبة من حد Fast Scan'],
];
const NEED = { '1h': 48, '4h': 42 };
const QS = { Valid: 'cand', Delayed: 'warn', Incomplete: 'warn', Insufficient: 'warn', Invalid: 'none', Unavailable: 'none' };
const NOTE = { review: 'لا تدخل التحليل حتى تعتمدها', excluded: 'قرارك', external: 'للبحث فقط' };

const price = v => v == null ? '—' : num(v.toLocaleString('en-US', { maximumSignificantDigits: 6 }));
const big = v => v == null ? '—' : num('$' + new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(v));
const signed = (v, d = 1) => v == null ? '—' : `<span class="n ${v > 0 ? 'up' : v < 0 ? 'dn' : ''}">${(v > 0 ? '+' : '') + v.toFixed(d)}%</span>`;
const clock = t => t ? new Date(t).toLocaleTimeString('ar-u-nu-latn', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '—';
const mine = (S, k) => Object.keys(S.mine).filter(s => S.mine[s] === k);
const scanSt = s => { const x = LIVE.sc[s]; return x ? `<span class="st ${SCAN[x.st][1]}">${SCAN[x.st][0]}</span>` : '<span class="muted">جارٍ الفحص</span>'; };
const qSt = q => q ? `<span class="st ${QS[q.state]}">${q.state}</span>` : '—';
const change = s => { const t = LIVE.tick[s]; return t && t.o ? signed(100 * (t.p - t.o) / t.o, 2) : '—'; };
// السعر والتغير داخل عناصر يحدّثها main.js في مكانها كل بضع ثوانٍ دون إعادة رسم الصفحة.
const pxs = s => `<span data-px="${esc(s)}">${price(LIVE.tick[s]?.p)}</span>`;
const chg = s => `<span data-chg="${esc(s)}">${change(s)}</span>`;
const star = (S, s) => `<button class="star" data-act="fav" data-a="${esc(s)}" aria-pressed="${!!S.fav?.[s]}" aria-label="${S.fav?.[s] ? 'إزالة' : 'إضافة'} ${esc(s)} ${S.fav?.[s] ? 'من' : 'إلى'} المفضلة" title="المفضلة: تُحلَّل تحليلًا عميقًا دائمًا وتصلك تنبيهاتها">★</button>`;
const deepCell = s => { const d = LIVE.da?.[s]; return d ? `${st(d.status)}${d.total != null ? ' ' + num(Math.round(d.total)) : ''}` : '<span class="muted">—</span>'; };
const addForm = () => `<form class="row" id="add">
  <input type="text" id="sym-in" name="sym" placeholder="رمز أو أكثر، مثل: ABC XYZ" aria-label="رموز العملات" autocomplete="off" dir="ltr" required>
  <button class="pri">إضافة إلى المعتمدة</button></form>`;
const msg = S => S.msg ? `<p class="note" role="status">${esc(S.msg)}</p>` : '';
const pending = S => Object.keys(HALAL).filter(s => S.mine[s] === 'external');
const review = S => !pending(S).length ? '' : `<div class="note row"><span>عملات من قوائم الفرز الشرعي بانتظار مراجعتك: ${num(pending(S).length)}</span>
  <button class="pri" data-review>راجعها واعتمدها</button></div>`;
const down = () => LIVE.status !== 'down' ? '' : `<p class="note" role="status"><b>تعذر الاتصال بـ Binance.</b> ${esc(LIVE.err)}
  النسخة المنشورة على claude.ai لا تسمح بالاتصال بمواقع خارجية؛ للبيانات الحية افتح ملف index.html من جهازك.</p>`;

// حالة السوق: سياق للقراءة وليست قرارًا (المواصفات §19). اتساع العملات المعتمدة خلال 24 ساعة، وحالة BTC على 4H إن كانت معتمدة.
const MKT = (() => {
  const LAB = { rising: 'صاعد', falling: 'هابط', mixed: 'مختلط' };
  function breadth(S, L) {
    const ch = Object.keys(S.mine).filter(s => S.mine[s] === 'approved' && L.tick[s]?.o > 0).map(s => 100 * (L.tick[s].p - L.tick[s].o) / L.tick[s].o);
    if (ch.length < 8) return null;
    const med = DEEP.median(ch), share = ch.filter(c => c > 0).length / ch.length;
    return { n: ch.length, up: ch.filter(c => c > 2).length, dn: ch.filter(c => c < -2).length, med, share,
      raw: share >= 0.6 && med > 0.5 ? 'rising' : share <= 0.4 && med < -0.5 ? 'falling' : 'mixed' };
  }
  function btc(L) {
    const c = L.q.BTC?.['4h']?.closed;
    if (!c || c.length < 55) return null;
    const cl = c.map(r => r.c), e20 = DEEP.ema(cl, 20), e50 = DEEP.ema(cl, 50), n = cl.length - 1, p = L.tick.BTC?.p ?? cl[n], slope = e20[n] - e20[n - 5];
    return p > e20[n] && e20[n] > e50[n] && slope > 0 ? 'rising' : p < e20[n] && e20[n] < e50[n] && slope < 0 ? 'falling' : 'mixed';
  }
  // لا تتغير الحالة المعتمدة إلا بعد 3 تحديثات متتالية تؤيد الجديدة، حتى لا تتذبذب حول الحد.
  function tick(S, L, ev, now) {
    const b = breadth(S, L);
    L.mkt = b ? { ...b, btc: btc(L) } : null;
    if (!b) return;
    const m = S.ms;
    if (!m) { S.ms = { st: b.raw, since: now, n: 0, c: b.raw }; return; }
    if (b.raw === m.st) { m.n = 0; m.c = b.raw; return; }
    m.n = m.c === b.raw ? m.n + 1 : 1; m.c = b.raw;
    if (m.n >= 3) { ev.push({ k: 'mkt', from: m.st, to: b.raw }); S.ms = { st: b.raw, since: now, n: 0, c: b.raw }; }
  }
  return { LAB, breadth, btc, tick };
})();
const mktStrip = S => {
  const m = LIVE.mkt;
  if (!m) return '';
  const cls = { rising: 'up', falling: 'dn', mixed: '' };
  const s = S.ms?.st || m.raw;
  return `<div class="card mkt"><h3>حالة السوق <span class="muted">· سياق للقراءة وليس قرارًا</span></h3>
    <div class="kvs2">${kv('اتساع العملات المعتمدة', `<span class="${cls[s]}">${MKT.LAB[s]}</span>`)}${kv('ترتفع أكثر من 2%', `${num(m.up)} من ${num(m.n)}`)}${kv('تنخفض أكثر من 2%', `${num(m.dn)} من ${num(m.n)}`)}
      ${kv('وسيط تغير 24 ساعة', signed(m.med, 2))}${m.btc ? kv('BTC على 4H', `<span class="${cls[m.btc]}">${MKT.LAB[m.btc]}</span>`) : ''}</div></div>`;
};

const FLT = { all: 'الكل', candidate: 'Candidate', fav: 'المفضلة', win: 'نافذة اليوم', deep: 'تحليل عميق', notready: 'Not Ready' };
const SORT = { rank: 'الأولوية (Candidate أولًا)', chg: '24 ساعة: الأعلى', chgA: '24 ساعة: الأدنى', vr: 'نسبة الحجم', mv: 'الحركة المطلقة', liq: 'السيولة', sym: 'الاسم' };

Object.assign(V, {
  home(S) {
    const list = mine(S, 'approved');
    const welcome = S.welcome ? `<div class="note"><p><b>أهلًا بك.</b> هذه نسختك الخاصة من الموقع: قوائمك وإعداداتك وسجلاتك تُحفظ في هذا المتصفح فقط ولا تُشارك مع أحد.
      لا توجد عملات معتمدة حتى تعتمدها بنفسك؛ قوائم الفرز الشرعي المنشورة تظهر في «مصدر خارجي» للبحث فقط، والتطبيق لا يصدر حكمًا شرعيًا، والاعتماد قرارك بعد مراجعة المصدر.</p>
      <button data-act="welcome">فهمت، أخفِ هذه الرسالة</button></div>` : '';
    const head = `<h1>متابعة عملاتك</h1>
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
        ${mktStrip(S)}
        <div class="row" role="group" aria-label="تصفية الجدول" style="margin-top:16px">${Object.entries(FLT).map(([k, v]) =>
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
      S.tab === 'approved' ? pxs(s) : S.tab === 'excluded' ? NOTE.excluded : halalNote(s) || NOTE[S.tab],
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
      ${table('stack', ['العملة', S.tab === 'approved' ? 'السعر' : S.tab === 'excluded' ? 'ملاحظة' : 'المصدر', 'نقل إلى'], rows, q ? 'لا توجد نتائج مطابقة.' : 'هذه القائمة فارغة.')}
      ${mine(S, 'approved').length ? '<p style="margin-top:14px"><button data-copy>نسخ رموز القائمة المعتمدة</button></p>' : ''}`;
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
      ['التذبذب', num(f.rng.toFixed(2) + '%'), `وسيط مدى الشمعة لآخر ${P.nVol} شمعة`],
      ['نسبة الحجم', f.vr == null ? '—' : num('×' + f.vr.toFixed(2)), `آخر ${P.nRecent} شموع مقابل ${P.nBase} قبلها · الحد ×${P.tVr}`],
      ['تغير النشاط', signed(f.ac), `متوسط عدد الصفقات · الحد +${P.tAc}%`],
      ['السيولة التقريبية', big(f.liq), `حجم آخر 24 ساعة · الحد ${big(P.tLiq)}`],
      ['حركة متطرفة', f.flag ? 'نعم' : 'لا', `تحذير فقط عند ±${P.tExt}% · لا ترفض العملة`],
    ].map(([a, b, c]) => `<div class="card"><h3>${a}</h3><div class="fig">${b}</div><p class="muted">${c}</p></div>`).join('') : '<p class="note">تظهر الميزات عندما تصبح بيانات 15m صالحة.</p>';
    const tfs = ['15m', '1h', '4h'].map(x => { const q = qs[x]; return { cells: [num(x), qSt(q), q ? num(q.count + ' / ' + q.need) : '—', clock(q?.last && q.last + 1), esc(q?.issues.join('، ') || '—')] }; });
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
      <h2>جودة البيانات</h2>${table('stack', ['الإطار', 'الحالة', 'شموع مكتملة', 'آخر إغلاق', 'ملاحظات'], tfs, '')}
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
