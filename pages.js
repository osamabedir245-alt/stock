// صفحات التحليل العميق (وضع الظل): قائمة العملات المحللة، وتفاصيل الدرجة والبوابات والخطة لكل عملة.
// كل الصيغ تجريبية (نسخة 0) ولم يثبت تاريخيًا أنها تتفوق على الدخول العشوائي. الدرجة لا تتجاوز البوابات، ولا تعني أمرًا بالشراء.
const scoreCell = t => t == null ? '—' : `<div class="score">${num(Math.round(t))}<div class="meter"><i style="width:${Math.max(0, Math.min(100, t))}%"></i></div></div>`;
const r1 = v => Math.round(v * 10) / 10;
const SHADOW = `<p class="note"><b>تحليل تجريبي (نسخة 0).</b> مواصفات المشروع تصف العوامل ولا تعطي معادلات نهائية، فكل صيغة هنا افتراضية وتُعدَّل من <a href="#prefs">الإعدادات</a> ولم يثبت تاريخيًا أنها تتفوق على الدخول العشوائي. الإشارات تُسجَّل وتُتبع في الظل، وتنبيهاتها متوقفة افتراضيًا. اختبر ما يفعله على الماضي من <a href="#calib">المعايرة</a>، ولا تعتمد عليه وحده.</p>`;

