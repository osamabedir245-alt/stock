// النسخ الاحتياطي والاستيراد وبدء نسخة جديدة. كل بياناتك في هذا المتصفح فقط، فلا حساب ولا خادم.
// الاستيراد لا يقبل إلا مفاتيح معروفة بقيم تُفحص واحدة واحدة، وما لا يصح يُسقَط بدل أن يعطّل الموقع. وتأكيده خطوتان.
const BK = (() => {
  const APP = 'spot-proto', SYM = /^[A-Z0-9]{1,20}$/, DAY = /^\d{4}-\d{2}-\d{2}$/;
  const obj = v => v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  const arr = v => Array.isArray(v) ? v : [];
  const fn = v => Number.isFinite(v) ? v : null;
  const str = (v, n) => String(v ?? '').slice(0, n);
  const pick = (v, set, d) => set.includes(v) ? v : d;
  const has = (o, k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k);
  const SIGID = /^[A-Z0-9]{1,20}-\d{8,16}$/, TID = /^[A-Za-z0-9]{1,20}$/;
  const nums = (a, n) => arr(a).slice(0, n).filter(Number.isFinite);

  const ok = {
    mine: m => Object.fromEntries(Object.entries(obj(m)).slice(0, 3000).filter(([k, v]) => SYM.test(k) && has(LISTS, v))),
    P: p => Object.fromEntries(Object.keys(PDEF).map(k => { const v = Number(obj(p)[k]); return [k, Number.isFinite(v) && v >= 0 && v < 1e13 ? (k[0] === 'n' ? Math.max(1, Math.round(v)) : v) : PDEF[k]]; })),
    log: l => arr(l).slice(-1500).filter(e => e && SYM.test(e.s) && Number.isFinite(e.at) && has(SCAN, e.to) && (e.from == null || has(SCAN, e.from)))
      .map(e => ({ s: e.s, at: e.at, data: fn(e.data), reason: str(e.reason, 12), from: e.from ?? null, to: e.to, why: str(e.why, 140), f: e.f && typeof e.f === 'object' ? { mv: fn(e.f.mv), vr: fn(e.f.vr), ac: fn(e.f.ac), liq: fn(e.f.liq) } : null })),
    last: m => Object.fromEntries(Object.entries(obj(m)).slice(0, 3000).filter(([k, v]) => SYM.test(k) && has(SCAN, v))),
    win: w => {
      if (!w || !DAY.test(w.day) || !Array.isArray(w.members)) return null;
      return { day: w.day, at: fn(w.at) ?? 0, fill: fn(w.fill) ?? 0,
        members: w.members.slice(0, 400).filter(m => m && SYM.test(m.s) && ['f', 'p', 'x'].includes(m.t) && has(CYC.WHY[m.t], m.r) && has(SCAN, m.st)).map(m => ({ s: m.s, t: m.t, r: m.r, st: m.st, it: fn(m.it) ?? 0 })),
        drop: arr(w.drop).slice(0, 400).filter(d => d && SYM.test(d.s) && has(CYC.DROP, d.r)).map(d => ({ s: d.s, r: d.r })) };
    },
    days: m => Object.fromEntries(Object.entries(obj(m)).slice(0, 3000).filter(([k, v]) => SYM.test(k) && DAY.test(v))),
    hist: h => arr(h).slice(-90).filter(x => x && DAY.test(x.d)).map(x => ({ d: x.d, n: fn(x.n) ?? 0, f: fn(x.f) ?? 0, p: fn(x.p) ?? 0, x: fn(x.x) ?? 0, c: fn(x.c) ?? 0 })),
    fav: m => Object.fromEntries(Object.keys(obj(m)).slice(0, 500).filter(k => SYM.test(k) && m[k]).map(k => [k, true])),
    exec: m => Object.fromEntries(Object.entries(obj(m)).slice(0, 1000).filter(([k]) => SIGID.test(k)).map(([k, l]) => [k, arr(l).slice(-30).filter(e => e && has(EXEC, e.st) && Number.isFinite(e.at)).map(e => ({ st: e.st, at: e.at }))]).filter(([, l]) => l.length)),
    trade: t => {
      if (!t || typeof t.id !== 'string' || !TID.test(t.id) || !SYM.test(t.s) || !(t.px > 0) || !(t.usd > 0) || !Number.isFinite(t.at)) return null;
      const o = { id: t.id.slice(0, 20), s: t.s, plat: str(t.plat, 40), at: t.at, px: t.px, usd: t.usd, fee: fn(t.fee) > 0 ? t.fee : 0, sl: t.sl > 0 && t.sl < t.px ? t.sl : null, tp: nums(t.tp, 3).filter(v => v > t.px),
        note: str(t.note, 200), sig: SIGID.test(t.sig) ? t.sig : null, st: t.st === 'closed' ? 'closed' : 'open', chk: fn(t.chk) ?? t.at,
        edits: arr(t.edits).slice(-50).filter(e => e && ['sl', 'tp', 'note'].includes(e.f) && Number.isFinite(e.at))
          .map(e => ({ at: e.at, f: e.f, from: e.f === 'tp' ? nums(e.from, 3) : e.f === 'note' ? str(e.from, 200) : fn(e.from), to: e.f === 'tp' ? nums(e.to, 3) : e.f === 'note' ? str(e.to, 200) : fn(e.to) })) };
      if (o.st === 'closed') { if (!(t.exitPx > 0) || !Number.isFinite(t.exitAt)) return null; Object.assign(o, { exitPx: t.exitPx, exitAt: t.exitAt, exitFee: fn(t.exitFee) > 0 ? t.exitFee : 0, why: pick(t.why, Object.keys(JR.WHY), 'other') }); }
      return o;
    },
    sig: g => {
      if (!g || typeof g.id !== 'string' || !SIGID.test(g.id) || !SYM.test(g.s) || !(g.px > 0) || !(g.sl > 0) || !Number.isFinite(g.at) || !Number.isFinite(g.ref)) return null;
      const tp = nums(g.tp, 3), o = { id: g.id.slice(0, 60), s: g.s, at: g.at, ref: g.ref, px: g.px, sl: g.sl, inv: fn(g.inv) ?? g.sl, tp, rr: nums(g.rr, 3), rrMix: fn(g.rrMix), dur: nums(g.dur, 2), total: fn(g.total) ?? 0,
        sc: nums(g.sc, 4), scen: pick(g.scen, Object.keys(DEEP.SCN), 'none'), why: str(g.why, 160), ver: fn(g.ver) ?? 0, rp: fn(g.rp), mk: pick(g.mk, ['rising', 'falling', 'mixed'], null),
        st: g.st === 'ended' ? 'ended' : 'active', hi: Math.min(tp.length, Math.max(0, fn(g.hi) ?? 0)), mfe: fn(g.mfe) ?? 0, mae: fn(g.mae) ?? 0, r1: fn(g.r1), tchk: fn(g.tchk) ?? undefined,
        tpAt: Object.fromEntries(Object.entries(obj(g.tpAt)).filter(([k, v]) => /^[123]$/.test(k) && Number.isFinite(v))), late: !!g.late, amb: !!g.amb };
      if (!o.tp.length || !o.dur.length || o.rr.length !== o.tp.length) return null;
      if (o.st === 'ended') { if (!g.end || !has(JR.END, g.end.k) || !Number.isFinite(g.end.at)) return null; o.end = { k: g.end.k, at: g.end.at, px: fn(g.end.px) ?? g.px }; }
      return o;
    },
    dlog: l => arr(l).slice(-800).filter(e => e && SYM.test(e.s) && Number.isFinite(e.at) && has(STATUS, e.to) && (e.from == null || has(STATUS, e.from))).map(e => ({ s: e.s, at: e.at, from: e.from ?? null, to: e.to, gate: fn(e.gate) ?? 0, why: str(e.why, 160) })),
    dlast: m => Object.fromEntries(Object.entries(obj(m)).slice(0, 3000).filter(([k, v]) => SYM.test(k) && has(STATUS, v))),
    al: a => { const d = AL.defaults(); return { on: Object.fromEntries(AL.TYPES.map(([k, , df]) => [k, typeof obj(obj(a).on)[k] === 'boolean' && df !== -1 ? a.on[k] : d.on[k]])), sys: false }; },
    alog: l => arr(l).slice(0, 300).filter(a => a && AL.TYPES.some(([k]) => k === a.k) && Number.isFinite(a.at)).map(a => ({ id: str(a.id, 24), k: a.k, s: SYM.test(a.s) ? a.s : '', at: a.at, text: str(a.text, 300), r: a.r ? 1 : 0, go: /^[a-z0-9-]{0,30}$/.test(a.go) ? a.go : '' })),
    adk: m => Object.fromEntries(Object.entries(obj(m)).slice(0, 2000).filter(([k, v]) => k.length <= 80 && Number.isFinite(v))),
    ms: m => m && ['rising', 'falling', 'mixed'].includes(m.st) ? { st: m.st, since: fn(m.since) ?? 0, n: 0, c: m.st } : undefined,
  };

  // الحالة المحفوظة فقط (بلا الحقول المؤقتة ولا نتائج المعايرة، فهذه تُعاد).
  const SKIP = ['msg', 'q', 'qshow', 'imp', 'rst', 'tform', 'tclose', 'tedit', 'del', 'cal'];
  const pack = S => { const o = {}; for (const k in S) if (!SKIP.includes(k)) o[k] = S[k]; return o; };
  const doc = S => JSON.stringify({ app: APP, v: 2, at: Date.now(), state: pack(S) });

  function parse(text) {
    let j;
    try { j = JSON.parse(text); } catch { return { err: 'الملف ليس نسخة احتياطية صالحة (JSON غير مقروء).' }; }
    if (!j || j.app !== APP || !obj(j.state) || !Number.isFinite(j.v)) return { err: 'هذا الملف ليس نسخة احتياطية من هذا الموقع.' };
    if (j.v > 2) return { err: 'النسخة أحدث من هذا الموقع؛ حدّث الموقع أولًا.' };
    const s = j.state, st = {};
    const set = (k, v) => { if (v !== undefined && v !== null) st[k] = v; };
    set('mine', ok.mine(s.mine)); set('P', ok.P(s.P)); set('log', ok.log(s.log)); set('last', ok.last(s.last));
    set('win', ok.win(s.win)); set('pw', ok.win(s.pw)); set('seen', ok.days(s.seen)); set('sp', ok.days(s.sp)); set('hist', ok.hist(s.hist));
    set('fav', ok.fav(s.fav)); set('exec', ok.exec(s.exec));
    set('trades', arr(s.trades).slice(0, 2000).map(ok.trade).filter(Boolean));
    set('sigs', arr(s.sigs).slice(-400).map(ok.sig).filter(Boolean));
    set('dlog', ok.dlog(s.dlog)); set('dlast', ok.dlast(s.dlast)); set('al', ok.al(s.al)); set('alog', ok.alog(s.alog)); set('adk', ok.adk(s.adk)); set('ms', ok.ms(s.ms));
    set('tab', pick(s.tab, Object.keys(LISTS), 'approved')); set('sort', pick(s.sort, Object.keys(SORT), 'rank')); set('flt', pick(s.flt, Object.keys(FLT), 'all')); set('ctf', pick(s.ctf, ['15m', '1h', '4h'], '15m'));
    st.v = 2; st.halalApproved = true; st.cuApproved = true; st.welcome = false;
    const n = k => Object.keys(st.mine).filter(x => st.mine[x] === k).length;
    return { state: st, at: j.at, sum: { approved: n('approved'), external: n('external'), excluded: n('excluded'), review: n('review'), trades: st.trades.length, sigs: st.sigs.length, fav: Object.keys(st.fav).length, alerts: st.alog.length } };
  }
  return { APP, doc, pack, parse };
})();

