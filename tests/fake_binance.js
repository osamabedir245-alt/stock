'use strict';
// محاكي لواجهة Binance العامة للاختبارات (بلا شبكة): الوقت وexchangeInfo وticker/24hr (MINI) وticker/price وklines.
// الشموع دالة حتمية من الرمز والوقت فتتسق بين الطلبات، وآخر شمعة هي الجارية (غير مكتملة) كما في Binance.
// يسجّل كل طلب (الرابط والرؤوس) ليتحقق الاختبار أن الخادم لا يرسل مفاتيح ولا توقيعات ولا طلبات غير GET.
const TF = { '1m': 60e3, '5m': 300e3, '15m': 900e3, '1h': 36e5, '4h': 144e5 };
const hash = s => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
const frac = n => { const x = Math.sin(n * 12.9898) * 43758.5453; return x - Math.floor(x); };
const BASE = { BTC: 60000, ETH: 3000, SOL: 150 };

function createFake(opt = {}) {
  const symbols = opt.symbols || ['BTC', 'ETH', 'SOL', 'ADA', 'XRP'];
  const hot = new Set(opt.hot || ['BTC']);               // نشاط غير عادي في آخر شموع 15m فتصير Candidate
  const nowFn = opt.now || (() => Date.now());
  const st = { down: false, hostDown: [false, false], failKlines: new Set(), bad: new Set(), noTime: false, skewMs: 0 };
  const calls = [];

  const base = s => BASE[s] ?? 1 + (hash(s) % 9000) / 100;
  const cur = ms => Math.floor(nowFn() / ms) * ms;
  // سعر العملة عند لحظة t: موجة هادئة، وتصاعد 3% في آخر 16 شمعة (15m) للعملات النشطة.
  function px(s, t) {
    const ph = hash(s) % 1000;
    let p = base(s) * (1 + 0.008 * Math.sin(t / 3.1e6 + ph) + 0.001 * Math.sin(t / 2.3e5 + ph * 2));   // تذبذب هادئ: لا يتجاوز حد الحركة (2%) في 4 ساعات
    if (hot.has(s)) { const a = cur(TF['15m']) - 16 * TF['15m']; if (t >= a) p *= 1 + 0.03 * Math.min(1, (t - a) / (16 * TF['15m'])); }
    return p;
  }
  function candle(s, tf, t) {
    const ms = TF[tf], o = px(s, t), c = px(s, t + ms - 1), r = frac(t / ms + hash(s));
    const h = Math.max(o, c) * (1 + 0.0015 * (0.3 + r)), l = Math.min(o, c) * (1 - 0.0015 * (0.3 + frac(r * 7)));
    let qv = 80e3 * (ms / TF['15m']) * (0.7 + 0.6 * frac(r * 11));
    if (hot.has(s) && tf === '15m' && t >= cur(ms) - 4 * ms) qv *= 3.2;       // حجم أعلى بكثير في آخر 4 شموع
    const v = qv / c, n = Math.round(qv / 900);
    return [t, String(o), String(h), String(l), String(c), String(v), t + ms - 1, String(qv), n, '0', '0', '0'];
  }

  const res = (status, body) => ({ status, ok: status >= 200 && status < 300, json: async () => body });
  async function fetch(url, init = {}) {
    const u = new URL(url), host = u.hostname.includes('binance.vision') ? 0 : 1;
    calls.push({ url: String(url), method: init.method || 'GET', headers: init.headers || {}, host, at: Date.now() });
    if (st.down || st.hostDown[host]) throw new TypeError('fetch failed');
    const p = u.pathname, q = u.searchParams;
    if (p === '/api/v3/time') return st.noTime ? res(500, {}) : res(200, { serverTime: nowFn() + st.skewMs });
    if (p === '/api/v3/exchangeInfo') return res(200, { symbols: symbols.map(s => ({ symbol: s + 'USDT', baseAsset: s, quoteAsset: 'USDT', isSpotTradingAllowed: true, status: 'TRADING' })) });
    const list = () => JSON.parse(q.get('symbols') || '[]').map(x => x.replace(/USDT$/, ''));
    if (p === '/api/v3/ticker/24hr') {
      const mk = s => { const t = nowFn(), c = px(s, t), o = px(s, t - 864e5); return { symbol: s + 'USDT', lastPrice: String(c), openPrice: String(o), highPrice: String(Math.max(c, o) * 1.02), lowPrice: String(Math.min(c, o) * 0.98), quoteVolume: String(9e6 + (hash(s) % 5e6)) }; };
      if (q.get('symbol')) { const s = q.get('symbol').replace(/USDT$/, ''); return symbols.includes(s) ? res(200, mk(s)) : res(400, {}); }
      const l = list(); if (l.some(s => !symbols.includes(s))) return res(400, {});
      return res(200, l.map(mk));
    }
    if (p === '/api/v3/ticker/price') { const l = list(); if (l.some(s => !symbols.includes(s))) return res(400, {}); return res(200, l.map(s => ({ symbol: s + 'USDT', price: String(px(s, nowFn())) }))); }
    if (p === '/api/v3/klines') {
      const s = (q.get('symbol') || '').replace(/USDT$/, ''), tf = q.get('interval'), ms = TF[tf];
      if (!ms || st.bad.has(s) || !symbols.includes(s)) return res(400, {});
      if (st.failKlines.has(s)) return res(500, {});
      const lim = Math.min(1000, +q.get('limit') || 500), rows = [];
      if (q.get('startTime')) {
        const a = Math.ceil(+q.get('startTime') / ms) * ms, e = Math.min(+q.get('endTime') || Infinity, cur(ms));
        for (let t = a; t <= e && rows.length < lim; t += ms) rows.push(candle(s, tf, t));
      } else for (let i = lim - 1; i >= 0; i--) rows.push(candle(s, tf, cur(ms) - i * ms));
      return res(200, rows);
    }
    return res(404, {});
  }

  return { fetch, calls, state: st, px, candle, TF, symbols,
    down(v = true) { st.down = v; }, hostDown(i, v = true) { st.hostDown[i] = v; },
    failKlines(s, v = true) { v ? st.failKlines.add(s) : st.failKlines.delete(s); }, bad(s, v = true) { v ? st.bad.add(s) : st.bad.delete(s); } };
}

module.exports = { createFake, TF };
