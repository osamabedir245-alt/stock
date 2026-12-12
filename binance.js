// طبقة بيانات Binance Spot العامة: قراءة فقط، بلا مفاتيح API، ولا تنفذ أي أمر.
// تحوّل بيانات المصدر إلى نموذج موحّد، ثم تفحص جودتها، ثم تحسب ميزات Fast Scan.
const BN = (() => {
  const VERSION = 2;   // إصدار صيغ Fast Scan (الميزات والقواعد). يُرفع عند أي تغيير فيها، ويدخل في بصمة نسخة المعلمات المحفوظة مع السجلات. 2: حد التذبذب، نافذتا النشاط المستقلتان، علامة التطرف بالتذبذب، سياق 1H.
  const HOSTS = ['https://data-api.binance.vision', 'https://api.binance.com'];
  const TF = { '15m': 15 * 60e3, '1h': 60 * 60e3, '4h': 4 * 60 * 60e3 };
  const LIMIT = { '15m': 200, '1h': 120, '4h': 120 };
  let host = 0, offset = 0, listing = null;
  const cool = [0, 0], fails = [0, 0];   // وقت عودة المضيف المتعثر (يتضاعف مع تكرار الفشل حتى 10 دقائق)؛ لا ننتظر مهلته كل مرة

  // مهلة لكل طلب: مضيف بطيء أو معلّق لا يجمّد الموقع، بل ننتقل إلى المضيف الآخر ونؤجل الأول دقيقة.
  async function get(path, ms = 10000) {
    let err;
    const t = Date.now(), order = HOSTS.map((_, i) => (host + i) % HOSTS.length).sort((a, b) => (cool[a] > t) - (cool[b] > t));
    for (const h of order) {
      const ac = new AbortController(), to = setTimeout(() => ac.abort(), ms);
      try {
        const r = await fetch(HOSTS[h] + path, { cache: 'no-store', signal: ac.signal });
        if (r.status === 400) { const e = new Error('رمز غير صالح'); e.bad = true; throw e; }
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const j = await r.json();
        host = h; cool[h] = 0; fails[h] = 0;
        return j;
      } catch (e) {
        if (e.bad) throw e;
        err = ac.signal.aborted ? new Error('انتهت مهلة الاتصال بـ Binance') : e;
        cool[h] = Date.now() + Math.min(600e3, 60e3 * 2 ** fails[h]++);
      } finally { clearTimeout(to); }
    }
    throw err;
  }

  const now = () => Date.now() + offset;
  // أول طلب عند الفتح يكشف المضيف البطيء بمهلة قصيرة، فلا ينتظر كل طلب لاحق مهلته.
  async function sync() { const t = await get('/api/v3/time', 5000); offset = t.serverTime - Date.now(); }

  // قائمة أزواج USDT المتاحة للتداول الفوري، تُجلب مرة واحدة.
  async function listed() {
    if (!listing) {
      const j = await get('/api/v3/exchangeInfo?permissions=SPOT&symbolStatus=TRADING', 30000);
      listing = new Set(j.symbols.filter(s => s.quoteAsset === 'USDT' && s.isSpotTradingAllowed).map(s => s.baseAsset));
    }
    return listing;
  }

  async function tickers(bases) {
    const out = {};
    const put = r => { out[r.symbol.slice(0, -4)] = { p: +r.lastPrice, o: +r.openPrice, h: +r.highPrice, l: +r.lowPrice, qv: +r.quoteVolume }; };
    for (let i = 0; i < bases.length; i += 100) {
      const part = bases.slice(i, i + 100);
      try {
        (await get('/api/v3/ticker/24hr?type=MINI&symbols=' + encodeURIComponent(JSON.stringify(part.map(s => s + 'USDT'))))).forEach(put);
      } catch (e) {
        if (!e.bad) throw e;
        for (const s of part) { try { put(await get('/api/v3/ticker/24hr?type=MINI&symbol=' + s + 'USDT')); } catch {} }
      }
    }
    return out;
  }

  async function klines(base, tf) {
    const rows = await get(`/api/v3/klines?symbol=${base}USDT&interval=${tf}&limit=${LIMIT[tf]}`);
    const at = now();
    return {
      provider: 'binance', market: 'spot', tf, received: Date.now(),
      rows: rows.map(k => ({ t: k[0], ct: k[6], o: +k[1], h: +k[2], l: +k[3], c: +k[4], v: +k[5], qv: +k[7], n: +k[8], closed: k[6] < at })),
    };
  }

  // جودة البيانات لكل زوج وإطار: Valid / Delayed / Incomplete / Insufficient / Invalid.
  // الفجوة تُحسب فقط إن وقعت داخل النافذة التي يحتاجها التحليل؛ ما قبلها قديم ولا يُستخدم، فتُقتطع الشموع عند آخر فجوة.
  // lim: أقصى تأخر مقبول (مللي ثانية) بعد موعد إغلاق الشمعة التالية، يختلف بحسب الغرض (المواصفات d5 §5). late: مقدار التأخر الحالي،
  // miss: عدد الشموع الناقصة في الفجوات، gaps: أحدث الفجوات (من، إلى)، codes: رموز المشكلات القابلة للقراءة آليًا (d5 §9).
  function quality(series, need, lim = 90e3) {
    const { tf } = series, issues = [], codes = [], seen = new Set(), all = [];
    let dup = 0;
    for (const r of series.rows) { if (seen.has(r.t)) dup++; else { seen.add(r.t); all.push(r); } }
    if (dup) { issues.push(dup + ' شمعة مكررة لم تُحتسب'); codes.push('dup'); }
    all.sort((a, b) => a.t - b.t);
    let from = 0, gaps = 0, miss = 0;
    const gl = [];
    for (let i = 1; i < all.length; i++) {
      const d = all[i].t - all[i - 1].t;
      if (d !== TF[tf]) { gaps++; from = i; miss += Math.max(1, Math.round(d / TF[tf]) - 1); gl.push([all[i - 1].t + TF[tf], all[i].t]); }
    }
    const rows = all.slice(from);
    const bad = rows.filter(r => ![r.o, r.h, r.l, r.c, r.v].every(Number.isFinite) || r.v < 0 || r.h < Math.max(r.o, r.c, r.l) || r.l > Math.min(r.o, r.c));
    const closed = rows.filter(r => r.closed), last = closed.at(-1);
    let state = 'Valid';
    if (bad.length) { state = 'Invalid'; issues.push(bad.length + ' شمعة بقيم غير منطقية'); codes.push('ohlc'); }
    else if (closed.length < need && from > 0) { state = 'Incomplete'; issues.push(gaps + ' فجوة زمنية داخل النافذة المطلوبة'); codes.push('gap'); }
    else if (closed.length < need) { state = 'Insufficient'; issues.push(`${closed.length} شمعة مكتملة من ${need} مطلوبة`); codes.push('short'); }
    else if (now() - last.ct > TF[tf] + lim) { state = 'Delayed'; issues.push('آخر شمعة مكتملة أقدم من المتوقع'); codes.push('late'); }
    else if (gaps) { issues.push(gaps + ' فجوة قديمة خارج النافذة المطلوبة لم تُستخدم'); codes.push('oldgap'); }
    const late = last ? Math.max(0, now() - last.ct - TF[tf]) : null;
    return { state, issues, codes, closed: bad.length ? [] : closed, last: last ? last.ct : null, count: closed.length, need, late, miss, gaps: gl.slice(-5), rcv: series.received ?? null };
  }
  // هل تصلح بيانات هذا الإطار لغرض حدّه lim؟ Delayed بتأخر ضمن حد الغرض تصلح (الحدود تختلف: Fast Scan والتحليل العميق ومراقبة الإشارة).
  const usable = (q, lim) => !!q && (q.state === 'Valid' || q.state === 'Delayed') && (q.late == null || q.late <= lim);


  // أسعار لحظية فقط (خفيفة): تُستخدم بين تحديثين كاملين لتحريك السعر على الشاشة.
  async function prices(bases) {
    const out = {};
    for (let i = 0; i < bases.length; i += 100) {
      const part = bases.slice(i, i + 100);
      const j = await get('/api/v3/ticker/price?symbols=' + encodeURIComponent(JSON.stringify(part.map(s => s + 'USDT'))));
      for (const r of j) out[r.symbol.slice(0, -4)] = +r.price;
    }
    return out;
  }

  const sleep = ms => new Promise(r => setTimeout(r, ms));
  // تاريخ شموع لفترة محددة بصفحات من 1000 شمعة، للاختبار التاريخي فقط. عند تقييد المعدل (429/418) ننتظر ونعيد المحاولة.
  async function history(base, tf, from, to) {
    const out = [];
    let cur = from;
    while (cur < to) {
      let rows;
      for (let k = 0; ; k++) {
        try { rows = await get(`/api/v3/klines?symbol=${base}USDT&interval=${tf}&startTime=${cur}&endTime=${to}&limit=1000`); break; }
        catch (e) { if (e.bad || k >= 3) throw e; await sleep(1500 * (k + 1)); }
      }
      for (const k of rows) out.push({ t: k[0], ct: k[6], o: +k[1], h: +k[2], l: +k[3], c: +k[4], v: +k[5], qv: +k[7], n: +k[8] });
      if (rows.length < 1000) break;
      cur = rows[rows.length - 1][0] + TF[tf];
    }
    return out;
  }

  const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
  const median = a => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
  const need15 = P => Math.max(P.nBase + P.nRecent, (P.nActB || P.nBase) + (P.nActR || P.nRecent), P.nMove + 1, P.nVol, 96);

  // معادلات المواصفات التقنية 5.2 على شموع 15m المكتملة فقط.
  // كل ميزة تُحسب إن توفرت شموعها وحدها وإلا تكون null: نقص الشموع يمنع الحساب الذي يحتاجها فقط (المواصفات d5 §6 و§10).
  // part: هل غابت ميزة بسبب نقص الشموع (لا بسبب أن خط أساسها صفر)؟ فلا نحكم بأن العملة هادئة وهي لم تُفحص كاملة.
  function features(c, P) {
    const n = c.length;
    if (n < 2) return null;
    const last = c[n - 1], aR = P.nActR || P.nRecent, aB = P.nActB || P.nBase;   // نافذتا النشاط مستقلتان عن نافذتي الحجم (§5.1)
    const okMv = n >= P.nMove + 1, okRng = n >= P.nVol, okVr = n >= P.nBase + P.nRecent, okAc = n >= aB + aR, okLiq = n >= 96;
    const mv = okMv ? 100 * (last.c - c[n - 1 - P.nMove].c) / c[n - 1 - P.nMove].c : null;
    const rng = okRng ? median(c.slice(-P.nVol).map(r => 100 * (r.h - r.l) / r.c)) : null;
    const bv = okVr ? mean(c.slice(-P.nRecent - P.nBase, -P.nRecent).map(r => r.v)) : 0, bn = okAc ? mean(c.slice(-aR - aB, -aR).map(r => r.n)) : 0;
    return {
      mv, rng,
      vr: bv > 0 ? mean(c.slice(-P.nRecent).map(r => r.v)) / bv : null,
      ac: bn > 0 ? 100 * (mean(c.slice(-aR).map(r => r.n)) - bn) / bn : null,
      liq: okLiq ? c.slice(-96).reduce((x, r) => x + r.qv, 0) : null,
      flag: (mv != null && Math.abs(mv) >= P.tExt) || (rng != null && P.tExtV > 0 && rng >= P.tExtV),   // تحذير بالحركة أو بالتذبذب، ولا يرفض الزوج
      part: !(okMv && okRng && okVr && okAc && okLiq),
    };
  }

  // سياق 1H (المواصفات d4 §6): هل يمتد النشاط الحالي إلى إطار أكبر؟ معلومة مساعدة لا تغيّر حالة Fast Scan، فلا نحسب المعلومة نفسها مرتين.
  function context1h(c, P) {
    const k = P.nCtx || 4, b = P.nCtxB || 24;
    if (!c || c.length < k + 1) return null;
    const last = c.at(-1), ago = c[c.length - 1 - k], kr = Math.max(1, k >> 1);
    const mv = 100 * (last.c - ago.c) / ago.c, base = c.slice(-kr - b, -kr), bv = base.length >= 6 ? mean(base.map(r => r.v)) : 0;
    const vr = bv > 0 ? mean(c.slice(-kr).map(r => r.v)) / bv : null;
    return { mv, vr, x: Math.abs(mv) >= P.tMove || (vr != null && vr >= P.tVr) };
  }

  // الحالات الثلاث: Candidate (تجاوز حدًا) وNot Ready (سليمة ولا تجاوز) وUnavailable (لا يمكن الحكم). Candidate ليست إشارة شراء.
  // مع نقص جزئي في الشموع (Insufficient/Incomplete) تُحسب الميزات التي توفرت شموعها: تجاوزها يكفي للترشيح،
  // أما غياب التجاوز فلا يعني الهدوء ما دامت ميزة لم تُفحص، فتبقى «غير متاحة» لا «غير جاهزة».
  function scan(q, f, P) {
    if (!q) return { st: 'unavailable', why: 'لم تصل بيانات 15m بعد' };
    const partial = (q.state === 'Insufficient' || q.state === 'Incomplete') && !!f;
    if (q.state !== 'Valid' && !partial) return { st: 'unavailable', why: 'بيانات 15m: ' + q.state };
    if (f.liq == null) return { st: 'unavailable', why: 'السيولة لا تُحسب بعد: شموع 15m غير كافية' };
    if (f.liq < P.tLiq) return { st: 'notready', why: 'السيولة أقل من الحد التجريبي' };
    const hits = [];
    if (f.mv != null && Math.abs(f.mv) >= P.tMove) hits.push('الحركة');
    if (f.vr != null && f.vr >= P.tVr) hits.push('الحجم');
    if (f.ac != null && f.ac >= P.tAc) hits.push('النشاط');
    if (P.tVol > 0 && f.rng != null && f.rng >= P.tVol) hits.push('التذبذب');
    if (hits.length) return { st: 'candidate', why: 'تجاوز الحد التجريبي في: ' + hits.join('، ') + (f.part ? ' (بعض الميزات لم تُحسب لنقص الشموع)' : '') };
    return f.part ? { st: 'unavailable', why: 'لا تجاوز في الميزات المحسوبة، وبعضها تعذر حسابه لنقص الشموع' }
      : { st: 'notready', why: 'لا حركة ولا نشاط يتجاوز الحدود التجريبية' };
  }

  return { VERSION, TF, now, sync, listed, tickers, prices, klines, history, quality, usable, features, context1h, scan, need15 };
})();