function download(name, text) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

Object.assign(ACT, {
  welcome(c) { c.S.welcome = false; },
  bkexp(c) {
    download(`spot-backup-${new Date().toISOString().slice(0, 10)}.json`, BK.doc(c.S));
    c.S.msg = 'نُزّلت النسخة الاحتياطية. احفظها في مكان آمن؛ فيها قوائمك وصفقاتك وإعداداتك.';
  },
  bkcopy(c) {
    (navigator.clipboard?.writeText(BK.doc(c.S)) ?? Promise.reject()).then(() => { c.S.msg = 'نُسخت النسخة الاحتياطية إلى الحافظة. الصقها في ملف نصي واحفظه بامتداد .json.'; c.render(); }, () => { c.S.msg = 'تعذر النسخ إلى الحافظة؛ استخدم التنزيل.'; c.render(); });
    return 'skip';
  },
  bkimp(c) {
    if (!c.S.imp?.state) return;
    c.replace(c.S.imp.state);
    c.S.msg = 'استُوردت النسخة الاحتياطية. راجع قائمة المعتمدة قبل الاعتماد عليها، فاعتماد العملات قرارك أنت.';
    c.refresh();
  },
  bkcancel(c) { delete c.S.imp; },
  bkrst(c) { c.S.rst = true; },
  bkrstno(c) { delete c.S.rst; },
  bkrstyes(c) { try { localStorage.removeItem(c.KEY); } catch {} location.reload(); return 'skip'; },
});
CHG.impfile = (c, t) => {
  const f = t.files?.[0];
  if (!f) return 'skip';
  if (f.size > 12e6) { c.S.msg = 'الملف كبير جدًا ليكون نسخة احتياطية من هذا الموقع.'; c.render(); return 'skip'; }
  const r = new FileReader();
  r.onload = () => { const res = BK.parse(String(r.result)); if (res.err) { c.S.msg = res.err; delete c.S.imp; } else { c.S.imp = res; c.S.msg = ''; } c.render(); };
  r.onerror = () => { c.S.msg = 'تعذرت قراءة الملف.'; c.render(); };
  r.readAsText(f);
  return 'skip';
};

