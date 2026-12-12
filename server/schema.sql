-- مخطط قاعدة السجل الدائم (PostgreSQL 16).
-- لكل مخزن في db.js (IndexedDB) جدول هنا بالاسم نفسه مسبوقًا بـ h_ وبالمفتاح نفسه، فتتطابق السجلات ومفاتيحها بين المتصفح والخادم.
--   k   مفتاح السجل (نص) كما يبنيه الموقع، مثل BTC@1765543200000
--   s   رمز العملة إن وُجد       at  وقت السجل بالمللي ثانية منذ 1970 إن وُجد (للفرز والاحتفاظ)
--   rec السجل كاملًا JSONB كما يكتبه الموقع بلا تحويل (هو المرجع، وs وat نسختان للفهرسة)
-- السجلات المنظومية تُضاف ولا تُعدَّل (ON CONFLICT DO NOTHING)؛ الدورة اليومية ودفتر الصفقات فقط يُكتبان فوق نفسيهما.
-- الملف قابل لإعادة التشغيل أي عدد من المرات (IF NOT EXISTS) ولا يحذف شيئًا أبدًا.

CREATE TABLE IF NOT EXISTS h_meta       (k text PRIMARY KEY, s text, at bigint, rec jsonb NOT NULL);
CREATE TABLE IF NOT EXISTS h_paramsets  (k text PRIMARY KEY, s text, at bigint, rec jsonb NOT NULL);
CREATE TABLE IF NOT EXISTS h_decisions  (k text PRIMARY KEY, s text, at bigint, rec jsonb NOT NULL);
CREATE TABLE IF NOT EXISTS h_scans      (k text PRIMARY KEY, s text, at bigint, rec jsonb NOT NULL);
CREATE TABLE IF NOT EXISTS h_analyses   (k text PRIMARY KEY, s text, at bigint, rec jsonb NOT NULL);
CREATE TABLE IF NOT EXISTS h_signals    (k text PRIMARY KEY, s text, at bigint, rec jsonb NOT NULL);
CREATE TABLE IF NOT EXISTS h_outcomes   (k text PRIMARY KEY, s text, at bigint, rec jsonb NOT NULL);
CREATE TABLE IF NOT EXISTS h_cycles     (k text PRIMARY KEY, s text, at bigint, rec jsonb NOT NULL);
CREATE TABLE IF NOT EXISTS h_trades     (k text PRIMARY KEY, s text, at bigint, rec jsonb NOT NULL);
CREATE TABLE IF NOT EXISTS h_alerts     (k text PRIMARY KEY, s text, at bigint, rec jsonb NOT NULL);
CREATE TABLE IF NOT EXISTS h_quality    (k text PRIMARY KEY, s text, at bigint, rec jsonb NOT NULL);
CREATE TABLE IF NOT EXISTS h_market     (k text PRIMARY KEY, s text, at bigint, rec jsonb NOT NULL);

-- حالة عمل الخادم (نظير localStorage في المتصفح): لقطة حالة المحرك ومعلومات الربط. ليست سجلًا تاريخيًا.
CREATE TABLE IF NOT EXISTS kv (k text PRIMARY KEY, v text NOT NULL, at bigint NOT NULL);

-- فهارس القراءة بالعملة والزمن، وللاحتفاظ والحواف (أقدم/أحدث سجل).
CREATE INDEX IF NOT EXISTS h_decisions_s_at ON h_decisions (s, at);
CREATE INDEX IF NOT EXISTS h_scans_s_at     ON h_scans (s, at);
CREATE INDEX IF NOT EXISTS h_scans_at       ON h_scans (at);
CREATE INDEX IF NOT EXISTS h_analyses_s_at  ON h_analyses (s, at);
CREATE INDEX IF NOT EXISTS h_analyses_at    ON h_analyses (at);
CREATE INDEX IF NOT EXISTS h_signals_s_at   ON h_signals (s, at);
CREATE INDEX IF NOT EXISTS h_outcomes_s_at  ON h_outcomes (s, at);
CREATE INDEX IF NOT EXISTS h_trades_s       ON h_trades (s);
CREATE INDEX IF NOT EXISTS h_alerts_s_at    ON h_alerts (s, at);
CREATE INDEX IF NOT EXISTS h_alerts_at      ON h_alerts (at);
CREATE INDEX IF NOT EXISTS h_quality_s_at   ON h_quality (s, at);
CREATE INDEX IF NOT EXISTS h_quality_at     ON h_quality (at);
CREATE INDEX IF NOT EXISTS h_market_at      ON h_market (at);

-- عروض للتحليل بـ SQL: كل إشارة مع نتيجتها (إن انتهت)، وآخر حالة Fast Scan لكل عملة.
-- ملاحظة: النتيجة R (r1) تُقاس على الهدف الأول، وغياب النتيجة يعني أن الإشارة ما زالت نشطة.
CREATE OR REPLACE VIEW v_signals AS
  SELECT g.k AS id, g.s, to_timestamp(g.at / 1000.0) AS issued, (g.rec->>'total')::float8 AS total, g.rec->>'scen' AS scenario, g.rec->>'mk' AS market,
         o.rec->>'k' AS outcome, (o.rec->>'r1')::float8 AS r1, (o.rec->>'mfe')::float8 AS mfe, (o.rec->>'mae')::float8 AS mae,
         CASE WHEN o.at IS NULL THEN NULL ELSE to_timestamp(o.at / 1000.0) END AS ended, g.rec AS signal, o.rec AS result
  FROM h_signals g LEFT JOIN h_outcomes o ON o.k = g.k;

CREATE OR REPLACE VIEW v_latest_scan AS
  SELECT DISTINCT ON (s) s, to_timestamp(at / 1000.0) AS changed, rec->>'to' AS state, rec->>'why' AS why
  FROM h_scans ORDER BY s, at DESC;
