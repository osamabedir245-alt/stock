'use strict';
// طبقة التخزين في الخادم. تنفّذ واجهة الخلفية نفسها التي تنفّذها idbBackend وmemBackend في db.js
// (open, batch, all, keys, byIndex, count, edge, before, close)، فيشغّل الخادم db.js نفسه بلا تعديل
// وتخرج السجلات بالشكل والمفاتيح نفسها التي يكتبها المتصفح. وفوق الواجهة: قراءة مفلترة للـ API وحفظ حالة المحرك (kv).
//
// نسختان: PostgreSQL (الإنتاج) وذاكرة (للاختبار فقط، لا تبقى بعد إغلاق العملية).
const fs = require('fs'), path = require('path');

const CHUNK = 1000;                                   // أكبر عدد صفوف في جملة إدراج واحدة
const IX = new Set(['s', 'at']);                      // الفهارس المسموحة (لا يدخل اسم عمود من خارج هذه القائمة في أي SQL)
const OPS = new Set(['open', 'batch', 'all', 'keys', 'byIndex', 'count', 'edge', 'before']);
const clamp = (n, lo, hi, d) => { n = Math.trunc(Number(n)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };

// ---- أجزاء مشتركة بين النسختين ----
function helpers(STORES) {
  const has = st => Object.prototype.hasOwnProperty.call(STORES, st);
  const known = st => { if (!has(st)) throw new Error('مخزن غير معروف: ' + st); return st; };
  const keyOf = (st, rec) => (rec == null ? undefined : rec[STORES[st].key]);
  // التحقق المسبق نفسه في النسختين: مخزن معروف ومفتاح موجود، وأي خلل يُسقط الدفعة كلها قبل لمس القاعدة.
  const check = ops => {
    if (!Array.isArray(ops)) throw new Error('دفعة غير صالحة');
    for (const o of ops) {
      if (!o || !['add', 'put', 'del', 'clear'].includes(o.op)) throw new Error('عملية غير معروفة');
      known(o.st);
      if (o.op === 'clear') continue;
      const k = o.op === 'del' ? o.key : keyOf(o.st, o.rec);
      if (k === undefined || k === null || k === '') throw new Error('مفتاح مفقود');
    }
  };
  const colS = r => (typeof r.s === 'string' && r.s ? r.s : null);
  const colAt = r => (typeof r.at === 'number' && Number.isFinite(r.at) ? Math.round(r.at) : null);
  return { has, known, keyOf, check, colS, colAt };
}

// ---------------- PostgreSQL ----------------
async function createPgStore({ pool, STORES, schemaFile = path.join(__dirname, 'schema.sql') }) {
  const { known, keyOf, check, colS, colAt } = helpers(STORES);
  const tbl = st => 'h_' + known(st);                 // اسم الجدول يُبنى من اسم مخزن معروف فقط
  const col = ix => { if (!IX.has(ix)) throw new Error('فهرس غير معروف: ' + ix); return ix; };
  const one = async (sql, args) => (await pool.query(sql, args)).rows;

  async function migrate() { await pool.query(fs.readFileSync(schemaFile, 'utf8')); }

  async function addMany(c, st, recs) {
    const k = [], s = [], at = [], j = [];
    for (const r of recs) { k.push(String(keyOf(st, r))); s.push(colS(r)); at.push(colAt(r)); j.push(JSON.stringify(r)); }
    await c.query(`INSERT INTO ${tbl(st)} (k, s, at, rec) SELECT k, s, at, rec::jsonb FROM unnest($1::text[], $2::text[], $3::bigint[], $4::text[]) AS t(k, s, at, rec) ON CONFLICT (k) DO NOTHING`, [k, s, at, j]);
  }

  const backend = {
    async open() { await pool.query('SELECT 1'); },
    // دفعة واحدة في معاملة واحدة: إما تُكتب كلها أو لا شيء. add يُهمل المكرر (سجل منظومي لا يُعدَّل). الترتيب محفوظ.
    async batch(ops) {
      check(ops);
      if (!ops.length) return;
      const c = await pool.connect();
      try {
        await c.query('BEGIN');
        for (let i = 0; i < ops.length;) {
          const o = ops[i];
          if (o.op === 'add') {
            let j = i;
            while (j < ops.length && ops[j].op === 'add' && ops[j].st === o.st && j - i < CHUNK) j++;
            await addMany(c, o.st, ops.slice(i, j).map(x => x.rec));
            i = j; continue;
          }
          if (o.op === 'put') await c.query(`INSERT INTO ${tbl(o.st)} (k, s, at, rec) VALUES ($1, $2, $3, $4::jsonb) ON CONFLICT (k) DO UPDATE SET s = EXCLUDED.s, at = EXCLUDED.at, rec = EXCLUDED.rec`, [String(keyOf(o.st, o.rec)), colS(o.rec), colAt(o.rec), JSON.stringify(o.rec)]);
          else if (o.op === 'del') await c.query(`DELETE FROM ${tbl(o.st)} WHERE k = $1`, [String(o.key)]);
          else await c.query(`DELETE FROM ${tbl(o.st)}`);
          i++;
        }
        await c.query('COMMIT');
      } catch (e) { try { await c.query('ROLLBACK'); } catch {} throw e; }
      finally { c.release(); }
    },
    async all(st) { return (await one(`SELECT rec FROM ${tbl(st)} ORDER BY k`)).map(r => r.rec); },
    async keys(st) { return (await one(`SELECT k FROM ${tbl(st)} ORDER BY k`)).map(r => r.k); },
    async byIndex(st, ix, v) { return (await one(`SELECT rec FROM ${tbl(st)} WHERE ${col(ix)} = $1 ORDER BY at NULLS LAST, k`, [v])).map(r => r.rec); },
    async count(st) { return (await one(`SELECT count(*)::int AS n FROM ${tbl(st)}`))[0].n; },
    // أقدم (next) أو أحدث (prev) سجل بحسب الفهرس.
    async edge(st, ix, dir) { return (await one(`SELECT rec FROM ${tbl(st)} WHERE ${col(ix)} IS NOT NULL ORDER BY ${col(ix)} ${dir === 'prev' ? 'DESC' : 'ASC'}, k LIMIT 1`))[0]?.rec ?? null; },
    async before(st, ix, ts) { return (await pool.query(`DELETE FROM ${tbl(st)} WHERE ${col(ix)} < $1`, [ts])).rowCount; },
    close() {},
  };

  // قراءة مفلترة للـ API: عملة ونافذة زمنية وحد أقصى، الأحدث أولًا افتراضيًا.
  async function query(st, { s, from, to, limit, order } = {}) {
    const where = [], args = [];
    if (s) { args.push(String(s)); where.push(`s = $${args.length}`); }
    if (Number.isFinite(from)) { args.push(from); where.push(`at >= $${args.length}`); }
    if (Number.isFinite(to)) { args.push(to); where.push(`at < $${args.length}`); }
    args.push(clamp(limit, 1, 5000, 500));
    const asc = order === 'asc';
    return (await one(`SELECT rec FROM ${tbl(st)}${where.length ? ' WHERE ' + where.join(' AND ') : ''} ORDER BY at ${asc ? 'ASC' : 'DESC'} NULLS LAST, k ${asc ? 'ASC' : 'DESC'} LIMIT $${args.length}`, args)).map(r => r.rec);
  }

  return {
    kind: 'postgres', backend, query, migrate,
    async kvGet(k) { return (await one('SELECT v FROM kv WHERE k = $1', [k]))[0]?.v ?? null; },
    async kvPut(k, v) { await pool.query('INSERT INTO kv (k, v, at) VALUES ($1, $2, $3) ON CONFLICT (k) DO UPDATE SET v = EXCLUDED.v, at = EXCLUDED.at', [k, String(v), Date.now()]); },
    async size() { return Number((await one('SELECT pg_database_size(current_database()) AS n'))[0].n); },
    async ping() { await pool.query('SELECT 1'); },
    async close() { await pool.end(); },
  };
}

// ---------------- ذاكرة (للاختبار) ----------------
function createMemStore({ STORES }) {
  const { known, keyOf, check, colS, colAt } = helpers(STORES);
  const m = Object.fromEntries(Object.keys(STORES).map(n => [n, new Map()]));
  const kv = new Map();
  const clone = o => JSON.parse(JSON.stringify(o));
  const rows = st => [...m[known(st)].entries()].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)).map(([, r]) => clone(r));
  const col = ix => { if (!IX.has(ix)) throw new Error('فهرس غير معروف: ' + ix); return ix; };

  const backend = {
    async open() {},
    async batch(ops) {
      check(ops);
      for (const o of ops) {
        if (o.op === 'clear') m[o.st].clear();
        else if (o.op === 'del') m[o.st].delete(String(o.key));
        else { const k = String(keyOf(o.st, o.rec)); if (o.op === 'add' && m[o.st].has(k)) continue; m[o.st].set(k, clone(o.rec)); }
      }
    },
    async all(st) { return rows(st); },
    async keys(st) { return [...m[known(st)].keys()].sort(); },
    async byIndex(st, ix, v) { col(ix); return rows(st).filter(r => r[ix] === v).sort((a, b) => (a.at ?? Infinity) - (b.at ?? Infinity)); },
    async count(st) { return m[known(st)].size; },
    async edge(st, ix, dir) { col(ix); const a = rows(st).filter(r => r[ix] != null).sort((x, y) => x[ix] - y[ix]); return (dir === 'prev' ? a.at(-1) : a[0]) ?? null; },
    async before(st, ix, ts) { col(ix); let n = 0; for (const [k, r] of [...m[known(st)].entries()]) if (r[ix] != null && r[ix] < ts) { m[st].delete(k); n++; } return n; },
    close() {},
  };

  async function query(st, { s, from, to, limit, order } = {}) {
    let a = rows(st).filter(r => (!s || colS(r) === s) && (!Number.isFinite(from) || (colAt(r) ?? -Infinity) >= from) && (!Number.isFinite(to) || (colAt(r) ?? Infinity) < to));
    a.sort((x, y) => (colAt(x) ?? Infinity) - (colAt(y) ?? Infinity));
    if (order !== 'asc') a.reverse();
    return a.slice(0, clamp(limit, 1, 5000, 500));
  }

  return {
    kind: 'memory', backend, query, async migrate() {},
    async kvGet(k) { return kv.get(k) ?? null; },
    async kvPut(k, v) { kv.set(k, String(v)); },
    async size() { return null; },
    async ping() {},
    async close() {},
  };
}

module.exports = { createPgStore, createMemStore, OPS, clamp };
