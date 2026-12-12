// يشغّل كل الاختبارات الآلية على مجلد الموقع ويطبع ملخصًا: node tests/run-all.js
// لا يحتاج حزمًا خارجية (Node فقط). الاختبارات تحمّل ملفات الموقع في بيئة معزولة، ولا تتصل بالإنترنت ولا تلمس بيانات المتصفح.
const { spawnSync } = require('child_process'), path = require('path');
const app = path.resolve(__dirname, '..');
const suites = [['test_v2.js', app], ['test_cycle.js', path.join(app, 'cycle.js')], ['test_net.js', app], ['test_db.js', app], ['test_audit.js', app], ['test_server.js', app], ['test_remote.js', app], ['test_cache.js', app], ['test_notify.js', app]];
let bad = 0;
for (const [f, arg] of suites) {
  const r = spawnSync(process.execPath, [path.join(__dirname, f), arg], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const out = (r.stdout || '') + (r.stderr || ''), last = out.trim().split('\n').pop();
  const failed = r.status !== 0 || /(^|\s)[1-9]\d* failed/.test(last) || /^FAIL/m.test(out);
  console.log(f.padEnd(15), failed ? 'FAIL' : 'ok  ', last);
  if (failed) { bad++; console.log(out.split('\n').filter(l => /^FAIL|CRASH|Error/.test(l)).slice(0, 10).join('\n')); }
}
console.log(bad ? `\n${bad} suite(s) failed` : '\nall suites passed');
process.exit(bad ? 1 : 0);
