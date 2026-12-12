// التنبيهات (المواصفات §34): كل نوع قابل للتشغيل والإيقاف. الأولوية: الصفقات المفتوحة أولًا، ثم إشارات الدخول الجديدة، ثم التغيرات الجوهرية.
// لا تتكرر التنبيهات لنفس الحدث (مفتاح لكل حدث)، والموقع يعمل وأنت تفتحه فقط، فعند فتحه نفحص الشموع التي مرت أثناء غيابك.
const AL = (() => {
  // [المفتاح، الوصف، مفعّل افتراضيًا (1/0) أو -1 غير مبني]
  const TYPES = [
    ['new', 'إشارة جديدة (تجريبية)', 0], ['watch', 'عملة تحت المراقبة', 0], ['chg', 'تغير الإشارة: وصول السوق إلى هدف', 0], ['end', 'انتهاء الإشارة', 0],
    ['trade', 'تغير مهم في صفقة مفتوحة: اقتراب من وقف الخسارة', 1], ['tp', 'وصول هدف في صفقة مفتوحة', 1], ['sl', 'وصول وقف الخسارة في صفقة مفتوحة', 1],
    ['late', 'تأخر السيناريو', 0], ['weak', 'ضعف في صفقة مفتوحة (تغير في 4H أو 1H دون تحقق وقفك)', 1], ['mkt', 'تغير حالة السوق', 1], ['sim', 'تشابه تاريخي قوي (معلومة مساعدة غير مختبرة، لعملات أتابعها فقط)', 0], ['exec', 'وضع التنفيذ غير محدد', 0],
    ['cand', 'Candidate جديدة في مفضلتي (Fast Scan، وليست إشارة شراء)', 1], ['data', 'تأخر بيانات عملة أراقبها (صفقة مفتوحة أو إشارة نشطة)', 1],
  ];
  const PRIO = { trade: 0, tp: 0, sl: 0, weak: 0, data: 0, new: 1, chg: 1, end: 1, watch: 2, late: 2, mkt: 2, exec: 2, cand: 3, sim: 3 };
  const PLBL = ['صفقاتي المفتوحة', 'الإشارات', 'تغيرات', 'متابعة'];
  // exec: «وضع التنفيذ غير محدد» يستمر تذكيره حتى تحدد وضعك أو تنتهي الإشارة (المواصفات d2 §24)، فيتكرر كل ثلاث ساعات.
  const CD = { cand: 6 * 3600e3, watch: 6 * 3600e3, weak: 6 * 3600e3, mkt: 20 * 60e3, data: 3 * 3600e3, exec: 3 * 3600e3, sim: 12 * 3600e3 };   // فترة هدوء بين تنبيهين متشابهين؛ غيرها يُنبَّه مرة لكل حدث
  const M15 = 9e5;
  const fmt = v => String(+Number(v).toPrecision(6));
  const ago = ms => ms < 5400e3 ? Math.max(1, Math.round(ms / 60e3)) + ' دقيقة' : ms < 48 * 36e5 ? (ms / 36e5).toFixed(1) + ' ساعة' : (ms / 864e5).toFixed(1) + ' يوم';
  const defaults = () => ({ on: Object.fromEntries(TYPES.map(([k, , d]) => [k, d === 1])), sys: false });
  const unread = S => (S.alog || []).filter(a => !a.r).length;

  function notify(S, a) {
    if (!S.al?.sys || typeof Notification === 'undefined' || Notification.permission !== 'granted' || !document.hidden) return;
    try { new Notification('تحليل ومراقبة العملات', { body: a.text, tag: a.key, lang: 'ar', dir: 'rtl' }); } catch {}
  }

  function add(S, a, now) {
    if (!S.al?.on?.[a.k]) return 0;
    const dk = (S.adk ??= {}), last = dk[a.key], cd = CD[a.k];
    if (last && (cd == null || now - last < cd)) return 0;
    dk[a.key] = now;
    (S.alog ??= []).unshift({ id: now.toString(36) + Math.random().toString(36).slice(2, 6), k: a.k, s: a.s || '', at: a.at || now, text: a.text, r: 0, go: a.go || '' });
    S.alog.length = Math.min(S.alog.length, 300);
    notify(S, a);
    return 1;
  }

  const mkt = { rising: 'صاعد', falling: 'هابط', mixed: 'جانبي / مختلط' };
  const ENDTXT = { tp: 'حققت كل أهدافها على السوق', sl: 'ضربت وقف الخسارة على السوق', inv: 'أُبطلت بإغلاق تحت مستوى الإبطال', exp: 'انتهت مدة تتبعها', struct: 'انتهت بتغير هيكلي على 4H أو 1H قبل بلوغ هدف أو وقف', repl: 'أُغلقت واستُبدلت بإشارة جديدة بعد تغير السوق (لا تُعدَّل القديمة لتلائم السعر)', lost: 'ضاع تتبعها لغياب الشموع', rm: 'أُخرجت عملتها من المعتمدة' };

  // أحداث المحرك (إشارات، مراقبة، سوق، Candidate) إلى تنبيهات.
  function process(S, L, ev, now) {
    let n = 0;
    for (const e of ev) {
      const nm = e.s ? `${e.s}/USDT` : '', go = e.s ? 'coin-' + e.s.toLowerCase() : '';
      const a = {
        new: { k: 'new', text: `إشارة تجريبية جديدة على ${nm}: ${e.why}`, key: 'new|' + e.sig, go },
        watch: { k: 'watch', text: `${nm} تحت المراقبة: ${e.why}`, key: 'watch|' + e.s, go },
        chg: { k: 'chg', text: `السوق وصل ${String(e.why).replace('tp', 'الهدف ')} في الإشارة التجريبية على ${nm}`, key: `chg|${e.sig}|${e.why}`, go: 'trades' },
        end: { k: 'end', text: `الإشارة التجريبية على ${nm} ${ENDTXT[e.why] || 'انتهت'}`, key: 'end|' + e.sig, go: 'trades' },
        weak: { k: 'weak', text: e.pos === 'sig' ? `ضعف محتمل في إشارة ${nm} التي أعلنت دخولها: ${e.why}. لم يتحقق وقفها بعد، فراجع مركزك (قرار الخروج لك)` : `ضعف محتمل في صفقتك المفتوحة على ${nm}: ${e.why}. لم يتحقق وقفك بعد، فراجع صفقتك (قرار الخروج لك)`, key: 'weak|' + e.s, go: 'pair-' + (e.s || '').toLowerCase() },
        late: { k: 'late', text: `الإشارة التجريبية على ${nm} تأخرت عن المدة المتوقعة للهدف الأول`, key: 'late|' + e.sig, go: 'trades' },
        mkt: { k: 'mkt', text: `تغيرت حالة السوق (اتجاه عملاتك المعتمدة على 4H) من ${mkt[e.from]} إلى ${mkt[e.to]}`, key: 'mkt|' + e.to, go: 'home' },
        sim: { k: 'sim', text: `📊 ${nm}: ${e.st === 'up' ? 'توافق تاريخي صاعد' : 'توافق تاريخي هابط'}. بعد ${e.n} حالة سابقة مشابهة لهذه العملة نفسها (اتجاه 4H و1H وحركة 24 ساعة) ${e.st === 'up' ? 'صعدت' : 'هبطت'} حركة ذات معنى خلال ${e.H} ساعة في ${e.st === 'up' ? e.up : e.dn} منها. معلومة مساعدة غير مختبرة وليست توصية، والحاضر هو الأساس`, key: 'sim|' + e.s, go: 'coin-' + (e.s || '').toLowerCase() },
        cand: { k: 'cand', text: `${nm} صارت Candidate في Fast Scan: تستحق التحليل العميق، وليست إشارة شراء`, key: 'cand|' + e.s, go: 'pair-' + (e.s || '').toLowerCase() },
      }[e.k];
      if (a) n += add(S, { ...a, s: e.s }, now);
    }
    // إشارة نشطة منذ نصف ساعة ولم تحدد وضع تنفيذها
    for (const g of S.sigs || []) if (g.st === 'active' && now - g.at > 30 * 60e3 && execOf(S, g.id) === 'unknown')
      n += add(S, { k: 'exec', s: g.s, key: 'exec|' + g.id, text: `لم تحدد بعد هل دخلت إشارة ${g.s}/USDT التجريبية`, go: 'trades' }, now);
    // بيانات عملة تراقبها (صفقة مفتوحة أو إشارة نشطة) لا تُحدَّث: التنبيه يذكر الزوج والإطار وآخر وقت بيانات والسبب (المواصفات d5 §8)،
    // ويُعاد بعد فترة هدوء إن لم تُستعد. حد التأخر لمراقبة الإشارة والصفقة مستقل (ageSig).
    const watched = new Map();
    for (const t of JR.open(S)) watched.set(t.s, 'صفقتك المفتوحة');
    for (const g of S.sigs || []) if (g.st === 'active' && !watched.has(g.s)) watched.set(g.s, 'إشارتك النشطة');
    const lim = (S.P?.ageSig ?? 60) * 1e3;
    for (const [s, what] of watched) for (const tf of ['15m']) {
      const q = L.q[s]?.[tf];
      if (!q || (q.state === 'Valid' && !(q.late > lim))) continue;
      const when_ = q.last ? `آخر شمعة مكتملة قبل ${ago(now - q.last)}` : 'لا توجد شمعة مكتملة', why = q.state === 'Valid' ? 'تأخر التحديث' : q.issues?.[0] || q.state;
      n += add(S, { k: 'data', s, key: `data|${s}|${tf}`, text: `بيانات ${tf} لـ ${s}/USDT (${what}) ${q.state === 'Valid' ? 'متأخرة' : 'حالتها ' + q.state}. ${when_}. السبب: ${why}. لا تعتمد على الأرقام حتى تعود صالحة`, go: 'pair-' + s.toLowerCase() }, now);
    }
    for (const k in S.adk || {}) if (now - S.adk[k] > 14 * 864e5) delete S.adk[k];
    return n;
  }

  // مقارنة السعر الحي بوقف وأهداف صفقاتك المفتوحة، تُستدعى مع كل تحديث سعر.
  function tickCheck(S, L, now) {
    let n = 0;
    for (const t of JR.open(S)) {
      const p = L.tick[t.s]?.p, nm = `${t.s}/USDT`;
      if (!(p > 0)) continue;
      if (t.sl && p <= t.sl) n += add(S, { k: 'sl', s: t.s, key: 'sl|' + t.id, text: `وصل السعر إلى وقف الخسارة في صفقتك على ${nm}: ${fmt(p)} (وقفك ${fmt(t.sl)}). قرار الخروج لك على المنصة`, go: 'trades' }, now);
      else if (t.sl && p < t.px && (p - t.sl) / (t.px - t.sl) <= 0.25) n += add(S, { k: 'trade', s: t.s, key: 'near|' + t.id, text: `السعر يقترب من وقف الخسارة في صفقتك على ${nm}: ${fmt(p)} مقابل وقفك ${fmt(t.sl)}`, go: 'trades' }, now);
      (t.tp || []).forEach((v, i) => { if (p >= v) n += add(S, { k: 'tp', s: t.s, key: `tp|${t.id}|${i}`, text: `وصل السعر إلى الهدف ${i + 1} في صفقتك على ${nm}: ${fmt(p)} (هدفك ${fmt(v)})`, go: 'trades' }, now); });
    }
    return n;
  }

  // عند فتح الموقع: الشموع التي أُغلقت منذ آخر فحص (وبعد وقت دخولك) قد تكون لمست وقفك أو أهدافك أثناء غيابك.
  function catchup(S, L, now) {
    let n = 0;
    for (const t of JR.open(S)) {
      const rows = L.series[t.s]?.['15m']?.rows.filter(r => r.closed && r.t >= t.at && r.ct > (t.chk ?? t.at));
      if (!rows?.length) continue;
      const nm = `${t.s}/USDT`, gap = rows[0].t - (t.chk ?? t.at) > 2 * M15 && t.chk > t.at;
      for (const c of rows) {
        const w = new Date(c.ct).toLocaleString('ar-u-nu-latn', { dateStyle: 'short', timeStyle: 'short' }), tail = gap ? ' (وقد تكون فاتتك لمسات أقدم لأن الموقع كان مغلقًا طويلًا)' : '';
        if (t.sl && c.l <= t.sl) n += add(S, { k: 'sl', s: t.s, at: c.ct, key: 'sl|' + t.id, text: `لمس السعر وقف الخسارة في صفقتك على ${nm} أثناء غيابك (شمعة 15m حتى ${w})${tail}`, go: 'trades' }, now);
        (t.tp || []).forEach((v, i) => { if (c.h >= v) n += add(S, { k: 'tp', s: t.s, at: c.ct, key: `tp|${t.id}|${i}`, text: `لمس السعر الهدف ${i + 1} في صفقتك على ${nm} أثناء غيابك (شمعة 15m حتى ${w})${tail}`, go: 'trades' }, now); });
      }
      t.chk = rows.at(-1).ct;
    }
    return n;
  }

  return { TYPES, PRIO, PLBL, defaults, unread, add, process, tickCheck, catchup };
})();

