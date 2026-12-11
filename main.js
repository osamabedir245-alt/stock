{
  const KEY = 'spot-proto-v1';
  const NAV = [['home', 'المتابعة'], ['lists', 'قوائم العملات'], ['cycle', 'الدورة اليومية'], ['analysis', 'التحليل'],
    ['trades', 'المضاربة'], ['alerts', 'التنبيهات'], ['stats', 'الإحصائيات'], ['prefs', 'الإعدادات']];
  const DEMO = ['cycle', 'analysis', 'trades', 'alerts', 'stats'];
  const LIVE_PAGES = ['home', 'lists', 'prefs'];
  const TFS = ['15m', '1h', '4h'];
  const demoState = () => ({ off: {}, exec: { CCC: [{ st: 'yes', at: Date.now() - 5 * 3600e3 }] } });
  const fresh = () => ({ ...demoState(), mine: {}, P: { ...PDEF }, log: [], last: {}, tab: 'approved', msg: '' });

  let S = fresh();
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    if (saved) {
      S = { ...S, ...saved, P: { ...PDEF, ...saved.P }, mine: { ...saved.mine }, log: saved.log || [], last: saved.last || {}, msg: '' };
      // رموز أضافها المستخدم في النسخة الأولى تنتقل إلى قائمته الحقيقية.
      for (const s of saved.added || []) S.mine[s] ??= saved.lists?.[s] || 'approved';
      delete S.added; delete S.lists;
    }
  } catch {}
  // يُطبق اعتماد المستخدم مرة واحدة: لا يلغي أي تعديل يجريه بعده، ولا يعيد ما استبعده.
  if (!S.halalApproved) {
    for (const s of HALAL_APPROVED) if (!S.mine[s] || S.mine[s] === 'external') S.mine[s] = 'approved';
    S.halalApproved = true;
  }
  // اعتمد المستخدم عملات Cryptoummah كلها يوم 11 ديسمبر 2026. تُطبق مرة واحدة بالطريقة نفسها.
  if (!S.cuApproved) {
    for (const s in CU) if (!S.mine[s] || S.mine[s] === 'external') S.mine[s] = 'approved';
    S.cuApproved = true;
  }
  // أي عملة فرز شرعي أخرى تدخل «مصدر خارجي» فقط، ولا تغيّر قرارًا سابقًا للمستخدم.
  for (const s in HALAL) S.mine[s] ??= 'external';
  const save = () => { try { const { msg, q, ...keep } = S; localStorage.setItem(KEY, JSON.stringify(keep)); } catch {} };

  const view = document.getElementById('view');
  const nav = document.getElementById('nav');
  const bar = document.getElementById('live');
  const approved = () => mine(S, 'approved');
  const need = tf => tf === '15m' ? BN.need15(S.P) : NEED[tf];

  function header() {
    const B = { idle: 'لم يبدأ', connecting: 'جارٍ الاتصال', ok: 'متصل', down: 'غير متصل' };
    bar.innerHTML = `<span>Binance: <b>${B[LIVE.status]}</b></span><span>آخر تحديث: <b>${clock(LIVE.updated)}</b></span>
      <span>الإنترنت: <b>${navigator.onLine ? 'متصل' : 'غير متصل'}</b></span>`;
  }

  function route() {
    const h = location.hash.slice(1);
    if (h.startsWith('coin-')) return ['analysis', () => V.coin(S, h.slice(5)), true];
    if (h.startsWith('pair-')) return ['home', () => V.pair(S, h.slice(5).toUpperCase()), false];
    const page = NAV.some(([k]) => k === h) ? h : 'home';
    return [page, () => V[page](S), DEMO.includes(page)];
  }

  function render() {
    const [page, draw, demo] = route();
    nav.innerHTML = NAV.map(([k, v]) => `<a href="#${k}"${k === page ? ' aria-current="page"' : ''}>${v}</a>`).join('');
    header();
    view.innerHTML = (demo ? '<p class="note">عرض تجريبي ببيانات وهمية: يوضح شكل هذا الجزء بعد اكتمال معادلات التحليل العميق.</p>' : '') + draw();
  }

  // تحديث في الخلفية: لا يمسح ما يكتبه المستخدم.
  function paint() {
    header();
    const h = location.hash.slice(1) || 'home';
    if (!LIVE_PAGES.includes(h) && !h.startsWith('pair-')) return;
    const a = document.activeElement;
    if (a && view.contains(a) && a.matches('input')) return;
    const kept = [...view.querySelectorAll('input:not([type=checkbox])')].map(i => [i.id, i.value]);
    render();
    for (const [id, v] of kept) { const el = document.getElementById(id); if (el) el.value = v; }
  }

  function evaluate(s) {
    const ser = LIVE.series[s] || {}, q = {};
    for (const tf of TFS) q[tf] = ser[tf] ? BN.quality(ser[tf], need(tf))
      : { state: 'Unavailable', issues: [LIVE.fail[s]?.[tf] || 'لم تصل البيانات'], count: 0, need: need(tf), last: null, closed: [] };
    LIVE.q[s] = q;
    const f = LIVE.f[s] = q['15m'].state === 'Valid' ? BN.features(q['15m'].closed, S.P) : null;
    const res = LIVE.sc[s] = BN.scan(q['15m'], f, S.P);
    const prev = S.last[s];
    if (prev === res.st) return;
    S.log.push({ s, at: Date.now(), data: q['15m'].last, reason: prev ? 'scheduled' : 'first', from: prev || null, to: res.st, why: res.why,
      f: f && { mv: +f.mv.toFixed(2), vr: f.vr == null ? null : +f.vr.toFixed(2), ac: f.ac == null ? null : +f.ac.toFixed(1), liq: Math.round(f.liq) } });
    S.log = S.log.slice(-1500);
    S.last[s] = res.st;
  }

  async function pool(items, n, fn) {
    const q = [...items];
    await Promise.all(Array.from({ length: Math.min(n, q.length) }, async () => { while (q.length) await fn(q.shift()); }));
  }

  let busy = false, again = false;
  async function refresh() {
    if (busy) { again = true; return; }
    busy = true;
    try {
      if (LIVE.status !== 'ok') { LIVE.status = 'connecting'; header(); await BN.sync(); }
      const list = approved();
      if (list.length) Object.assign(LIVE.tick, await BN.tickers(list));
      LIVE.status = 'ok'; LIVE.err = '';
      const jobs = [];
      for (const s of list) for (const tf of TFS) {
        const last = LIVE.series[s]?.[tf]?.rows.filter(r => r.closed).at(-1)?.ct ?? 0;
        if (BN.now() > last + BN.TF[tf] + 5e3) jobs.push([s, tf]);
      }
      // عند فشل الجلب تبقى آخر بيانات سليمة، وتظهر متأخرة مع مرور الوقت بدل اختفائها.
      await pool(jobs, 4, async ([s, tf]) => {
        try { (LIVE.series[s] ??= {})[tf] = await BN.klines(s, tf); if (LIVE.fail[s]) delete LIVE.fail[s][tf]; }
        catch (e) { (LIVE.fail[s] ??= {})[tf] = e.bad ? 'الرمز غير صالح على Binance' : 'تعذر جلب الشموع'; }
      });
      list.forEach(evaluate);
      LIVE.updated = Date.now();
    } catch {
      LIVE.status = 'down';
      LIVE.err = navigator.onLine ? 'لم يستجب الخادم أو حُجب الطلب.' : 'لا يوجد اتصال بالإنترنت.';
    }
    busy = false;
    save(); paint();
    if (again) { again = false; refresh(); }
  }

  view.addEventListener('click', e => {
    if (e.target.closest('a')) return;
    const el = e.target.closest('button,[data-go]');
    if (!el) return;
    const d = el.dataset;
    if (d.go) { location.hash = d.go; return; }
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
      list.forEach(s => { S.mine[s] = 'approved'; });
      S.tab = 'approved'; S.msg = list.length > 12 ? `اعتمدت ${list.length} عملة.` : 'اعتمدت: ' + list.join('، ');
      refresh();
    }
    else if (d.exec) { if (execOf(S, d.exec) !== d.st) (S.exec[d.exec] ??= []).push({ st: d.st, at: Date.now() }); }
    else if ('pdef' in d) { S.P = { ...PDEF }; approved().forEach(s => LIVE.series[s] && evaluate(s)); }
    else if ('reset' in d) Object.assign(S, demoState());
    else return;
    save(); render();
  });

  view.addEventListener('keydown', e => {
    if (e.key === 'Enter' && e.target.dataset?.go) location.hash = e.target.dataset.go;
  });

  view.addEventListener('change', e => {
    const i = e.target.dataset.alert;
    if (i == null) return;
    S.off[i] = !e.target.checked;
    save(); render();
    document.getElementById('al-' + i)?.focus();
  });

  view.addEventListener('submit', async e => {
    e.preventDefault();
    const form = e.target;
    if (form.id === 'params') {
      const fd = new FormData(form);
      for (const [k] of PINFO) {
        const v = Number(fd.get(k));
        if (Number.isFinite(v) && v >= 0) S.P[k] = k[0] === 'n' ? Math.max(1, Math.round(v)) : v;
      }
      approved().forEach(s => LIVE.series[s] && evaluate(s));
      save(); render();
      return;
    }
    // لا نكرر الرمز، ولا نعيد عملة مستبعدة تلقائيًا؛ القرار يبقى لك.
    const want = [...new Set(form.sym.value.toUpperCase().split(/[\s,،;]+/)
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

  window.addEventListener('hashchange', () => { S.msg = ''; S.q = ''; render(); window.scrollTo(0, 0); });
  window.addEventListener('online', () => { header(); refresh(); });
  window.addEventListener('offline', header);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
  setInterval(() => { if (!document.hidden) refresh(); }, 20e3);
  render();
  refresh();
}
