// الدورة اليومية (المواصفات v0.3): نافذة بحث متحركة = مرشحون جدد من «لم تُحلل» + عملات سابقة ما زالت تستحق المتابعة.
// الاختيار هنا على نتائج Fast Scan الحقيقية فقط؛ التحليل العميق (تجريبي) يعمل على أعضاء هذه النافذة مع المفضلة والإشارات والصفقات. كل الأرقام تجريبية ولم تُختبر تاريخيًا، ولا يوجد «50 مقدسة».
const CYC = (() => {
  const TFS = ['15m', '1h', '4h'];
  const pad = n => String(n).padStart(2, '0');
  const dayKey = t => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const dayNum = k => { const [y, m, d] = k.split('-').map(Number); return Date.UTC(y, m - 1, d) / 864e5; };
  const label = k => { const [y, m, d] = k.split('-').map(Number); return `${d}/${m}/${y}`; };
  const r2 = v => Math.round(v * 100) / 100;
  const byName = (a, b) => a.s < b.s ? -1 : 1;

  // أسباب البقاء والدخول، بالترتيب نفسه الذي تستخدمه المواصفات للأولوية.
  const WHY = {
    p: { up: 'تغير مهم: صارت Candidate', cand: 'ما زالت Candidate', near: 'هدأت لكنها قريبة من الحد', rest: 'من أفضل المتبقين' },
    f: { cand: 'Candidate عند البناء', act: 'نشاط فوق حد الخمول', back: 'عادت من خارج خانات السابقة' },
  };
  WHY.x = WHY.f;
  const KIND = { f: 'جديدة', p: 'سابقة', x: 'إضافية' };
  const DROP = { idle: 'خاملة وانتهت فكرتها', na: 'بياناتها أو سيولتها لا تسمح بالتحليل الآن' };
  const QWHY = { ready: 'جاهزة وتنتظر دورها', idle: 'خاملة حاليًا', liq: 'سيولة أقل من الحد التجريبي', data: 'بياناتها غير جاهزة على أحد الأطر' };

  // قوة النشاط: أقوى نسبة بين الحركة والحجم وتغير النشاط إلى حدودها التجريبية. 1 تعني بلوغ الحد.
  function interest(f, P) {
    if (!f) return 0;
    const r = (v, t) => Number.isFinite(v) ? Math.max(0, v) / (t > 0 ? t : 1) : 0;
    return Math.max(r(Math.abs(f.mv), P.tMove), r(f.vr, P.tVr), r(f.ac, P.tAc));
  }

  // الفحص الأولي لكل عملة معتمدة من نتائج Fast Scan الحية: بيانات صالحة على 15m و1h و4h وسيولة كافية.
  function snap(S, LIVE) {
    return Object.keys(S.mine).filter(s => S.mine[s] === 'approved').map(s => {
      const q = LIVE.q[s], f = LIVE.f[s], sc = LIVE.sc[s];
      const data = TFS.every(tf => q?.[tf]?.state === 'Valid');
      const liq = !!f && f.liq >= S.P.tLiq;
      return { s, st: sc?.st ?? 'unavailable', it: interest(f, S.P), data, liq, ok: data && liq };
    });
  }

  // المستوى الأول (من يدخل النافذة): Candidate أولًا، ثم من لم يكن في نافذة الأمس، ثم الأقوى نشاطًا، ثم الأقدم غيابًا.
  function pool(coins, used, last, P, seen, day) {
    const gap = s => seen[s] ? dayNum(day) - dayNum(seen[s]) : 1e6;
    return coins.filter(c => !used.has(c.s) && c.ok && c.it >= P.tDormant)
      .sort((a, b) => (b.st === 'candidate') - (a.st === 'candidate') || last.has(a.s) - last.has(b.s)
        || b.it - a.it || gap(b.s) - gap(a.s) || byName(a, b));
  }
  const pick = (c, last) => ({ s: c.s, t: 'f', r: last.has(c.s) ? 'back' : c.st === 'candidate' ? 'cand' : 'act', st: c.st, it: r2(c.it) });

  // يبني نافذة يوم جديد: السابقة أولًا بالأولوية (المستوى الثاني)، ثم الجديدة، ويُكمل الخانات الشاغرة من «لم تُحلل».
  function build({ coins, P, pw, seen, day }) {
    const by = new Map(coins.map(c => [c.s, c]));
    const last = new Set((pw?.members ?? []).map(m => m.s));
    const tiers = { up: [], cand: [], near: [], rest: [] }, drop = [];
    for (const m of pw?.members ?? []) {
      const c = by.get(m.s);
      if (!c) continue;                                              // لم تعد معتمدة
      if (!c.ok) { drop.push({ s: c.s, r: 'na' }); continue; }
      if (c.st !== 'candidate' && c.it < P.tDormant) { drop.push({ s: c.s, r: 'idle' }); continue; }
      tiers[c.st === 'candidate' ? (m.st === 'candidate' ? 'cand' : 'up') : c.it >= P.tNear ? 'near' : 'rest'].push(c);
    }
    const members = [];
    for (const k of ['up', 'cand', 'near', 'rest']) {
      tiers[k].sort((a, b) => b.it - a.it || byName(a, b));
      for (const c of tiers[k]) if (members.length < P.nPrev) members.push({ s: c.s, t: 'p', r: k, st: c.st, it: r2(c.it) });
    }
    const fill = P.nPrev - members.length, used = new Set(members.map(m => m.s));
    for (const c of pool(coins, used, last, P, seen, day).slice(0, P.nFresh + fill)) members.push(pick(c, last));
    return { day, at: 0, members, drop, fill };
  }

  // دفعة إضافية من «لم تُحلل»، بقدر ما يطلبه المستخدم فقط.
  function more({ coins, P, win, pw, seen, day }) {
    const used = new Set(win.members.map(m => m.s)), last = new Set((pw?.members ?? []).map(m => m.s));
    return pool(coins, used, last, P, seen, day).slice(0, P.nExtra).map(c => ({ ...pick(c, last), t: 'x' }));
  }

  // «لم تُحلل»: كل عملة معتمدة ليست في نافذة اليوم، مع سبب انتظارها.
  function queue(coins, inWin, P) {
    return coins.filter(c => !inWin.has(c.s)).map(c => ({ ...c, w: !c.data ? 'data' : !c.liq ? 'liq' : c.it < P.tDormant ? 'idle' : 'ready' }));
  }

  function log(S) {
    const w = S.win, n = t => w.members.filter(m => m.t === t).length;
    S.hist = (S.hist || []).filter(h => h.d !== w.day)
      .concat({ d: w.day, n: w.members.length, f: n('f'), p: n('p'), x: n('x'), c: w.members.filter(m => m.st === 'candidate').length }).slice(-90);
  }

  // عند بدء يوم جديد تصبح نافذة الأمس هي «السابقة». إعادة البناء في اليوم نفسه تعيد استخدام السابقة ذاتها.
  function start(S, coins, day, now) {
    if (!S.win || S.win.day !== day) { S.pw = S.win || null; S.sp = { ...(S.seen || {}) }; }
    const win = build({ coins, P: S.P, pw: S.pw || null, seen: S.sp || {}, day });
    win.at = now;
    S.win = win;
    S.seen = { ...(S.sp || {}) };
    for (const m of win.members) S.seen[m.s] = day;
    log(S);
  }

  // تُستدعى بعد كل تحديث: تبني نافذة اليوم مرة واحدة عند أول تحديث ناجح في اليوم.
  function tick(S, LIVE, now = Date.now()) {
    const coins = snap(S, LIVE);
    if (!coins.length || !coins.some(c => LIVE.sc[c.s])) return false;
    const day = dayKey(now);
    if (S.win?.day === day) return false;
    start(S, coins, day, now);
    return true;
  }

  function act(S, LIVE, what) {
    if (what === 'queue') { S.qshow = !S.qshow; return ''; }
    const now = Date.now(), day = dayKey(now), coins = snap(S, LIVE);
    if (!S.win || !coins.some(c => LIVE.sc[c.s])) return 'لم تصل نتائج Fast Scan بعد.';
    if (what === 'rebuild' || S.win.day !== day) {
      start(S, coins, day, now);
      return what === 'rebuild' ? 'أُعيد بناء نافذة اليوم من النتائج الحالية.' : 'بدأ يوم جديد فبُنيت نافذته.';
    }
    if (what === 'extra') {
      const add = more({ coins, P: S.P, win: S.win, pw: S.pw, seen: S.sp || {}, day });
      if (!add.length) return 'لا يوجد مرشحون مؤهلون في «لم تُحلل» الآن.';
      S.win.members.push(...add);
      S.seen = S.seen || {};
      for (const m of add) S.seen[m.s] = day;
      log(S);
      return `سُحبت ${add.length} عملة إضافية من «لم تُحلل».`;
    }
    return '';
  }

  return { dayKey, dayNum, label, interest, snap, build, more, queue, start, tick, act, WHY, KIND, DROP, QWHY };
})();

