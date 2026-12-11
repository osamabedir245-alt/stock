// أدوات العرض المشتركة + صفحة الدورة اليومية (عرض تجريبي).
const esc = v => String(v).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const sym = s => `<span class="sym">${esc(s)}/USDT</span>`;
const num = v => `<span class="n">${esc(v)}</span>`;
const kv = (k, v) => `<div class="kv"><span>${k}</span><b>${v}</b></div>`;

const STATUS = { enter: 'دخول', watch: 'تحت المراقبة', none: 'لا توجد صفقة', na: 'غير مؤهلة للتحليل' };
const st = k => `<span class="st ${k}">${STATUS[k]}</span>`;
const SCAN = { candidate: ['Candidate', 'cand'], notready: ['Not Ready', 'na'], unavailable: ['Unavailable', 'warn'] };
const LISTS = { approved: 'معتمدة', review: 'قيد المراجعة', excluded: 'مستبعدة', external: 'مصدر خارجي' };
const EXEC = { unknown: 'غير محدد', no: 'لم أدخل', yes: 'دخلت — مفتوحة', nodetail: 'دخلت ولم أسجل التفاصيل', closed: 'أغلقت' };
const ORDER = { enter: 0, watch: 1, none: 2, na: 3 };

// r.go: اسم الصفحة التي يفتحها الصف عند الضغط.
function table(cls, head, rows, empty) {
  if (!rows.length) return empty ? `<p class="note">${empty}</p>` : '';
  return `<div class="box tw"><table class="${cls}"><thead><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map(r =>
    `<tr${r.go ? ` data-go="${esc(r.go)}" tabindex="0"` : ''}>${r.cells.map((c, i) => `<td data-l="${head[i].replace(/<[^>]+>/g, '')}">${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}
const bars = (rows, max, cls = '') => rows.map(([label, v]) =>
  `<div class="hb"><span>${label}</span><div class="t"><i class="${cls}" style="width:${Math.round(v / max * 100)}%"></i></div>${num(v)}</div>`).join('');

// العرض التجريبي: عملات وهمية لها حالة قائمة خاصة بها، منفصلة عن قائمتك الحقيقية.
const total = c => c.a?.scores ? c.a.scores.flat().reduce((x, y) => x + y, 0) : null;
function decide(c) {
  if (c.list !== 'approved' || !c.a || c.a.failed === 1) return 'na';
  return c.a.failed === 0 ? 'enter' : c.a.verdict;
}
const analyzed = () => COINS.filter(c => c.a && c.list === 'approved')
  .sort((a, b) => ORDER[decide(a)] - ORDER[decide(b)] || (total(b) ?? -1) - (total(a) ?? -1));
const execOf = (S, s) => S.exec[s]?.at(-1)?.st ?? 'unknown';
const score = c => { const t = total(c); return t == null ? '—' : `<div class="score">${num(t)}<div class="meter"><i style="width:${t}%"></i></div></div>`; };
const day = back => { const d = new Date(); d.setDate(d.getDate() - back); return d.toLocaleDateString('ar-u-nu-latn', { day: 'numeric', month: 'long' }); };
const split = () => {
  const w = v => Math.round(v / (CYCLE.fresh + CYCLE.prev) * 100);
  return `<div class="split" role="img" aria-label="${CYCLE.fresh} جديدة و${CYCLE.prev} سابقة">
    <div class="a" style="width:${w(CYCLE.fresh)}%">${num(CYCLE.fresh)}&nbsp;جديدة</div><div class="b" style="width:${w(CYCLE.prev)}%">${num(CYCLE.prev)}&nbsp;سابقة</div></div>`;
};

const V = {
  cycle() {
    return `<h1>الدورة اليومية</h1>
      <p class="lead">نافذة بحث متحركة وليست قائمة تداول: مرشحون جدد من «لم تُحلل» مع عملات سابقة ما زالت تستحق المتابعة. التوزيع الحالي نقطة بداية تجريبية.</p>
      ${split()}
      <div class="grid" style="margin-top:16px">
        <div class="card"><h3>لماذا بقيت العملات السابقة</h3>${bars(CYCLE.prevWhy, CYCLE.prev)}</div>
        <div class="card"><h3>لم تُحلل</h3><div class="fig">${num(CYCLE.queue)}</div>
          <p class="muted">مرشحًا ينتظرون دورهم. إذا ضعفت نتائج الدورة يسحب النظام دفعة إضافية بقدر الحاجة فقط. السحب الإضافي اليوم: ${num(CYCLE.extra)}</p></div>
        <div class="card"><h3>تم تحليلها</h3>${CYCLE.log.map((n, i) => kv(day(i), num(n) + ' عملة')).join('')}
          <p class="muted">سجل تاريخي فقط؛ العملة لا تختفي من النظام.</p></div>
      </div>
      <p class="muted" style="margin-top:16px">نتائج Fast Scan الحقيقية لعملاتك في صفحة <a href="#home">المتابعة</a>.</p>`;
  },
};
