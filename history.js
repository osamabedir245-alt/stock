// عرض السجل الدائم: بطاقة حالة القاعدة في الإعدادات، وصفحة سجل كل عملة. القراءة من IndexedDB غير متزامنة،
// فتُرسم حاضنة ثم تُملأ بعد الرسم (AFTER). كل نص قادم من القاعدة يمر عبر esc.
const HV = (() => {
  const HOW = { baseline: 'عند أول تسجيل (تاريخه الأصلي غير معروف)', user: 'بقرارك', bulk: 'اعتماد جماعي', import: 'استيراد نسخة احتياطية' };
  const SYMRE = /^[A-Z0-9]{1,20}$/, ROWS = 60;
  // لغة ar تضع علامة اتجاه (U+200F) بين أجزاء التاريخ فيتشوش ترتيبه في الجداول؛ نحذفها ونعزل التاريخ باتجاه LTR.
  const at = t => t ? '<bdi dir="ltr" class="n">' + esc(new Date(t).toLocaleString('ar-u-nu-latn', { dateStyle: 'short', timeStyle: 'short' }).replace(/\u200f/g, '')) + '</bdi>' : '—';
  const day = t => t ? new Date(t).toLocaleDateString('ar-u-nu-latn', { dateStyle: 'medium' }) : '—';
  const bytes = n => n == null ? '—' : n < 1e6 ? Math.round(n / 1e3) + ' كيلوبايت' : n < 1e9 ? (n / 1e6).toFixed(1) + ' ميغابايت' : (n / 1e9).toFixed(2) + ' غيغابايت';
  const tag = p => p ? `<span class="muted" title="نسخة المعلمات ${esc(p)}">${esc(String(p).slice(3, 9))}</span>` : '<span class="muted">—</span>';
  const has = (o, k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k);
  const lab = (o, k) => esc(has(o, k) ? (Array.isArray(o[k]) ? o[k][0] : o[k]) : k ?? '—');

  // ما تغيّر بين نسخة معلمات وسابقتها (المعلمات والإصدارات)، ليُفهم رمز النسخة الصغير في الجداول.
  function diff(a, b) {
    if (!a) return 'النسخة الأولى';
    const out = [];
    for (const k of Object.keys(b.P)) if (a.P[k] !== b.P[k]) out.push(`${k}: ${a.P[k] ?? '—'} ← ${b.P[k]}`);
    for (const k of Object.keys(a.P)) if (!(k in b.P)) out.push(`${k}: حُذفت`);
    if (a.scan !== b.scan) out.push(`إصدار Fast Scan: ${a.scan} ← ${b.scan}`);
    if (a.deep !== b.deep) out.push(`إصدار التحليل العميق: ${a.deep} ← ${b.deep}`);
    return out.length ? out.join('، ') : 'بلا فرق ظاهر';
  }

  function card(i) {
    const c = i.counts, ex = i.edge.scans;
    const warn = i.mode === 'memory' ? `<p class="note" role="alert"><b>السجل الدائم غير متاح في هذا المتصفح</b> (${esc(i.why)}). ما يُسجَّل يبقى في الذاكرة حتى تغلق الصفحة فقط.</p>`
      : i.err ? `<p class="note" role="alert"><b>تعذرت الكتابة في السجل الدائم:</b> ${esc(i.err)}. تُعاد المحاولة تلقائيًا؛ إن استمر العطل فنزّل نسخة احتياطية.</p>` : '';
    const per = i.persisted === true ? 'محمي من الحذف التلقائي عند ضيق المساحة'
      : i.persisted === false ? 'قد يحذفه المتصفح عند ضيق المساحة <button data-act="dbpersist">اطلب حفظًا دائمًا</button>' : 'غير معروف';
    const sets = i.sets.map((s, k) => ({ cells: [day(s.at), `<span class="n">${esc(s.id.slice(3, 9))}</span>`, esc(diff(i.sets[k - 1], s))] }));
    return `<h3>السجل الدائم</h3>
      <p>قاعدة بيانات داخل هذا المتصفح (IndexedDB) تحفظ ما لا يمكن جلبه من Binance لاحقًا: قراراتك بتواريخها، ونسخ المعلمات، وما قاله النظام وقت قاله، والإشارات كما صدرت ونتائجها، وصفقاتك.
      الشموع نفسها لا تُخزَّن لأن Binance تعيدها عند الطلب. لا يُسجَّل شيء في المتصفح والصفحة مغلقة؛ للتسجيل المستمر يوجد خادم السجل الاختياري أدناه. وتُفتح سجلات كل عملة من صفحتها.</p>${warn}
      <div class="kvs2">${kv('قراراتك', num(c.decisions))}${kv('انتقالات Fast Scan', num(c.scans))}${kv('انتقالات التحليل العميق', num(c.analyses))}${kv('الإشارات', num(c.signals))}${kv('نتائج الإشارات', num(c.outcomes))}
        ${kv('الدورات اليومية', num(c.cycles))}${kv('صفقاتك', num(c.trades))}${kv('التنبيهات', num(c.alerts))}${kv('نسخ المعلمات', num(c.paramsets))}
        ${kv('تغيرات جودة البيانات', num(c.quality ?? 0))}${kv('تغيرات حالة السوق', num(c.market ?? 0))}
        ${kv('أقدم فحص مسجل', ex[0] ? day(ex[0]) : '—')}${kv('بدء السجل', day(i.created))}${kv('المساحة المستخدمة', `${bytes(i.usage)} من ${bytes(i.quota)}`)}</div>
      <p style="margin-top:10px"><b>الحفظ:</b> ${per}</p>
      <p class="muted" style="margin-top:10px">الاحتفاظ (تجريبي): انتقالات Fast Scan والتحليل والتنبيهات وجودة البيانات ${num(DB.KEEP.scans)} يومًا، وغيرها بلا حد. ${i.pending ? `بانتظار الكتابة: ${num(i.pending)}. ` : ''}${i.dropped ? `سجلات فاسدة أُسقطت: ${num(i.dropped)}. ` : ''}في Safari قد تُحذف بيانات المواقع التي لم تتفاعل معها أسبوعًا، فنزّل نسخة احتياطية بين حين وآخر.</p>
      <details><summary>نسخ المعلمات (${num(i.sets.length)})</summary>
        <p class="muted">كل سجل يحمل رمز النسخة التي أنتجته، فتغيير معلمة لا يغيّر معنى السجلات القديمة.</p>
        ${table('stack', ['أول استخدام', 'الرمز', 'ما تغيّر عن السابقة'], sets, 'لا توجد نسخ بعد.')}</details>`;
  }

  let cache = '';
  const cached = () => cache || '<p class="muted">جارٍ قراءة السجل الدائم…</p>';
  const refreshCard = () => DB.info().then(i => { cache = card(i); const el = document.querySelector('[data-dbcard]'); if (el) el.innerHTML = cache; }).catch(() => {});

  function body(s, h) {
    const rev = a => [...a].reverse(), cut = a => rev(a).slice(0, ROWS), more = (a, n) => a.length > ROWS ? `<p class="muted">يُعرض آخر ${num(ROWS)} من ${num(a.length)}.</p>` : '';
    const out = new Map(h.outcomes.map(o => [o.sig, o]));
    const tf = e => e.f ? `${signed(e.f.mv, 2)} · ${e.f.vr == null ? '—' : num('×' + e.f.vr)}${e.f.ex ? ' <span class="muted">· حركة متطرفة</span>' : ''}${e.f.h1?.x ? ' <span class="muted">· يمتد إلى 1H</span>' : ''}` : '—';
    const QS = { Valid: 'صالحة', Delayed: 'متأخرة', Incomplete: 'ناقصة', Insufficient: 'غير كافية', Invalid: 'غير صالحة', Unavailable: 'غير متاحة' };
    const DEC = { blocked: 'منع القرار الذي يحتاجها', resumed: 'عادت وصارت صالحة' };
    const qlab = k => esc(has(QS, k) ? QS[k] : k ?? 'أول فحص');
    const qual = table('stack', ['وقت الفحص', 'الإطار', 'من', 'إلى', 'آخر شمعة مكتملة', 'ما حدث', 'محاولات', 'السبب'], cut(h.quality || []).map(e => ({ cells: [at(e.at), esc(e.tf), qlab(e.from), qlab(e.to), at(e.mkt),
      esc(DEC[e.dec] || ''), e.rt ? num(e.rt) : '—', esc(e.why || '') + (e.miss ? ` <span class="muted">· ${num(e.miss)} شمعة ناقصة</span>` : '')] })), 'لا توجد تغيرات مسجلة: بيانات هذه العملة لم تتعطل منذ بدأ التسجيل.');
    const dec = table('stack', ['الوقت', 'من', 'إلى', 'كيف'], cut(h.decisions).map(e => ({ cells: [at(e.at), e.from ? lab(LISTS, e.from) : 'لم تكن مصنفة', lab(LISTS, e.to), esc(HOW[e.how] || e.how || '')] })), 'لا توجد قرارات مسجلة.');
    const scn = table('stack', ['الوقت', 'من', 'إلى', 'حركة · حجم', 'السبب', 'المعلمات'], cut(h.scans).map(e => ({ cells: [at(e.at), e.from ? lab(SCAN, e.from) : 'أول فحص', lab(SCAN, e.to), tf(e), esc(e.why || ''), tag(e.ps)] })), 'لا توجد انتقالات مسجلة بعد.');
    const ana = table('stack', ['الوقت', 'من', 'إلى', 'الدرجة', 'البوابة', 'السبب', 'المعلمات'], cut(h.analyses).map(e => ({ cells: [at(e.at), e.from ? lab(STATUS, e.from) : 'أول تحليل', lab(STATUS, e.to), e.tot == null ? '—' : num(e.tot), e.gate ? num(e.gate) : '—', esc(e.why || ''), tag(e.ps)] })), 'لا توجد انتقالات مسجلة بعد.');
    const sg = table('stack', ['صدرت', 'الدخول', 'الدرجة', 'السيناريو', 'النتيجة', 'R', 'المعلمات'], cut(h.signals).map(g => { const o = out.get(g.id);
      return { cells: [at(g.at), price(g.px), num(Math.round(g.total ?? 0)), has(DEEP.SCN, g.scen) && g.scen !== 'none' ? esc(DEEP.SCN[g.scen][1]) : '—',
        o ? `${lab(JR.END, o.k)}${o.gap ? ' <span class="muted">(فجوة)</span>' : ''}` : '<span class="muted">لا نتيجة بعد</span>', o ? rr(o.r1) : '—', tag(g.ps)] }; }), 'لا توجد إشارات لهذه العملة.');
    const tr = table('stack', ['الدخول', 'السعر', 'المبلغ', 'الحالة', 'الربح/الخسارة'], cut(h.trades).map(t => { let c = null; try { c = t.st === 'closed' ? JR.final(t) : null; } catch {}
      return { cells: [at(t.at), price(t.px), num(t.usd + ' USDT'), t.st === 'closed' ? 'مغلقة' : 'مفتوحة', c ? `<span class="n ${c.usd > 0 ? 'up' : c.usd < 0 ? 'dn' : ''}">${(c.usd > 0 ? '+' : '') + c.usd.toFixed(2)} USDT</span>` : '—'] }; }), 'لا توجد صفقات مسجلة لهذه العملة.');
    const first = [...h.decisions, ...h.scans, ...h.analyses].reduce((m, e) => Number.isFinite(e.at) && e.at < m ? e.at : m, Infinity);
    return `<div class="slab strip"><div><div class="big">${num(h.scans.length + h.analyses.length)}</div><p>انتقال مسجل: ${num(h.scans.length)} في Fast Scan و${num(h.analyses.length)} في التحليل العميق</p></div>
        <div class="kvs">${kv('قراراتك', num(h.decisions.length))}${kv('الإشارات', num(h.signals.length))}${kv('صفقاتك', num(h.trades.length))}${kv('أقدم سجل', first < Infinity ? day(first) : '—')}</div></div>
      <h2>قراراتك</h2>${dec}${more(h.decisions)}
      <h2>الإشارات ونتائجها</h2>${sg}${more(h.signals)}
      <h2>صفقاتك</h2>${tr}${more(h.trades)}
      <h2>انتقالات Fast Scan</h2>${scn}${more(h.scans)}
      <h2>انتقالات التحليل العميق</h2>${ana}${more(h.analyses)}
      <h2>جودة البيانات</h2><p class="muted">يُسجَّل كل تغير في حالة بيانات هذه العملة (تأخر أو نقص أو تعطل ثم عودة) بوقته ووقت آخر شمعة مكتملة وعدد محاولات إعادة الجلب. الفحص الذي لا يغيّر الحالة لا يضيف معلومة فلا يُكرَّر.</p>${qual}${more(h.quality || [])}
      <p class="muted">رمز «المعلمات» الصغير هو نسخة المعلمات وإصدارات القواعد التي أنتجت السجل؛ تفاصيلها في <a href="#prefs">الإعدادات ← السجل الدائم</a>. السجلات القديمة لا تُعدَّل بعد كتابتها، ونتيجة الإشارة في سجل منفصل عن إصدارها.</p>`;
  }

  AFTER.push(view => {
    if (view.querySelector('[data-dbcard]')) refreshCard();
    const el = view.querySelector('[data-hist]');
    if (!el) return;
    const s = el.dataset.hist, rm = typeof RM !== 'undefined';
    const show = (h, from, note) => { if (!el.isConnected) return; try { el.innerHTML = (rm ? RM.bar(from, note) : '') + body(s, h); } catch (e) { fail(e); } };   // سجل بحقول غير متوقعة لا يعطّل الصفحة
    const fail = e => { if (el.isConnected) el.innerHTML = `<p class="note" role="alert">تعذرت قراءة السجل الدائم الآن: ${esc(e?.message || e)}. جرّب بعد قليل.</p>`; };
    // مصدر السجل: الخادم إن كان هذا المتصفح مرتبطًا به وقد اخترته، وإلا هذا المتصفح. إن تعذر الخادم نعرض سجل المتصفح مع بيان ذلك.
    if (rm && RM.useServer()) RM.coin(s).then(h => show(h, 'server'), () => DB.coin(s).then(h => show(h, 'local', 'تعذر الوصول إلى الخادم الآن، فهذا سجل المتصفح.'), fail));
    else DB.coin(s).then(h => show(h, 'local'), fail);
  });

  return { cached, refreshCard, SYMRE, card, body, diff, bytes };
})();

