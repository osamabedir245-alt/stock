// طبقة بيانات Binance Spot العامة: قراءة فقط، بلا مفاتيح API، ولا تنفذ أي أمر.
// تحوّل بيانات المصدر إلى نموذج موحّد، ثم تفحص جودتها، ثم تحسب ميزات Fast Scan.
const BN = (() => {
  const HOSTS = ['https://data-api.binance.vision', 'https://api.binance.com'];
  const TF = { '15m': 15 * 60e3, '1h': 60 * 60e3, '4h': 4 * 60 * 60e3 };
  const LIMIT = { '15m': 160, '1h': 60, '4h': 60 };
  let host = 0, offset = 0, listing = null;

  async function get(path) {
    let err;
    for (let i = 0; i < HOSTS.length; i++) {
      const h = (host + i) % HOSTS.length;
      let r;
      try { r = await fetch(HOSTS[h] + path, { cache: 'no-store' }); } catch (e) { err = e; continue; }
      if (r.status === 400) { const e = new Error('رمز غير صالح'); e.bad = true; throw e; }
      if (!r.ok) { err = new Error('HTTP ' + r.status); continue; }
      host = h;
      return r.json();
    }
    throw err;
  }

  const now = () => Date.now() + offset;
  async function sync() { const t = await get('/api/v3/time'); offset = t.serverTime - Date.now(); }

  // قائمة أزواج USDT المتاحة للتداول الفوري، تُجلب مرة واحدة.
  async function listed() {
    if (!listing) {
      const j = await get('/api/v3/exchangeInfo?permissions=SPOT&symbolStatus=TRADING');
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
  function quality(series, need) {
    const { tf } = series, issues = [], seen = new Set(), rows = [];
    let dup = 0;
    for (const r of series.rows) { if (seen.has(r.t)) dup++; else { seen.add(r.t); rows.push(r); } }
    if (dup) issues.push(dup + ' شمعة مكررة لم تُحتسب');
    rows.sort((a, b) => a.t - b.t);
    const bad = rows.filter(r => ![r.o, r.h, r.l, r.c, r.v].every(Number.isFinite) || r.v < 0 || r.h < Math.max(r.o, r.c, r.l) || r.l > Math.min(r.o, r.c));
    let gaps = 0;
    for (let i = 1; i < rows.length; i++) if (rows[i].t - rows[i - 1].t !== TF[tf]) gaps++;
    const closed = rows.filter(r => r.closed), last = closed.at(-1);
    let state = 'Valid';
    if (bad.length) { state = 'Invalid'; issues.push(bad.length + ' شمعة بقيم غير منطقية'); }
    else if (gaps) { state = 'Incomplete'; issues.push(gaps + ' فجوة زمنية'); }
    else if (closed.length < need) { state = 'Insufficient'; issues.push(`${closed.length} شمعة مكتملة من ${need} مطلوبة`); }
    else if (now() - last.ct > TF[tf] + 90e3) { state = 'Delayed'; issues.push('آخر شمعة مكتملة أقدم من المتوقع'); }
    return { state, issues, closed: bad.length ? [] : closed, last: last ? last.ct : null, count: closed.length, need };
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

  return { TF, now, sync, listed, tickers, klines, quality, features, scan, need15 };
})();
