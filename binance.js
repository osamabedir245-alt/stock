// طبقة بيانات Binance Spot العامة: قراءة فقط، بلا مفاتيح API، ولا تنفذ أي أمر.
// تحوّل بيانات المصدر إلى نموذج موحّد، ثم تفحص جودتها، ثم تحسب ميزات Fast Scan.
const BN = (() => {
  const VERSION = 1;   // إصدار صيغ Fast Scan (الميزات والقواعد). يُرفع عند أي تغيير فيها، ويدخل في بصمة نسخة المعلمات المحفوظة مع السجلات.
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
  function quality(series, need) {
    const { tf } = series, issues = [], seen = new Set(), all = [];
    let dup = 0;
    for (const r of series.rows) { if (seen.has(r.t)) dup++; else { seen.add(r.t); all.push(r); } }
    if (dup) issues.push(dup + ' شمعة مكررة لم تُحتسب');
    all.sort((a, b) => a.t - b.t);
    let from = 0, gaps = 0;
    for (let i = 1; i < all.length; i++) if (all[i].t - all[i - 1].t !== TF[tf]) { gaps++; from = i; }
    const rows = all.slice(from);
    const bad = rows.filter(r => ![r.o, r.h, r.l, r.c, r.v].every(Number.isFinite) || r.v < 0 || r.h < Math.max(r.o, r.c, r.l) || r.l > Math.min(r.o, r.c));
    const closed = rows.filter(r => r.closed), last = closed.at(-1);
    let state = 'Valid';
    if (bad.length) { state = 'Invalid'; issues.push(bad.length + ' شمعة بقيم غير منطقية'); }
    else if (closed.length < need && from > 0) { state = 'Incomplete'; issues.push(gaps + ' فجوة زمنية داخل النافذة المطلوبة'); }
    else if (closed.length < need) { state = 'Insufficient'; issues.push(`${closed.length} شمعة مكتملة من ${need} مطلوبة`); }
    else if (now() - last.ct > TF[tf] + 90e3) { state = 'Delayed'; issues.push('آخر شمعة مكتملة أقدم من المتوقع'); }
    else if (gaps) issues.push(gaps + ' فجوة قديمة خارج النافذة المطلوبة لم تُستخدم');
    return { state, issues, closed: bad.length ? [] : closed, last: last ? last.ct : null, count: closed.length, need };
  }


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
  const need15 = P => Math.max(P.nBase + P.nRecent, P.nMove + 1, P.nVol, 96);

  // معادلات المواصفات التقنية 5.2 على شموع 15m المكتملة فقط.
  function features(c, P) {
    const last = c.at(-1), ago = c[c.length - 1 - P.nMove];
    const rec = c.slice(-P.nRecent), base = c.slice(-P.nRecent - P.nBase, -P.nRecent);
    const bv = mean(base.map(r => r.v)), bn = mean(base.map(r => r.n));
    const mv = 100 * (last.c - ago.c) / ago.c;
    return {
      mv, rng: median(c.slice(-P.nVol).map(r => 100 * (r.h - r.l) / r.c)),
      vr: bv > 0 ? mean(rec.map(r => r.v)) / bv : null,
      ac: bn > 0 ? 100 * (mean(rec.map(r => r.n)) - bn) / bn : null,
      liq: c.slice(-96).reduce((x, r) => x + r.qv, 0),
      flag: Math.abs(mv) >= P.tExt,
    };
  }

  function scan(q, f, P) {
    if (!q) return { st: 'unavailable', why: 'لم تصل بيانات 15m بعد' };
    if (q.state !== 'Valid') return { st: 'unavailable', why: 'بيانات 15m: ' + q.state };
    if (f.liq < P.tLiq) return { st: 'notready', why: 'السيولة أقل من الحد التجريبي' };
    const hits = [];
    if (Math.abs(f.mv) >= P.tMove) hits.push('الحركة');
    if (f.vr != null && f.vr >= P.tVr) hits.push('الحجم');
    if (f.ac != null && f.ac >= P.tAc) hits.push('النشاط');
    return hits.length ? { st: 'candidate', why: 'تجاوز الحد التجريبي في: ' + hits.join('، ') } : { st: 'notready', why: 'لا حركة ولا نشاط يتجاوز الحدود التجريبية' };
  }

  return { VERSION, TF, now, sync, listed, tickers, prices, klines, history, quality, features, scan, need15 };
})();