Object.assign(V, {
  analysis(S) {
    const rows = Object.keys(LIVE.da || {}).filter(s => S.mine[s] === 'approved').map(s => ({ s, d: LIVE.da[s] }))
      .sort((a, b) => ORDER[a.d.status] - ORDER[b.d.status] || (b.d.total ?? -1) - (a.d.total ?? -1));
    const cnt = k => rows.filter(r => r.d.status === k).length, win = (S.win?.members || []).filter(m => S.mine[m.s] === 'approved').length;
    const fav = Object.keys(S.fav || {}).filter(s => S.mine[s] === 'approved').length;
    const table_ = table('stack', ['العملة', 'الحالة', 'الدرجة من 100', 'السيناريو', 'السبب أو الشرط الناقص'], rows.map(({ s, d }) => ({ go: 'coin-' + s.toLowerCase(),
      cells: [sym(s), st(d.status), scoreCell(d.total), d.sc ? esc(DEEP.SCN[d.sc.k][1]) : '—', esc(d.status === 'watch' && d.cond ? d.cond : d.reason || '')] })),
      LIVE.status === 'ok' ? 'لم يُحلَّل شيء بعد؛ يبدأ التحليل بعد وصول بيانات الأطر الثلاثة.' : 'يبدأ التحليل بعد وصول بيانات Binance. للبيانات الحية افتح النسخة المحلية من جهازك.');
    return `<h1>التحليل</h1>
      <p class="lead">المسار: 4H ← 1H ← 15m ← الدرجة من 100 ← البوابات الثماني ← القرار. اضغط على عملة لرؤية التفاصيل. التحليل لشراء Spot فقط.</p>${SHADOW}
      <div class="slab strip"><div><div class="big">${num(cnt('enter'))}</div><p>اجتازت كل البوابات الآن، وليست توصية</p></div>
        <div class="kvs">${kv('تحت المراقبة', num(cnt('watch')))}${kv('لا توجد صفقة', num(cnt('none')))}${kv('غير مؤهلة', num(cnt('na')))}${kv('عملات محللة', num(rows.length))}</div></div>
      <p class="muted">يعمل على: نافذة اليوم (${num(win)}) + مفضلتك (${num(fav)}) + إشاراتك وصفقاتك المفتوحة. أضف أي عملة إلى المفضلة بنجمة ★ لتحليلها.</p>
      ${table_}`;
  },

  // التوافق/التشابه التاريخي (d2 §20): بطاقة معلومات مساعدة فقط، تُعرض بالأرقام التي بُني عليها الحكم وبتنبيه أنها ليست توقعًا ولا بوابة.
  simCard(S, s) {
    const x = LIVE.sim?.[s], L = { 1: 'صاعد', 0: 'جانبي', [-1]: 'هابط' }, M = { 1: 'قوية صاعدة', 0: 'هادئة', [-1]: 'قوية هابطة' };
    const note = '<p class="muted" style="margin:8px 0 0">معلومة مساعدة فقط: لا تفتح بوابة ولا تغلقها ولا تدخل في الدرجة ولا تضمن استمرار الحركة (الحاضر يقود والتاريخ يساعد). تقارن العملة بحالاتها السابقة هي نفسها على آخر ~40 يومًا، وقيمتها لم تُختبر بعد.</p>';
    if (!x) return `<h2>التوافق/التشابه التاريخي <span class="muted">· معلومة مساعدة</span></h2><div class="card"><p class="muted" style="margin:0">لم يُحسب بعد: يُحسب تلقائيًا لعملات التحليل العميق بعد جلب تاريخ 1H لها (عملتان في كل تحديث).</p>${note}</div>`;
    const body = x.err ? `<p class="note" style="margin:0">${esc(x.why)}. سيُعاد الطلب تلقائيًا.</p>`
      : `<p style="margin:0 0 8px"><b>${esc(DEEP.SIMLAB[x.st])}</b></p>${x.cur ? kv('الحالة الحالية', `4H ${L[x.cur.t4]} · 1H ${L[x.cur.t1]} · حركة 24 س ${M[x.cur.m]}`) : ''}
        ${kv('حالات سابقة مشابهة (مستقلة)', num(x.n))}${x.n ? kv(`بعد ${x.H} ساعة`, `صعدت حركة ذات معنى في ${num(x.up)} · هبطت في ${num(x.dn)} · بلا حركة واضحة في ${num(x.flat)}`) : ''}
        ${x.why ? `<p class="muted" style="margin:6px 0 0">${esc(x.why)}</p>` : ''}${kv('التاريخ المستخدم', num(Math.round(x.hours / 24)) + ' يومًا من شموع 1H')}${kv('آخر حساب', when(x.at))}`;
    return `<h2>التوافق/التشابه التاريخي <span class="muted">· معلومة مساعدة</span></h2><div class="card">${body}${note}</div>`;
  },

  coin(S, s) {
    const back = '<a class="back" href="#analysis">→ كل التحليلات</a>', d = LIVE.da?.[s];
    if (!S.mine[s]) return `${back}<h1>هذه العملة ليست في قوائمك</h1>`;
    if (S.mine[s] !== 'approved') return `${back}<h1>${sym(s)}</h1><p class="note">العملة ليست في قائمتك المعتمدة الآن، لذلك لا تدخل التحليل.</p>`;
    if (!d) return `${back}<h1>${sym(s)}</h1><p class="note">لا يوجد تحليل لهذه العملة الآن: التحليل العميق يعمل على نافذة اليوم والمفضلة وإشاراتك وصفقاتك المفتوحة. أضفها إلى المفضلة من <a href="#pair-${s.toLowerCase()}">صفحة العملة</a>.</p>`;
    const head = `${back}<h1>${sym(s)} ${star(S, s)}</h1><p>${st(d.status)}</p><p class="lead">${esc(d.reason || '')}</p>`;
    const log = (S.dlog || []).filter(e => e.s === s).slice(-20).reverse().map(e => ({ cells: [when(e.at), e.from ? STATUS[e.from] : 'أول تحليل', STATUS[e.to], e.gate ? num(e.gate) : '—', esc(e.why || '')] }));
    const logT = `<h2>سجل هذه العملة</h2>${table('stack', ['الوقت', 'من', 'إلى', 'البوابة', 'السبب'], log, 'لا توجد انتقالات مسجلة بعد.')}
      <p><a href="#hist-${s.toLowerCase()}">السجل الدائم لهذه العملة ←</a> <span class="muted">كل ما سُجّل عنها، بلا سقف عدد</span></p>`;
    if (d.status === 'na' && d.total == null) return `${head}${SHADOW}<p class="note">لا يصدر قرار الآن. ${esc(d.reason || '')}</p>${logT}`;
    const gates = DEEP.GATES.map((g, i) => {
      const n = i + 1, bad = d.gate && n === d.gate, ok = !d.gate || n < d.gate;
      return `<li class="${ok ? '' : bad ? 'bad' : 'skip'}"><b>${n}. ${g}</b>${ok ? '<span class="ok">اجتازت</span>' : bad ? st(d.status) : '<span class="muted">لم تُفحص</span>'}</li>`;
    }).join('');
    const secs = DEEP.SEC.map(([name, key, max]) => { const x = key === 'q' ? d.q : d[key], v = x?.v ?? 0;
      return `<div class="card"><h3>${name} · ${num(r1(v) + ' / ' + max)}</h3><div class="meter" style="margin-bottom:8px"><i style="width:${v / max * 100}%"></i></div>
        ${(x?.parts || []).map(p => `<details><summary>${kv(p.name, num(r1(p.v) + ' / ' + p.max))}</summary><div class="sub">${p.items.map(([t, v2, m]) => kv(esc(t), num(r1(Number.isFinite(v2) ? Math.min(m, Math.max(0, v2)) : 0) + ' / ' + m))).join('')}</div></details>`).join('')}</div>`; }).join('');
    const p = d.plan, sg = (S.sigs || []).find(x => x.s === s && x.st === 'active');
    const plan = p && d.status === 'enter' ? `<h2>خطة الصفقة <span class="muted">· شراء Spot</span></h2><div class="grid">
        <div class="card">${kv('منطقة الدخول', num(`${Number(p.zone[0].toPrecision(6))} – ${Number(p.zone[1].toPrecision(6))}`))}${kv('وقف الخسارة', price(p.sl))}${kv('مستوى الإبطال', price(p.inv))}
          ${p.tp.map((x, i) => kv('الهدف ' + (i + 1), `${price(x)} <span class="muted">(${num('1:' + p.rr[i].toFixed(2))})</span>${p.tpw?.[i] ? `<br><span class="muted">${esc(DEEP.tpWhy(p.tpw[i]))}</span>` : ''}`)).join('')}</div>
        <div class="card">${kv('المخاطرة', `${num(p.riskPct.toFixed(2) + '%')} <span class="muted">(${num(p.riskAtr.toFixed(1))}× ATR على 1H)</span>`)}${kv('العائد المركّب إلى المخاطرة', num('1:' + p.rrMix.toFixed(2)))}
          ${kv('المدة المتوقعة للهدف الأول', num(p.dur[0] + ' س'))}${kv('السيناريو', esc(DEEP.SCN[d.sc.k][1]))}
          <p class="muted" style="margin-top:8px">${p.tp.length < 3 ? 'لا يوجد هدف ثالث لأن المساحة المنطقية لا تكفي. ' : ''}${p.proj ? 'لا توجد مقاومة قريبة فأُسقطت الأهداف من حجم آخر موجة صاعدة. ' : 'الأهداف عند مقاومات فعلية من قمم 4H و1H و15m، لا نسب ثابتة. '}الوقف أسفل نقطة الإبطال بهامش 0.3×ATR، وإغلاق 15m تحتها يُنهي الإشارة.</p></div></div>
        ${sg ? `<p class="note">لهذه العملة إشارة تجريبية نشطة منذ ${dur(Date.now() - sg.at)}: <a href="#trades">متابعتها وتسجيل وضع تنفيذك</a>.</p>` : ''}` : '';
    const cond = d.status === 'watch' && d.cond ? `<p class="note"><b>الشرط الناقص:</b> ${esc(d.cond)}. عند اكتماله يُعاد التحليل كاملًا وتُحدّث الأرقام، ولا تُستخدم الأرقام القديمة.</p>` : '';
    const lv = p && d.status === 'enter' ? [{ p: p.sl, t: 'SL', c: 'sl' }, ...p.tp.map((x, i) => ({ p: x, t: 'TP' + (i + 1), c: 'tp' })), { p: p.entry, t: 'دخول', c: 'en' }] : [];
    const rows = LIVE.series[s]?.['15m']?.rows;
    return `${head}${SHADOW}${cond}
      <div class="hero">
        <div class="slab"><div><div class="big">${num(Math.round(d.total))}</div><p>من 100 — تصف جودة التحليل ولا تأمر بالشراء</p></div>
          <div>${kv('اتجاه 4H', num(r1(d.s4.v) + ' / 25'))}${kv('تأكيد 1H', num(r1(d.s1.v) + ' / 25'))}${kv('توقيت 15m', num(r1(d.s15.v) + ' / 25'))}${kv('جودة الصفقة', num(r1(d.q.v) + ' / 25'))}${kv('حالة السوق', LIVE.mkt ? esc(MKT.LAB[S.ms?.st || LIVE.mkt.raw]) : '—')}</div></div>
        <div><h2 style="margin-top:0">البوابات</h2><ol class="steps">${gates}</ol></div>
      </div>
      ${plan}
      ${V.simCard(S, s)}
      ${rows ? `<h2>الرسم (15m)</h2><div class="card">${CH.candles(rows, { n: 96, ema: [20, 50], lv, tf: '15m', name: s + '/USDT' })}</div>` : ''}
      <h2>تفصيل الدرجة</h2><p class="muted">اضغط على أي بند لترى عوامله ودرجة كل عامل.</p><div class="grid">${secs}</div>
      ${logT}`;
  },
});
