// دفتر الصفقات الفعلية والإحصائيات. الإشارة ما قاله النظام (وضع الظل)، والصفقة الفعلية ما نفذته أنت بنفسك على المنصة.
// التطبيق لا ينفذ أي أمر ولا يملك مفاتيح تداول: هذا سجل بما تُدخله أنت فقط، والأرقام تُحسب منه.
const JR = (() => {
  const nz = v => { const x = parseFloat(v); return Number.isFinite(x) ? x : null; };
  const open = S => (S.trades || []).filter(t => t.st === 'open');
  const mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
  const sum = a => a.reduce((x, y) => x + y, 0);

  // الربح/الخسارة: الكمية = المبلغ ÷ سعر الدخول، والصافي بعد الرسوم المسجلة. R = الحركة مقسومة على المخاطرة إن وُجد وقف.
  // المخاطرة تُقاس من وقف الدخول الأول قبل أي تعديل لاحق، فتحريك الوقف (مثلًا إلى الدخول) لا يغيّر R بأثر رجعي.
  const sl0 = t => { const e = (t.edits || []).find(x => x.f === 'sl'); return e ? e.from : t.sl; };
  function calc(t, p) {
    if (!(t.px > 0) || !(t.usd > 0) || !Number.isFinite(p)) return null;
    const net = t.usd / t.px * (p - t.px) - (t.fee || 0) - (t.st === 'closed' ? t.exitFee || 0 : 0), s0 = sl0(t);
    return { usd: net, pct: 100 * net / t.usd, r: s0 && s0 < t.px ? (p - t.px) / (t.px - s0) : null };
  }
  const live = t => calc(t, LIVE.tick[t.s]?.p);
  const final = t => t.st === 'closed' ? calc(t, t.exitPx) : null;
  const plHtml = (S, id) => {
    const t = (S.trades || []).find(x => x.id === id), c = t && (t.st === 'closed' ? final(t) : live(t));
    if (!c) return '<span class="muted">—</span>';
    return `<span class="n ${c.usd > 0 ? 'up' : c.usd < 0 ? 'dn' : ''}">${(c.usd > 0 ? '+' : '') + c.usd.toFixed(2)} USDT (${(c.pct > 0 ? '+' : '') + c.pct.toFixed(2)}%)</span>${c.r != null ? ' ' + rr(c.r) : ''}`;
  };

  // إحصائيات الصفقات المغلقة. لا نستنتج شيئًا قويًا من عينة صغيرة، ولذلك تُعرض أعداد العينة بجانب كل رقم.
  function stats(list) {
    const L = list.filter(t => t.st === 'closed').sort((a, b) => a.exitAt - b.exitAt), rs = L.map(t => ({ t, c: final(t) })).filter(x => x.c);
    const n = rs.length;
    if (!n) return { n: 0 };
    const w = rs.filter(x => x.c.usd > 0), l = rs.filter(x => x.c.usd <= 0), gw = sum(w.map(x => x.c.usd)), gl = -sum(l.map(x => x.c.usd));
    let cum = 0, peak = 0, dd = 0, run = 0, streak = 0;
    for (const x of rs) { cum += x.c.usd; peak = Math.max(peak, cum); dd = Math.max(dd, peak - cum); run = x.c.usd <= 0 ? run + 1 : 0; streak = Math.max(streak, run); }
    const withR = rs.filter(x => x.c.r != null);
    return { n, wins: w.length, losses: l.length, win: w.length / n, avgW: mean(w.map(x => x.c.usd)), avgL: mean(l.map(x => x.c.usd)), net: sum(rs.map(x => x.c.usd)),
      pf: gl > 0 ? gw / gl : null, exp: sum(rs.map(x => x.c.usd)) / n, streak, dd, dur: mean(rs.map(x => x.t.exitAt - x.t.at)), nR: withR.length, avgR: mean(withR.map(x => x.c.r)) };
  }

  const DONE = new Set(['tp', 'sl', 'inv', 'exp']);
  const END = { tp: 'وصلت كل الأهداف', sl: 'SL تحقق على السوق', inv: 'أُبطلت بإغلاق تحت مستوى الإبطال', exp: 'انتهت مدة التتبع', lost: 'ضاعت شموع التتبع فلا تُحسب', rm: 'أُخرجت العملة من المعتمدة فلا تُحسب' };
  // أداء الإشارات: يُحسب من الإشارات المنتهية فقط؛ ما ضاع تتبعه لا يدخل. النتيجة بوحدة R: هدف 1 أو وقف أو إبطال، أيها أولًا.
  function sigStats(sigs) {
    const L = sigs.filter(x => x.st === 'ended' && DONE.has(x.end.k) && x.r1 != null);
    const grp = f => { const g = L.filter(f); return { n: g.length, tp1: g.length ? g.filter(x => x.hi >= 1).length / g.length : null, avg: mean(g.map(x => x.r1)), net: sum(g.map(x => x.r1)) }; };
    const tt = L.filter(x => x.tpAt?.[1]), act = sigs.filter(x => x.st === 'active').length;
    return { n: L.length, act, lost: sigs.filter(x => x.st === 'ended' && (x.end.k === 'lost' || x.end.k === 'rm')).length, all: grp(() => true),
      tp: [1, 2, 3].map(k => L.filter(x => x.hi >= k && x.tp.length >= k).length), tpN: [1, 2, 3].map(k => L.filter(x => x.tp.length >= k).length),
      sl: L.filter(x => x.end.k === 'sl').length, inv: L.filter(x => x.end.k === 'inv').length, exp: L.filter(x => x.end.k === 'exp').length, amb: L.filter(x => x.amb).length,
      score: [[60, 70], [70, 80], [80, 101]].map(([a, b]) => [`${a}–${Math.min(b - 1, 100)}`, grp(x => x.total >= a && x.total < b)]),
      scen: Object.keys(DEEP.SCN).filter(k => k !== 'none').map(k => [DEEP.SCN[k][1], grp(x => x.scen === k)]).filter(([, g]) => g.n),
      mk: ['rising', 'mixed', 'falling'].map(k => [MKT.LAB[k], grp(x => x.mk === k)]).filter(([, g]) => g.n),
      time: tt.length ? { n: tt.length, actual: mean(tt.map(x => (x.tpAt[1] - x.at) / 36e5)), expected: mean(tt.map(x => x.dur[0])), within: tt.filter(x => (x.tpAt[1] - x.at) / 36e5 <= x.dur[0]).length / tt.length } : null };
  }

  const localInput = t => { const d = new Date(t - new Date(t).getTimezoneOffset() * 6e4); return d.toISOString().slice(0, 16); };
  const small = n => n < 30 ? `<p class="muted">العينة صغيرة (${num(n)} من 30 على الأقل للحديث عن نمط)، فلا تُبنى عليها استنتاجات قوية.</p>` : '';

  function form(S) {
    const f = S.tform, coins = [...new Set([...mine(S, 'approved'), f?.s].filter(Boolean))].sort();
    const sg = (S.sigs || []).find(x => x.id === f.sig), p0 = f.px ?? LIVE.tick[f.s || coins[0]]?.p ?? sg?.px ?? '';
    const tps = f.tp ?? sg?.tp ?? [];
    const lab = (t, inner, cls = '') => `<label class="f ${cls}"><span>${t}</span>${inner}</label>`;
    const inp = (name, v = '', extra = '') => `<input type="number" name="${name}" step="any" min="0" value="${v === '' || v == null ? '' : +Number(v).toPrecision(8)}" ${extra}>`;
    return `<form id="tform" class="card fg-wrap"><h3 style="margin-top:0">تسجيل صفقة نفذتها بنفسك</h3>
      <p class="muted">سجل ما فعلته على المنصة. الموقع لا ينفذ أي أمر، ويحسب ربحك وخسارتك مما تُدخله هنا فقط (شراء Spot).</p>
      <div class="fg">${lab('العملة', `<select name="s" required>${coins.map(c => `<option${c === (f.s || coins[0]) ? ' selected' : ''}>${esc(c)}</option>`).join('')}</select>`)}
        ${lab('المنصة (اختياري)', '<input type="text" name="plat" maxlength="40" placeholder="مثل: Binance">')}
        ${lab('وقت الدخول', `<input type="datetime-local" name="at" value="${localInput(Date.now())}" required>`)}
        ${lab('سعر الدخول (USDT)', inp('px', p0, 'required'))}${lab('المبلغ (USDT)', inp('usd', f.usd ?? '', 'required'))}${lab('رسوم الدخول (USDT)', inp('fee', f.fee ?? ''))}
        ${lab('وقف الخسارة', inp('sl', f.sl ?? sg?.sl ?? ''))}${lab('الهدف 1', inp('tp1', tps[0]))}${lab('الهدف 2', inp('tp2', tps[1]))}${lab('الهدف 3', inp('tp3', tps[2]))}
        ${lab('الإشارة المرتبطة (اختياري)', `<select name="sig"><option value="">لا يوجد</option>${(S.sigs || []).slice(-30).reverse().map(x => `<option value="${esc(x.id)}"${x.id === f.sig ? ' selected' : ''}>${esc(x.s)} · ${new Date(x.at).toLocaleString('ar-u-nu-latn', { dateStyle: 'short', timeStyle: 'short' })}</option>`).join('')}</select>`)}
        ${lab('ملاحظة', '<input type="text" name="note" maxlength="200">', 'wide')}</div>
      <div class="row" style="margin:14px 0 0"><button class="pri">حفظ الصفقة</button><button type="button" data-act="tcancel">إلغاء</button></div></form>`;
  }
  function closeForm(S, t) {
    const lab = (a, b) => `<label class="f"><span>${a}</span>${b}</label>`;
    return `<form id="tclose" class="card fg-wrap"><h3 style="margin-top:0">إغلاق صفقة ${sym(t.s)}</h3><input type="hidden" name="id" value="${esc(t.id)}">
      <div class="fg">${lab('سعر الخروج (USDT)', `<input type="number" name="px" step="any" min="0" value="${LIVE.tick[t.s]?.p ?? ''}" required>`)}
        ${lab('وقت الخروج', `<input type="datetime-local" name="at" value="${localInput(Date.now())}" required>`)}${lab('رسوم الخروج (USDT)', '<input type="number" name="fee" step="any" min="0">')}
        ${lab('سبب الإغلاق', `<select name="why">${Object.entries(WHY).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>`)}</div>
      <div class="row" style="margin:14px 0 0"><button class="pri">تأكيد الإغلاق</button><button type="button" data-act="tcancel">إلغاء</button></div></form>`;
  }
  function editForm(S, t) {
    const fld = (a, n, v) => `<label class="f"><span>${a}</span><input type="number" name="${n}" step="any" min="0" value="${v ? +Number(v).toPrecision(8) : ''}"></label>`;
    return `<form id="tedit" class="card fg-wrap"><h3 style="margin-top:0">تعديل صفقة ${sym(t.s)}</h3><input type="hidden" name="id" value="${esc(t.id)}">
      <p class="muted">كل تعديل يُسجَّل كحدث ولا يمحو ما قبله.</p>
      <div class="fg">${fld('وقف الخسارة', 'sl', t.sl)}${fld('الهدف 1', 'tp1', t.tp?.[0])}${fld('الهدف 2', 'tp2', t.tp?.[1])}${fld('الهدف 3', 'tp3', t.tp?.[2])}
        <label class="f wide"><span>ملاحظة</span><input type="text" name="note" maxlength="200" value="${esc(t.note || '')}"></label></div>
      <div class="row" style="margin:14px 0 0"><button class="pri">حفظ التعديل</button><button type="button" data-act="tcancel">إلغاء</button></div></form>`;
  }
  const WHY = { tp: 'وصلت هدفي', sl: 'ضرب وقف الخسارة', manual: 'خروج يدوي بقراري', other: 'سبب آخر' };

  return { nz, open, sl0, calc, live, final, plHtml, stats, sigStats, form, closeForm, editForm, WHY, END, DONE, localInput, small, mean };
})();

// ===== الأحداث =====
Object.assign(ACT, {
  tnew(c, d) { c.S.tform = { s: d.a || undefined, sig: d.sig || null }; delete c.S.tclose; delete c.S.tedit; if (location.hash !== '#trades') { location.hash = 'trades'; return 'skip'; } },
  tcancel(c) { delete c.S.tform; delete c.S.tclose; delete c.S.tedit; },
  tcloseopen(c, d) { c.S.tclose = d.a; delete c.S.tform; delete c.S.tedit; },
  teditopen(c, d) { c.S.tedit = d.a; delete c.S.tform; delete c.S.tclose; },
  tdel(c, d) { c.S.del = d.a; },
  tdelno(c) { delete c.S.del; },
  tdelyes(c, d) { c.S.trades = c.S.trades.filter(t => t.id !== d.a); delete c.S.del; c.S.msg = 'حُذفت الصفقة من سجلك.'; },
  exec(c, d) { if (execOf(c.S, d.a) !== d.st) (c.S.exec[d.a] ??= []).push({ st: d.st, at: Date.now() }); },
});

FORM.tform = (c, form, fd) => {
  const S = c.S, g = k => JR.nz(fd.get(k)), s = String(fd.get('s') || ''), px = g('px'), usd = g('usd'), fee = g('fee') ?? 0, sl = g('sl');
  const tp = [g('tp1'), g('tp2'), g('tp3')].filter(v => v != null && v > 0).sort((a, b) => a - b);
  const at = new Date(String(fd.get('at'))).getTime();
  const bad = !S.mine[s] ? 'اختر عملة من قوائمك.' : !(px > 0) ? 'سعر الدخول يجب أن يكون أكبر من صفر.' : !(usd > 0) ? 'المبلغ يجب أن يكون أكبر من صفر.' : fee < 0 ? 'الرسوم لا تكون سالبة.'
    : sl != null && sl > 0 && sl >= px ? 'وقف الخسارة يجب أن يكون أقل من سعر الدخول (شراء Spot).' : tp.some(v => v <= px) ? 'الأهداف يجب أن تكون أعلى من سعر الدخول.'
    : !Number.isFinite(at) || at > Date.now() + 3e5 ? 'وقت الدخول غير صالح أو في المستقبل.' : '';
  if (bad) { S.msg = bad; return; }
  const sig = String(fd.get('sig') || ''), t = { id: 't' + Date.now().toString(36), s, plat: String(fd.get('plat') || '').slice(0, 40), at, px, usd, fee, sl: sl > 0 ? sl : null, tp,
    note: String(fd.get('note') || '').slice(0, 200), sig: (S.sigs || []).some(x => x.id === sig) ? sig : null, st: 'open', chk: at, edits: [] };
  (S.trades ??= []).push(t);
  if (t.sig && execOf(S, t.sig) !== 'yes') (S.exec[t.sig] ??= []).push({ st: 'yes', at: Date.now() });
  delete S.tform; S.msg = `سُجلت صفقة ${s}/USDT.`;
  c.refresh();
};
FORM.tclose = (c, form, fd) => {
  const S = c.S, t = (S.trades || []).find(x => x.id === fd.get('id') && x.st === 'open');
  if (!t) { delete S.tclose; return; }
  const px = JR.nz(fd.get('px')), fee = JR.nz(fd.get('fee')) ?? 0, at = new Date(String(fd.get('at'))).getTime();
  if (!(px > 0) || fee < 0 || !Number.isFinite(at) || at < t.at || at > Date.now() + 3e5) { S.msg = 'تحقق من سعر الخروج ووقته؛ لا يسبق وقت الدخول ولا يكون في المستقبل.'; return; }
  Object.assign(t, { st: 'closed', exitPx: px, exitFee: fee, exitAt: at, why: JR.WHY[fd.get('why')] ? String(fd.get('why')) : 'other' });
  if (t.sig && execOf(S, t.sig) !== 'closed') (S.exec[t.sig] ??= []).push({ st: 'closed', at: Date.now() });
  delete S.tclose; S.msg = `أُغلقت صفقة ${t.s}/USDT.`;
};
FORM.tedit = (c, form, fd) => {
  const S = c.S, t = (S.trades || []).find(x => x.id === fd.get('id') && x.st === 'open');
  if (!t) { delete S.tedit; return; }
  const sl = JR.nz(fd.get('sl')), tp = ['tp1', 'tp2', 'tp3'].map(k => JR.nz(fd.get(k))).filter(v => v != null && v > 0).sort((a, b) => a - b), note = String(fd.get('note') || '').slice(0, 200);
  if (tp.some(v => v <= t.px) || sl > 0 && tp.length && sl >= tp[0]) { S.msg = 'الأهداف أعلى من سعر الدخول، والوقف أقل من الهدف الأول. ويجوز رفع الوقف إلى الدخول أو فوقه لحماية الربح.'; return; }
  const now = Date.now(), ev = [];
  if ((sl > 0 ? sl : null) !== t.sl) ev.push({ at: now, f: 'sl', from: t.sl, to: sl > 0 ? sl : null });
  if (JSON.stringify(tp) !== JSON.stringify(t.tp || [])) ev.push({ at: now, f: 'tp', from: t.tp || [], to: tp });
  if (note !== (t.note || '')) ev.push({ at: now, f: 'note', from: t.note || '', to: note });
  (t.edits ??= []).push(...ev);
  Object.assign(t, { sl: sl > 0 ? sl : null, tp, note });
  delete S.tedit; S.msg = ev.length ? 'حُفظ التعديل وسُجل في تاريخ الصفقة.' : 'لا يوجد تغيير.';
};

Object.assign(V, {
  trades(S) {
    const sigs = S.sigs || [], act = sigs.filter(x => x.st === 'active').reverse(), ended = sigs.filter(x => x.st === 'ended').reverse().slice(0, 25);
    const trades = S.trades || [], openT = trades.filter(t => t.st === 'open').reverse(), closed = trades.filter(t => t.st === 'closed').sort((a, b) => b.exitAt - a.exitAt);
    const execBtns = x => `<div class="row" style="margin:6px 0 0">${Object.entries(EXEC).map(([k, v]) => `<button data-act="exec" data-a="${esc(x.id)}" data-st="${k}" aria-pressed="${k === execOf(S, x.id)}">${v}</button>`).join('')}</div>`;
    const sigCard = x => { const p = LIVE.tick[x.s]?.p, d = p ? 100 * (p - x.px) / x.px : null;
      return `<div class="card"><h3>${sym(x.s)} ${x.late ? '<span class="st warn">تأخرت عن المدة المتوقعة</span>' : ''}</h3>
        ${kv('دخول الإشارة', price(x.px))}${kv('السعر الآن', `${pxs(x.s)} ${d == null ? '' : signed(d, 2)}`)}${kv('وقف الخسارة', price(x.sl))}
        ${x.tp.map((v, i) => kv('الهدف ' + (i + 1), `${price(v)} ${x.hi > i ? '<span class="up">✓ تحقق على السوق</span>' : ''}`)).join('')}
        ${kv('الدرجة', num(x.total + ' / 100'))}${kv('المدة المتوقعة للهدف 1', num(x.dur[0] + ' س'))}${kv('منذ', dur(Date.now() - x.at))}
        <p class="muted" style="margin:8px 0 0">${esc(x.why)} · <a href="#coin-${x.s.toLowerCase()}">التفاصيل</a></p>
        <p class="muted" style="margin:10px 0 0">وضع التنفيذ (من تسجيلك أنت)</p>${execBtns(x)}
        ${['yes', 'nodetail'].includes(execOf(S, x.id)) && !trades.some(t => t.sig === x.id) ? `<p style="margin:8px 0 0"><button data-act="tnew" data-a="${esc(x.s)}" data-sig="${esc(x.id)}">سجّل تفاصيل صفقتك</button></p>` : ''}</div>`; };
    const sigPart = act.length ? `<div class="grid">${act.map(sigCard).join('')}</div>` : '<p class="note">لا توجد إشارات تجريبية نشطة الآن. الإشارات لا تُسجَّل إلا أثناء فتح الموقع وبعد اجتياز التحليل العميق كل البوابات.</p>';

    const tRow = t => { const c = JR.live(t);
      return { cells: [sym(t.s), when(t.at), price(t.px), pxs(t.s), `<span data-pl="${esc(t.id)}">${JR.plHtml(S, t.id)}</span>`,
        `${t.sl ? 'وقف ' + price(t.sl) : '<span class="muted">بلا وقف</span>'}${t.tp?.length ? '<br><span class="muted">' + t.tp.map(v => price(v)).join(' · ') + '</span>' : ''}`, dur(Date.now() - t.at),
        S.del === t.id ? `<span class="muted">حذف نهائي؟</span> <button data-act="tdelyes" data-a="${esc(t.id)}" class="pri">نعم، احذف</button> <button data-act="tdelno">لا</button>`
          : `<button data-act="tcloseopen" data-a="${esc(t.id)}">إغلاق</button> <button data-act="teditopen" data-a="${esc(t.id)}">تعديل</button> <button data-act="tdel" data-a="${esc(t.id)}">حذف</button>`] }; };
    const cRow = t => ({ cells: [sym(t.s), when(t.at), when(t.exitAt), price(t.px), price(t.exitPx), `<span data-pl="${esc(t.id)}">${JR.plHtml(S, t.id)}</span>`, esc(JR.WHY[t.why] || '—'), dur(t.exitAt - t.at),
      S.del === t.id ? `<button data-act="tdelyes" data-a="${esc(t.id)}" class="pri">نعم، احذف</button> <button data-act="tdelno">لا</button>` : `<button data-act="tdel" data-a="${esc(t.id)}">حذف</button>`] });
    const edits = trades.flatMap(t => (t.edits || []).map(e => ({ t, e }))).sort((a, b) => b.e.at - a.e.at).slice(0, 15).map(({ t, e }) => ({ cells: [sym(t.s), when(e.at), { sl: 'وقف الخسارة', tp: 'الأهداف', note: 'الملاحظة' }[e.f],
      `${Array.isArray(e.from) ? e.from.join(' · ') || '—' : esc(e.from ?? '—')} ← ${Array.isArray(e.to) ? e.to.join(' · ') || '—' : esc(e.to ?? '—')}`] }));
    const log = Object.entries(S.exec || {}).flatMap(([id, l]) => l.map(e => ({ id, ...e }))).sort((x, y) => y.at - x.at).slice(0, 20)
      .map(e => ({ cells: [sym(sigs.find(x => x.id === e.id)?.s || e.id.split('-')[0]), esc(EXEC[e.st] || e.st), when(e.at)] }));
    const past = ended.map(x => ({ cells: [sym(x.s), when(x.at), EXEC[execOf(S, x.id)], `<span class="st ${x.hi >= 1 ? 'enter' : x.end.k === 'lost' || x.end.k === 'rm' ? 'na' : 'none'}">${esc(JR.END[x.end.k])}${x.hi ? ` · بلغت TP${x.hi}` : ''}</span>`, x.r1 == null || x.end.k === 'lost' || x.end.k === 'rm' ? '—' : rr(x.r1)] }));

    const pre = S.tform ? JR.form(S) : S.tclose && trades.find(t => t.id === S.tclose) ? JR.closeForm(S, trades.find(t => t.id === S.tclose)) : S.tedit && trades.find(t => t.id === S.tedit) ? JR.editForm(S, trades.find(t => t.id === S.tedit)) : '';
    return `<h1>الصفقات والإشارات</h1>
      <p class="lead">الإشارة ما قاله النظام، والصفقة الفعلية ما نفذته أنت على المنصة. التطبيق لا ينفذ أي أمر، ويتابع كل إشارة تلقائيًا حتى لو لم تدخلها، ويحسب أرقام صفقاتك مما تسجله أنت.</p>
      ${msg(S)}${pre}
      <div class="row" style="margin-top:18px"><button class="pri" data-act="tnew" data-a="">تسجيل صفقة جديدة</button></div>
      <h2>صفقاتي المفتوحة</h2>${table('stack', ['العملة', 'الدخول', 'سعر الدخول', 'الآن', 'الربح/الخسارة', 'الوقف والأهداف', 'المدة', 'إجراءات'], openT.map(tRow), 'لا توجد صفقات مفتوحة. السعر يتحدث كل بضع ثوانٍ، وتصلك تنبيهات الوقف والأهداف من صفحة التنبيهات.')}
      <h2>إشارات التحليل العميق النشطة <span class="muted">· تجريبية</span></h2>${sigPart}
      <p class="muted" style="margin-top:10px">عدم التسجيل لا يعني أنك لم تدخل؛ تبقى الحالة «غير محدد» حتى تعدّلها. كل تعديل يُحفظ كحدث جديد ولا يمحو ما قبله. وصول السوق إلى الوقف أو الهدف يُسجَّل كحدث سوقي، ولا يُفترض أنه خروجك أنت.</p>
      ${closed.length ? `<h2>صفقاتي المغلقة</h2>${table('stack', ['العملة', 'الدخول', 'الخروج', 'سعر الدخول', 'سعر الخروج', 'الصافي بعد الرسوم', 'السبب', 'المدة', ''], closed.map(cRow), '')}` : ''}
      ${edits.length ? `<h2>تعديلات الصفقات</h2>${table('stack', ['العملة', 'الوقت', 'الحقل', 'من ← إلى'], edits, '')}` : ''}
      <h2>إشارات انتهت</h2>${table('stack', ['العملة', 'الوقت', 'وضع التنفيذ', 'النتيجة', 'بوحدة R'], past, 'لا توجد إشارات منتهية بعد.')}
      <h2>سجل تعديل وضع التنفيذ</h2>${table('stack', ['العملة', 'الحالة', 'الوقت'], log, 'لم تسجل أي وضع تنفيذ بعد.')}`;
  },

  stats(S) {
    const T = JR.stats(S.trades || []), G = JR.sigStats(S.sigs || []), closed = (S.trades || []).filter(t => t.st === 'closed');
    const money = v => v == null ? '—' : `<span class="n ${v > 0 ? 'up' : v < 0 ? 'dn' : ''}">${(v > 0 ? '+' : '') + v.toFixed(2)}</span>`;
    const actual = T.n ? `<div class="grid"><div class="card"><h3>تداولك الفعلي <span class="muted">· ${num(T.n)} صفقة</span></h3><div class="fig">${pct(T.win)}</div>
        <p class="muted">${num(T.wins)} رابحة و${num(T.losses)} خاسرة. نسبة النجاح وحدها لا تكفي؛ انظر صافي الربح وحجم الأرباح مقابل الخسائر.</p></div>
        <div class="card"><h3>الأرقام بعد الرسوم (USDT)</h3>${kv('الصافي', money(T.net))}${kv('متوسط الرابحة', money(T.avgW))}${kv('متوسط الخاسرة', money(T.avgL))}${kv('عامل الربح', f2(T.pf))}${kv('متوسط كل صفقة', money(T.exp))}</div>
        <div class="card"><h3>المخاطر والمدة</h3>${kv('أطول سلسلة خسائر', num(T.streak))}${kv('أقصى تراجع', money(-T.dd))}${kv('متوسط المدة', dur(T.dur))}${T.nR ? kv('متوسط R (' + T.nR + ' صفقة بوقف)', rr(T.avgR)) : ''}</div></div>${JR.small(T.n)}`
      : '<p class="note">لا توجد صفقات مغلقة بعد. سجّل صفقاتك من صفحة <a href="#trades">الصفقات</a> وستظهر أرقامك هنا.</p>';
    const why = Object.entries(JR.WHY).map(([k, v]) => [v, closed.filter(t => t.why === k).length]).filter(([, n]) => n);
    const gtab = (rows, label) => rows.length ? table('stack', [label, 'العدد', 'وصلت TP1', 'متوسط النتيجة', 'مجموع النتيجة'], rows.map(([k, g]) => ({ cells: [esc(k), num(g.n), pct(g.tp1), rr(g.avg), rr(g.net)] })), '') : '';
    const sigs = G.n || G.act ? `<div class="grid"><div class="card"><h3>نتائج ${num(G.n)} إشارة منتهية</h3>
        ${bars([['وصلت TP1', G.tp[0]], ['وصلت TP2', G.tp[1]], ['وصلت TP3', G.tp[2]], ['ضربت SL', G.sl], ['أُبطلت', G.inv], ['انتهت مدتها', G.exp]], Math.max(1, G.n))}
        <p class="muted">${num(G.act)} ما زالت نشطة${G.lost ? ` · ${num(G.lost)} لا تُحسب لضياع تتبعها` : ''}${G.amb ? ` · ${num(G.amb)} لمست الوقف والهدف في شمعة واحدة وافترضنا الوقف أولًا` : ''}.</p></div>
        <div class="card"><h3>النتيجة بوحدة R</h3>${kv('المجموع', rr(G.all.net))}${kv('المتوسط لكل إشارة', rr(G.all.avg))}${kv('وصلت TP1', pct(G.all.tp1))}
        ${G.time ? kv('وقت TP1: الفعلي مقابل المتوقع', `${num(G.time.actual.toFixed(1))} س مقابل ${num(G.time.expected.toFixed(1))} س`) + kv('وصلته خلال المتوقع', pct(G.time.within)) : ''}
        <p class="muted">R = مخاطرة الإشارة. النتيجة: الهدف الأول أو الوقف أو الإبطال، أيها أولًا، بلا رسوم.</p></div></div>${JR.small(G.n)}
        ${gtab(G.score, 'درجة الإشارة')}${gtab(G.scen, 'السيناريو')}${gtab(G.mk, 'حالة السوق عند الإشارة')}`
      : '<p class="note">لا توجد إشارات منتهية بعد. الإشارات التجريبية تُسجَّل أثناء فتح الموقع وتُتبع تلقائيًا؛ جرّب <a href="#calib">الاختبار التاريخي</a> لترى كيف كان المحرك سيتصرف على الماضي.</p>';
    const linked = closed.filter(t => t.sig && (S.sigs || []).some(x => x.id === t.sig)).map(t => { const g = S.sigs.find(x => x.id === t.sig), c = JR.final(t);
      return { cells: [sym(t.s), when(t.at), c ? money(c.usd) + ' USDT' : '—', g.st === 'ended' ? esc(JR.END[g.end.k]) : 'نشطة', g.r1 == null ? '—' : rr(g.r1)] }; });
    return `<h1>الإحصائيات</h1>
      <p class="lead">أداء الإشارات يشمل كل الإشارات حتى التي لم تدخلها، أما التداول الفعلي فيشمل ما سجلته أنت فقط. لا تُبنى استنتاجات قوية من عينة صغيرة، والإحصائيات لا تغير النظام تلقائيًا.</p>
      <h2>تداولي الفعلي</h2>${actual}${why.length ? `<div class="card" style="margin-top:14px"><h3>أسباب إغلاق صفقاتي</h3>${bars(why, closed.length)}</div>` : ''}
      <h2>أداء الإشارات <span class="muted">· وضع الظل</span></h2>${sigs}
      ${linked.length ? `<h2>صفقاتي مقابل إشاراتها</h2>${table('stack', ['العملة', 'الدخول', 'نتيجتي', 'نتيجة الإشارة', 'بوحدة R'], linked, '')}` : ''}
      <p class="note" style="margin-top:16px">ما تكشفه الإحصائيات يتحول إلى اقتراح تجريبي يُختبر تاريخيًا قبل اعتماده، ولا يُغيَّر النظام بناءً على حالات قليلة.</p>`;
  },
});