Object.assign(ACT, {
  alread(c) { for (const a of c.S.alog || []) a.r = 1; },
  alclear(c) { c.S.alog = []; },
  async notif(c) {
    if (typeof Notification === 'undefined') { c.S.msg = 'متصفحك لا يدعم إشعارات النظام؛ تبقى التنبيهات داخل الموقع.'; return; }
    let p = 'denied';
    try { p = await Notification.requestPermission(); } catch {}
    c.S.al.sys = p === 'granted';
    c.S.msg = p === 'granted' ? 'فُعّلت إشعارات المتصفح: تصلك التنبيهات المفعّلة حين تكون صفحة الموقع في الخلفية.' : 'لم تُمنح الصلاحية، فتبقى التنبيهات داخل الموقع.';
    c.save(); c.render();
  },
  alnotifoff(c) { c.S.al.sys = false; c.S.msg = 'أُوقفت إشعارات المتصفح.'; },
});
CHG.altype = (c, t) => { c.S.al.on[t.dataset.k] = t.checked; c.save(); return 'skip'; };

Object.assign(V, {
  alerts(S) {
    const log = [...(S.alog || [])].sort((a, b) => (a.r - b.r) || (AL.PRIO[a.k] - AL.PRIO[b.k]) || (b.at - a.at)).slice(0, 120);
    const lab = Object.fromEntries(AL.TYPES.map(([k, v]) => [k, v]));
    const rows = log.map(a => ({ go: a.go || null, cls: a.r ? '' : 'unread', cells: [`${a.r ? '' : '<span class="dot" aria-label="غير مقروء"></span>'}${esc(lab[a.k] || a.k)}<br><span class="muted">${AL.PLBL[AL.PRIO[a.k]]}</span>`,
      a.s ? sym(a.s) : 'السوق', esc(a.text), when(a.at)] }));
    const un = AL.unread(S), sys = typeof Notification !== 'undefined' ? Notification.permission : 'unsupported';
    const sysTxt = sys === 'unsupported' ? 'متصفحك لا يدعم إشعارات النظام.' : sys === 'denied' ? 'منعت المتصفح من إظهار الإشعارات؛ يمكنك السماح بها من إعدادات الموقع في المتصفح.' : S.al.sys && sys === 'granted' ? 'إشعارات النظام مفعّلة، وتظهر حين تكون صفحة الموقع في الخلفية.' : 'إشعارات النظام متوقفة.';
    return `<h1>التنبيهات</h1>
      <p class="lead">الأولوية للصفقات المفتوحة، ثم إشارات الدخول الجديدة، ثم التغيرات الجوهرية. لا يتكرر تنبيه الحدث نفسه، والتغيرات الصغيرة لا تصنع تنبيهات. الموقع يعمل وأنت تفتحه فقط؛ عند فتحه نفحص الشموع التي مرت أثناء غيابك.</p>${msg(S)}
      <div class="row"><button data-act="alread"${un ? '' : ' disabled'}>تعليم الكل مقروءًا${un ? ' · ' + un : ''}</button>
        ${S.al.sys ? '<button data-act="alnotifoff">إيقاف إشعارات المتصفح</button>' : sys === 'unsupported' || sys === 'denied' ? '' : '<button data-act="notif">تفعيل إشعارات المتصفح</button>'}
        ${(S.alog || []).length ? '<button data-act="alclear">مسح السجل</button>' : ''}</div>
      <p class="muted">${sysTxt}</p>
      ${table('stack', ['النوع', 'العملة', 'التنبيه', 'الوقت'], rows, 'لا توجد تنبيهات بعد. تنبيهات صفقاتك المفتوحة مفعّلة افتراضيًا؛ أما إشارات التحليل العميق فمتوقفة لأنها تجريبية.')}
      <h2>أنواع التنبيهات</h2>
      <div class="card">${AL.TYPES.map(([k, v, d]) => d === -1 ? `<label class="sw"><span>${v} <span class="muted">· غير مبني بعد</span></span><input type="checkbox" disabled></label>`
        : `<label class="sw" for="al-${k}"><span>${v}${d === 0 ? ' <span class="muted">· تجريبي، متوقف افتراضيًا</span>' : ''}</span><input type="checkbox" id="al-${k}" data-chg="altype" data-k="${k}" ${S.al.on[k] ? 'checked' : ''}></label>`).join('')}</div>`;
  },
});