Object.assign(V, {
  hist(S, s) {
    if (!HV.SYMRE.test(s)) return '<a class="back" href="#home">→ كل العملات</a><h1>رمز غير صالح</h1>';
    return `<a class="back" href="#pair-${s.toLowerCase()}">→ ${esc(s)}/USDT</a><h1>السجل الدائم · ${sym(s)}</h1>
      <p class="lead">كل ما سجّله الموقع عن هذه العملة منذ بدأ السجل: قراراتك، وانتقالات Fast Scan والتحليل العميق، والإشارات ونتائجها، وصفقاتك، وتغيرات جودة بياناتها. يُسجَّل في المتصفح والصفحة مفتوحة فقط (وخادم السجل الاختياري يسجّل باستمرار)، وهو بلا سقف عدد.</p>
      <div data-hist="${esc(s)}"><p class="muted">جارٍ قراءة السجل…</p></div>`;
  },
});

Object.assign(ACT, {
  dbpersist(c) {
    DB.persist().then(ok => { c.S.msg = ok ? 'قبل المتصفح حفظ السجل دائمًا.' : 'لم يمنح المتصفح الحفظ الدائم؛ يبقى السجل عرضة للحذف عند ضيق المساحة، فنزّل نسخة احتياطية بين حين وآخر.'; HV.refreshCard(); c.render(); });
    return 'skip';
  },
});
