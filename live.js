// المتابعة الحية: بيانات Binance الحقيقية لقائمتك المعتمدة.
const LIVE = { status: 'idle', err: '', updated: 0, tick: {}, series: {}, fail: {}, q: {}, f: {}, sc: {} };
// قيم مبدئية للتجربة فقط، لم تُختبر تاريخيًا، ويمكن تعديلها من الإعدادات.
const PDEF = { nMove: 16, nVol: 16, nRecent: 4, nBase: 96, tMove: 2, tVr: 1.5, tAc: 30, tLiq: 1e6, tExt: 15 };
const PINFO = [
  ['nMove', 'N_move: عدد شموع 15m لقياس الحركة'], ['nVol', 'N_volatility: نافذة التذبذب'],
  ['nRecent', 'نافذة النشاط الحديث (شموع)'], ['nBase', 'N_volume_baseline: نافذة خط الأساس (شموع)'],
  ['tMove', 'T_movement: الحركة % بالقيمة المطلقة'], ['tVr', 'T_volume_ratio: نسبة الحجم'],
  ['tAc', 'T_activity_change: تغير عدد الصفقات %'], ['tLiq', 'T_liquidity: حجم 24 ساعة بالدولار'], ['tExt', 'T_extreme: حركة متطرفة %'],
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
const addForm = () => `<form class="row" id="add">
  <input type="text" id="sym-in" name="sym" placeholder="رمز أو أكثر، مثل: ABC XYZ" aria-label="رموز العملات" autocomplete="off" dir="ltr" required>
  <button class="pri">إضافة إلى المعتمدة</button></form>`;
const msg = S => S.msg ? `<p class="note" role="status">${esc(S.msg)}</p>` : '';
const pending = S => Object.keys(HALAL).filter(s => S.mine[s] === 'external');
const review = S => !pending(S).length ? '' : `<div class="note row"><span>عملات من قوائم الفرز الشرعي بانتظار مراجعتك: ${num(pending(S).length)}</span>
  <button class="pri" data-review>راجعها واعتمدها</button></div>`;
const down = () => LIVE.status !== 'down' ? '' : `<p class="note" role="status"><b>تعذر الاتصال بـ Binance.</b> ${esc(LIVE.err)}
  النسخة المنشورة على claude.ai لا تسمح بالاتصال بمواقع خارجية؛ للبيانات الحية افتح ملف index.html من جهازك.</p>`;

function spark(v) {
  if (!v || v.length < 2) return '<p class="muted">لا توجد بيانات كافية للرسم بعد.</p>';
  const lo = Math.min(...v), hi = Math.max(...v), W = 400, H = 120;
  const pts = v.map((c, i) => `${(i / (v.length - 1) * W).toFixed(1)},${(H - 4 - (hi === lo ? (H - 8) / 2 : (c - lo) / (hi - lo) * (H - 8))).toFixed(1)}`).join(' ');
  return `<svg class="spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="منحنى إغلاقات 15m">
    <polyline points="${pts}" fill="none" stroke="currentColor" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>
    <p class="muted">إغلاقات شموع 15m المكتملة لآخر 24 ساعة · أدنى ${price(lo)} · أعلى ${price(hi)}</p>`;
}

Object.assign(V, {
  home(S) {
    const list = mine(S, 'approved');
    const head = `<h1>متابعة عملاتك</h1>
      <p class="lead">أسعار ونشاط عملاتك المعتمدة من بيانات Binance Spot العامة، للقراءة فقط وبلا مفاتيح. Fast Scan يحدد من يستحق التحليل العميق، ولا يصدر إشارة شراء.</p>${down()}${review(S)}`;
    if (!list.length) return `${head}<div class="hero"><div class="slab"><div><div class="big">${num(0)}</div><p>عملة معتمدة حتى الآن</p></div></div>
      <div class="card"><h2 style="margin-top:0">ابدأ بقائمتك</h2><p>اكتب رموز العملات التي راجعتها واعتمدتها، وسيتحقق الموقع من وجودها على Binance ثم يتابعها.</p>${addForm()}${msg(S)}</div></div>`;
    const n = k => list.filter(s => LIVE.sc[s]?.st === k).length;
    const rank = s => ({ candidate: 0, notready: 1, unavailable: 2 })[LIVE.sc[s]?.st] ?? 3;
    const rows = [...list].sort((a, b) => rank(a) - rank(b) || (LIVE.f[b]?.vr ?? 0) - (LIVE.f[a]?.vr ?? 0)).map(s => ({ go: 'pair-' + s.toLowerCase(), cells: [
      sym(s), price(LIVE.tick[s]?.p), change(s), scanSt(s), signed(LIVE.f[s]?.mv, 2),
      LIVE.f[s]?.vr == null ? '—' : num('×' + LIVE.f[s].vr.toFixed(2)), qSt(LIVE.q[s]?.['15m'])] }));
    return `${head}${msg(S)}<div class="hero">
        <div class="slab"><div><div class="big">${num(n('candidate'))}</div><p>Candidate الآن: تستحق التحليل العميق، وليست إشارة شراء</p></div>
          <div>${kv('Not Ready', num(n('notready')))}${kv('Unavailable', num(n('unavailable')))}${kv('آخر تحديث', clock(LIVE.updated))}</div></div>
        ${table('stack', ['العملة', 'السعر', '24 ساعة', 'Fast Scan', `الحركة ${num(S.P.nMove * 15 / 60)}س`, 'نسبة الحجم', 'بيانات 15m'], rows, '')}
      </div>
      <p class="muted" style="margin-top:14px">الحدود المستخدمة تجريبية ويمكنك تعديلها من <a href="#prefs">الإعدادات</a>. التحليل العميق والـ100 نقطة لا يعملان على البيانات الحقيقية حتى تكتمل معادلاتهما.</p>`;
  },

  lists(S) {
    const all = mine(S, S.tab), q = (S.q || '').trim().toLowerCase();
    const shown = all.filter(s => !q || s.toLowerCase().includes(q) || (HALAL[s]?.name || '').toLowerCase().includes(q));
    const rows = shown.map(s => ({ go: S.tab === 'approved' ? 'pair-' + s.toLowerCase() : null, cells: [
      sym(s) + (HALAL[s] ? `<br><span class="muted">${esc(HALAL[s].name)}</span>` : ''),
      S.tab === 'approved' ? price(LIVE.tick[s]?.p) : S.tab === 'excluded' ? NOTE.excluded : halalNote(s) || NOTE[S.tab],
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
    const t = LIVE.tick[s], f = LIVE.f[s], P = S.P, qs = LIVE.q[s] || {};
    const closes = LIVE.series[s]?.['15m']?.rows.filter(r => r.closed).slice(-96).map(r => r.c);
    const feats = f ? [
      ['الحركة الحديثة', signed(f.mv, 2), `آخر ${P.nMove} شمعة 15m · الحد ±${P.tMove}%`],
      ['التذبذب', num(f.rng.toFixed(2) + '%'), `وسيط مدى الشمعة لآخر ${P.nVol} شمعة`],
      ['نسبة الحجم', f.vr == null ? '—' : num('×' + f.vr.toFixed(2)), `آخر ${P.nRecent} شموع مقابل ${P.nBase} قبلها · الحد ×${P.tVr}`],
      ['تغير النشاط', signed(f.ac), `متوسط عدد الصفقات · الحد +${P.tAc}%`],
      ['السيولة التقريبية', big(f.liq), `حجم آخر 24 ساعة · الحد ${big(P.tLiq)}`],
      ['حركة متطرفة', f.flag ? 'نعم' : 'لا', `تحذير فقط عند ±${P.tExt}% · لا ترفض العملة`],
    ].map(([a, b, c]) => `<div class="card"><h3>${a}</h3><div class="fig">${b}</div><p class="muted">${c}</p></div>`).join('') : '<p class="note">تظهر الميزات عندما تصبح بيانات 15m صالحة.</p>';
    const tfs = ['15m', '1h', '4h'].map(tf => { const q = qs[tf]; return { cells: [num(tf), qSt(q), q ? num(q.count + ' / ' + q.need) : '—', clock(q?.last && q.last + 1), esc(q?.issues.join('، ') || '—')] }; });
    const log = S.log.filter(e => e.s === s).slice(-20).reverse().map(e => ({ cells: [num(new Date(e.at).toLocaleString('ar-u-nu-latn', { dateStyle: 'short', timeStyle: 'short' })),
      e.from ? SCAN[e.from][0] : 'أول فحص', SCAN[e.to][0], esc(e.why)] }));
    return `<a class="back" href="#home">→ كل العملات</a><h1>${sym(s)}</h1>
      <p>${scanSt(s)} <span class="muted">${esc(LIVE.sc[s]?.why ?? '')}</span></p>
      ${HALAL[s] ? `<p class="muted">${halalNote(s)}</p>` : ''}${down()}
      <div class="hero">
        <div class="slab"><div><div class="big price">${price(t?.p)}</div><p>آخر سعر · ${change(s)} خلال 24 ساعة</p></div>
          <div>${kv('أعلى 24 ساعة', price(t?.h))}${kv('أدنى 24 ساعة', price(t?.l))}${kv('حجم 24 ساعة', big(t?.qv))}</div></div>
        <div class="card">${spark(closes)}</div>
      </div>
      <h2>ميزات Fast Scan</h2><div class="grid">${feats}</div>
      <h2>جودة البيانات</h2>${table('stack', ['الإطار', 'الحالة', 'شموع مكتملة', 'آخر إغلاق', 'ملاحظات'], tfs, '')}
      <h2>سجل الفحص</h2>${table('stack', ['الوقت', 'من', 'إلى', 'السبب'], log, 'لا توجد انتقالات مسجلة بعد.')}
      <p class="note" style="margin-top:16px">التحليل العميق (4H و1H و15m والـ100 نقطة والبوابات) لا يعمل على البيانات الحقيقية حتى تكتمل معادلاته وتُختبر تاريخيًا.</p>`;
  },

  prefs(S) {
    const B = { idle: 'لم يبدأ', connecting: 'جارٍ الاتصال', ok: 'متصل', down: 'غير متصل' };
    return `<h1>الإعدادات</h1>
      <p class="lead">معلمات Fast Scan من المواصفات التقنية. القيم المبدئية للتجربة فقط ولم تُختبر تاريخيًا؛ عدّلها كما تريد.</p>
      <form id="params" class="card">${PINFO.map(([k, label]) =>
        `<label class="kv" for="p-${k}"><span>${label}</span><input type="number" id="p-${k}" name="${k}" value="${S.P[k]}" step="any" min="0" required></label>`).join('')}
        <div class="row" style="margin:14px 0 0"><button class="pri">حفظ وإعادة الفحص</button><button type="button" data-pdef>القيم المبدئية</button></div></form>
      <h2>مصدر البيانات</h2>
      <div class="card">${kv('المصدر', 'Binance Spot — بيانات عامة')}${kv('مفاتيح API', 'غير مطلوبة')}${kv('تنفيذ أوامر', 'لا يوجد')}${kv('الحالة', B[LIVE.status])}</div>
      <p class="muted" style="margin-top:14px">قائمتك وإعداداتك محفوظة في هذا المتصفح فقط. انسخ رموز قائمتك من صفحة القوائم إن أردت الاحتفاظ بها.</p>
      <button data-reset>إعادة بيانات العرض التجريبي</button>`;
  },
});
