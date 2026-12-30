/* Exam runner: one question per screen, timed per module, retakes allowed,
   score + per-question explanations at the end. */
(function () {
  const SB = window.SB;
  const el = (id) => document.getElementById(id);
  /* Passage markup: [[underlined text]] renders as an underline. Everything else is escaped. */
  const esc = (t) => String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const highlight = (html, marker, cur) => {
    if (!marker) return html;
    /* A marker may arrive as "1", "[1]" or "[[1]]" depending on the file; the
       passage always carries it as [1], so the brackets are normalised away. */
    const m = String(marker).trim().replace(/^\[+|\]+$/g, '');
    return html.replace(new RegExp('\\[' + m.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\]', 'g'),
      '<span class="mk' + (cur ? ' cur' : '') + '">[' + m + ']</span>');
  };
  const rich = (t) => esc(t)
    /* Source emphasis: _word_ is the author's italics. It is rendered as italics,
       never as an underline, so it cannot be confused with the underlined part a
       question asks about. */
    .replace(/(^|[^A-Za-z0-9_])_([^_\n]{1,80})_(?![A-Za-z0-9_])/g, '$1<i>$2</i>')
    .replace(/\[\[([^\]]+?)\]\]/g, '<u>$1</u>')
    .replace(/&lt;(\/?)(u|i|b)(?:&gt;|>)/g, '<$1$2>')
    .replace(/&lt;img src="(data\/[^"<>]+)"(?:&gt;|>)/g, '<img src="$1" alt="Figure" style="max-width:100%;height:auto;margin:12px 0;border:1px solid #dbe2ec;border-radius:8px;background:#fff">');

  /* Figures: a question may carry figure:{key, svg} (and a png fallback).
     The SVG is untrusted content from an exam file, so it is stripped of
     scripts, event handlers and foreignObject before it goes into the page. */
  const SVG_UNSAFE = /<script[\s\S]*?<\/script>|<foreignObject[\s\S]*?<\/foreignObject>|\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)|javascript:/gi;
  const safeSvg = (raw) => {
    let s = String(raw || '').trim();
    if (!/^<svg[\s>]/i.test(s)) return '';
    s = s.replace(SVG_UNSAFE, '');
    if (!/viewBox=/i.test(s)) {
      const w = /\swidth=["']?([\d.]+)/i.exec(s), h = /\sheight=["']?([\d.]+)/i.exec(s);
      if (w && h) s = s.replace(/^<svg/i, `<svg viewBox="0 0 ${w[1]} ${h[1]}"`);
    }
    return s.replace(/^<svg([^>]*)>/i, (m, attrs) => {
      const a = attrs.replace(/\s(width|height)=("[^"]*"|'[^']*'|[\d.]+)/gi, '');
      return `<svg${a}${/preserveAspectRatio/i.test(a) ? '' : ' preserveAspectRatio="xMidYMid meet"'} role="img" style="max-width:100%;height:auto;display:block;margin:0 auto">`;
    });
  };
  /* A data figure must stay readable: on a phone it is drawn at a fixed legible
     width and scrolls inside its own box, so the page itself never scrolls sideways. */
  // 640 = the width the figures are drawn at, so their labels keep their designed
  // size (9-12px) on a phone instead of shrinking to ~6px; the box scrolls instead.
  // Default is fit: the whole figure is visible, nothing is cut off. "Full size"
  // draws it at the width it was made for (labels stay 9-12px) and the box scrolls.
  const FIG_CSS = '.figure>svg,.figure>img{width:100%!important;max-width:100%!important;height:auto!important}';
  function installFigureCss() {
    if (document.getElementById('figCss')) return;
    const st = document.createElement('style');
    st.id = 'figCss'; st.textContent = FIG_CSS;
    document.head.appendChild(st);
  }
  function updateFigureHints() {
    document.querySelectorAll('.figure').forEach(f => {
      const hint = f.previousElementSibling;
      if (!hint || !hint.classList.contains('fig-hint')) return;
      hint.style.display = 'flex';
    });
  }

  /* Small figures on a phone: tapping one opens it full width over the page. */
  function openFigure(fig) {
    if (!fig || document.getElementById('figZoom')) return;
    const box = document.createElement('div');
    box.id = 'figZoom';
    box.style.cssText = 'position:fixed;inset:0;z-index:9999;background:rgba(8,16,28,.92);display:flex;align-items:center;justify-content:center;padding:10px';
    // opens fitted (whole figure in the box); the button enlarges it and the box scrolls
    box.innerHTML = '<style>#figZoom svg,#figZoom img{width:100%!important;max-width:100%!important;height:auto!important}'
      + '#figZoom[data-full] svg,#figZoom[data-full] img{width:900px!important;max-width:none!important;height:auto!important}</style>'
      + '<div style="background:#fff;border-radius:12px;padding:8px;max-width:760px;width:100%;max-height:92vh;display:flex;flex-direction:column">'
      + '<div style="display:flex;align-items:center;gap:8px;font:12px Arial;color:#5b6675;padding:2px 2px 6px"><span id="figZoomHint">Whole figure</span>'
      + '<button type="button" id="figZoomSize" style="margin-inline-start:auto;border:1px solid #d7dee8;background:#fff;border-radius:8px;padding:3px 9px;font:inherit;cursor:pointer">Full size</button></div>'
      + '<div id="figZoomBox" style="overflow:auto;max-height:82vh">' + fig.innerHTML + '</div>'
      + '</div><button type="button" aria-label="Close" style="position:fixed;top:14px;inset-inline-end:14px;border:0;border-radius:50%;width:38px;height:38px;font-size:20px;line-height:1;background:#fff;color:#0f1d2e;cursor:pointer">&times;</button>';
    box.querySelector('#figZoomSize').addEventListener('click', (ev) => {
      ev.stopPropagation();
      const full = box.dataset.full ? false : true;
      if (full) { box.dataset.full = '1'; ev.target.textContent = 'Fit'; box.querySelector('#figZoomHint').textContent = 'Swipe / scroll to see the whole figure'; }
      else { delete box.dataset.full; ev.target.textContent = 'Full size'; box.querySelector('#figZoomHint').textContent = 'Whole figure'; }
    });
    box.querySelector('#figZoomBox').addEventListener('click', (ev) => ev.stopPropagation());
    box.addEventListener('click', () => box.remove());
    document.body.appendChild(box);
  }
  document.addEventListener('click', (ev) => {
    const f = ev.target.closest && ev.target.closest('.figure');
    if (f) openFigure(f);
  });
  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') { const z = document.getElementById('figZoom'); if (z) z.remove(); }
  });

  const figureBlock = (q) => {
    const f = q && q.figure;
    if (!f) return '';
    const svg = safeSvg(f.svg || f.markup || f.content);
    let png = f.png || f.path || f.src || f.image || '';
    if (!png && f.key) png = SB.site.root + 'data/figures/' + f.key + '.png';
    if (!svg && !png) return '';
    const inner = svg || `<img src="${esc(png)}" alt="Figure${f.key ? ' ' + esc(f.key) : ''}" style="max-width:100%;height:auto;display:block;margin:0 auto" onerror="this.closest('.figure').style.display='none'">`;
    return `<div class="fig-hint small muted" style="margin:0 0 4px;font-size:12px;display:none;align-items:center;gap:8px;flex-wrap:wrap">
        <span>Tap the figure to enlarge it</span>
      </div>
      <figure class="figure" title="Tap to enlarge" style="background:#fff;border:1px solid var(--line);border-radius:10px;padding:8px;margin:0 0 12px;cursor:zoom-in;overflow-x:auto;-webkit-overflow-scrolling:touch">${inner}</figure>`;
  };

  /* Sentence underline: a question may carry "underline" with the exact sentence
     to underline inside its passage. If the sentence is not in the passage we
     still render the passage and record the miss in window.__underlineMiss. */
  const normWithMap = (str) => {
    const out = [], map = [];
    let prevSpace = false;
    for (let k = 0; k < str.length; k++) {
      const mk = /^\[\d+\]/.exec(str.slice(k));
      if (mk) { k += mk[0].length - 1; continue; }
      const ch = str[k];
      if (/\s/.test(ch)) {
        if (prevSpace) continue;
        prevSpace = true; out.push(' '); map.push(k);
      } else {
        prevSpace = false; out.push(ch); map.push(k);
      }
    }
    return { s: out.join(''), map };
  };
  const findSentence = (text, sentence) => {
    if (!sentence) return null;
    const s = String(sentence).trim();
    if (!s) return null;
    let i = text.indexOf(s);
    if (i >= 0) return [i, i + s.length];
    const rx = s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
    const m = new RegExp(rx).exec(text);
    if (m) return [m.index, m.index + m[0].length];
    // same sentence with different capitalisation: a sentence taken from the
    // middle of a passage often loses its capital letter in the data
    const lowerText = text.toLowerCase();
    if (lowerText.length === text.length) {
      const low = s.toLowerCase();
      const pos2 = lowerText.indexOf(low);
      if (pos2 >= 0) return [pos2, pos2 + s.length];
      const rx2 = new RegExp(low.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+'));
      const m2 = rx2.exec(lowerText);
      if (m2) return [m2.index, m2.index + m2[0].length];
    }
    const a = normWithMap(text), b = normWithMap(s).s;
    if (!b) return null;
    const pos = a.s.indexOf(b);
    if (pos < 0) return null;
    const start = a.map[pos];
    const end = a.map[Math.min(pos + b.length, a.map.length) - 1];
    if (start == null || end == null) return null;
    return [start, end + 1];
  };
  /* A passage can serve several questions. The paper underlines only the part the
     question on screen asks about: drawing the other questions' sentences too
     leaves the student reading an underline that belongs to a different question,
     which is worse than no mark at all. So only the current question's span (and
     its [n] badge) is drawn; every other question's mark is hidden until its own
     question comes up. */
  /* Older papers carry no "underline" field: the only mark on the text is the
     question's own [n] number. The words being tested are the ones the choices
     rewrite, so the span is derived by matching the choices against the passage
     just before that number. When the match is not confident the item gets no
     underline at all: a wrong line is worse than none. */
  const wordList = (str) => (String(str).match(/[A-Za-z0-9'\u2019-]+/g) || []);
  const lcsLen = (a, b) => {
    const m = a.length, n = b.length;
    let prev = new Array(n + 1).fill(0), cur = new Array(n + 1).fill(0);
    for (let i = 1; i <= m; i++) {
      for (let j = 1; j <= n; j++) {
        cur[j] = a[i - 1] === b[j - 1] ? prev[j - 1] + 1 : Math.max(prev[j], cur[j - 1]);
      }
      const t = prev; prev = cur; cur = t; cur.fill(0);
    }
    return prev[n];
  };
  const lcsRatio = (a, b) => (2 * lcsLen(a, b)) / (a.length + b.length || 1);
  const phraseFromChoices = (text, n, choices) => {
    const tok = '[' + n + ']';
    const at = text.indexOf(tok);
    if (at < 0) return null;
    const base = Math.max(0, at - 500);
    const before = text.slice(base, at).replace(/\[\d+\]/g, (m) => ' '.repeat(m.length));
    const toks = [...before.matchAll(/[A-Za-z0-9'\u2019-]+/g)];
    if (!toks.length) return null;
    const words = toks.map((t) => t[0].toLowerCase());
    let best = null;
    (choices || []).forEach((c) => {
      const cw = wordList(c).map((w) => w.toLowerCase());
      if (cw.length < 2 || cw.length > 18) return;
      const len = Math.min(cw.length, words.length);
      for (let s = 0; s + len <= words.length; s++) {
        const r = lcsRatio(words.slice(s, s + len), cw);
        const dist = words.length - (s + len);
        if (!best || r > best.r + 1e-9 || (Math.abs(r - best.r) < 1e-9 && dist < best.dist)) {
          best = { r, s, e: s + len, dist };
        }
      }
    });
    if (!best || best.r < 0.7) return null;
    let sIdx = base + toks[best.s].index;
    const eIdx = base + toks[best.e - 1].index + toks[best.e - 1][0].length;
    // a span must not swallow another question's number
    const inner = text.slice(sIdx, eIdx);
    const marks = [...inner.matchAll(/\[\d+\]/g)];
    if (marks.length) {
      const last = marks[marks.length - 1];
      let cut = sIdx + last.index + last[0].length;
      while (cut < eIdx && /\s/.test(text[cut])) cut++;
      sIdx = cut;
    }
    return eIdx > sIdx ? [sIdx, eIdx] : null;
  };
  const passageHtml = (text, questions, current, examId) => {
    const ranges = [];
    const drawn = new Set();
    (questions || []).forEach((x) => {
      if (!x || x !== current) return;
      if (!x.underline) {
        const at = phraseFromChoices(text, x.n, x.choices);
        if (!at) return;
        ranges.push({ s: at[0], e: at[1], cur: true });
        drawn.add(x.n);
        return;
      }
      const hit = findSentence(text, x.underline);
      drawn.add(x.n);
      if (!hit) {
        (window.__underlineMiss = window.__underlineMiss || []).push({ exam: examId, q: x.n, sentence: String(x.underline).slice(0, 160) });
        return;
      }
      ranges.push({ s: hit[0], e: hit[1], cur: true });
    });
    ranges.sort((a, b) => a.s - b.s);
    const kept = [];
    ranges.forEach((r) => {
      const last = kept[kept.length - 1];
      if (last && r.s < last.e) { last.e = Math.max(last.e, r.e); last.cur = last.cur || r.cur; return; }
      kept.push(r);
    });
    let html = '', pos = 0;
    kept.forEach((r) => {
      html += rich(text.slice(pos, r.s)) + '<span class="ul' + (r.cur ? ' cur' : '') + '">' + rich(text.slice(r.s, r.e)) + '</span>';
      pos = r.e;
    });
    html += rich(text.slice(pos));
    (questions || []).forEach((x) => {
      if (!x) return;
      // the number is drawn as a badge only where something is underlined under
      // it, so a number never points at plain text
      if (!drawn.has(x.n)) return;
      const mk = x.marker || (text.indexOf('[' + x.n + ']') >= 0 ? '[' + x.n + ']' : '');
      if (mk) html = highlight(html, mk, x === current);
    });
    return html;
  };
  const underline = (text, sentence, examId, qn) => {
    if (!sentence) return rich(text);
    const hit = findSentence(text, sentence);
    if (!hit) {
      (window.__underlineMiss = window.__underlineMiss || []).push({ exam: examId, q: qn, sentence: String(sentence).slice(0, 160) });
      if (window.console) console.warn('underline not found in passage', examId, qn);
      return rich(text);
    }
    return rich(text.slice(0, hit[0])) + '<span class="ul">' + rich(text.slice(hit[0], hit[1])) + '</span>' + rich(text.slice(hit[1]));
  };
  const moduleTitle = (m, i) => (m && m.title) ? m.title : 'Module ' + ((m && m.number) || (i + 1));
  /* ---------- adaptive modules (like the real digital SAT) ----------
     An exam is adaptive when it says which Module 2 the student gets:

       "adaptive": { "threshold": 18, "high": "m2-advanced", "low": "m2-standard" }

     The student plays the first module; the number of correct answers in it
     picks the "high" or the "low" module by its id. The threshold lives in one
     place (ADAPTIVE.threshold) and an exam may override it with its own
     "adaptive".threshold. An exam with no "adaptive" block behaves exactly as
     before: module 1, then module 2, then the result. */
  const ADAPTIVE = { threshold: 18 };

  const state = {
    exam: null, mi: 0, qi: 0, answers: {}, flags: {}, startedAt: null,
    moduleEndsAt: null, timer: null, finished: false, played: [0], cover: null,
    mode: 'exam', fullModules: null
  };

  /* A student may retake an exam: this clears the run so the same exam can be
     played again from the start. Earlier results stay in My results. */
  function resetRun() {
    if (state.timer) clearInterval(state.timer);
    state.timer = null; state.mi = 0; state.qi = 0;
    state.answers = {}; state.flags = {}; state.played = [0];
    state.startedAt = null; state.moduleEndsAt = null; state.finished = false; state.cover = null;
    if (state.fullModules && state.exam) state.exam.modules = state.fullModules;
    state.mode = 'exam';
    document.body.classList.remove('near-exam');
  }

  const attemptNo = (examId) => SB.results().filter(r => r.examId === examId).length;

  const adaptiveConfig = (exam) => {
    const a = exam && exam.adaptive;
    if (!a || (!a.high && !a.low)) return null;
    const t = Number(a.threshold);
    return { threshold: Number.isFinite(t) ? t : ADAPTIVE.threshold, high: a.high || null, low: a.low || null };
  };
  const isAdaptive = (exam) => !!adaptiveConfig(exam);
  const moduleIndexByKey = (key) => (state.exam.modules || []).findIndex(m => m && (m.id === key || m.key === key || m.name === key));
  const correctIn = (mi) => {
    const m = state.exam.modules[mi];
    if (!m) return 0;
    let c = 0;
    m.questions.forEach((q, qi) => { if (state.answers[flatIndex(mi, qi)] === q.answer) c++; });
    return c;
  };
  const nextModuleIndex = () => {
    const cfg = adaptiveConfig(state.exam);
    if (!cfg) return state.mi < state.exam.modules.length - 1 ? state.mi + 1 : null;
    if (state.mi !== 0) return null;
    const key = correctIn(0) >= cfg.threshold ? cfg.high : cfg.low;
    const idx = moduleIndexByKey(key);
    return idx >= 0 ? idx : null;
  };

  function allQuestions(mi) { return state.exam.modules[mi].questions; }
  function flatIndex(mi, qi) { return mi + ':' + qi; }

  /* ---------- boot ---------- */
  async function boot() {
    const id = SB.qs('id');
    if (!id) { location.replace('index.html'); return; }
    let catalog, exam, entry;
    try {
      if (/^official-/.test(id)) {
        const cres = await fetch(SB.site.root + 'data/official-' + SB.site.key + '.json', { cache: 'no-store' });
        const ocat = await cres.json();
        entry = (ocat.tests || []).find(t => t.id === id);
        if (!entry) throw new Error('not found');
        const res = await fetch(SB.site.root + entry.file, { cache: 'no-store' });
        exam = await res.json();
        exam.entry = entry;
        exam.isOfficial = true;
        document.body.classList.add('official');
      } else {
        catalog = await SB.loadCatalog();
        entry = (catalog.exams || []).find(e => e.id === id);
        if (!entry) throw new Error('not found');
        if (entry.status !== 'live') { showMessage('This exam is not available yet.', 'It is being prepared. You will find it on the home page as soon as it is live.'); return; }
        if (!SB.isOpen(entry)) { location.replace('subscribe.html?from=' + encodeURIComponent(id)); return; }
        const res = await fetch(SB.site.root + 'data/' + id + '.json', { cache: 'no-store' });
        exam = await res.json();
        exam.entry = entry;
        // students see continuous numbering (1..N); the real title still goes to Mr Salah
        const no = SB.liveNumbering(catalog.exams)[entry.id];
        if (no) { exam.fileTitle = exam.title; exam.displayNo = no; exam.title = SB.displayTitle(exam.title, no); }
      }
    } catch (e) {
      showMessage('Exam not found.', 'Go back to the home page and choose another exam.');
      return;
    }
    if (exam.modules && !Array.isArray(exam.modules)) {
      exam.modules = Object.keys(exam.modules).map(k => Object.assign({ id: k }, exam.modules[k]));
    }
    (exam.modules || []).forEach((m, i) => { if (!m.title) m.title = 'Module ' + (m.number || (i + 1)); });
    state.exam = exam;
    state.fullModules = exam.modules.slice();
    document.title = exam.title + ' — ' + SB.brand.name;
    const prev = SB.resultFor(exam.id);
    if (prev) { showResult(prev, true); return; }
    showIntro();
  }

  function showMessage(title, body) {
    el('stage').innerHTML = `<div class="wrap-narrow" style="padding:50px 0">
      <div class="card center"><h2 style="margin-top:0">${title}</h2><p class="muted">${body}</p>
      <a class="btn" href="index.html">Home</a></div></div>`;
  }

  /* ---------- intro ---------- */
  /* Every number the platform shows about an exam is worked out here from the
     exam file itself: how many modules it holds, how many questions, how long it
     runs. An adaptive paper holds a routing module plus two Module 2 branches, and
     a student sits the routing module and one branch, so both sets are returned. */
  function examNumbers(e) {
    const mods = e.modules || [];
    const fileModules = mods.length;
    const fileQuestions = mods.reduce((n, m) => n + (m.questions || []).length, 0);
    const fileMinutes = e.totalMinutes || mods.reduce((n, m) => n + (m.minutes || 0), 0);
    const cfg = adaptiveConfig(e) || {};
    const lowBranch = mods.find(m => m.id === cfg.low) || mods[1] || { questions: [], minutes: 0 };
    const adaptive = isAdaptive(e);
    return {
      adaptive,
      fileModules, fileQuestions, fileMinutes,
      sitModules: adaptive ? 2 : fileModules,
      sitQuestions: adaptive ? (mods[0] ? (mods[0].questions || []).length : 0) + (lowBranch.questions || []).length : fileQuestions,
      sitMinutes: adaptive ? (mods[0] ? (mods[0].minutes || 0) : 0) + (lowBranch.minutes || 0) : fileMinutes
    };
  }

  /* The line under the exam title is built the same way: the author's name from
     the file when it has one, then the numbers from the file. A hand-typed
     subtitle can drift away from the paper (and "Full-length" is not something
     this platform sells), so the numbers are never taken from it. */
  function subtitleFor(e) {
    const n = examNumbers(e);
    const raw = String(e.subtitle || '').trim();
    const first = raw.split(/\s*[·|—–]\s*|\s+-\s+/)[0] || '';
    const keep = first && first.length <= 60 && /(Mr|Mrs|Ms|Dr)\.?\s|Boraie|Academy|Prep|Center/i.test(first) ? first : '';
    const bits = [];
    if (keep) bits.push(keep);
    if (n.adaptive) bits.push('adaptive');
    bits.push(n.sitModules + ' module' + (n.sitModules === 1 ? '' : 's'));
    bits.push(n.sitQuestions + ' questions');
    bits.push(n.sitMinutes + ' minutes');
    return bits.join(' · ');
  }

  function showIntro() {
    document.body.classList.remove('runner-mode');
    const e = state.exam;
    const nums = examNumbers(e);
    const fileModules = nums.fileModules, fileQuestions = nums.fileQuestions, fileMinutes = nums.fileMinutes;
    const sitQuestions = nums.sitQuestions, sitMinutes = nums.sitMinutes;
    const totalQuestions = fileQuestions;
    const total = fileQuestions;
    el('stage').innerHTML = `
      <div class="wrap-narrow" style="padding:34px 0 60px">
        <div class="card">
          ${e.isOfficial ? '' : (e.entry && e.entry.free && !e.entry.paidOnly
            ? '<span class="pill free">Free</span>'
            : (SB.isOpen(e.entry) ? '<span class="pill live">Open with your subscription</span>' : '<span class="pill lock">Subscribers</span>'))}
          <h1 style="font-size:24px;margin:12px 0 6px">${e.title}</h1>
          <p class="muted" style="margin:0 0 18px">${subtitleFor(e)}</p>
          <div class="grid two" style="margin-bottom:${isAdaptive(e) ? '10px' : '18px'}">
            <div class="note"><b>Duration:</b> ${isAdaptive(e) ? sitMinutes : fileMinutes} minutes</div>
            <div class="note"><b>${isAdaptive(e) ? 2 : fileModules} Modules</b> · ${isAdaptive(e) ? sitQuestions : fileQuestions} Multiple Choice Questions</div>
          </div>
          ${isAdaptive(e) ? `<div class="note" style="margin-bottom:18px;direction:ltr;text-align:left">This exam file holds ${fileModules} modules (${fileQuestions} questions): Module 1 and two Module 2 tracks. You sit Module 1, then the one Module 2 your score picks &mdash; ${sitQuestions} questions in ${sitMinutes} minutes.</div>` : ''}
          <h3 style="margin:0 0 8px;font-size:15px">Instructions</h3>
          ${Array.isArray(e.instructions) && e.instructions.length
            ? `<ul class="steps" style="direction:ltr;text-align:left">${e.instructions.map(t => `<li>${rich(t)}</li>`).join('')}</ul>`
            : ''}
          ${e.directions ? `<h3 style="margin:14px 0 8px;font-size:15px">Directions</h3><p class="small" style="direction:ltr;text-align:left;white-space:pre-wrap">${rich(e.directions)}</p>` : ''}
          <ul class="steps" style="direction:ltr;text-align:left">
            <li>Each module has its own timer. Between modules you confirm that you have finished it.</li>
            <li>Use the bookmark button to mark a question for review and come back to it before you submit.</li>
            <li>You can retake the exam as many times as you like. Your score and an explanation for every question appear at the end.</li>
            <li>There is no going back after you submit. Check your answers from the question list (the grid button at the top) first.</li>
          </ul>
          <div class="card" style="margin-top:18px;box-shadow:none;background:#f7f9fc">
            <h3 style="margin:0 0 10px;font-size:15px;direction:ltr;text-align:left">How do you want to practise?</h3>
            <div class="grid three" id="modes" style="direction:ltr;text-align:left">
              <label class="note mode-card"><input type="radio" name="mode" value="exam" checked> <b>Full exam</b><br><span class="small muted">Every module, one after another</span></label>
              <label class="note mode-card"><input type="radio" name="mode" value="module"> <b>One module</b><br><span class="small muted">One module on its own, with its timer</span></label>
              <label class="note mode-card"><input type="radio" name="mode" value="practice"> <b>Free practice</b><br><span class="small muted">Pick how many questions, no timer</span></label>
              <label class="note mode-card"><input type="radio" name="mode" value="near"> <b>Near-exam mode</b><br><span class="small muted">The last two weeks: easier, clearer questions, hardest ones left out</span></label>
            </div>
            <div class="note" id="nearNote" style="display:none;margin-top:12px;direction:ltr;text-align:left"></div>
            <div id="modulePick" style="margin-top:12px;display:none">
              <label for="pickModule">Which module?</label>
              <select id="pickModule" style="width:100%">${e.modules.map((m, i) => `<option value="${i}">${moduleTitle(m, i)} — ${m.questions.length} questions${m.minutes ? ' · ' + m.minutes + ' minutes' : ''}</option>`).join('')}</select>
            </div>
            <div id="practicePick" style="margin-top:12px;display:none">
              <label for="pickCount">How many questions?</label>
              <select id="pickCount" style="width:100%">
                ${[5, 10, 15, 20].filter(n => n <= totalQuestions).map(n => `<option value="${n}">${n} questions</option>`).join('')}
                <option value="all">All ${totalQuestions} questions</option>
              </select>
            </div>
          </div>
          <div class="card" style="margin-top:14px;box-shadow:none;background:#f7f9fc">
            <h3 style="margin:0 0 10px;font-size:15px;direction:ltr;text-align:left">Your name</h3>
            <div class="grid two" style="direction:ltr;text-align:left">
              <div><label for="cvName">Student's name</label><input id="cvName" type="text" value="${(SB.profile().name || '')}"></div>
              <div><label for="cvDate">Date</label><input id="cvDate" type="date"></div>
              <div><label for="cvExamDate">Exam date (optional)</label><input id="cvExamDate" type="date"></div>
            </div>
            <div class="note" id="cvMsg" style="margin-top:10px;display:none"></div>
            <p class="small muted" style="margin:10px 0 0;direction:ltr;text-align:left">Your name appears on your result. The date is optional. If you enter your exam date, the platform turns on near-exam mode in the last two weeks.</p>
          </div>
          <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:18px">
            <button class="btn" id="startBtn">Start the exam</button>
            <a class="btn ghost" href="index.html">Back</a>
          </div>
        </div>
      </div>`;
    const dEl = el('cvDate'); if (dEl) dEl.value = new Date().toISOString().slice(0, 10);
    const modeInputs = [...document.querySelectorAll('input[name=mode]')];
    const syncMode = () => {
      const mode = (modeInputs.find(r => r.checked) || {}).value || 'exam';
      el('modulePick').style.display = mode === 'module' ? 'block' : 'none';
      el('practicePick').style.display = mode === 'practice' ? 'block' : 'none';
      el('startBtn').textContent = mode === 'exam' ? 'Start the exam'
        : mode === 'module' ? 'Start this module'
        : mode === 'near' ? 'Start the near-exam run' : 'Start practice';
      const nn = el('nearNote');
      if (nn) {
        if (mode === 'near') {
          const nm = nearExamModules();
          const played = isAdaptive(e) ? [nm[0], nm.find(m => m.id === (adaptiveConfig(e) || {}).low) || nm[1]] : nm;
          nn.style.display = 'block';
          nn.innerHTML = '<b>Near-exam run</b> · ' + played.filter(Boolean).map((m, i) =>
            `${moduleTitle(m, i)}: ${m.questions.length} questions${m.minutes ? ' · ' + m.minutes + ' min' : ''}`).join(' · ') +
            '<br><span class="small muted">Easiest questions first, the hardest left out. This is not a scaled score.</span>';
        } else nn.style.display = 'none';
      }
    };
    modeInputs.forEach(r => r.onchange = syncMode);
    /* Registered exam date: inside the last two weeks near-exam mode turns on by itself. */
    const examDateEl = el('cvExamDate');
    if (examDateEl) examDateEl.onchange = () => {
      if (!examDateEl.value) return;
      const today = new Date(new Date().toISOString().slice(0, 10) + 'T00:00:00');
      const days = Math.round((new Date(examDateEl.value + 'T00:00:00') - today) / 86400000);
      const nearInput = modeInputs.find(r => r.value === 'near');
      if (nearInput && days >= 0 && days <= 14) {
        nearInput.checked = true; syncMode();
        const nn = el('nearNote');
        if (nn) nn.innerHTML = '<b>Your exam is in ' + days + ' day' + (days === 1 ? '' : 's') + '</b> — near-exam mode is on.<br>' + nn.innerHTML;
      }
    };
    syncMode();
    el('startBtn').onclick = () => {
      const name = el('cvName').value.trim();
      if (!name) {
        const m = el('cvMsg'); m.style.display = 'block'; m.className = 'note warn';
        m.textContent = "Enter the student's name first.";
        return;
      }
      state.cover = {
        name,
        date: el('cvDate').value || new Date().toISOString().slice(0, 10)
      };
      SB.saveProfile({ name, email: SB.profile().email });
      const mode = (modeInputs.find(r => r.checked) || {}).value || 'exam';
      start(mode, mode === 'module' ? Number(el('pickModule').value) : 0,
        mode === 'practice' ? el('pickCount').value : null);
    };
  }

  /* ---------- run ---------- */
  /* Free practice: take N questions from anywhere in the exam, keeping each
     question's own passage (ids are remapped so modules cannot collide). */
  function practiceModule(count) {
    const all = [];
    state.fullModules.forEach((m, mi) => {
      const byId = {};
      (m.passages || []).forEach(pp => { byId[pp.id] = pp; });
      (m.questions || []).forEach(q => {
        const pid = 'px' + mi + '_' + (q.passage || '');
        const pass = q.passage && byId[q.passage] ? Object.assign({}, byId[q.passage], { id: pid }) : null;
        all.push({ q: Object.assign({}, q, q.passage ? { passage: pid } : {}), pass });
      });
    });
    for (let i = all.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [all[i], all[j]] = [all[j], all[i]]; }
    const n = count === 'all' ? all.length : Math.min(Number(count) || 10, all.length);
    const picked = all.slice(0, n);
    const passages = [], seen = {};
    picked.forEach(x => { if (x.pass) { const id = x.pass.id; if (!seen[id]) { seen[id] = 1; passages.push(x.pass); } } });
    const questions = picked.map((x, i) => Object.assign({}, x.q, { n: i + 1 }));
    return { id: 'practice', title: 'Practice', minutes: null, passages, questions };
  }

  /* ---------- near-exam mode ----------
     Salah's rule: as the exam gets close, the platform gets kinder. The same
     paper is served easiest-first and the hardest fifth is left out, so the run
     is shorter and its timer shrinks with it. Difficulty comes from the exam
     file when a question carries one, otherwise from the skill it tests plus
     how much reading and how many close choices it puts in front of the student. */
  const SKILL_WEIGHT = [
    [/cross-?text/i, 3], [/synthesis/i, 3], [/quantitative|table|graph|chart/i, 3],
    [/inference/i, 2.6], [/command of evidence/i, 2.4], [/text structure|purpose/i, 2.2],
    [/central ideas|details/i, 2], [/transition/i, 1.6], [/words in context/i, 1.5],
    [/boundaries/i, 1], [/form/i, 1]
  ];
  function difficulty(q, m) {
    if (typeof q.difficulty === 'number') return q.difficulty;
    const skill = String(q.skill || '');
    let d = 2;
    for (const pair of SKILL_WEIGHT) { if (pair[0].test(skill)) { d = pair[1]; break; } }
    const pass = q.text || ((m.passages || []).find(pp => pp.id === q.passage) || {}).text || '';
    d += Math.min(1.5, String(pass).length / 1400);
    d += Math.min(0.6, String(q.stem || '').length / 500);
    d += Math.min(0.6, (q.choices || []).reduce((n, c) => n + String(c).length, 0) / 900);
    if (q.figure) d += 0.7;
    return d;
  }
  const NEAR_KEEP = 0.8;   // the easiest 80% of each module
  function nearExamModules() {
    return state.fullModules.map(m => {
      const scored = (m.questions || []).map((q, i) => ({ q, i, d: difficulty(q, m) }));
      scored.sort((a, b) => (a.d - b.d) || (a.i - b.i));
      const keep = Math.max(5, Math.round(scored.length * NEAR_KEEP));
      const questions = scored.slice(0, keep).map((x, i) => Object.assign({}, x.q, { n: i + 1 }));
      const minutes = m.minutes ? Math.max(5, Math.round(m.minutes * keep / (m.questions.length || keep))) : null;
      return Object.assign({}, m, { questions, minutes, nearExam: true, leftOut: scored.length - keep });
    });
  }

  function start(mode, moduleIdx, count) {
    state.mode = mode || 'exam';
    if (state.mode === 'module') {
      state.exam.modules = [state.fullModules[moduleIdx] || state.fullModules[0]];
    } else if (state.mode === 'practice') {
      state.exam.modules = [practiceModule(count)];
    } else if (state.mode === 'near') {
      state.exam.modules = nearExamModules();
      document.body.classList.add('near-exam');
    } else {
      state.exam.modules = state.fullModules.slice();
    }
    state.startedAt = Date.now();
    state.mi = 0; state.qi = 0;
    state.answers = {}; state.flags = {}; state.played = [0]; state.finished = false;
    startModule(0);
    renderQuestion();
  }

  function startModule(mi) {
    const m = state.exam.modules[mi];
    if (!m.minutes) {  // free practice: no clock
      state.moduleEndsAt = null;
      if (state.timer) clearInterval(state.timer);
      state.timer = null;
      return;
    }
    state.moduleEndsAt = Date.now() + m.minutes * 60000;
    if (state.timer) clearInterval(state.timer);
    state.timer = setInterval(tick, 500);
    tick();
  }

  function tick() {
    if (!state.moduleEndsAt) return;
    const left = Math.max(0, (state.moduleEndsAt - Date.now()) / 1000);
    const t = el('timer');
    if (t) {
      const sec = Math.max(0, Math.round(left));
      t.textContent = String(Math.floor(sec / 3600)).padStart(2, '0') + ':' +
        String(Math.floor((sec % 3600) / 60)).padStart(2, '0') + ':' + String(sec % 60).padStart(2, '0');
      t.classList.toggle('low', left <= 300);
    }
    if (left <= 0) { clearInterval(state.timer); endModule(true); }
  }

  /* Pause: the clock stops and the question is covered until the student comes back. */
  function pauseRun() {
    if (!state.moduleEndsAt) return;
    state.pausedLeft = state.moduleEndsAt - Date.now();
    state.moduleEndsAt = null;
    if (state.timer) clearInterval(state.timer);
    state.timer = null;
    const ov = document.createElement('div');
    ov.className = 'bb-pause-ov';
    ov.id = 'pauseOverlay';
    ov.innerHTML = `<div class="card center" style="max-width:340px;margin:0 auto">
        <h2 style="margin:0 0 8px;font-size:20px">Paused</h2>
        <p class="muted small" style="margin:0 0 16px">The clock is stopped. Your answers are kept.</p>
        <button class="btn" id="resumeBtn" type="button">Resume</button>
      </div>`;
    document.body.appendChild(ov);
    el('resumeBtn').onclick = () => {
      ov.remove();
      if (state.pausedLeft) { state.moduleEndsAt = Date.now() + state.pausedLeft; state.pausedLeft = null; }
      if (state.timer) clearInterval(state.timer);
      state.timer = setInterval(tick, 500);
      tick();
    };
  }

  /* Keep the part of the passage the question is about in view: a blank in a
     words-in-context question, an underline, or a numbered marker. On phones the
     passage box scrolls inside itself, so the page must not need scrolling. */
  function showPassageAnchor() {
    const box = document.getElementById('paneP');
    const pas = document.getElementById('passage');
    if (!box || !pas) return;
    if (box.scrollHeight <= box.clientHeight + 2) return;
    const target = pas.querySelector('.blank, u, .mk');
    if (!target) return;
    requestAnimationFrame(() => {
      const b = box.getBoundingClientRect();
      const t = target.getBoundingClientRect();
      box.scrollTop += (t.top - b.top) - Math.max(0, (b.height - t.height) / 2);
    });
  }

  function renderQuestion() {
    document.body.classList.add('runner-mode');
    const m = state.exam.modules[state.mi];
    const q = m.questions[state.qi];
    const key = flatIndex(state.mi, state.qi);
    const chosen = state.answers[key];
    const flagged = !!state.flags[key];
    const passage = q.text || (m.passages || []).find(p => p.id === q.passage)?.text || '';
    const directions = q.directions || m.directions || '';
    const total = m.questions.length;
    const answeredCount = m.questions.filter((_, i) => state.answers[flatIndex(state.mi, i)] !== undefined).length;
    /* On a phone the passage and its question share one screen: the passage sits
       in a panel above the question, and the student can fold the panel away when
       they want the choices on the whole screen. On a laptop the two sit side by
       side exactly as before. */

    const productLabel = (state.exam && state.exam.productLabel) || SB.productName();
    el('stage').innerHTML = `
      <div class="runner">
        <div class="bb-head"><div class="wrap bb-head-in">
          <span class="bb-brand">${(() => {
            const lg = (SB.brand.logo || {});
            return lg.src
              ? `<img class="bb-logo" src="${SB.site.root}${lg.src}" alt="${lg.alt || SB.brand.name}">`
              : `<span class="bb-logo-mark">${SB.brand.mark || ''}</span>`;
          })()}${SB.brand.name}</span>
          <span class="bb-sep"></span>
          <span class="bb-title">${productLabel}</span>
          <span class="sp"></span>
          <span class="bb-sep bb-calcs"></span>
          <span class="bb-tool bb-calcs"><span class="bb-ico">&#9638;</span><span>Calculator<br>Permitted</span></span>
          <span class="bb-sep"></span>
          ${m.minutes
            ? `<span class="bb-tool"><span class="bb-ico">&#9719;</span><span><span class="bb-lbl">Time Remaining</span><br><b id="timer">--:--</b></span></span>`
            : `<span class="bb-tool"><span class="bb-ico">&#9719;</span><span><span class="bb-lbl">Practice</span><br><b>No timer</b></span></span>`}
          <button class="bb-pause" id="pauseBtn" type="button" title="Pause" aria-label="Pause">&#10073;&#10073;</button>
        </div></div>
        <div class="bb-sub"><div class="wrap bb-sub-in">
          <b>${SB.sectionName()}</b>
          <span class="sp"></span>
          <span class="bb-mod">${moduleTitle(m, state.mi)}</span>
          <button class="bb-mapbtn" id="qmapBtn" type="button" title="All questions">&#9638; ${state.qi + 1}/${total}</button>
        </div></div>
        <div class="bb-prodmini">${productLabel}</div>
        <div class="wrap bb-body">
          <div class="qwrap${passage ? '' : ' nopass'}" id="qwrap" data-popen="1">
            ${passage ? `<button class="phead" id="phead" type="button" aria-expanded="true" aria-controls="paneP">
              <span class="phead-t">Passage</span>
              <span class="phead-h" id="pheadHint">tap to hide</span>
              <span class="pchev" aria-hidden="true">&#9662;</span>
            </button>` : ''}
            ${passage ? `<div class="pane pane-p" id="paneP">
              <div class="passage" id="passage">${(() => {
                const siblings = (m.questions || []).filter(x => x && x.passage && x.passage === q.passage);
                const set = siblings.length ? siblings : [q];
                const html = q.passage ? passageHtml(passage, set, q, state.exam && state.exam.id)
                  : highlight(underline(passage, q.underline, state.exam && state.exam.id, q.n), q.marker || q.n, true);
                return html.replace(/_{3,}/g, '<span class="blank">$&</span>').replace(/src="data\//g, 'src="' + SB.site.root + 'data/');
              })()}</div>
            </div>` : ''}
            <div class="pane pane-q" id="paneQ">
              <div class="qbox">
                ${figureBlock(q)}
                <div class="qnum">${q.n || state.qi + 1}</div>
                ${directions ? `<div class="directions">${rich(directions)}</div>` : ''}
                <p class="stem">${rich(q.stem)}</p>
                <div class="choices" id="choices">
                  ${(q.choices || []).map((c, i) => `
                    <button class="choice${chosen === i ? ' sel' : ''}" data-i="${i}" type="button">
                      <span class="ltr">${'ABCD'[i]}</span><span>${rich(c)}</span>
                    </button>`).join('')}
                </div>
              </div>
            </div>
          </div>
        </div>
        <div class="bb-foot"><div class="wrap bb-foot-in">
          <button class="bb-prev" id="prevBtn" type="button" ${state.qi === 0 ? 'disabled' : ''}>&larr; Previous</button>
          <button class="bb-mark${flagged ? ' on' : ''}" id="flagBtn" type="button" title="Mark for review" aria-label="Mark for review"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M6 3h12v18l-6-4.6L6 21z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg></button>
          ${state.qi === total - 1
            ? `<button class="bb-next" id="endBtn" type="button">Finish &rarr;</button>`
            : `<button class="bb-next" id="nextBtn" type="button">Next &rarr;</button>`}
        </div></div>
      </div>
      <div class="bb-map" id="qmap" hidden>
        <div class="bb-map-in">
          <div class="bb-map-head"><b>All questions</b><span class="sp"></span><button class="bb-mapclose" id="qmapClose" type="button">&times;</button></div>
          <div class="qgrid" id="qgrid">
            ${m.questions.map((_, i) => {
              const k = flatIndex(state.mi, i);
              const cls = 'qdot' + (state.answers[k] !== undefined ? ' done' : '') + (state.flags[k] ? ' flag' : '') + (i === state.qi ? ' cur' : '');
              return `<button class="${cls}" data-q="${i}" type="button">${i + 1}</button>`;
            }).join('')}
          </div>
          <div class="small muted" style="margin-top:10px">${answeredCount} of ${total} answered in this module.</div>
        </div>
      </div>`;

    const phead = el('phead');
    if (phead) {
      phead.onclick = () => {
        const open = el('qwrap').dataset.popen !== '0';
        el('qwrap').dataset.popen = open ? '0' : '1';
        phead.setAttribute('aria-expanded', String(!open));
        el('pheadHint').textContent = open ? 'tap to show' : 'tap to hide';
        if (!open) showPassageAnchor();
      };
    }
    showPassageAnchor();

    el('choices').querySelectorAll('.choice').forEach(b => {
      b.onclick = () => { state.answers[key] = Number(b.dataset.i); renderQuestion(); };
    });
    installFigureCss(); updateFigureHints();
    const prev = el('prevBtn'); if (prev) prev.onclick = () => { if (state.qi > 0) { state.qi--; renderQuestion(); } };
    const next = el('nextBtn'); if (next) next.onclick = () => { if (state.qi < total - 1) { state.qi++; renderQuestion(); } };
    el('flagBtn').onclick = () => { state.flags[key] = !state.flags[key]; renderQuestion(); };
    el('qgrid').querySelectorAll('.qdot').forEach(b => {
      b.onclick = () => { state.qi = Number(b.dataset.q); renderQuestion(); };
    });
    const mapBtn = el('qmapBtn'), map = el('qmap');
    if (mapBtn && map) {
      mapBtn.onclick = () => { map.hidden = false; };
      el('qmapClose').onclick = () => { map.hidden = true; };
      map.onclick = (ev) => { if (ev.target === map) map.hidden = true; };
    }
    const end = el('endBtn'); if (end) end.onclick = () => endModule(false);
    const pause = el('pauseBtn'); if (pause) pause.onclick = pauseRun;
    tick();
  }

  function endModule(auto) {
    const m = state.exam.modules[state.mi];
    const unanswered = m.questions.filter((_, i) => state.answers[flatIndex(state.mi, i)] === undefined).length;
    const nextIdx = nextModuleIndex();
    const last = nextIdx === null;
    if (auto) { next(); return; }
    const msg = unanswered
      ? `${unanswered} question(s) in ${moduleTitle(m, state.mi)} are unanswered. ${last ? 'Submit anyway?' : 'Continue to the next module?'}`
      : (last ? 'Submit the exam?' : `Continue to ${moduleTitle(state.exam.modules[nextIdx], nextIdx)}?`);
    if (!window.confirm(msg)) return;
    next();
  }

  function next() {
    if (state.timer) clearInterval(state.timer);
    const nextIdx = nextModuleIndex();
    if (nextIdx === null) { submit(); return; }
    if (isAdaptive(state.exam) && state.mi === 0) { showModuleBreak(nextIdx); return; }
    state.mi = nextIdx; state.qi = 0;
    if (state.played.indexOf(nextIdx) < 0) state.played.push(nextIdx);
    startModule(state.mi);
    renderQuestion();
  }

  /* Between Module 1 and Module 2: the student sees their Module 1 score and
     which Module 2 they are getting, the way the digital SAT does. */
  function showModuleBreak(nextIdx) {
    document.body.classList.remove('runner-mode');
    const m0 = state.exam.modules[0];
    const got = correctIn(0);
    const of = m0.questions.length;
    const nextMod = state.exam.modules[nextIdx];
    const cfg = adaptiveConfig(state.exam) || {};
    const harder = nextIdx === moduleIndexByKey(cfg.high);
    el('stage').innerHTML = `
      <div class="wrap-narrow" style="padding:34px 0 60px">
        <div class="card center">
          <div class="muted small">${moduleTitle(m0, 0)} finished</div>
          <h1 style="font-size:22px;margin:10px 0 6px">You answered ${got} of ${of} correctly</h1>
          <p class="muted" style="margin:0 0 16px">Next you get <b>${moduleTitle(nextMod, nextIdx)}</b>${harder ? ' — the harder set.' : ' — the easier set.'}</p>
          <div class="note" style="text-align:left;direction:ltr">
            Module 2 is chosen by your Module 1 result: ${adaptiveConfig(state.exam).threshold} or more correct gives the harder Module 2, fewer gives the easier one.
          </div>
          <button class="btn" id="goModule" style="margin-top:18px">Start ${moduleTitle(nextMod, nextIdx)}</button>
        </div>
      </div>`;
    el('goModule').onclick = () => {
      state.mi = nextIdx; state.qi = 0;
      if (state.played.indexOf(nextIdx) < 0) state.played.push(nextIdx);
      startModule(state.mi);
      renderQuestion();
    };
  }

  /* ---------- submit ---------- */
  function submit() {
    const started = state.startedAt || Date.now();
    const playedIdx = (state.played && state.played.length) ? state.played.slice() : state.exam.modules.map((_, i) => i);
    const modules = playedIdx.map(mi => {
      const m = state.exam.modules[mi];
      let correct = 0;
      m.questions.forEach((q, qi) => { if (state.answers[flatIndex(mi, qi)] === q.answer) correct++; });
      return { title: moduleTitle(m, mi), correct, total: m.questions.length };
    });
    const correct = modules.reduce((n, m) => n + m.correct, 0);
    const total = modules.reduce((n, m) => n + m.total, 0);
    const sc = state.exam.scoring;
    let scaled = null;
    if (sc && typeof sc.max === 'number') {
      // A real SAT score never starts below 200; honour the file's floor, and
      // default to 200 for any 800-scale exam that forgot to state one.
      const min = typeof sc.min === 'number' ? sc.min : (sc.max >= 800 ? 200 : 0);
      const pct = total ? correct / total : 0;
      const raw = min + pct * ((sc.max || 100) - min);
      scaled = Math.min(sc.max, Math.max(min, Math.round(raw / 10) * 10));
    }
    const result = {
      examId: state.exam.id, examTitle: state.exam.title,
      correct, total, percent: Math.round(correct / total * 100), scaled,
      modules, ts: new Date().toISOString(),
      durationSec: Math.round((Date.now() - started) / 1000),
      answers: state.answers, site: SB.site.key, cover: state.cover || null, mode: state.mode || 'exam'
    };
    SB.markAttempt(state.exam.id);
    SB.saveResult(result);
    state.finished = true;
    showResult(result, false);
  }

  /* ---------- result ---------- */
  function showResult(r, replay) {
    document.body.classList.remove('runner-mode');
    const exam = state.exam;
    const p = SB.profile();
    const mode = r.mode || 'exam';
    const modeLabel = mode === 'module'
      ? ((r.modules && r.modules[0] ? r.modules[0].title : 'Module') + ' result')
      : mode === 'practice' ? 'Practice result'
      : mode === 'near' ? 'Near-exam result' : '';
    const showScaled = mode === 'exam' && r.scaled != null;
    const waText = `${exam.fileTitle || exam.title}${mode !== 'exam' ? ' (' + modeLabel + ')' : ''}\n${p.name ? p.name + ' — ' : ''}Score: ${r.correct}/${r.total} (${r.percent}%)\n` +
      r.modules.map(m => `${m.title}: ${m.correct}/${m.total}`).join('\n') +
      `\nDate: ${new Date(r.ts).toLocaleString("en-GB")}`;
    el('stage').innerHTML = `
      <div class="wrap-narrow" style="padding:30px 0 60px">
        <div class="card center">
          <div class="muted small">${exam.title} — ${SB.fmtDate(r.ts)}${attemptNo(exam.id) > 1 ? ' · Attempt ' + attemptNo(exam.id) : ''}</div>
          ${r.cover && r.cover.name ? `<div class="small" style="margin-top:4px">${r.cover.name}</div>` : ''}
          ${modeLabel ? `<h1 style="font-size:20px;margin:12px 0 2px">${modeLabel}</h1>
          <div class="muted small" style="margin-bottom:6px">${mode === 'module' ? 'This is one module, not a full exam — no scaled score.'
            : mode === 'near' ? 'Easier run: the hardest questions were left out, so this is not a scaled score.'
            : 'Practice questions, not a full exam — no scaled score.'}</div>` : ''}
          <div class="score">${showScaled ? r.scaled : r.correct}<span style="font-size:20px;color:#8a97a8"> / ${showScaled ? (state.exam.scoring.max) : r.total}</span></div>
          <div class="muted" style="margin-top:6px">${showScaled ? 'Estimated score · ' : ''}${r.correct} correct out of ${r.total} (${r.percent}%)<br>${r.mode === 'practice' ? 'No timer' : 'Time taken ' + SB.fmtTime(r.durationSec)}</div>
          <div class="grid three" style="margin-top:20px;text-align:start">
            ${r.modules.map(m => `<div class="note"><b>${m.title}</b><br>${m.correct} of ${m.total}</div>`).join('')}
          </div>
          <div style="display:flex;gap:10px;flex-wrap:wrap;justify-content:center;margin-top:22px">
            ${exam.isOfficial ? '' : `<a class="btn gold" target="_blank" rel="noopener" href="${SB.whatsapp(waText)}">Send the result to Mr Salah on WhatsApp</a>
            <a class="btn ghost" href="account.html">My results</a>`}
            ${exam.isOfficial ? '' : '<button class="btn ghost" id="retakeBtn">Retake this exam</button>'}
            <a class="btn ghost" href="${exam.isOfficial ? 'official.html' : 'index.html'}">${exam.isOfficial ? 'All official tests' : 'Other exams'}</a>
          </div>
          <p class="muted small" style="margin-top:14px">${exam.isOfficial ? (exam.entry && exam.entry.answers === 'official' ? 'Practice score only. The official scoring of this test is the one issued with it.' : 'Practice score only. The answers for this test were worked out by us, not issued by the ministry.') : 'The result is saved on this device. Clearing your browser data removes it.'}</p>
        </div>
        ${skillsTable()}
        <h2 style="font-size:18px;margin:28px 0 6px">Review</h2>
        <p class="sub">Every question with your answer, the correct answer and the explanation.</p>
        <div id="review"></div>
      </div>`;
    installFigureCss(); updateFigureHints();
    const rt = el('retakeBtn');
    if (rt) rt.onclick = () => { resetRun(); showIntro(); };
    const rev = el('review');
    const playedIdx = (state.played && state.played.length) ? state.played.slice() : exam.modules.map((_, i) => i);
    playedIdx.forEach(mi => {
      const m = exam.modules[mi];
      const head = document.createElement('h3');
      head.style.cssText = 'font-size:15px;margin:20px 0 8px';
      head.textContent = moduleTitle(m, mi);
      rev.appendChild(head);
      m.questions.forEach((q, qi) => {
        const key = flatIndex(mi, qi);
        const chosen = r.answers ? r.answers[key] : undefined;
        const ok = chosen === q.answer;
        const d = document.createElement('div');
        d.className = 'review';
        d.innerHTML = `
          <div class="rq">${q.n || qi + 1}. ${rich(q.stem)}</div>
          ${figureBlock(q)}
          <div class="small" style="margin-top:4px">
            <span class="${ok ? 'tag-ok' : 'tag-no'}">${ok ? '✓ Correct' : '✗ Wrong'}</span>
            <span class="muted"> — Your answer: ${chosen !== undefined ? 'ABCD'[chosen] + ') ' + q.choices[chosen] : 'No answer'}</span>
            ${ok ? '' : `<br><span style="color:#166534">Correct answer: ${'ABCD'[q.answer]}) ${q.choices[q.answer]}</span>`}
          </div>
          ${q.explain ? `<div class="exp">${rich(q.explain)}</div>` : ''}
          ${q.explainAr ? `<div class="exp" dir="rtl" style="background:#f4f7ff;border-color:#dbe4f6">${rich(q.explainAr)}</div>` : ''}`;
        rev.appendChild(d);
      });
    });
  }

  /* Skills distribution, like the paper's table: how many questions per skill and how many right. */
  function skillsTable() {
    if (!state.exam) return '';
    const rows = {};
    const playedIdx = (state.played && state.played.length) ? state.played : state.exam.modules.map((_, i) => i);
    playedIdx.forEach(mi => state.exam.modules[mi].questions.forEach((q, qi) => {
      if (!q.skill) return;
      const k = q.skill;
      rows[k] = rows[k] || { total: 0, correct: 0 };
      rows[k].total++;
      if (state.answers[flatIndex(mi, qi)] === q.answer) rows[k].correct++;
    }));
    const keys = Object.keys(rows);
    if (!keys.length) return '';
    const body = keys.map(k => `<tr><td style="text-align:left;direction:ltr">${k}</td><td>${rows[k].total}</td><td>${rows[k].correct}</td><td>${Math.round(rows[k].correct / rows[k].total * 100)}%</td></tr>`).join('');
    return `<div class="card" style="margin-top:22px">
      <h2 style="margin:0 0 10px;font-size:17px">Skills breakdown</h2>
      <table style="width:100%;border-collapse:collapse;font-size:13.5px">
        <thead><tr><th style="text-align:left">Skill</th><th>Questions</th><th>Correct</th><th>Score</th></tr></thead>
        <tbody>${body}</tbody>
      </table></div>`;
  }

  document.addEventListener('DOMContentLoaded', boot);
  window.__runner = state; /* test hook */
})();
