/* Shared app layer: profile, access gate, results, catalog rendering.
   No backend: everything a student does is stored on their own device, and
   results reach Mr Salah through the WhatsApp button (same as the current exams). */
(function () {
  const NS = 'sb.';
  const store = {
    get(k, d) { try { const v = localStorage.getItem(NS + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(NS + k, JSON.stringify(v)); return true; } catch (e) { return false; } },
    del(k) { try { localStorage.removeItem(NS + k); } catch (e) {} }
  };

  const SB = window.SB = {};
  SB.store = store;
  SB.site = window.SITE || { key: 'est', label: 'EST', root: '' };
  /* The platform's own name lives here and nowhere else. Change these strings and
     the whole platform changes with them. Nothing here refers to College Board,
     Bluebook or any other company: this is Mr Salah's own product. */
  SB.brand = {
    name: 'Mr. Salah',
    mark: 'S',                 // the letter in the temporary square until the logo file lands
    // LOGO_SRC / LOGO_ALT: the only two things to change when the logo file arrives.
    // Put the file in assets/ and set src to e.g. 'assets/logo.svg'.
    logo: { src: '', alt: 'Mr. Salah' },
    sat: 'SAT Reading & Writing Practice',
    est: 'EST Practice'
  };
  SB.productName = () => (SB.site.key === 'est' ? SB.brand.est : SB.brand.sat);
  SB.sectionName = () => (SB.site.key === 'est' ? 'English' : 'Reading and Writing');

  /* ---------- profile ---------- */
  SB.profile = () => store.get('profile', { name: '', email: '' });
  SB.saveProfile = (p) => store.set('profile', { name: (p.name || '').trim(), email: (p.email || '').trim() });

  /* ---------- access ---------- */
  SB.accessKey = () => 'access:' + (SB.site.key || 'est');
  SB.access = () => {
    const a = store.get(SB.accessKey(), null);
    if (!a) return { active: false };
    if (a.until && Date.parse(a.until) < Date.now()) return { active: false, expired: true, code: a.code, until: a.until };
    return { active: true, code: a.code, until: a.until };
  };
  SB.setAccess = (code, days, scope) => {
    const until = days ? new Date(Date.now() + days * 864e5).toISOString() : null;
    store.set(SB.accessKey(), { code, until, scope: scope || 'both' });
    return SB.access();
  };
  SB.clearAccess = () => store.del(SB.accessKey());

  async function sha256(text) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
  }
  SB.hash = sha256;

  /* Verify a code against data/access-codes.json (only hashes live there). */
  SB.activate = async function (rawCode) {
    const code = String(rawCode || '').trim().toUpperCase().replace(/\s+/g, '');
    if (!code) return { ok: false, error: 'Enter your code first.' };
    const h = await sha256(code);
    let data;
    try {
      const res = await fetch(SB.site.root + 'data/access-codes.json', { cache: 'no-store' });
      data = await res.json();
    } catch (e) {
      return { ok: false, error: 'We cannot check the code right now. Try again, or message Mr Salah.' };
    }
    const hit = (data.codes || []).find(c => c.hash === h);
    if (!hit) return { ok: false, error: 'That code is not correct. Check the message from Mr Salah.' };
    if (hit.revoked) return { ok: false, error: 'This code has been stopped. Message Mr Salah.' };
    const scope = hit.scope || 'both';
    if (scope !== 'both' && scope !== SB.site.key) {
      return { ok: false, error: 'This code is for the other platform. Message Mr Salah if you need it here.' };
    }
    if (hit.until && Date.parse(hit.until) < Date.now()) return { ok: false, error: 'This code has expired. Message Mr Salah to renew.' };
    const days = hit.days || 30;
    const acc = SB.setAccess(code, days, scope);
    return { ok: true, access: acc, note: hit.note || '' };
  };

  /* ---------- attempts + results ---------- */
  SB.attempts = () => store.get('attempts', {});
  SB.hasAttempted = (examId) => !!SB.attempts()[examId];
  SB.markAttempt = (examId) => { const a = SB.attempts(); a[examId] = new Date().toISOString(); store.set('attempts', a); };
  SB.results = () => store.get('results', []);
  SB.saveResult = (r) => { const all = SB.results(); all.unshift(r); store.set('results', all.slice(0, 200)); };
  SB.resultFor = (examId) => SB.results().filter(r => r.examId === examId)[0] || null;

  /* ---------- catalog ---------- */
  SB.loadCatalog = async function () {
    const url = SB.site.root + 'data/exams-' + SB.site.key + '.json';
    let lastErr;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const res = await fetch(url, { cache: 'no-store' });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return await res.json();
      } catch (e) {
        lastErr = e;
        if (attempt < 2) await new Promise(r => setTimeout(r, 700 * (attempt + 1)));
      }
    }
    throw lastErr;
  };

  SB.isOpen = function (exam) {
    if (exam.status !== 'live') return false;
    // paidOnly: an exam in a paid section stays shut even when the catalogue
    // marks the same exam free elsewhere.
    if (exam.paidOnly) return SB.access().active;
    if (exam.free) return true;
    return SB.access().active;
  };

  /* Continuous display numbering: students see 1..N with no gaps, while the
     internal id stays sat-XX / est-XX. */
  SB.liveNumbering = function (exams) {
    const num = (e) => parseInt(String(e.id).split('-')[1], 10) || 0;
    const live = (exams || []).filter(e => e.status === 'live' && !e.hidden).slice().sort((a, b) => num(a) - num(b));
    const map = {};
    live.forEach((e, i) => { map[e.id] = i + 1; });
    return map;
  };
  SB.displayTitle = function (title, no) {
    const s = String(title || '');
    if (!no) return s;
    return /\d/.test(s) ? s.replace(/(\d+)(?!.*\d)/, String(no)) : s + ' — Exam ' + no;
  };
  SB.soonTitle = function (title) {
    return String(title || '').replace(/[\s—·-]*\d+\s*$/, '').replace(/[\s—·-]+$/, '') + ' (coming soon)';
  };

  SB.examCard = function (exam, no) {
    const attempted = SB.hasAttempted(exam.id);
    const open = SB.isOpen(exam);
    const soon = exam.status !== 'live';
    const card = document.createElement('article');
    card.className = 'card exam-card' + (open ? '' : ' locked');
    card.setAttribute('data-exam', exam.id);
    const badge = soon ? '<span class="pill soon">Coming soon</span>'
      : (exam.free && !exam.paidOnly) ? '<span class="pill free">Free</span>'
      : open ? '<span class="pill live">Open with your subscription</span>' : '<span class="pill lock">Subscribers</span>';
    card.innerHTML = `
      <div style="display:flex;justify-content:space-between;gap:10px;align-items:flex-start">
        <h3>${soon ? SB.soonTitle(exam.title) : SB.displayTitle(exam.title, no)}</h3>${badge}
      </div>
      <div class="exam-meta">
        <span>${exam.questions} questions</span><span>·</span><span>${exam.minutes} minutes</span>
        ${exam.modules ? `<span>·</span><span>${exam.modules} modules</span>` : ''}
      </div>
      <div class="row">
        ${soon
          ? '<button class="btn ghost sm" disabled>Not available yet</button>'
          : open
            ? `<a class="btn sm" href="${SB.site.root}${SB.site.key}/exam.html?id=${encodeURIComponent(exam.id)}">${attempted ? 'View result' : 'Start exam'}</a>`
            : `<a class="btn gold sm" href="${SB.site.root}${SB.site.key}/subscribe.html">Subscriptions are not open yet</a>`}
      </div>`;
    return card;
  };

  SB.renderCatalog = async function (el, opts) {
    opts = opts || {};
    const data = await SB.loadCatalog();
    const list = (data.exams || []).filter(e => !e.hidden).slice(0, opts.limit || 999);
    el.innerHTML = '';
    const numbering = SB.liveNumbering(list);
    const free = list.filter(e => e.free && !e.paidOnly && e.status === 'live');
    const live = list.filter(e => (!e.free || e.paidOnly) && e.status === 'live');
    const soon = list.filter(e => e.status !== 'live');

    const addSection = (title, items, sub) => {
      if (!items.length) return;
      const h = document.createElement('div');
      h.innerHTML = `<h2 style="font-size:18px;margin:26px 0 4px">${title}</h2>${sub ? `<p class="sub" style="margin:0 0 14px">${sub}</p>` : ''}`;
      el.appendChild(h);
      const g = document.createElement('div');
      g.className = 'examgrid';
      items.forEach(e => g.appendChild(SB.examCard(e, numbering[e.id])));
      el.appendChild(g);
    };
    addSection('Free exams', free, free.length ? `The first ${free.length} exam${free.length > 1 ? 's are' : ' is'} free — no account, no payment.` : '');
    addSection('Subscriber exams', live, '');
    if (opts.showSoon !== false) addSection('Coming soon', soon.slice(0, opts.soonLimit || 12), soon.length > (opts.soonLimit || 12) ? `and ${soon.length - (opts.soonLimit || 12)} more being prepared.` : '');
    return data;
  };

  /* ---------- misc ---------- */
  SB.whatsapp = function (text) {
    const num = '201142784253';
    return 'https://wa.me/' + num + '?text=' + encodeURIComponent(text || '');
  };
  SB.fmtTime = function (sec) {
    sec = Math.max(0, Math.round(sec));
    const m = Math.floor(sec / 60), s = sec % 60;
    return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
  };
  SB.fmtDate = function (iso) {
    try { return new Date(iso).toLocaleString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }); } catch (e) { return iso; }
  };
  SB.qs = function (k) { return new URLSearchParams(location.search).get(k); };

  /* ---------- resilient first paint ---------- */
  /* A blank catalogue page reads as "the platform is broken" on a phone.
     Show a loading line until the cards arrive, retry the fetch twice, and
     if it still fails show a message with a way back instead of an empty page. */
  SB.showLoading = function () {
    const c = document.getElementById('catalog');
    if (c && !c.querySelector('.exam-card') && !c.querySelector('[data-sb-note]')) {
      c.innerHTML = '<div class="note" data-sb-note="loading">Loading the exams\u2026</div>';
    }
  };
  SB.showLoadError = function () {
    const c = document.getElementById('catalog');
    if (!c || c.querySelector('.exam-card')) return;
    c.innerHTML = '<div class="note" data-sb-note="error">The exams could not load. Check your connection and try again. ' +
      '<button class="btn sm" type="button" id="sbRetry">Try again</button></div>';
    const b = document.getElementById('sbRetry');
    if (b) b.addEventListener('click', function () { location.reload(); });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', SB.showLoading);
  else SB.showLoading();
  window.addEventListener('unhandledrejection', function () { SB.showLoadError(); });
})();