Object.assign(V, {
  cycle(S) {
    const P = S.P, list = mine(S, 'approved');
    const head = `<h1>الدورة اليومية</h1>
      <p class="lead">نافذة بحث متحركة وليست قائمة تداول: مرشحون جدد من «لم تُحلل» مع عملات سابقة ما زالت تستحق المتابعة. تُبنى من نتائج Fast Scan الحقيقية لقائمتك المعتمدة عند أول فتح للموقع في كل يوم، لأنه يعمل من متصفحك فقط.</p>${down()}${review(S)}`;
    if (!list.length) return `${head}<p class="note">اعتمد عملات من صفحة <a href="#lists">قوائم العملات</a> لتبدأ الدورة.</p>`;
    const w = S.win;
    if (!w) return `${head}${msg(S)}<p class="note">${LIVE.status === 'down' ? 'تتوقف الدورة حتى يعود الاتصال بـ Binance.' : 'جارٍ جمع نتائج Fast Scan لبناء نافذة اليوم…'}</p>`;

    const ms = w.members.filter(m => S.mine[m.s] === 'approved');
    const n = t => ms.filter(m => m.t === t).length;
    const coins = CYC.snap(S, LIVE), q = CYC.queue(coins, new Set(ms.map(m => m.s)), P);
    const qn = k => q.filter(c => c.w === k).length;
    const strength = s => CYC.interest(LIVE.f[s], P);

    const strip = `<div class="slab strip"><div><div class="big">${num(ms.length)}</div><p>عملة في نافذة اليوم · ${num(CYC.label(w.day))}</p></div>
      <div class="kvs">${kv('جديدة', num(n('f')))}${kv('سابقة', num(n('p')))}${n('x') ? kv('إضافية', num(n('x'))) : ''}${kv('لم تُحلل', num(q.length))}</div></div>`;
    const seg = (cls, v, t) => v ? `<div class="${cls}" style="width:${(v / ms.length * 100).toFixed(2)}%">${num(v)}&nbsp;${t}</div>` : '';
    const split = ms.length ? `<div class="split" role="img" aria-label="${n('f')} جديدة و${n('p')} سابقة و${n('x')} إضافية" style="margin-bottom:12px">
      ${seg('a', n('f'), 'جديدة')}${seg('b', n('p'), 'سابقة')}${seg('c', n('x'), 'إضافية')}</div>` : '';
    const fill = w.fill > 0 ? `<p class="muted">${S.pw ? `لم تكتمل خانات السابقة (${num(w.fill)} شاغرة)` : 'هذه أول نافذة فلا توجد عملات سابقة'}، فأُكملت من «لم تُحلل» كما تنص المواصفات.</p>` : '';

    // لا نُجبر النظام على بلوغ الهدف: السوق هو من يحدد عدد المؤهلين، ونشرح للمستخدم لماذا أقل من الهدف.
    const target = P.nFresh + P.nPrev;
    const gaps = [[qn('liq'), `عملة سيولتها أقل من ${big(P.tLiq)} في 24 ساعة`], [qn('idle'), 'عملة خاملة'], [qn('data'), 'عملة بياناتها غير جاهزة']]
      .filter(([c]) => c).map(([c, t]) => `${num(c)} ${t}`).join('، ');
    const small = ms.length < target ? `<p class="muted">الهدف ${num(target)} عملة والنافذة ${num(ms.length)}: لا نُجبر عملات لم تجتز الفحص الأولي، فالسوق هو من يحدد العدد. خارج النافذة: ${gaps || 'لا شيء'}.${qn('liq') ? ' حد السيولة تجريبي ويُعدَّل من <a href="#prefs">الإعدادات</a>، وخفضه يُدخل عملات أقل سيولة.' : ''}</p>` : '';

    const rank = m => LIVE.sc[m.s]?.st === 'candidate' ? 0 : 1;
    const rows = [...ms].sort((a, b) => rank(a) - rank(b) || strength(b.s) - strength(a.s) || (a.s < b.s ? -1 : 1)).map(m => {
      const f = LIVE.f[m.s];
      return { go: 'pair-' + m.s.toLowerCase(), cells: [sym(m.s), `<b>${CYC.KIND[m.t]}</b><br><span class="muted">${CYC.WHY[m.t][m.r]}</span>`, scanSt(m.s),
        f ? num('×' + strength(m.s).toFixed(2)) : '—', signed(f?.mv, 2), f?.vr == null ? '—' : num('×' + f.vr.toFixed(2)), chg(m.s)] };
    });

    const pv = ms.filter(m => m.t === 'p'), drops = (w.drop || []).filter(d => S.mine[d.s] === 'approved');
    const dropTxt = Object.entries(CYC.DROP).map(([k, t]) => [t, drops.filter(d => d.r === k).length]).filter(([, c]) => c)
      .map(([t, c]) => `${num(c)} ${t}`).join('، ');
    const cardPrev = `<div class="card"><h3>لماذا بقيت العملات السابقة</h3>
      ${pv.length ? bars(Object.entries(CYC.WHY.p).map(([k, t]) => [t, pv.filter(m => m.r === k).length]), pv.length) : '<p class="muted">لا توجد عملات سابقة في هذه النافذة.</p>'}
      ${drops.length ? `<p class="muted">خرجت من السابقة: ${dropTxt}.</p>` : ''}
      <p class="muted">أسباب «إشارة نشطة» و«تحت المراقبة» لا تدخل في اختيار السابقة بعد، لأن التحليل العميق تجريبي ولم يثبت تاريخيًا.</p></div>`;
    const cardQueue = `<div class="card"><h3>لم تُحلل</h3><div class="fig">${num(q.length)}</div>
      <p class="muted">عملات معتمدة تنتظر دورها، وتعود إليها العملات التي خرجت من السابقة.</p>
      ${Object.entries(CYC.QWHY).map(([k, t]) => kv(t, num(qn(k)))).join('')}
      <p style="margin:10px 0 0"><button data-cyc="queue">${S.qshow ? 'إخفاء القائمة' : 'عرض القائمة'}</button></p></div>`;
    const hist = (S.hist || []).slice(-8).reverse();
    const cardHist = `<div class="card"><h3>تم تحليلها</h3>
      ${hist.map(h => kv(`${num(CYC.label(h.d))}<br><span class="muted">${h.f} جديدة · ${h.p} سابقة${h.x ? ` · ${h.x} إضافية` : ''}</span>`, num(h.n) + ' عملة')).join('')}
      <p class="muted">سجل تاريخي فقط؛ العملة لا تختفي من النظام وقد تظهر في أكثر من يوم. «التحليل» هنا يعني فحص Fast Scan.</p></div>`;

    const order = Object.keys(CYC.QWHY);
    const qrows = [...q].sort((a, b) => order.indexOf(a.w) - order.indexOf(b.w) || b.it - a.it || (a.s < b.s ? -1 : 1))
      .map(c => ({ go: 'pair-' + c.s.toLowerCase(), cells: [sym(c.s), scanSt(c.s), CYC.QWHY[c.w], S.sp?.[c.s] ? num(CYC.label(S.sp[c.s])) : 'لم تدخل بعد'] }));

    return `${head}${msg(S)}${strip}${split}${fill}${small}
      <div class="row"><button data-cyc="extra">سحب دفعة إضافية (${num(P.nExtra)})</button><button data-cyc="rebuild">إعادة بناء نافذة اليوم</button></div>
      <p class="muted">الدفعة الإضافية تُسحب من «لم تُحلل» عندما ترى نتائج اليوم ضعيفة. لا يوجد حكم تلقائي بذلك، فالقرار لك.</p>
      <h2>نافذة اليوم</h2>
      ${table('stack', ['العملة', 'المصدر والسبب', 'Fast Scan', 'قوة النشاط', `الحركة ${num(P.nMove * 15 / 60)}س`, 'نسبة الحجم', '24 ساعة'], rows,
        'لا توجد عملات في النافذة: لم تجتز أي عملة معتمدة الفحص الأولي وحد الخمول.')}
      <p class="muted" style="margin-top:12px">قوة النشاط: أقوى نسبة بين الحركة والحجم وتغير النشاط إلى حدودها التجريبية، و1 تعني بلوغ الحد. الأرقام تجريبية وتُعدَّل من <a href="#prefs">الإعدادات</a>، ويسري تعديلها عند بناء النافذة التالية أو بإعادة البناء.</p>
      <div class="grid" style="margin-top:16px">${cardPrev}${cardQueue}${cardHist}</div>
      ${S.qshow ? `<h2>لم تُحلل</h2>${table('stack', ['العملة', 'Fast Scan', 'سبب الانتظار', 'آخر دخول للنافذة'], qrows, 'لا توجد عملات في هذه القائمة.')}` : ''}`;
  },
});
