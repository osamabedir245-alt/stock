'use strict';
// ينشئ ملف .env بكلمة مرور عشوائية لقاعدة البيانات، دون طباعتها. لا يستبدل ملفًا موجودًا أبدًا.
// التشغيل (من مجلد crypto-app):  node server/make-env.js
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const file = path.join(__dirname, '..', '.env');
if (fs.existsSync(file)) { console.log('.env موجود فلم يُغيَّر. لتغيير كلمة المرور احذفه بنفسك (وسيلزم حذف قاعدة البيانات القديمة لأنها أُنشئت بالكلمة السابقة).'); process.exit(0); }
fs.writeFileSync(file, `DB_PASSWORD=${crypto.randomBytes(24).toString('hex')}\n`, { flag: 'wx', mode: 0o600 });
console.log('أُنشئ .env بكلمة مرور عشوائية (لا تُرفع إلى git؛ مستثنى في .gitignore).');