Object.assign(V, {
  backup(S) {
    const i = S.imp?.sum ? S.imp : null;
    const confirm = i ? `<div class="note" role="alert"><p><b>نسخة من ${when(i.at)}</b> فيها ${num(i.sum.approved)} عملة معتمدة و${num(i.sum.external)} من المصادر الخارجية و${num(i.sum.excluded)} مستبعدة، و${num(i.sum.trades)} صفقة و${num(i.sum.sigs)} إشارة و${num(i.sum.fav)} في المفضلة.</p>
      <p>الاستيراد <b>يستبدل</b> كل ما في هذا المتصفح الآن. وإن كانت النسخة من شخص آخر فقوائمه ليست قرارك: راجع المعتمدة قبل الاعتماد عليها.</p>
      <div class="row" style="margin:0"><button class="pri" data-act="bkimp">استيراد واستبدال</button><button data-act="bkcancel">إلغاء</button></div></div>` : '';
    return `<h2>النسخ الاحتياطي والبيانات</h2>${msg(S)}
      <div class="card"><p>كل بياناتك في هذا المتصفح فقط: قوائمك واعتماداتك والإعدادات والمفضلة وصفقاتك وإشاراتك وتنبيهاتك. لا يوجد حساب ولا خادم، فمسح بيانات المتصفح يمسحها كلها. نزّل نسخة بين حين وآخر، أو انقلها إلى جهاز آخر.</p>
        <div class="row"><button data-act="bkexp">تنزيل نسخة احتياطية</button><button data-act="bkcopy">نسخها إلى الحافظة</button></div>
        <label class="f"><span>استيراد نسخة احتياطية (ملف .json)</span><input type="file" id="imp-file" accept=".json,application/json" data-chg="impfile"></label>${confirm}
        <p class="muted" style="margin-top:14px">أصدقاؤك يبدأون بنسخة نظيفة: لا عملات معتمدة، وقوائم الفرز الشرعي المنشورة تظهر لهم في «مصدر خارجي» للبحث فقط، والاعتماد قرار كل شخص بنفسه.</p></div>
      <div class="card" style="margin-top:14px"><h3>مسح بياناتي من هذا المتصفح</h3>
        ${S.rst ? `<p role="alert">سيُمسح كل شيء هنا ولا يمكن التراجع: قوائمك وصفقاتك وإعداداتك وسجلاتك. نزّل نسخة احتياطية أولًا إن كنت تريدها.</p>
          <div class="row" style="margin:0"><button class="pri" data-act="bkrstyes">نعم، امسح كل شيء</button><button data-act="bkrstno">إلغاء</button></div>`
        : '<p class="muted">يعيد الموقع كأنك فتحته أول مرة. يطلب منك تأكيدًا قبل المسح.</p><button data-act="bkrst">مسح بياناتي…</button>'}</div>`;
  },
});
