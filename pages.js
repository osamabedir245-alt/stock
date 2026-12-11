// صفحات التحليل وتفاصيل العملة والمضاربة والتنبيهات والإحصائيات والإعدادات.
Object.assign(V, {
  analysis(S) {
    const rows = analyzed(S).map(c => ({ go: 'coin-' + c.s.toLowerCase(), cells: [sym(c.s), st(decide(c, S)), score(c), esc(c.a.reason)] }));
    return `<h1>التحليل</h1>
      <p class="lead">المسار: 4H ← 1H ← 15m ← الدرجة من 100 ← البوابات ← القرار. اضغط على عملة لرؤية التفاصيل.</p>
      ${table('stack', ['العملة', 'الحالة', 'الدرجة من 100', 'السبب'], rows, 'لا توجد عملات معتمدة محللة حاليًا.')}`;
  },

  coin(S, s) {
    const c = COINS.find(x => x.s.toLowerCase() === s);
    if (!c?.a) return `<a class="back" href="#analysis">→ كل التحليلات</a><h1>لا يوجد تحليل لهذه العملة</h1>`;
    const k = decide(c, S), a = c.a, t = total(c);
    const head = `<a class="back" href="#analysis">→ كل التحليلات</a>
      <h1>${sym(c.s)}</h1><p>${st(k)}</p><p class="lead">${esc(a.reason)}</p>`;
    if (c.list !== 'approved') return head + `<p class="note">العملة ليست في قائمتك المعتمدة الآن، لذلك لا تدخل التحليل.</p>`;
    if (t == null) return head + `<p class="note">لا يصدر قرار حتى تعود البيانات صالحة. حالة البيانات: ${num(c.q)}</p>`;
    const gates = GATES.map((g, i) => {
      const n = i + 1, ok = !a.failed || n < a.failed, bad = n === a.failed;
      return `<li class="${ok ? '' : bad ? 'bad' : 'skip'}"><b>${n}. ${g}</b>${ok ? '<span class="ok">اجتازت</span>' : bad ? st(k) : '<span class="muted">لم تُفحص</span>'}</li>`;
    }).join('');
    const sections = SECTIONS.map((sec, i) => {
      const got = a.scores[i].reduce((x, y) => x + y, 0);
      return `<div class="card"><h3>${sec.name} · ${num(got + ' / 25')}</h3><div class="meter" style="margin-bottom:8px"><i style="width:${got * 4}%"></i></div>
        ${sec.parts.map(([p, max], j) => kv(p, num(a.scores[i][j] + ' / ' + max))).join('')}</div>`;
    }).join('');
    const p = a.plan;
    const plan = k === 'enter' && p ? `<h2>خطة الصفقة</h2><div class="grid">
        <div class="card">${kv('منطقة الدخول', num(p.entry))}${kv('وقف الخسارة', num(p.sl))}${p.tp.map((x, i) => kv('الهدف ' + (i + 1), num(x))).join('')}</div>
        <div class="card">${kv('المدة المتوقعة', p.dur)}${kv('شرط الإبطال', esc(p.inv))}${kv('نتيجة الإشارة', esc(a.outcome))}
          <p class="muted" style="margin-top:8px">${p.tp.length < 3 ? 'لا يوجد هدف ثالث لأن المساحة المنطقية لا تكفي. ' : ''}الأهداف مبنية على البنية والمقاومة، لا على نسب ثابتة.</p></div></div>` : '';
    const cond = k === 'watch' ? `<p class="note"><b>الشرط الناقص:</b> ${esc(a.cond)}. عند اكتماله يُعاد التحليل كاملًا وتُحدّث الأرقام، ولا تُستخدم الأرقام القديمة.</p>` : '';
    return `${head}${cond}
      <div class="hero">
        <div class="slab"><div><div class="big">${num(t)}</div><p>من 100 — تصف جودة التحليل ولا تأمر بالشراء</p></div>
          <div>${kv('التشابه التاريخي', SIM[a.sim])}${kv('حالة السوق 4H', 'جانبي')}</div></div>
        <div><h2 style="margin-top:0">البوابات</h2><ol class="steps">${gates}</ol></div>
      </div>
      ${plan}
      <h2>تفصيل الدرجة</h2><div class="grid">${sections}</div>
      <h2>سجل هذه العملة</h2><ol class="steps">${a.hist.map(([tm, x]) => `<li>${num(tm)}<b>${esc(x)}</b></li>`).join('')}</ol>`;
  },

  trades(S) {
    const active = analyzed(S).filter(c => decide(c, S) === 'enter').map(c => `<div class="card">
        <h3>${sym(c.s)}</h3>${kv('الدخول', num(c.a.plan.entry))}${kv('وقف الخسارة', num(c.a.plan.sl))}${kv('نتيجة الإشارة', esc(c.a.outcome))}
        <p class="muted" style="margin:12px 0 6px">وضع التنفيذ</p><div class="row">${Object.entries(EXEC).map(([k, v]) =>
          `<button data-exec="${esc(c.s)}" data-st="${k}" aria-pressed="${k === execOf(S, c.s)}">${v}</button>`).join('')}</div></div>`).join('');
    const log = Object.entries(S.exec).flatMap(([s, l]) => l.map(e => ({ s, ...e }))).sort((x, y) => y.at - x.at)
      .map(e => ({ cells: [sym(e.s), EXEC[e.st], num(new Date(e.at).toLocaleString('ar-u-nu-latn', { dateStyle: 'medium', timeStyle: 'short' }))] }));
    const past = PAST.map(x => ({ cells: [sym(x.s), EXEC[x.exec], `<span class="st ${x.good ? 'enter' : 'none'}">${esc(x.res)}</span>`] }));
    return `<h1>الإشارات والصفقات الفعلية</h1>
      <p class="lead">الإشارة ما قاله النظام، والصفقة الفعلية ما نفذته أنت على المنصة. التطبيق لا ينفذ أي أمر، ويتابع كل إشارة تلقائيًا حتى لو لم تدخلها.</p>
      <h2>إشارات نشطة</h2>${active ? `<div class="grid">${active}</div>` : '<p class="note">لا توجد إشارات دخول نشطة الآن.</p>'}
      <p class="muted" style="margin-top:10px">عدم التسجيل لا يعني أنك لم تدخل؛ تبقى الحالة «غير محدد» حتى تعدّلها. كل تعديل يُحفظ كحدث جديد ولا يمحو ما قبله.</p>
      <h2>سجل تعديل الوضع</h2>${table('stack', ['العملة', 'الحالة', 'الوقت'], log, 'لم تسجل أي وضع تنفيذ بعد.')}
      <h2>إشارات انتهت</h2>${table('stack', ['العملة', 'التنفيذ', 'نتيجة الإشارة'], past, '')}`;
  },

  alerts(S) {
    const rows = ALERTS.filter(x => !S.off[x.k]).map(x => ({ go: COINS.find(c => c.s === x.s)?.a ? 'coin-' + x.s.toLowerCase() : null,
      cells: [ALERT_TYPES[x.k], x.s ? sym(x.s) : 'السوق', esc(x.text), `<span class="muted">${x.time}</span>`] }));
    return `<h1>التنبيهات</h1>
      <p class="lead">الأولوية للصفقات المفتوحة، ثم إشارات الدخول الجديدة، ثم التغيرات الجوهرية. التغيرات الصغيرة لا تصنع تنبيهات متكررة.</p>
      ${table('stack', ['النوع', 'العملة', 'التنبيه', 'الوقت'], rows, 'كل أنواع هذه التنبيهات متوقفة.')}
      <h2>أنواع التنبيهات</h2>
      <div class="card">${ALERT_TYPES.map((t, i) =>
        `<label class="sw" for="al-${i}"><span>${t}</span><input type="checkbox" id="al-${i}" data-alert="${i}" ${S.off[i] ? '' : 'checked'}></label>`).join('')}</div>`;
  },

  stats() {
    const T = STATS.trades;
    return `<h1>الإحصائيات</h1>
      <p class="lead">أداء الإشارات يشمل كل الإشارات، أما التداول الفعلي فيشمل ما دخلته فقط. العينة هنا صغيرة، فلا تُبنى عليها استنتاجات قوية.</p>
      <div class="grid">
        <div class="card"><h3>نتائج ${num(STATS.total)} إشارة</h3>${bars(STATS.signals, STATS.total)}</div>
        <div class="card"><h3>حسب حالة السوق</h3>${STATS.byMarket.map(([m, n, ok]) =>
          `<div class="hb"><span>${m}</span><div class="t"><i class="y" style="width:${Math.round(ok / n * 100)}%"></i></div>${num(ok + '/' + n)}</div>`).join('')}
          <p class="muted">الأصفر: إشارات وصلت TP1 على الأقل.</p></div>
        <div class="card"><h3>تداولك الفعلي</h3><div class="fig">${num(Math.round(T.win / T.n * 100) + '%')}</div>
          <p class="muted">${num(T.win)} رابحة و${num(T.loss)} خاسرة من ${num(T.n)} صفقات. نسبة النجاح وحدها لا تكفي؛ يلزم صافي الربح وحجم الأرباح مقابل الخسائر.</p></div>
      </div>
      <p class="note" style="margin-top:16px">الإحصائيات لا تغير النظام تلقائيًا. ما تكشفه يتحول إلى اقتراح تجريبي يُختبر تاريخيًا قبل اعتماده.</p>`;
  },

});
