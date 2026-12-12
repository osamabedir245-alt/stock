// رسم شموع حقيقي (SVG) من بيانات Binance: شموع + EMA20/EMA50 + الحجم + مستويات الدخول والوقف والأهداف عند وجود إشارة أو صفقة.
// الشموع الصاعدة مفرغة والهابطة ممتلئة، فلا يعتمد التمييز على اللون وحده.
const CH = (() => {
  const px = p => String(+Number(p).toPrecision(5));
  const clock = (t, tf) => new Date(t).toLocaleString('en-GB', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false });

  function candles(all, o = {}) {
    // على الشاشات الضيقة نرسم بهندسة أصغر وشموع أقل، فلا يتقلص الخط إلى حجم لا يُقرأ.
    const narrow = typeof innerWidth === 'number' && innerWidth < 600;
    const rows = all.slice(-(narrow ? Math.min(o.n || 90, 50) : o.n || 90));
    if (rows.length < 5) return '<p class="muted">لا توجد شموع كافية للرسم بعد.</p>';
    const W = narrow ? 330 : 800, H = narrow ? 290 : 336, PL = narrow ? 6 : 8, PR = narrow ? 54 : 74, PT = 10, PH = narrow ? 200 : 232, VT = PT + PH + 12, VH = narrow ? 44 : 52, XW = W - PL - PR;
    const closes = all.map(r => r.c);
    const emas = (o.ema || []).map(k => ({ k, v: DEEP.ema(closes, k).slice(-rows.length) }));
    let hi = Math.max(...rows.map(r => r.h)), lo = Math.min(...rows.map(r => r.l));
    const span = hi - lo || hi * 0.01;
    const lv = (o.lv || []).filter(l => Number.isFinite(l.p) && l.p <= hi + span * 0.6 && l.p >= lo - span * 0.6);
    for (const l of lv) { hi = Math.max(hi, l.p); lo = Math.min(lo, l.p); }
    const pad = (hi - lo) * 0.05; hi += pad; lo -= pad;
    const y = p => PT + (hi - p) / (hi - lo) * PH, bw = XW / rows.length, x = i => PL + (i + 0.5) * bw, cw = Math.max(1.5, bw * 0.62);
    const vmax = Math.max(...rows.map(r => r.v)) || 1;
    let g = '';
    for (let k = 0; k <= 4; k++) { const p = lo + (hi - lo) * k / 4, yy = y(p).toFixed(1); g += `<line class="gl" x1="${PL}" x2="${PL + XW}" y1="${yy}" y2="${yy}"/><text x="${W - 4}" y="${yy - 3}" text-anchor="end">${px(p)}</text>`; }
    for (const e of emas) {
      let d = '', pen = false;
      e.v.forEach((v, i) => { if (!Number.isFinite(v)) { pen = false; return; } d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)} `; pen = true; });
      if (d) g += `<path class="e${e.k}" d="${d}"/>`;
    }
    rows.forEach((r, i) => {
      const up = r.c >= r.o, top = y(Math.max(r.o, r.c)), bot = y(Math.min(r.o, r.c)), vh = Math.max(1, r.v / vmax * VH);
      g += `<rect class="vb ${up ? 'u' : 'd'}" x="${(x(i) - cw / 2).toFixed(1)}" y="${(VT + VH - vh).toFixed(1)}" width="${cw.toFixed(1)}" height="${vh.toFixed(1)}"/>`;
      g += `<g class="${up ? 'u' : 'd'}${r.closed === false ? ' op' : ''}"><line x1="${x(i).toFixed(1)}" x2="${x(i).toFixed(1)}" y1="${y(r.h).toFixed(1)}" y2="${y(r.l).toFixed(1)}"/>` +
        `<rect x="${(x(i) - cw / 2).toFixed(1)}" y="${top.toFixed(1)}" width="${cw.toFixed(1)}" height="${Math.max(1, bot - top).toFixed(1)}"/></g>`;
    });
    for (const l of lv) { const yy = y(l.p).toFixed(1); g += `<line class="lv ${l.c}" x1="${PL}" x2="${PL + XW}" y1="${yy}" y2="${yy}"/><text class="lt ${l.c}" x="${PL + 4}" y="${yy - 3}">${esc(l.t)} ${px(l.p)}</text>`; }
    for (const f of [0, 1 / 3, 2 / 3, 1]) { const i = Math.min(rows.length - 1, Math.round(f * (rows.length - 1))); g += `<text class="tm" x="${x(i).toFixed(1)}" y="${H - 2}" text-anchor="${f === 0 ? 'start' : f === 1 ? 'end' : 'middle'}">${clock(rows[i].t, o.tf)}</text>`; }
    const last = rows.at(-1), top = Math.max(...rows.map(r => r.h)), bot = Math.min(...rows.map(r => r.l));
    return `<div class="chart" dir="ltr"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="رسم شموع ${o.tf || ''} لـ ${esc(o.name || '')}: آخر سعر ${px(last.c)}، أعلى ${px(top)}، أدنى ${px(bot)}">${g}</svg></div>`;
  }

  return { candles };
})();
