// أدوات العرض المشتركة.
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

// r.go: اسم الصفحة التي يفتحها الصف عند الضغط. r.cls: صنف إضافي للصف.
function table(cls, head, rows, empty) {
  if (!rows.length) return empty ? `<p class="note">${empty}</p>` : '';
  return `<div class="box tw"><table class="${cls}"><thead><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map(r =>
    `<tr${r.go ? ` data-go="${esc(r.go)}" tabindex="0"` : ''}${r.cls ? ` class="${r.cls}"` : ''}>${r.cells.map((c, i) => `<td data-l="${head[i].replace(/<[^>]+>/g, '')}">${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}
const bars = (rows, max, cls = '') => rows.map(([label, v]) =>
  `<div class="hb"><span>${label}</span><div class="t"><i class="${cls}" style="width:${max ? Math.round(v / max * 100) : 0}%"></i></div>${num(v)}</div>`).join('');

// آخر وضع تنفيذ سجّله المستخدم لإشارة (المفتاح هو رقم الإشارة).
const execOf = (S, id) => S.exec?.[id]?.at(-1)?.st ?? 'unknown';
// علامات الاتجاه (RLM) التي يضيفها قالب التاريخ العربي تُربك العرض داخل نطاق LTR معزول فيظهر التاريخ مقلوبًا، فتُحذف (كما في سجل history.js).
const when = t => t ? num(new Date(t).toLocaleString('ar-u-nu-latn', { dateStyle: 'short', timeStyle: 'short' }).replace(/[‎‏؜]/g, '')) : '—';
const dur = ms => { const h = ms / 36e5; return num(h < 1 ? Math.max(1, Math.round(h * 60)) + ' د' : h < 48 ? h.toFixed(1) + ' س' : (h / 24).toFixed(1) + ' يوم'); };
const pct = (v, d = 0) => v == null ? '—' : num((100 * v).toFixed(d) + '%');
const f2 = (v, d = 2) => v == null || !Number.isFinite(v) ? '—' : num(v.toFixed(d));
const rr = (v, d = 2) => v == null || !Number.isFinite(v) ? '—' : `<span class="n ${v > 0 ? 'up' : v < 0 ? 'dn' : ''}">${(v > 0 ? '+' : '') + v.toFixed(d)}R</span>`;

// سجلات الأحداث التي تُسجّلها الصفحات: click (data-act) وsubmit (id النموذج) وchange (data-chg). تُعالَج في main.js.
const ACT = {}, FORM = {}, CHG = {};
const V = {};
// دوال تُستدعى بعد كل رسم لصفحة، لتملأ من السجل الدائم (غير المتزامن) ما رُسم مكانه حاضنة. تفحص أن حاضنتها ما زالت في الصفحة.
const AFTER = [];
