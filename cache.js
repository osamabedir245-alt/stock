// ذاكرة الشموع (للمتصفح فقط): تحفظ آخر شموع كل عملة وإطار في قاعدة IndexedDB مستقلة اسمها spot-cache، ليظهر الفحص فور فتح الصفحة
// أو تحديثها بدل انتظار جلب مئات الطلبات من جديد. هذه بيانات سوق عامة لا بياناتك: ليست في النسخ الاحتياطي ولا في السجل الدائم ولا تُرسل لأحد.
// قاعدة الأمان: لا يُعتمد من الذاكرة إلا ما يجتاز فحص الجودة نفسه الذي يُطبَّق على بيانات حديثة (Valid)، فلا تُسجَّل بسببها انقطاعات كاذبة
// ولا تُعرض بيانات قديمة على أنها حية. وما هو أقدم من ذلك يُترك ويُجلب من Binance كالمعتاد. أي عطل هنا يُتجاهل ويعمل الموقع كما كان.
const CC = (() => {
  const make = idb => {
    const NAME = 'spot-cache', STORE = 'candles', V = 1, TFS = ['15m', '1h', '4h'];
    const saved = new Map();   // مفتاح → وقت الاستقبال المكتوب، فلا نعيد كتابة ما لم يتغير
    let dbp = null, dead = !idb, saving = false;
    const req = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
    const done = t => new Promise((ok, no) => { t.oncomplete = ok; t.onerror = t.onabort = () => no(t.error); });
    function open() {
      if (dead) return Promise.reject(new Error('no idb'));
      return dbp ??= new Promise((ok, no) => {
        let r;
        try { r = idb.open(NAME, 1); } catch (e) { dead = true; return no(e); }
        r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE); };
        r.onsuccess = () => ok(r.result);
        r.onerror = r.onblocked = () => { dead = true; no(r.error || new Error('blocked')); };
      });
    }
    const num = v => typeof v === 'number' && Number.isFinite(v);
    const rowOk = r => r && typeof r === 'object' && [r.t, r.ct, r.o, r.h, r.l, r.c, r.v].every(num);
    const shape = (k, v) => {
      const [s, tf] = String(k).split('|');
      return v && v.v === V && v.s === s && v.tf === tf && TFS.includes(tf) && num(v.received) && Array.isArray(v.rows) && v.rows.length > 0 && v.rows.length <= 1000 && v.rows.every(rowOk);
    };

    // يملأ series (مثل LIVE.series) من الذاكرة لما تقبله accept(series, tf) فقط، ويحذف ما لا يخص العملات المطلوبة أو فسد. يرجع عدد السلاسل المضافة.
    async function load(series, wanted, accept, now) {
      let db; try { db = await open(); } catch { return 0; }
      let n = 0;
      try {
        const st = db.transaction(STORE, 'readonly').objectStore(STORE);
        const [keys, vals] = await Promise.all([req(st.getAllKeys()), req(st.getAll())]);
        const del = [];
        keys.forEach((k, i) => {
          const v = vals[i];
          if (!shape(k, v) || !wanted.has(v.s)) { del.push(k); return; }
          if (series[v.s]?.[v.tf]) return;   // بيانات أحدث جُلبت فعلًا
          const rec = { provider: 'binance', market: 'spot', tf: v.tf, received: v.received, rows: v.rows.map(r => ({ ...r, closed: r.ct < now })) };
          let good = false; try { good = !!accept(rec, v.tf); } catch {}
          if (!good) return;
          (series[v.s] ??= {})[v.tf] = rec; saved.set(k, v.received); n++;
        });
        if (del.length) { const t = db.transaction(STORE, 'readwrite'); for (const k of del) t.objectStore(STORE).delete(k); await done(t); }
      } catch { return n; }
      return n;
    }

    // يكتب السلاسل التي تغيّرت منذ آخر كتابة (واحدة في كل مرة). لا ينتظره أحد ولا يُفشل شيئًا.
    async function save(series) {
      if (saving) return 0;
      saving = true;
      try {
        const db = await open(), puts = [];
        for (const s of Object.keys(series)) for (const tf of TFS) {
          const x = series[s]?.[tf], k = s + '|' + tf;
          if (x && Array.isArray(x.rows) && x.rows.length && num(x.received) && saved.get(k) !== x.received) puts.push([k, x]);
        }
        if (!puts.length) return 0;
        const t = db.transaction(STORE, 'readwrite'), st = t.objectStore(STORE);
        for (const [k, x] of puts) { const [s, tf] = k.split('|'); st.put({ v: V, s, tf, received: x.received, rows: x.rows.map(r => ({ t: r.t, ct: r.ct, o: r.o, h: r.h, l: r.l, c: r.c, v: r.v, qv: r.qv, n: r.n })) }, k); }
        await done(t);
        for (const [k, x] of puts) saved.set(k, x.received);
        return puts.length;
      } catch { return 0; } finally { saving = false; }
    }

    async function clear() {
      saved.clear();
      try { const db = await open(), t = db.transaction(STORE, 'readwrite'); t.objectStore(STORE).clear(); await done(t); } catch {}
    }
    return { load, save, clear, make };
  };
  return make(typeof indexedDB === 'undefined' ? null : indexedDB);
})();
