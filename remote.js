// الربط الاختياري بخادم السجل (مجلد server: Docker + PostgreSQL). كل ما هنا اختياري: بلا خادم يعمل الموقع كما هو ويبقى السجل في المتصفح.
// الخادم يشغّل المحرك نفسه على قوائمك ومعلماتك، فيُسجَّل ما يحدث والصفحة مغلقة. هذا الملف يكتشف الخادم، ويربط هذا المتصفح به بطلبك،
// ويدفع إليه تغييرات قوائمك ومعلماتك، ويقرأ منه سجل كل عملة. لا مفاتيح تداول ولا أوامر تمر من هنا، ولا يُرسل شيء قبل أن تضغط «اربط».
const RM = (() => {
  const LSK = 'spot-remote-v1', PORT = 8766;   // إعداد هذا الجهاز فقط (عنوان الخادم ورمز الربط): خارج الحالة فلا يدخل النسخ الاحتياطية
  let cfg = { url: '', link: '', linkAt: 0, src: 'server' };
  try {
    const j = JSON.parse(localStorage.getItem(LSK));
    if (j && typeof j === 'object') cfg = { url: typeof j.url === 'string' ? j.url.slice(0, 200) : '', link: /^[0-9a-f]{32}$/.test(j.link) ? j.link : '', linkAt: Number.isFinite(j.linkAt) ? j.linkAt : 0, src: j.src === 'local' ? 'local' : 'server' };
  } catch {}
  const keep = () => { try { localStorage.setItem(LSK, JSON.stringify(cfg)); } catch {} };
  const st = { ok: false, auth: false, base: '', status: null, info: null, checking: false, busy: '', msg: '', conflict: false, pushed: '', pushErr: '', pushAt: 0 };
  const subs = [];
  let timer = 0, pushTimer = 0, lastCard = 0;
  const LOCALHOST = h => h === 'localhost' || h === '127.0.0.1' || h === '[::1]' || h === '::1';

  // العناوين المرشحة بالترتيب: ما كتبته أنت، وإلا أصل الصفحة نفسها (حين يقدّمها الخادم)، وإلا منفذ الخادم على الجهاز نفسه.
  const cands = () => {
    if (cfg.url) return [cfg.url];
    const l = typeof location !== 'undefined' ? location : {}, out = [];
    if (l.protocol === 'http:' || l.protocol === 'https:') out.push(l.origin);
    if (l.hostname === 'localhost' || l.hostname === '127.0.0.1') out.push(`http://${l.hostname}:${PORT}`);
    if (!out.length) out.push(`http://localhost:${PORT}`);
    return [...new Set(out)];
  };

  async function call(base, method, path, body, { headers = {}, ms = 5000 } = {}) {
    const ac = new AbortController(), t = setTimeout(() => ac.abort(), ms);
    try {
      const r = await fetch(base + path, { method, cache: 'no-store', signal: ac.signal, headers: body === undefined ? headers : { 'Content-Type': 'application/json', 'X-Spot': '1', ...headers },
        body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) });
      let j = null; try { j = await r.json(); } catch {}
      return { status: r.status, j };
    } finally { clearTimeout(t); }
  }

  const mineLinked = () => !!(st.ok && cfg.link && st.status?.linked && st.status.linkedAt === cfg.linkAt);
  const configOf = S => ({ mine: S.mine, P: S.P, fav: S.fav, trades: S.trades, al: S.al, xr: S.xr });
  const sigOf = S => JSON.stringify(configOf(S));
  const changed = () => { for (const f of subs) { try { f(); } catch {} } paintCard(); };

  // طلب فحص أثناء فحص جارٍ لا يضيع ولا يُعيد حالة قديمة: يُعاد الفحص بعد انتهاء الجاري، ويُنتظر حتى ينتهي الأخير.
  let running = null, again = false;
  function probe() {
    if (running) { again = true; return running; }
    running = (async () => { do { again = false; await probeOnce(); } while (again); })().finally(() => { running = null; });
    return running;
  }
  async function probeOnce() {
    st.checking = true;
    try {
      const order = [...new Set([st.base, ...cands()].filter(Boolean))];
      for (const b of order) {
        try {
          const h = await call(b, 'GET', '/api/health', undefined, { ms: 2500 });
          if (h.status !== 200 || h.j?.app !== 'spot-server') continue;
          const s = await call(b, 'GET', '/api/status', undefined, { ms: 5000 });
          st.base = b; st.ok = true; st.status = s.status === 200 ? s.j : null; st.auth = s.status === 401;
          return;
        } catch {}
      }
      st.ok = false; st.status = null; st.info = null;
    } finally { st.checking = false; changed(); }
  }
  const loop = () => { clearTimeout(timer); timer = setTimeout(async () => { if (!document.hidden) await probe(); loop(); }, st.ok || cfg.link ? 30e3 : 300e3); };   // مربوط (حتى لو سقط الخادم مؤقتًا): كل 30 ثانية؛ بلا ربط ولا خادم: كل 5 دقائق فقط

  async function loadInfo() {
    if (!st.ok) return;
    try { const r = await call(st.base, 'GET', '/api/info'); st.info = r.status === 200 ? r.j : null; } catch { st.info = null; }
  }

  // ربط هذا المتصفح (بطلبك): يرسل قوائمك ومعلماتك ومفضلتك وصفقاتك وسجلك المحلي، فيبدأ الخادم بمراقبتها وتسجيلها.
  async function link(S, force) {
    if (!st.ok || st.busy) return;
    st.busy = 'link'; st.msg = ''; st.conflict = false; changed();
    try {
      let history = null;
      try { history = await DB.dump(); } catch {}
      let body = JSON.stringify({ config: configOf(S), history, force: !!force }), note = '';
      if (body.length > 100e6) { body = JSON.stringify({ config: configOf(S), force: !!force }); note = ' السجل المحلي أكبر من أن يُرفع دفعة واحدة فلم يُرفع؛ احتفظ بنسخة احتياطية منه.'; }
      const r = await call(st.base, 'POST', '/api/link', body, { ms: 300e3 });
      if (r.status === 409 && r.j?.linkedAt) st.conflict = true;
      else if (r.status === 200) {
        cfg.link = r.j.linkId; cfg.linkAt = r.j.linkedAt; keep(); st.pushed = sigOf(S); st.pushErr = '';
        const n = Object.values(r.j.imported || {}).reduce((a, b) => a + b, 0);
        st.msg = `رُبط هذا المتصفح بالخادم. العملات المعتمدة التي يراقبها الخادم الآن: ${r.j.approved}. السجلات التي أُضيفت من متصفحك إلى قاعدته: ${n}.` + note;
      } else st.msg = 'تعذر الربط: ' + (r.j?.error || 'HTTP ' + r.status);
    } catch (e) { st.msg = 'تعذر الربط: ' + (e?.name === 'AbortError' ? 'انتهت المهلة' : e?.message || e); }
    finally { st.busy = ''; await probe(); await loadInfo(); changed(); }
  }

  // بعد الربط يُدفع كل تغيير في قوائمك ومعلماتك ومفضلتك وصفقاتك (بعد ثانية ونصف من آخر تغيير). تُستدعى من save().
  function sync(S) {
    if (!mineLinked()) return;
    const sig = sigOf(S);
    if (sig === st.pushed) return;
    clearTimeout(pushTimer);
    pushTimer = setTimeout(() => push(S), 1500);
  }
  async function push(S) {
    if (!mineLinked()) return;
    const sig = sigOf(S);
    try {
      const r = await call(st.base, 'PUT', '/api/config', { config: configOf(S) }, { headers: { 'X-Link': cfg.link }, ms: 15000 });
      if (r.status === 200) { st.pushed = sig; st.pushErr = ''; st.pushAt = Date.now(); }
      else if (r.status === 403 || r.status === 409) { st.pushErr = 'الخادم مرتبط الآن بمتصفح آخر؛ لم تُرسل تغييراتك.'; await probe(); }
      else st.pushErr = 'تعذر إرسال التغييرات: ' + (r.j?.error || 'HTTP ' + r.status);
    } catch { st.pushErr = 'تعذر الاتصال بالخادم؛ ستُعاد المحاولة.'; }
    changed();
  }

  // إشعار تجريبي ثابت النص إلى هاتفك (يلزم رمز الربط). لا يحمل أي بيانات من حسابك.
  async function notifyTest() {
    if (!mineLinked() || st.testing) return;
    st.testing = true; st.msg = 'جارٍ إرسال الإشعار التجريبي…'; changed();
    try {
      const r = await call(st.base, 'POST', '/api/notify/test', {}, { headers: { 'X-Link': cfg.link }, ms: 20000 });
      st.msg = r.status === 200 ? 'أُرسل إشعار تجريبي. إن لم يصل إلى هاتفك خلال ثوانٍ فتحقق من اشتراكك في القناة نفسها في تطبيق ntfy.'
        : r.status === 409 ? 'الإشعارات غير مفعّلة في الخادم (لم يُضبط NTFY_TOPIC في ملف .env).'
        : r.status === 429 ? 'انتظر بضع ثوانٍ ثم أعد المحاولة.'
        : r.status === 403 ? 'الخادم مرتبط الآن بمتصفح آخر.'
        : 'تعذر إرسال الإشعار: ' + String(r.j?.error || 'HTTP ' + r.status).slice(0, 120);
    } catch { st.msg = 'تعذر الاتصال بالخادم.'; }
    st.testing = false; changed();
  }

  function setUrl(v) {
    let url = '';
    if (v) {
      try { const u = new URL(v); if ((u.protocol !== 'http:' && u.protocol !== 'https:') || u.username || u.password) return false; url = u.origin; } catch { return false; }
    }
    if (url !== cfg.url) { cfg.url = url; cfg.link = ''; cfg.linkAt = 0; st.base = ''; st.ok = false; st.status = null; st.info = null; st.pushed = ''; keep(); probe().then(loadInfo).then(changed); }
    return true;
  }

  // ---------- العرض ----------
  const ago = t => !t ? '—' : Date.now() - t < 90e3 ? 'قبل لحظات' : Date.now() - t < 36e5 ? `قبل ${Math.round((Date.now() - t) / 6e4)} د` : when(t);
  const BST = { ok: 'متصل', down: 'غير متصل', connecting: 'جارٍ الاتصال', idle: 'لم يبدأ' };
  function urlForm() {
    return `<details style="margin-top:12px"><summary>عنوان الخادم</summary><form id="srvurl" class="row" style="margin:10px 0 0"><label class="f" style="margin:0"><span>اتركه فارغًا ليُكتشف تلقائيًا</span>
      <input name="url" value="${esc(cfg.url)}" placeholder="http://localhost:${PORT}" inputmode="url" dir="ltr" autocomplete="off"></label><button>حفظ العنوان</button></form></details>`;
  }
  function cardHtml() {
    const s = st.status, head = '<h3>خادم السجل (اختياري)</h3>';
    if (!st.ok) return head + `<p>السجل الدائم أعلاه داخل متصفحك ولا يسجّل إلا والصفحة مفتوحة. خادم السجل برنامج يعمل على جهازك (Docker وقاعدة PostgreSQL) ويشغّل المحرك نفسه على قوائمك ومعلماتك، فيسجّل حتى وأنت غائب.
      لم يُعثر على خادم يعمل على <span class="n" dir="ltr">${esc(cands()[0])}</span> الآن.</p>
      <p class="muted">لتشغيله: نفّذ <span class="n" dir="ltr">node server/make-env.js</span> مرة واحدة ثم <span class="n" dir="ltr">docker compose up -d --build</span>، وافتح الموقع من <span class="n" dir="ltr">http://localhost:${PORT}</span>. الشرح في server/README.md. ولا يلزمك شيء من هذا لاستعمال الموقع.</p>
      <div class="row" style="margin:10px 0 0"><button data-act="srvrefresh">ابحث عن الخادم الآن</button></div>${urlForm()}`;
    if (st.auth) return head + `<p class="note" role="alert">الخادم على <span class="n" dir="ltr">${esc(st.base)}</span> يشترط رمز وصول، وهذا الموقع لا يدعمه بعد. استعمله من العنوان المحلي بلا رمز.</p>${urlForm()}`;
    const me = mineLinked(), other = !!s?.linked && !me, stale = s && Date.now() - (s.binance?.updated || 0) > 120e3;
    const i = st.info, c = i?.counts || {};
    const nonlocal = !LOCALHOST(new URL(st.base).hostname.toLowerCase());
    let h = head + `<p><b>${me ? 'هذا المتصفح مرتبط بالخادم، ويسجّل الخادم الآن حتى والصفحة مغلقة.' : other ? 'الخادم مرتبط بمتصفح آخر.' : 'الخادم يعمل ولم يُربط بأي متصفح بعد.'}</b>
      <span class="muted">العنوان <span class="n" dir="ltr">${esc(st.base)}</span> · ${s?.store === 'postgres' ? 'PostgreSQL' : 'ذاكرة (تجريبي: لا يبقى بعد الإيقاف)'}</span></p>`;
    if (nonlocal) h += `<p class="note" role="alert">هذا العنوان ليس جهازك. الربط يرسل إليه قوائمك وصفقاتك وسجلك، فاربط فقط بخادم تثق به.</p>`;
    if (s) h += `<div class="kvs2">${kv('معتمدة على الخادم', num(s.approved))}${kv('Binance من الخادم', esc(BST[s.binance?.status] || '—'))}${kv('آخر تحديث بيانات', ago(s.binance?.updated))}${kv('إشارات نشطة', num(s.signals?.active ?? 0))}
      ${kv('Candidate الآن', num(s.fast?.candidate ?? 0))}${kv('الربط', s.linkedAt ? when(s.linkedAt) : '—')}
      ${i ? `${kv('انتقالات Fast Scan', num(c.scans ?? 0))}${kv('انتقالات التحليل العميق', num(c.analyses ?? 0))}${kv('الإشارات المسجلة', num(c.signals ?? 0))}${kv('نتائج الإشارات', num(c.outcomes ?? 0))}${kv('قرارات', num(c.decisions ?? 0))}${kv('تغيرات جودة البيانات', num(c.quality ?? 0))}${kv('تنبيهات', num(c.alerts ?? 0))}${kv('حجم القاعدة', esc(HV.bytes(i.usage)))}` : ''}</div>`;
    if (me && stale) h += `<p class="note" role="alert"><b>الخادم لا يتلقى بيانات حديثة من Binance</b> منذ ${ago(s.binance?.updated)}. إن بقي ذلك فراجع سجل الحاوية (docker compose logs app).</p>`;
    if (s?.db?.err) h += `<p class="note" role="alert"><b>تعذرت الكتابة في قاعدة الخادم:</b> ${esc(s.db.err)}</p>`;
    if (me && s?.notify?.on) h += `<p class="muted">إشعارات الهاتف (ntfy) مفعّلة${s.notify.sent ? ' · أُرسل ' + num(s.notify.sent) : ''}${s.notify.err ? ' · آخر خطأ: ' + esc(s.notify.err) : ''}. تصل تنبيهاتك المفعّلة من الأنواع: ${esc((s.notify.kinds || []).join('، '))}. وليست توصية: القرار لك.</p>`;
    if (st.pushErr) h += `<p class="note" role="alert">${esc(st.pushErr)}</p>`;
    if (st.msg) h += `<p class="note">${esc(st.msg)}</p>`;
    if (st.conflict) h += `<div class="note" role="alert"><p>الخادم مرتبط بمتصفح آخر${s?.linkedAt ? ' منذ ' + when(s.linkedAt) : ''}. إن ربطته من هنا فستحل قوائمك ومعلماتك محل ما عنده، ولن يستطيع المتصفح الآخر تعديلها. سجله القديم يبقى كما هو.</p>
      <div class="row" style="margin:0"><button class="pri" data-act="srvforce">نعم، اربطه من هنا</button><button data-act="srvcancel">إلغاء</button></div></div>`;
    else if (!me) h += `<p class="muted">الربط يرسل إلى الخادم قوائمك ومعلماتك ومفضلتك وصفقاتك وسجلك المحلي ليراقبها ويسجّل لها. الاعتماد يبقى قرارك أنت، والخادم لا يعتمد عملة ولا يصدر حكمًا شرعيًا.</p>
      <div class="row" style="margin:10px 0 0"><button class="pri" data-act="srvlink"${st.busy ? ' disabled' : ''}>${st.busy ? 'جارٍ الربط…' : other ? 'اربطه من هنا (يستبدل الربط الحالي)' : 'اربط هذا المتصفح بالخادم'}</button></div>`;
    else h += `<p class="muted">كل تغيير في قوائمك أو معلماتك يصل الخادم بعد لحظات${st.pushAt ? ' (آخر إرسال ' + ago(st.pushAt) + ')' : ''}. صفحة كل عملة تعرض سجل الخادم افتراضيًا.</p>
      <div class="row" style="margin:10px 0 0"><a class="btn" href="${esc(st.base)}/api/export" target="_blank" rel="noopener">تنزيل نسخة احتياطية من الخادم</a><button data-act="srvrefresh">تحديث</button>${s?.notify?.on ? `<button data-act="srvnotify"${st.testing ? ' disabled' : ''}>إشعار تجريبي إلى الهاتف</button>` : ''}<button data-act="srvunlink">فك ربط هذا المتصفح</button></div>`;
    return h + urlForm();
  }
  // لا نعيد رسم البطاقة والمستخدم يكتب في حقل داخلها أو فتح تفصيلًا.
  function paintCard() {
    const el = typeof document !== 'undefined' && document.querySelector('[data-srvcard]');
    if (!el || (document.activeElement && el.contains(document.activeElement) && document.activeElement.matches('input')) || el.querySelector('details[open]')) return;
    el.innerHTML = cardHtml();
  }
  const bar = (from, note) => !mineLinked() ? '' : `<div class="row" style="margin:0 0 14px"><span class="muted">مصدر السجل:</span>${[['server', 'الخادم (PostgreSQL)'], ['local', 'هذا المتصفح']].map(([v, t]) =>
    `<button data-act="srvsrc" data-v="${v}" aria-pressed="${from === v}">${t}</button>`).join('')}</div>${note ? `<p class="note">${esc(note)}</p>` : ''}`;
  const badge = () => {
    if (!st.ok) return cfg.link ? '<span>الخادم: <b>غير متصل</b></span>' : '';
    if (!mineLinked()) return '<span>الخادم: <b>متاح (غير مرتبط)</b></span>';
    return Date.now() - (st.status?.binance?.updated || 0) > 120e3 ? '<span class="dn"><b>الخادم لا يتلقى بيانات</b></span>' : '<span>الخادم: <b>يسجّل</b></span>';
  };

  return {
    cached: cardHtml, init() { probe().then(loadInfo).then(changed); loop(); document.addEventListener('visibilitychange', () => { if (!document.hidden) probe(); }); },
    on: f => subs.push(f), sync, link, notifyTest, probe, setUrl, bar, badge, sigOf, configOf, cands, state: st, linked: mineLinked,
    useServer: () => cfg.src === 'server' && mineLinked(),
    setSrc: v => { cfg.src = v === 'local' ? 'local' : 'server'; keep(); },
    unlink: () => { cfg.link = ''; cfg.linkAt = 0; st.pushed = ''; keep(); },
    // يُستدعى مع كل إعادة رسم لصفحة الإعدادات (كل بضع ثوانٍ مع البيانات الحية): لا نسأل الخادم أكثر من مرة كل 15 ثانية إلا بطلب صريح (force).
    refreshCard: async force => {
      if (!force && Date.now() - lastCard < 15e3) { paintCard(); return; }
      lastCard = Date.now(); await probe(); await loadInfo(); changed();
    },
    // سجل عملة من الخادم بالشكل الذي تقرؤه الصفحة (سبع قوائم)؛ ما ليس قائمة أو ليس كائنًا يُسقط فلا تنهار الصفحة على رد غير متوقع.
    async coin(s) {
      const r = await call(st.base, 'GET', '/api/coin/' + encodeURIComponent(s), undefined, { ms: 8000 });
      if (r.status !== 200) throw new Error(r.j?.error || 'HTTP ' + r.status);
      return Object.fromEntries(['decisions', 'scans', 'analyses', 'signals', 'outcomes', 'trades', 'quality'].map(k => [k, Array.isArray(r.j?.[k]) ? r.j[k].filter(x => x && typeof x === 'object') : []]));
    },
  };
})();

AFTER.push(view => { if (view.querySelector('[data-srvcard]')) RM.refreshCard(); });

Object.assign(ACT, {
  srvlink(c) { RM.link(c.S, false); return 'skip'; },
  srvforce(c) { RM.link(c.S, true); return 'skip'; },
  srvcancel() { RM.state.conflict = false; RM.state.msg = ''; },
  srvrefresh() { RM.refreshCard(true); return 'skip'; },
  srvnotify() { RM.notifyTest(); return 'skip'; },
  srvunlink(c) { RM.unlink(); RM.state.msg = 'فُكّ ربط هذا المتصفح. يبقى الخادم يراقب آخر قوائم أُرسلت إليه.'; },
  srvsrc(c, d) { RM.setSrc(d.v); },
});
FORM.srvurl = (c, form, fd) => {
  const v = String(fd.get('url') || '').trim();
  c.S.msg = RM.setUrl(v) ? (v ? 'حُفظ عنوان الخادم.' : 'مُسح عنوان الخادم؛ سيُبحث عنه تلقائيًا.') : 'عنوان غير صالح: اكتب مثل http://localhost:8766';
};
