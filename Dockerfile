# صورة الخادم: ملفات الموقع نفسها + خادم Node (حزمة pg الوحيدة). السياق هو هذا المجلد.
# القائمة الصريحة أدناه تمنع دخول tests وملف .env ومجلد .git إلى الصورة، ويتحقق اختبار من أنها تضم كل ملف يحمّله index.html.
FROM node:24-alpine
ENV NODE_ENV=production
WORKDIR /app

# التبعيات أولًا لتبقى طبقتها مخزنة ما لم يتغير package-lock.json
COPY server/package.json server/package-lock.json ./server/
RUN cd server && npm ci --omit=dev --no-audit --no-fund && npm cache clean --force

COPY index.html styles.css views.js binance.js halal.js cryptoummah.js live.js deep.js chart.js cycle.js pages.js journal.js alerts.js replay.js db.js history.js backup.js remote.js cache.js main.js ./
COPY server/server.js server/host.js server/store.js server/notify.js server/schema.sql ./server/

# لا يعمل كمدير. داخل الحاوية يستمع على كل الواجهات، لكن compose ينشر المنفذ على 127.0.0.1 فقط من الجهاز.
USER node
ENV HOST=0.0.0.0 PORT=8766
EXPOSE 8766
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 CMD wget -qO- http://127.0.0.1:8766/api/health >/dev/null || exit 1
CMD ["node", "server/server.js"]
