{
  const KEY = 'spot-proto-v1', VER = 2;
  const NAV = [['home', 'الرئيسية'], ['lists', 'قوائم العملات'], ['cycle', 'الدورة اليومية'], ['analysis', 'التحليل'], ['trades', 'الصفقات'],
    ['alerts', 'التنبيهات'], ['stats', 'الإحصائيات'], ['calib', 'المعايرة'], ['prefs', 'الإعدادات']];
  const LIVE_PAGES = ['home', 'lists', 'cycle', 'analysis', 'trades', 'alerts', 'stats', 'prefs'];   // «المعايرة» لا تُعاد رسمها في الخلفية
  const TFS = ['15m', '1h', '4h'];
  // حقول مؤقتة للواجهة لا تُحفظ: رسائل وبحث ونماذج مفتوحة وتأكيدات.
  const VOLATILE = ['msg', 'q', 'qshow', 'imp', 'rst', 'tform', 'tclose', 'tedit', 'del'];
  const fresh = () => ({ v: VER, pv: 2, mine: {}, P: { ...PDEF }, log: [], last: {}, tab: 'approved', msg: '', exec: {}, trades: [], sigs: [], dlast: {}, dlog: [],
    fav: {}, sort: 'rank', flt: 'all', ctf: '15m', al: AL.defaults(), alog: [], adk: {}, welcome: true, qlog: [], mlog: [], xr: {} });

  let S = fresh(), had = false, savedV = 0;
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    if (saved && typeof saved === 'object') {
      had = true; savedV = saved.v || 0;
      S = { ...S, ...saved, P: { ...PDEF, ...saved.P }, mine: { ...saved.mine }, log: saved.log || [], last: saved.last || {}, msg: '', pv: saved.pv || 1 };
      // رموز أضافها المستخدم في النسخة الأولى تنتقل إلى قائمته الحقيقية.
      for (const s of saved.added || []) S.mine[s] ??= saved.lists?.[s] || 'approved';
      delete S.added; delete S.lists;
      if (saved.welcome === undefined) S.welcome = false;
    }
  } catch {}

  // تهيئة بنية الحالة بعد التحميل أو الاستيراد.
  function normalize() {
    // نسخة بدأت بلا حالة سابقة: لا يُعتمد شيء تلقائيًا. القرار قرار صاحبها بعد مراجعة المصدر.
    S.halalApproved = true; S.cuApproved = true;
    // أي عملة فرز شرعي تدخل «مصدر خارجي» فقط، ولا تغيّر قرارًا سابقًا للمستخدم.
    for (const s in HALAL) S.mine[s] ??= 'external';
    if (savedV < 2) { S.exec = {}; delete S.off; }   // الإصدار الأول كان يحفظ بيانات عرض وهمية هنا
    const D = AL.defaults();
    S.al = { ...D, ...S.al, on: { ...D.on, ...S.al?.on } };
    for (const k of ['exec', 'dlast', 'fav', 'adk', 'xr']) if (!S[k] || typeof S[k] !== 'object') S[k] = {};
    for (const k of ['trades', 'sigs', 'dlog', 'alog', 'qlog', 'mlog']) if (!Array.isArray(S[k])) S[k] = [];
    // pv 2: الإشارة لا يحدد عمرها الوقت وحده (المواصفات d2 §26)، فمدة التتبع الافتراضية صارت «بلا حد». نُحدّث القيمة المبدئية القديمة (7) فقط.
    if ((S.pv || 1) < 2) { if (S.P.xTrackDays === 7) S.P.xTrackDays = PDEF.xTrackDays; S.pv = 2; }
    S.v = VER;
  }
  normalize();
  savedV = VER;

  const save = () => {
    try { const o = {}; for (const k in S) if (!VOLATILE.includes(k)) o[k] = S[k]; localStorage.setItem(KEY, JSON.stringify(o)); LIVE.saveErr = false; }
    catch { LIVE.saveErr = true; }
    // السجل الدائم يقارن الحالة بما عنده ويكتب الفرق؛ تعطّله لا يعطّل الموقع.
    try { DB.sync(S); } catch (e) { console.error(e); }
    try { if (typeof RM !== 'undefined') RM.sync(S); } catch (e) { console.error(e); }   // خادم السجل الاختياري (remote.js): يدفع تغييرات قوائمك ومعلماتك إن رُبط
  };
  // نسخة المعلمات الحالية (تُوسَم بها سجلات الفحص والتحليل)؛ بلا سجل دائم تبقى فارغة.
  const psid = () => { try { return DB.ps(S.P); } catch { return undefined; } };

  const view = document.getElementById('view');
  const nav = document.getElementById('nav');
  const bar = document.getElementById('live');
  const approved = () => mine(S, 'approved');
  const need = tf => tf === '15m' ? BN.need15(S.P) : NEED[tf];
  const EV = [];   // أحداث Fast Scan التي تصير تنبيهات (Candidate جديدة لمفضلتك أو صفقاتك)

  const rmBadge = () => { try { return typeof RM !== 'undefined' ? RM.badge() : ''; } catch { return ''; } };
  const dbWarn = () => { try { const p = DB.problem(); return p ? `<span class="dn"><b>${esc(p)}</b></span>` : ''; } catch { return ''; } };

  function header() {
    const B = { idle: 'لم يبدأ', connecting: 'جارٍ الاتصال', ok: 'متصل', down: 'غير متصل' }, un = AL.unread(S);
    bar.innerHTML = `<span>Binance: <b>${B[LIVE.status]}</b></span><span>آخر تحديث: <b>${clock(LIVE.updated)}</b></span><span>السعر اللحظي: <b>${clock(LIVE.px)}</b></span>
      <span>الإنترنت: <b>${navigator.onLine ? 'متصل' : 'غير متصل'}</b></span>${LIVE.saveErr ? '<span class="dn"><b>تعذر الحفظ: امتلأت مساحة المتصفح، نزّل نسخة احتياطية</b></span>' : ''}${dbWarn()}${rmBadge()}`;
    document.title = (un ? `(${un}) ` : '') + 'تحليل ومراقبة العملات';
    const bd = document.getElementById('nav-bd');
    if (bd) { bd.textContent = un || ''; bd.hidden = !un; }
  }

  function route() {
    const h = location.hash.slice(1);
    if (h.startsWith('coin-')) return ['analysis', () => V.coin(S, h.slice(5).toUpperCase())];
    if (h.startsWith('pair-')) return ['home', () => V.pair(S, h.slice(5).toUpperCase())];
    if (h.startsWith('hist-')) return ['home', () => V.hist(S, h.slice(5).toUpperCase())];
    const page = NAV.some(([k]) => k === h) ? h : 'home';
    return [page, () => V[page](S)];
  }

  function render() {
    const [page, draw] = route(), un = AL.unread(S);
    nav.innerHTML = NAV.map(([k, v]) => `<a href="#${k}"${k === page ? ' aria-current="page"' : ''}>${v}${k === 'alerts' ? `<span class="bd" id="nav-bd"${un ? '' : ' hidden'}>${un || ''}</span>` : ''}</a>`).join('');
    header();
    try { view.innerHTML = draw(); for (const f of AFTER) f(view, S); }   // AFTER: ما يُملأ بعد الرسم من القاعدة (غير متزامن)
    catch (e) {
      console.error(e);
      view.innerHTML = `<p class="note" role="alert"><b>تعذر عرض هذه الصفحة.</b> ${esc(e.message)}. ارجع إلى <a href="#home">الرئيسية</a>؛ وإن تكرر الخطأ فنزّل نسخة احتياطية من <a href="#prefs">الإعدادات</a> ثم امسح البيانات.</p>`;
    }
  }

  // يحدّث الأسعار والتغير والربح/الخسارة في مكانها دون إعادة رسم الصفحة، فلا يضيع ما تكتبه ولا موضع التمرير.
  function livePaint() {
    for (const el of view.querySelectorAll('[data-px]')) el.innerHTML = price(LIVE.tick[el.dataset.px]?.p);
    for (const el of view.querySelectorAll('[data-lchg]')) el.innerHTML = change(el.dataset.lchg);
    for (const el of view.querySelectorAll('[data-pl]')) el.innerHTML = JR.plHtml(S, el.dataset.pl);
  }

  // تحديث في الخلفية: لا يمسح ما يكتبه المستخدم ولا نموذجًا مفتوحًا ولا تفصيلًا فتحه.
  function paint() {
    header();
    const h = location.hash.slice(1) || 'home';
    if (!LIVE_PAGES.includes(h) && !h.startsWith('pair-') && !h.startsWith('coin-')) return;
    const a = document.activeElement;
    if ((a && view.contains(a) && a.matches('input,select,textarea')) || S.tform || S.tclose || S.tedit || S.imp || view.querySelector('details[open]')) { livePaint(); return; }
    const kept = [...view.querySelectorAll('input:not([type=checkbox]):not([type=file]),select,textarea')].filter(i => i.id).map(i => [i.id, i.value]);
    render();
    for (const [id, v] of kept) { const el = document.getElementById(id); if (el) el.value = v; }
  }

  const rd = (v, d) => v == null || !Number.isFinite(v) ? null : +v.toFixed(d);
  // why: سبب الفحص عند الانتقال (المواصفات d4 §9): scheduled عند وصول شمعة جديدة، manual عند تغيير معلماتك، event عند استعادة بيانات بعد تعطلها.
  function evaluate(s, why = 'scheduled') {
    const ser = LIVE.series[s] || {}, q = {}, pq = LIVE.q[s], lim = S.P.ageFast * 1e3;
    for (const tf of TFS) {
      q[tf] = ser[tf] ? BN.quality(ser[tf], need(tf), lim)
        : { state: 'Unavailable', issues: [LIVE.fail[s]?.[tf] || 'لم تصل البيانات'], codes: [LIVE.rt[s + '|' + tf]?.bad ? 'bad_symbol' : 'nodata'], count: 0, need: need(tf), last: null, closed: [], late: null, miss: 0, gaps: [], rcv: null };
      DQ.log(S, s, tf, q[tf], ser[tf], psid());
    }
    LIVE.q[s] = q;
    // الميزات تُحسب أيضًا مع نقص جزئي في الشموع (كل ميزة تحتاج شموعها فقط)؛ أما التأخر وعدم الصلاحية وانعدام البيانات فلا ميزات معها.
    const q15 = q['15m'], f = LIVE.f[s] = ['Valid', 'Insufficient', 'Incomplete'].includes(q15.state) && q15.closed.length > 1 ? BN.features(q15.closed, S.P) : null;
    if (f) f.h1 = BN.usable(q['1h'], lim) ? BN.context1h(q['1h'].closed, S.P) : null;
    const res = LIVE.sc[s] = BN.scan(q['15m'], f, S.P);
    const prev = S.last[s];
    // آخر حالة معروفة قبل التعطل: تُعرض كقديمة ولا تُمحى (من الذاكرة، وإلا من آخر انتقال مسجل بعد إعادة فتح الصفحة).
    if (res.st !== 'unavailable') LIVE.lk[s] = res.st;
    else { const k = LIVE.lk[s] ?? S.log.findLast(e => e.s === s && e.to !== 'unavailable')?.to; if (k) res.last = k; }
    if (prev === res.st) return;
    if (res.st === 'candidate' && prev && (S.fav[s] || JR.open(S).some(t => t.s === s))) EV.push({ k: 'cand', s });
    const restored = !!pq && pq['15m'].state !== 'Valid' && q['15m'].state === 'Valid';
    S.log.push({ s, at: Date.now(), data: q['15m'].last, reason: prev ? (restored ? 'event' : why) : 'first', from: prev || null, to: res.st, why: res.why,
      f: f && { mv: rd(f.mv, 2), vr: rd(f.vr, 2), ac: rd(f.ac, 1), liq: f.liq == null ? null : Math.round(f.liq), rng: rd(f.rng, 2), ex: f.flag ? 1 : 0,
        h1: f.h1 ? { mv: rd(f.h1.mv, 2), vr: rd(f.h1.vr, 2), x: f.h1.x ? 1 : 0 } : null }, ps: psid() });
    S.log = S.log.slice(-1500);
    S.last[s] = res.st;
  }

  async function pool(items, n, fn) {
    const q = [...items];
    await Promise.all(Array.from({ length: Math.min(n, q.length) }, async () => { while (q.length) await fn(q.shift()); }));
  }

  // عملات التحليل العميق: نافذة اليوم + المفضلة + إشاراتك النشطة + صفقاتك المفتوحة، وكلها معتمدة.
  function deepScope() {
    const set = new Set();
    for (const m of S.win?.members || []) set.add(m.s);
    for (const s in S.fav) set.add(s);
    for (const g of S.sigs) if (g.st === 'active') set.add(g.s);
    for (const t of JR.open(S)) set.add(t.s);
    return [...set].filter(s => S.mine[s] === 'approved');
  }

  // التوافق/التشابه التاريخي (المواصفات d2 §20): معلومة مساعدة تُحسب لعملات التحليل العميق من تاريخ 1H طويل (حوالي 40 يومًا في طلب واحد) يُجلب عند الحاجة،
  // لعملتين على الأكثر في كل تحديث، وتُعاد كل nSimAge ساعات (والفاشلة بعد 10 دقائق). لا تدخل بوابة ولا درجة، وتُخزَّن مع سجل التحليل ليُختبر أثرها لاحقًا.
  async function simPass(now) {
    const P = S.P, ev = [];
    if (!(P.xSim > 0)) return ev;
    const hot = new Set([...JR.open(S).map(t => t.s), ...S.sigs.filter(g => g.st === 'active').map(g => g.s), ...Object.keys(S.fav).filter(s => S.fav[s])]);
    const age = P.nSimAge * 36e5, due = s => { const x = LIVE.sim[s]; return !x || now - x.at > (x.err ? 10 * 60e3 : age); };
    const todo = deepScope().filter(s => LIVE.da[s] && LIVE.da[s].status !== 'na' && due(s)).sort((a, b) => (hot.has(b) ? 1 : 0) - (hot.has(a) ? 1 : 0)).slice(0, 2);
    for (const s of todo) {
      const prev = LIVE.sim[s]?.st;
      try { LIVE.sim[s] = { ...DEEP.similar((await BN.history(s, '1h', now - 960 * 36e5, now)).filter(r => r.ct < now), P), at: now }; }
      catch { LIVE.sim[s] = { st: 'na', n: 0, up: 0, dn: 0, flat: 0, err: 1, why: 'تعذر جلب تاريخ 1H', at: now }; }
      const x = LIVE.sim[s];
      if (hot.has(s) && x.st !== prev && (x.st === 'up' || x.st === 'down')) ev.push({ k: 'sim', s, st: x.st, n: x.n, up: x.up, dn: x.dn, H: x.H });
    }
    return ev;
  }

  // ذاكرة الشموع (cache.js): في أول تحديث بعد فتح الصفحة تُقرأ آخر شموع محفوظة تجتاز فحص الجودة نفسه (Valid)، فيظهر الفحص فورًا قبل جلب الجديد.
  // لا يُقيَّم الآن إلا من اكتملت إطاراته الثلاثة، فلا يُسجَّل نقص كاذب في الجودة بسبب ما لم يُجلب بعد؛ والباقي يُجلب ويُقيَّم كالمعتاد.
  let warmed = false;
  async function warm(list, all) {
    try {
      const lim = S.P.ageFast * 1e3, n = await CC.load(LIVE.series, new Set(all), (ser, tf) => BN.quality(ser, need(tf), lim).state === 'Valid', BN.now());
      const ready = n ? list.filter(s => TFS.every(tf => LIVE.series[s]?.[tf])) : [];
      if (ready.length) { ready.forEach(s => evaluate(s)); paint(); }
    } catch (e) { console.error(e); }
  }

  let busy = false, again = false;
  async function refresh() {
    if (busy) { again = true; return; }
    busy = true;
    try {
      if (LIVE.status !== 'ok') { LIVE.status = 'connecting'; header(); await BN.sync(); }
      const list = approved(), extra = [...new Set(JR.open(S).map(t => t.s))].filter(s => !list.includes(s)), all = [...list, ...extra];
      if (all.length) Object.assign(LIVE.tick, await BN.tickers(all));
      LIVE.status = 'ok'; LIVE.err = '';
      if (!warmed && typeof CC !== 'undefined') { warmed = true; await warm(list, all); }
      // أولوية إصلاح البيانات (المواصفات d5 §8): صفقاتك المفتوحة وإشاراتك النشطة، ثم المفضلة والمراقبة، ثم نافذة اليوم، ثم بقية الفحص العام.
      const hot = new Set([...JR.open(S).map(t => t.s), ...S.sigs.filter(g => g.st === 'active').map(g => g.s)]), win = new Set((S.win?.members || []).map(m => m.s));
      const jobs = [], t0 = Date.now();
      for (const s of all) for (const tf of list.includes(s) ? TFS : ['15m']) {
        const last = LIVE.series[s]?.[tf]?.rows.filter(r => r.closed).at(-1)?.ct ?? 0;
        if (BN.now() > last + BN.TF[tf] + 5e3 && DQ.due(s, tf, t0)) jobs.push([s, tf]);
      }
      jobs.sort((a, b) => DQ.prio(S, hot, win, a[0]) - DQ.prio(S, hot, win, b[0]));
      // عند فشل الجلب تبقى آخر بيانات سليمة، وتظهر متأخرة مع مرور الوقت بدل اختفائها. إعادة المحاولة بفواصل تتضاعف حتى حد أقصى،
      // فلا حلقة بلا نهاية: يُسجَّل عدد المحاولات وآخر خطأ، ورمز مرفوض من Binance لا يُعاد طلبه إلا بعد ست ساعات.
      await pool(jobs, 4, async ([s, tf]) => {
        try { (LIVE.series[s] ??= {})[tf] = await BN.klines(s, tf); DQ.ok(s, tf); if (LIVE.fail[s]) delete LIVE.fail[s][tf]; }
        catch (e) { DQ.fail(s, tf, e, S.P); (LIVE.fail[s] ??= {})[tf] = e.bad ? 'الرمز غير صالح على Binance' : 'تعذر جلب الشموع'; }
      });
      list.forEach(s => evaluate(s));
      if (typeof CC !== 'undefined') CC.save(LIVE.series);   // بلا انتظار: تُكتب السلاسل التي تغيّرت فقط، وأي عطل يُتجاهل
      const ev = EV.splice(0), now = BN.now();
      try { MKT.tick(S, LIVE, ev, now); } catch (e) { console.error(e); }
      try { CYC.tick(S, LIVE); } catch (e) { console.error(e); }   // نافذة اليوم تُبنى مرة واحدة عند أول تحديث ناجح
      LIVE.ps = psid();
      try { await DEEP.backfill(S, LIVE, now); } catch (e) { console.error(e); }   // شموع الإشارات النشطة الناقصة تُجلب من تاريخ Binance
      try { ev.push(...DEEP.run(S, LIVE, deepScope(), now)); } catch (e) { console.error(e); }
      try { if (CYC.auto(S, LIVE, now)) ev.push(...DEEP.run(S, LIVE, deepScope(), now)); } catch (e) { console.error(e); }   // التوسع التلقائي عند ضعف النتائج، ويُحلَّل الأعضاء الجدد فورًا
      try { ev.push(...await simPass(now)); } catch (e) { console.error(e); }
      try { AL.catchup(S, LIVE, now); AL.process(S, LIVE, ev, now); AL.tickCheck(S, LIVE, now); } catch (e) { console.error(e); }
      LIVE.updated = Date.now();
    } catch {
      LIVE.status = 'down';
      LIVE.err = navigator.onLine ? 'لم يستجب الخادم أو حُجب الطلب.' : 'لا يوجد اتصال بالإنترنت.';
      // انقطاع كامل: لا تصل شموع جديدة، فتُقاس جودة آخر بيانات سليمة بالزمن الحالي لتظهر متأخرة بدل أن تبقى «صالحة»، ويُنبَّه على بيانات صفقاتك وإشاراتك (المواصفات d5 §8).
      try { for (const s of approved()) if (LIVE.series[s]) evaluate(s); AL.process(S, LIVE, [], BN.now()); } catch (e) { console.error(e); }
    }
    busy = false;
    save(); paint();
    if (again) { again = false; refresh(); }
  }

  // أسعار لحظية خفيفة كل بضع ثوانٍ بين تحديثين كاملين، وتُنبّه فورًا عند وصول السعر إلى وقف صفقاتك أو أهدافها.
  let polling = false;
  async function poll() {
    if (polling || busy || document.hidden || LIVE.status !== 'ok') return;
    const syms = Object.keys(LIVE.tick);
    if (!syms.length) return;
    polling = true;
    try {
      const p = await BN.prices(syms);
      for (const s in p) if (LIVE.tick[s] && p[s] > 0) LIVE.tick[s].p = p[s];
      LIVE.px = Date.now();
      const now = BN.now(), n = AL.tickCheck(S, LIVE, now);
      // إعادة تحليل بحدث سعري (المواصفات d2 §22): للعملات المراقبة فقط حين ينحرف سعرها الحي بما يكفي عن آخر تحليل، دون انتظار إغلاق الشمعة.
      let hit = [];
      try {
        hit = DEEP.eventDue(S, LIVE, now);
        if (hit.length) {
          for (const s of hit) { LIVE.evt[s] = true; LIVE.evtAt[s] = now; }
          AL.process(S, LIVE, DEEP.run(S, LIVE, hit, now), now);
        }
      } catch (e) { console.error(e); }
      if (n || hit.length) save();
      if (hit.length) paint(); else { header(); livePaint(); }
      if (n && location.hash === '#alerts' && !S.tform) render();
    } catch {}   // عند الفشل نكتفي بالتحديث الكامل كل 20 ثانية
    polling = false;
  }

  const ctx = { S, KEY, save, render, refresh, approved,
    // استبدال الحالة كلها (استيراد نسخة احتياطية) مع بقاء المرجع نفسه
    replace(next) {
      try { DB.hint('import'); } catch {}
      for (const k of Object.keys(S)) delete S[k];
      Object.assign(S, fresh(), next);
      S.msg = ''; savedV = VER; normalize();
      LIVE.da = {}; LIVE.sc = {}; LIVE.f = {}; LIVE.q = {}; LIVE.sim = {};
    } };

  view.addEventListener('click', e => {
    if (e.target.closest('a')) return;
    const el = e.target.closest('button,[data-go]');
    if (!el) return;
    const d = el.dataset;
    if (d.go) { location.hash = d.go; return; }
    if (d.act) { const f = ACT[d.act]; if (f && f(ctx, d, el) !== 'skip') { save(); render(); } return; }
    if ('review' in d) { S.tab = 'external'; save(); location.hash = 'lists'; return; }
    if ('copy' in d) {
      (navigator.clipboard?.writeText(approved().join(', ')) ?? Promise.reject())
        .then(() => { el.textContent = 'نُسخت الرموز'; }, () => { el.textContent = 'تعذر النسخ'; });
      return;
    }
    if (d.tab) { S.tab = d.tab; S.msg = ''; }
    else if (d.move) { S.mine[d.move] = d.to; S.msg = `نُقلت ${d.move}/USDT إلى: ${LISTS[d.to]}`; if (d.to === 'approved') refresh(); }
    else if ('approveAll' in d) {
      const list = pending(S);
      try { DB.hint('bulk'); } catch {}
      list.forEach(s => { S.mine[s] = 'approved'; });
      S.tab = 'approved'; S.msg = list.length > 12 ? `اعتمدت ${list.length} عملة.` : 'اعتمدت: ' + list.join('، ');
      refresh();
    }
    else if (d.cyc) { S.msg = CYC.act(S, LIVE, d.cyc); }
    else if ('pdef' in d) { S.P = { ...PDEF }; approved().forEach(s => LIVE.series[s] && evaluate(s, 'manual')); EV.length = 0; refresh(); }
    else return;
    save(); render();
  });

  view.addEventListener('keydown', e => {
    if (e.key === 'Enter' && e.target.dataset?.go) location.hash = e.target.dataset.go;
  });

  view.addEventListener('change', e => {
    const t = e.target, f = t.dataset.chg && CHG[t.dataset.chg];
    if (f && f(ctx, t) !== 'skip') { save(); render(); }
  });

  view.addEventListener('submit', async e => {
    e.preventDefault();
    const form = e.target, fid = form.getAttribute('id');   // لا form.id: الحقل المخفي name="id" يحجبها في المتصفح
    if (fid === 'params') {
      const fd = new FormData(form);
      for (const [k] of PINFO) {
        const v = Number(fd.get(k));
        if (Number.isFinite(v) && v >= 0) S.P[k] = k[0] === 'n' ? Math.max(1, Math.round(v)) : v;
      }
      approved().forEach(s => LIVE.series[s] && evaluate(s, 'manual')); EV.length = 0;
      save(); render(); refresh();
      return;
    }
    const h = Object.prototype.hasOwnProperty.call(FORM, fid) ? FORM[fid] : null;
    if (h) { if (await h(ctx, form, new FormData(form)) !== 'skip') { save(); render(); } return; }
    // لا نكرر الرمز، ولا نعيد عملة مستبعدة تلقائيًا؛ القرار يبقى لك.
    if (!form.elements.sym) return;
    const want = [...new Set(form.elements.sym.value.toUpperCase().split(/[\s,،;]+/)
      .map(x => x.replace(/[^A-Z0-9]/g, '')).map(x => x.length > 4 && x.endsWith('USDT') ? x.slice(0, -4) : x).filter(Boolean))];
    if (!want.length) return;
    S.msg = 'جارٍ التحقق من Binance…';
    render();
    let set;
    try { set = await BN.listed(); }
    catch { S.msg = 'تعذر التحقق من Binance الآن، فلم يُضف شيء. للبيانات الحية افتح النسخة المحلية من جهازك.'; render(); return; }
    const out = { added: [], had: [], exc: [], none: [] };
    for (const s of want) {
      const cur = S.mine[s];
      if (cur === 'approved') out.had.push(s);
      else if (cur === 'excluded') out.exc.push(s);
      else if (!set.has(s)) out.none.push(s);
      else { S.mine[s] = 'approved'; out.added.push(s); }
    }
    S.msg = [['أُضيفت', out.added], ['موجودة مسبقًا', out.had], ['مستبعدة سابقًا بقرارك فلم تُنقل', out.exc], ['لا يوجد لها زوج Spot مقابل USDT على Binance', out.none]]
      .filter(([, l]) => l.length).map(([t, l]) => t + ': ' + l.join('، ')).join(' · ');
    S.tab = 'approved';
    save(); render();
    if (out.added.length) refresh();
  });

  view.addEventListener('input', e => {
    if (e.target.id !== 'q-in') return;
    S.q = e.target.value;
    const at = e.target.selectionStart;
    render();
    const el = document.getElementById('q-in');
    el.focus(); el.setSelectionRange(at, at);
  });

  window.addEventListener('hashchange', () => {
    for (const k of VOLATILE) if (k !== 'tform') delete S[k];
    if (location.hash !== '#trades') delete S.tform;
    render(); window.scrollTo(0, 0);
  });
  window.addEventListener('online', () => { header(); refresh(); });
  window.addEventListener('offline', header);
  document.addEventListener('visibilitychange', () => { if (document.hidden) DB.flush().catch(() => {}); else { refresh(); poll(); } });
  window.addEventListener('pagehide', () => { DB.flush().catch(() => {}); });
  setInterval(() => { if (!document.hidden) refresh(); }, 20e3);
  setInterval(poll, 5e3);
  render();
  refresh();
  // السجل الدائم يفتح بعد أول رسم حتى لا يؤخر الصفحة؛ ما فات كتابته قبل إغلاقها السابق يُكتب عند الفتح.
  DB.init(S).then(paint, e => console.error(e));
  if (typeof RM !== 'undefined') { RM.on(header); RM.init(); }
  // الخادم الاختياري (مجلد server) يشغّل هذا الملف نفسه بلا واجهة ويأخذ هذه المقابض ليضبط القوائم والمعلمات ويقود التحديث؛ في المتصفح HOST غير معرّف فلا يحدث شيء.
  if (typeof HOST !== 'undefined') HOST.attach({ S, save, refresh, evaluate, approved, EV, busy: () => busy });
}
