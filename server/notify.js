'use strict';
// إرسال تنبيهات الموقع إلى الهاتف عبر ntfy (اختياري: لا يعمل إلا إن وُضع NTFY_TOPIC في .env).
// لا يخترع قواعد جديدة: يرسل ما ولّده المحرك نفسه في سجل التنبيهات (S.alog) من الأنواع المفعّلة في صفحة التنبيهات عندك، ومن الأنواع المسموحة هنا فقط.
// المرسَل نص التنبيه نفسه (اسم العملة وحالتها وسببها) إلى خادم ntfy، بلا مفاتيح ولا بيانات حساب. اسم القناة هو السر الوحيد: لا يُطبع في السجل ولا في الحالة.
// لا يُرسل شيء عن تنبيهات قديمة وقت التشغيل، ولا يتكرر تنبيه، وعند فشل الإرسال يُعاد بعد قليل ثم يُسقَط إن مضت عليه ساعتان.

const TOPIC = /^[A-Za-z0-9_-]{8,64}$/;
// نوع التنبيه ← [العنوان، الأولوية 1..5، وسم رمزي]
const KINDS = {
  new: ['إشارة تجريبية جديدة', 3, 'white_check_mark'],
  cand: ['Candidate جديدة (ليست إشارة شراء)', 3, 'mag'],
  watch: ['عملة تحت المراقبة', 2, 'eyes'],
  chg: ['تغير في إشارة نشطة', 3, 'chart_with_upwards_trend'],
  end: ['انتهت إشارة', 3, 'checkered_flag'],
  trade: ['صفقتك: اقتراب من وقف الخسارة', 4, 'warning'],
  tp: ['صفقتك: وصل هدف', 4, 'dart'],
  sl: ['صفقتك: وصل وقف الخسارة', 5, 'rotating_light'],
  weak: ['ضعف محتمل في صفقة أو إشارة', 4, 'warning'],
  late: ['تأخر سيناريو', 2, 'hourglass'],
  mkt: ['تغير حالة السوق', 2, 'bar_chart'],
};
const DEFAULT_KINDS = ['new', 'cand', 'trade', 'tp', 'sl', 'weak'];
const PER_TICK = 5, KEEP_MS = 2 * 3600e3, SEEN_MAX = 2000;

function createNotifier({ engine, topic, url, kinds, fetch: fx = globalThis.fetch, log = () => {}, every = 15000, now = Date.now, timers = true }) {
  topic = String(topic || '').trim();
  if (!TOPIC.test(topic)) throw new Error('NTFY_TOPIC غير صالح: 8 إلى 64 حرفًا من الحروف والأرقام والشرطتين فقط');
  let base;
  try {
    const u = new URL(String(url || '').trim() || 'https://ntfy.sh');
    if ((u.protocol !== 'https:' && u.protocol !== 'http:') || u.username || u.password || u.search || u.hash) throw 0;
    if (u.protocol === 'http:' && !/^(localhost|127\.0\.0\.1|\[::1\]|[a-z0-9-]+)$/i.test(u.hostname)) throw 0;   // http لخادم محلي أو باسم داخلي فقط
    base = u.origin + u.pathname.replace(/\/+$/, '');
  } catch { throw new Error('NTFY_URL غير صالح: يجب أن يكون عنوان https (أو http لخادم داخلي) بلا اسم مستخدم'); }
  const want = new Set((kinds && kinds.length ? kinds : DEFAULT_KINDS));
  for (const k of want) if (!KINDS[k]) throw new Error('نوع تنبيه غير معروف في NTFY_KINDS: ' + String(k).slice(0, 20));

  const seen = new Set(), st = { sent: 0, failed: 0, dropped: 0, last: null, err: '' };
  let primed = false, timer = 0, busy = false, lastTest = 0;

  async function post(body) {
    const ac = new AbortController(), t = setTimeout(() => ac.abort(), 10000);
    try {
      const r = await fx(base + '/', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ topic, ...body }), signal: ac.signal });
      if (r.status !== 200) throw Object.assign(new Error('رد ntfy: HTTP ' + r.status), { http: r.status });
    } catch (e) {
      if (e.http) throw e;
      throw new Error(e?.name === 'AbortError' ? 'انتهت مهلة الاتصال بـ ntfy' : 'تعذر الاتصال بـ ntfy');   // لا نمرر نص الخطأ الأصلي: قد يحمل العنوان
    } finally { clearTimeout(t); }
  }
  const mark = id => { seen.add(id); if (seen.size > SEEN_MAX) for (const x of seen) { seen.delete(x); if (seen.size <= SEEN_MAX / 2) break; } };
  const clean = a => a && typeof a === 'object' && typeof a.id === 'string' && a.id && typeof a.k === 'string' && typeof a.text === 'string' && Number.isFinite(a.at)
    ? { id: a.id.slice(0, 80), k: a.k, s: typeof a.s === 'string' ? a.s.slice(0, 20) : '', at: a.at, text: a.text.slice(0, 600) } : null;

  async function tick() {
    if (busy) return;
    busy = true;
    try {
      const list = (await engine.alerts()).map(clean).filter(Boolean);
      if (!primed) { for (const a of list) mark(a.id); primed = true; return; }   // ما سبق التشغيل لا يُرسل
      const fresh = list.filter(a => !seen.has(a.id)).reverse();   // الأقدم أولًا
      let n = 0;
      for (const a of fresh) {
        if (!want.has(a.k)) { mark(a.id); continue; }
        if (now() - a.at > KEEP_MS) { mark(a.id); st.dropped++; continue; }
        if (n >= PER_TICK) break;
        const [title, priority, tag] = KINDS[a.k];
        try {
          await post({ title, message: a.text, priority, tags: [tag] });
          mark(a.id); n++; st.sent++; st.last = now(); st.err = '';
        } catch (e) {
          st.failed++; st.err = e.message;
          if (e.http && e.http >= 400 && e.http < 500 && e.http !== 429) mark(a.id);   // رفض دائم (قناة أو طلب غير مقبول): لا نعيده
          log('تعذر إرسال إشعار:', e.message);
          break;   // نعيد المحاولة في الدورة التالية بالترتيب نفسه
        }
      }
    } catch (e) { st.err = 'تعذر قراءة التنبيهات'; log('الإشعارات:', e?.message || e); }
    finally { busy = false; }
  }

  // إشعار تجريبي ثابت النص (لا يحمل بيانات). مرة كل 5 ثوانٍ كحد أقصى.
  async function test() {
    if (now() - lastTest < 5000) throw Object.assign(new Error('انتظر قليلًا قبل إشعار تجريبي آخر'), { code: 429 });
    lastTest = now();
    await post({ title: 'إشعار تجريبي', message: 'وصلك هذا من خادم السجل: إرسال الإشعارات إلى هاتفك يعمل.', priority: 3, tags: ['bell'] });
    st.last = now(); st.err = '';
  }

  return {
    async start() { await engine.ready; await tick(); if (timers) { timer = setInterval(tick, every); timer.unref?.(); } },
    stop() { clearInterval(timer); timer = 0; },
    tick, test,
    status: () => ({ on: true, kinds: [...want], sent: st.sent, failed: st.failed, dropped: st.dropped, last: st.last, err: st.err }),
  };
}

module.exports = { createNotifier, KINDS, DEFAULT_KINDS };
