(() => {
  const main = document.getElementById("main");
  const toast = document.getElementById("toast");
  const letters = ["A", "B", "C", "D"];
  const data = window.STUDY_DATA;
  let toastTimer;
  let storageWarning = "";

  const state = {
    grade: 7,
    screen: "home",
    subjectId: null,
    unitIndex: null,
    search: "",
    quiz: null,
    returnScreen: "subject",
    unitQuestionLimit: null,
    subjectQuestionLimit: null
  };
  let deferredInstallPrompt = null;

  function readProgress() {
    try {
      const saved = localStorage.getItem("learn-play-grade-progress");
      if (!saved) return { units: {}, sessions: [] };
      const parsed = JSON.parse(saved);
      if (!parsed || typeof parsed !== "object" || !parsed.units || !Array.isArray(parsed.sessions)) {
        throw new Error("Saved progress has an unexpected format.");
      }
      return parsed;
    } catch (error) {
      storageWarning = "storage.readFailed";
      console.warn("Progress storage read failed:", error);
      return { units: {}, sessions: [] };
    }
  }

  let progress = readProgress();

  function saveProgress() {
    try {
      localStorage.setItem("learn-play-grade-progress", JSON.stringify(progress));
    } catch (error) {
      storageWarning = "storage.writeFailed";
      console.warn("Progress storage write failed:", error);
      showToast(t(storageWarning));
    }
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (char) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[char]);
  }

  function readLanguage() {
    try {
      return localStorage.getItem("learn-play-interface-language") === "am" ? "am" : "en";
    } catch (error) {
      console.warn("Language preference read failed:", error);
      return "en";
    }
  }

  let language = readLanguage();

  function t(key, values = {}) {
    const catalog = window.STUDY_I18N || {};
    const template = catalog[language]?.[key] || catalog.en?.[key] || key;
    return template.replace(/\{(\w+)\}/g, (_match, name) => String(values[name] ?? ""));
  }

  function updateInterfaceChrome() {
    document.documentElement.lang = language;
    document.title = t("meta.title");
    const metaDescription = document.getElementById("meta-description");
    if (metaDescription) metaDescription.content = t("meta.description");
    const appTitle = document.querySelector('meta[name="apple-mobile-web-app-title"]');
    if (appTitle) appTitle.content = "Study Smarter";
    const languageSelect = document.getElementById("language-select");
    const languageLabel = document.getElementById("language-label");
    if (languageLabel) languageLabel.textContent = t("language.label");
    if (languageSelect) {
      languageSelect.value = language;
      languageSelect.setAttribute("aria-label", t("language.label"));
    }
    const brand = document.querySelector(".brand");
    if (brand) brand.setAttribute("aria-label", t("brand.homeAria"));
    const brandLogo = document.getElementById("brand-logo");
    if (brandLogo) brandLogo.alt = t("brand.logoAlt");
    const subtitle = document.getElementById("brand-subtitle");
    if (subtitle) subtitle.textContent = t("brand.subtitle");
    const subjectsNav = document.getElementById("nav-subjects");
    if (subjectsNav) subjectsNav.textContent = t("nav.subjects");
    const progressNav = document.getElementById("nav-progress");
    if (progressNav) progressNav.textContent = t("nav.progress");
    const appNav = document.getElementById("app-nav");
    if (appNav) appNav.setAttribute("aria-label", t("nav.aria"));
    const topbarNote = document.getElementById("topbar-note");
    if (topbarNote) topbarNote.textContent = t("topbar.note");
    const footer = document.getElementById("app-footer");
    if (footer) footer.innerHTML = t("footer.note");
  }

  function getAppBaseUrl() {
    if (window.STUDY_APP_CONFIG && typeof window.STUDY_APP_CONFIG.baseUrl === "string") {
      try {
        const configured = new URL(window.STUDY_APP_CONFIG.baseUrl);
        if (configured.protocol === "http:" || configured.protocol === "https:") {
          configured.search = "";
          configured.hash = "";
          return configured.href;
        }
      } catch (error) {
        // Fall through to the current page address.
      }
    }
    const hostname = window.location.hostname.toLowerCase();
    const isLoopback = hostname === "localhost" || hostname.endsWith(".localhost")
      || hostname === "::1" || hostname === "[::1]" || hostname.startsWith("127.");
    if (window.location.protocol !== "https:" || isLoopback) return "";
    const url = new URL("./", window.location.href);
    url.search = "";
    url.hash = "";
    return url.href;
  }

  function getSubjects() {
    return data[state.grade] || [];
  }

  function getSubject() {
    return getSubjects().find((item) => item.id === state.subjectId) || null;
  }

  function getUnit() {
    const current = getSubject();
    return current && Number.isInteger(state.unitIndex) ? current.units[state.unitIndex] : null;
  }

  function getUnitQuestions(unit) {
    return unit.questions || [unit.question];
  }

  function getSubjectQuestionCount(subject) {
    return subject.units.reduce((total, unit) => total + getUnitQuestions(unit).length, 0);
  }

  function getGradeQuestionCount(grade) {
    return (data[grade] || []).reduce((total, subject) => total + getSubjectQuestionCount(subject), 0);
  }

  function renderQrCode() {
    const image = document.getElementById("app-qr");
    const status = document.getElementById("qr-status");
    const linkDisplay = document.getElementById("app-link-display");
    const copyButton = document.querySelector('[data-action="copy-app-link"]');
    const openButton = document.querySelector('[data-action="open-app-link"]');
    if (!image || !status || !linkDisplay) return;

    const appUrl = getAppBaseUrl();
    image.hidden = true;
    image.alt = "";
    linkDisplay.textContent = appUrl || t("home.httpsPlaceholder");
    [copyButton, openButton].forEach((button) => {
      if (button) button.disabled = !appUrl;
    });
    if (!appUrl) {
      status.textContent = t("home.qrNoUrl");
      return;
    }
    if (typeof window.qrcode !== "function") {
      status.textContent = t("home.qrNoLibrary");
      return;
    }

    try {
      const code = window.qrcode(0, "M");
      code.addData(appUrl);
      code.make();
      image.src = code.createDataURL(5, 4);
      image.alt = `${t("home.qrAltPrefix")} ${appUrl}`;
      image.hidden = false;
      status.textContent = t("home.qrHttps");
    } catch (error) {
      console.error("QR code generation failed:", error);
      status.textContent = t("home.qrError");
    }
  }

  function registerServiceWorker() {
    if (!("serviceWorker" in navigator)) return;
    const localHost = ["localhost", "127.0.0.1", "::1", "[::1]"].includes(window.location.hostname);
    if (window.location.protocol !== "https:" && !localHost) return;
    navigator.serviceWorker.register("./service-worker.js")
      .catch((error) => {
        console.error("Service worker registration failed:", error);
        showToast(t("home.swFailed"));
      });
  }

  async function installPwa() {
    if (!deferredInstallPrompt) {
      showToast(t("home.installMenu"));
      return;
    }
    const prompt = deferredInstallPrompt;
    deferredInstallPrompt = null;
    render();
    try {
      await prompt.prompt();
      const choice = await prompt.userChoice;
      showToast(t(choice?.outcome === "accepted" ? "home.installStarted" : "home.installDismissed"));
    } catch (error) {
      console.error("PWA install prompt failed:", error);
      showToast(t("home.installFailed"));
    } finally {
      render();
    }
  }

  function unitKey(grade, subjectId, index) {
    return `${grade}-${subjectId}-${index}`;
  }

  function getUnitProgress(grade, subjectId, index) {
    return progress.units[unitKey(grade, subjectId, index)] || null;
  }

  function getGradeStats(grade) {
    const subjects = data[grade] || [];
    const total = subjects.reduce((sum, item) => sum + item.units.length, 0);
    let attempted = 0;
    let correct = 0;
    let answered = 0;
    subjects.forEach((item) => item.units.forEach((_, index) => {
      const record = getUnitProgress(grade, item.id, index);
      if (record && record.attempts > 0) attempted += 1;
      if (record) {
        answered += record.attempts || 0;
        correct += record.correct || 0;
      }
    }));
    return { total, attempted, correct, answered };
  }

  function gradeSelect() {
    return `<label class="grade-select-wrap" for="grade-select">
      <span>${t("grade.label")}</span>
      <select class="grade-select" id="grade-select" aria-label="${t("grade.choose")}">
        <option value="7" ${state.grade === 7 ? "selected" : ""}>${t("grade.option", { grade: 7 })}</option>
        <option value="8" ${state.grade === 8 ? "selected" : ""}>${t("grade.option", { grade: 8 })}</option>
      </select>
    </label>`;
  }

  function getSubjectCard(item, index) {
    const completed = item.units.filter((_, unitIndex) => getUnitProgress(state.grade, item.id, unitIndex)?.attempts > 0).length;
    return `<article class="subject-card">
      <div class="subject-top">
        <span class="subject-icon" aria-hidden="true">${escapeHtml(item.icon)}</span>
        <span class="count-pill">${t("count.unitsQuestions", { units: item.units.length, questions: getSubjectQuestionCount(item) })}</span>
      </div>
      <h3>${escapeHtml(item.name)}</h3>
      <p>${escapeHtml(item.overview)}</p>
      <button class="card-action" type="button" data-action="subject" data-subject="${escapeHtml(item.id)}">
        ${t("subject.openDesk")} <span aria-hidden="true">→</span>
      </button>
    </article>`;
  }

  function renderHome() {
    const subjects = getSubjects().filter((item) => {
      const search = state.search.trim().toLowerCase();
      return !search || `${item.name} ${item.overview}`.toLowerCase().includes(search);
    });
    const stats = getGradeStats(state.grade);
    return `<section class="hero">
      <div class="hero-copy">
        <p class="eyebrow">${t("home.eyebrow", { grade: state.grade })}</p>
        <h1>${t("home.heroTitle")}</h1>
        <p>${t("home.heroBody")}</p>
        <div class="hero-actions">
          <button class="button button-primary" type="button" data-action="browse-subjects">${t("home.explore")} <span aria-hidden="true">→</span></button>
          <button class="button button-light" type="button" data-nav="progress">${t("home.viewProgress")}</button>
        </div>
      </div>
      <div class="hero-art" aria-hidden="true">
        <span class="hero-art-mark">7–8</span>
        <span>${t("home.heroArt")}</span>
      </div>
    </section>

    <section class="grade-panel" aria-label="${t("home.gradeProgress")}">
      <div>
        <h2>${t("home.studyDesk")}</h2>
        <p>${t("home.unitsTried", { attempted: stats.attempted, total: stats.total, questions: getGradeQuestionCount(state.grade), grade: state.grade })}</p>
      </div>
      ${gradeSelect()}
    </section>

    <section class="install-panel" aria-labelledby="install-title">
      <div class="install-copy">
        <span class="section-kicker">${t("home.takeAlong")}</span>
        <h2 id="install-title">${t("home.installTitle")}</h2>
        <p>${t("home.installBody")}</p>
        <div class="app-link-box">
          <strong>${t("home.currentAddress")}</strong>
          <span id="app-link-display">${escapeHtml(getAppBaseUrl() || t("home.httpsPlaceholder"))}</span>
        </div>
        <div class="install-actions">
          <button class="button button-ink button-small" type="button" data-action="copy-app-link">${t("home.copyLink")}</button>
          <button class="button button-outline button-small" type="button" data-action="open-app-link">${t("home.openLink")}</button>
          <button class="button button-primary button-small" id="install-app" type="button" data-action="install-app" hidden>${t("home.installApp")}</button>
        </div>
        <p class="install-help"><strong>${t("home.androidHelp")}</strong> <strong>${t("home.iosHelp")}</strong> ${t("home.httpsHelp")}</p>
        <p class="install-status" id="qr-status" role="status" aria-live="polite"></p>
      </div>
      <figure class="qr-card">
        <div class="qr-image-wrap"><img id="app-qr" alt="" hidden></div>
        <figcaption>${t("home.qrCaption")}</figcaption>
      </figure>
    </section>

    <div class="section-heading">
      <div>
        <span class="section-kicker">${t("home.shelf")}</span>
        <h2>${t("home.chooseSubject")}</h2>
        <p>${t("home.subjectIntro")}</p>
      </div>
      <label class="search-wrap">
        <span class="hidden">${t("home.searchLabel")}</span>
        <input class="search-input" type="search" id="subject-search" placeholder="${t("home.searchPlaceholder")}" value="${escapeHtml(state.search)}" autocomplete="off">
      </label>
    </div>
    <section class="subject-grid" id="subject-grid" aria-label="${t("home.subjectsAria", { grade: state.grade })}">
      ${subjects.map(getSubjectCard).join("") || `<div class="empty-state">${t("home.noSubjects")}</div>`}
    </section>`;
  }

  function renderSubject() {
    const current = getSubject();
    if (!current) return renderHome();
    const units = current.units.map((unit, index) => {
      const done = getUnitProgress(state.grade, current.id, index);
      const questionCount = getUnitQuestions(unit).length;
      const questionCountText = t(questionCount === 1 ? "count.unitQuestionOne" : "count.unitQuestionMany", { count: questionCount });
      const attemptCountText = done?.attempts
        ? t(done.attempts === 1 ? "count.attemptOne" : "count.attemptMany", { correct: done.correct || 0, attempts: done.attempts })
        : "";
      return `<article class="unit-card">
        <span class="unit-number">${String(index + 1).padStart(2, "0")}</span>
        <h3>${escapeHtml(unit.title)}</h3>
        <p>${escapeHtml(unit.focus)}</p>
        <span class="mode-pill">${questionCountText}${attemptCountText ? ` · ${attemptCountText}` : ""}</span>
        <button class="card-action" type="button" data-action="open-unit" data-index="${index}">${t("subject.openUnit")} <span aria-hidden="true">→</span></button>
      </article>`;
    }).join("");
    return `<div class="breadcrumbs"><button type="button" data-nav="home">${t("nav.subjects")}</button><span aria-hidden="true">/</span><span>${t("grade.option", { grade: state.grade })}</span></div>
      <section class="subject-hero">
        <span class="subject-icon" aria-hidden="true">${escapeHtml(current.icon)}</span>
        <div>
          <p class="eyebrow">${t("grade.option", { grade: state.grade })} · ${t("subject.textbookMap")}</p>
          <h1>${escapeHtml(current.name)}</h1>
          <p>${escapeHtml(current.overview)}</p>
        </div>
        <span class="source-pill">${t("count.unitsQuestions", { units: current.units.length, questions: getSubjectQuestionCount(current) })}</span>
      </section>
      <section class="mode-row" aria-label="${t("subject.modesAria")}">
        <button class="mode-card" type="button" data-action="subject-practice">
          <span class="mode-symbol" aria-hidden="true">✦</span>
          <strong>${t("subject.practiceTitle")}</strong>
          <span>${t("subject.practiceBody")}</span>
        </button>
        <button class="mode-card" type="button" data-action="subject-model">
          <span class="mode-symbol" aria-hidden="true">◷</span>
          <strong>${t("subject.modelTitle")}</strong>
          <span>${t("subject.modelBody")}</span>
        </button>
        <button class="mode-card" type="button" data-action="revision">
          <span class="mode-symbol" aria-hidden="true">▤</span>
          <strong>${t("subject.revisionTitle")}</strong>
          <span>${t("subject.revisionBody")}</span>
        </button>
        <label class="question-count-wrap" for="subject-question-count-select">
          <span>${t("unit.questionCountLabel")}</span>
          <select class="subject-question-count-select" id="subject-question-count-select" aria-label="${t("unit.questionCountLabel")}">
            <option value="all" ${state.subjectQuestionLimit === null ? "selected" : ""}>All questions</option>
            ${Array.from({ length: 10 }, (_, i) => i + 1)
              .map((count) => `<option value="${count * 10}" ${state.subjectQuestionLimit === count * 10 ? "selected" : ""}>${t("unit.questionCountOption", { count: count * 10 })}</option>`)
              .join("")}
          </select>
        </label>
      </section>
      <div class="section-heading">
        <div><span class="section-kicker">${t("grade.option", { grade: state.grade })} · ${escapeHtml(current.name)}</span><h2>${t("subject.unitsTitle")}</h2><p>${t("subject.selectUnit")}</p></div>
      </div>
      <section class="unit-grid" aria-label="${escapeHtml(t("subject.unitsAria", { subject: current.name }))}">${units}</section>
      <aside class="source-note"><span aria-hidden="true">▣</span><span>${t("subject.source")} <strong>${escapeHtml(current.source)}</strong>. ${t("subject.sourceNote")}</span></aside>`;
  }

  function renderUnit() {
    const current = getSubject();
    const unit = getUnit();
    if (!current || !unit) return renderSubject();
    const record = getUnitProgress(state.grade, current.id, state.unitIndex);
    const totalQuestions = getUnitQuestions(unit).length;
    const effectiveLimit = state.unitQuestionLimit && state.unitQuestionLimit <= totalQuestions
      ? state.unitQuestionLimit
      : null;
    const questionCountOptions = Array.from({ length: Math.floor(totalQuestions / 10) }, (_, index) => (index + 1) * 10)
      .map((count) => `<option value="${count}" ${effectiveLimit === count ? "selected" : ""}>${t("unit.questionCountOption", { count })}</option>`)
      .join("");
    return `<div class="breadcrumbs">
        <button type="button" data-nav="home">${t("nav.subjects")}</button><span aria-hidden="true">/</span>
        <button type="button" data-action="subject" data-subject="${escapeHtml(current.id)}">${escapeHtml(current.name)}</button><span aria-hidden="true">/</span>
        <span>${t("unit.label", { index: state.unitIndex + 1 })}</span>
      </div>
      <div class="unit-layout">
        <section class="panel">
          <span class="section-kicker">${t("grade.option", { grade: state.grade })} · ${escapeHtml(current.name)} · ${t("unit.label", { index: state.unitIndex + 1 })}</span>
          <h1>${escapeHtml(unit.title)}</h1>
          <p>${escapeHtml(unit.focus)}</p>
          <div class="focus-box">
            <strong>${t("unit.revisionFocus")}</strong>
            <p>${t("unit.reviewBody")} <em>${escapeHtml(unit.focus)}</em> ${t("unit.questionBody")}</p>
          </div>
          <p class="source-label">▣ <span>${t("unit.mappedTo")} ${escapeHtml(current.source)}</span></p>
        </section>
        <aside class="panel unit-side">
          <div class="mini-stat"><strong>${getUnitQuestions(unit).length}</strong><span>${t("unit.questionsInUnit")}</span></div>
          <div class="mini-stat"><strong>${record?.attempts || 0}</strong><span>${t(record?.attempts === 1 ? "unit.attemptRecordedOne" : "unit.attemptRecordedMany")}</span></div>
          <label class="question-count-wrap" for="question-count-select">
            <span>${t("unit.questionCountLabel")}</span>
            <select class="question-count-select" id="question-count-select" aria-label="${t("unit.questionCountLabel")}">
              <option value="all" ${effectiveLimit === null ? "selected" : ""}>${t("unit.questionCountAll", { count: totalQuestions })}</option>
              ${questionCountOptions}
            </select>
          </label>
          <button class="button button-ink" type="button" data-action="practice-unit">${t("unit.practice")} <span aria-hidden="true">→</span></button>
          <button class="button button-outline" type="button" data-action="subject-model">${t("unit.takeModel")}</button>
          <button class="button button-outline" type="button" data-action="back-subject">${t("unit.back")}</button>
        </aside>
      </div>
      <div class="section-heading"><div><span class="section-kicker">${t("unit.studyHabit")}</span><h2>${t("unit.think")}</h2><p>${t("unit.thinkBody")}</p></div></div>
      <section class="panel">
        <p style="margin:0;color:var(--muted);line-height:1.6">${t("unit.explainBody")}</p>
      </section>`;
  }

  function renderRevision() {
    const current = getSubject();
    if (!current) return renderHome();
    return `<div class="breadcrumbs">
        <button type="button" data-nav="home">${t("nav.subjects")}</button><span aria-hidden="true">/</span>
        <button type="button" data-action="subject" data-subject="${escapeHtml(current.id)}">${escapeHtml(current.name)}</button><span aria-hidden="true">/</span>
        <span>${t("revision.title")}</span>
      </div>
      <div class="section-heading"><div><span class="section-kicker">${t("grade.option", { grade: state.grade })} · ${t("revision.map")}</span><h2>${escapeHtml(t("revision.notesTitle", { subject: current.name }))}</h2><p>${t("revision.notesBody")}</p></div></div>
      <section class="unit-grid">
        ${current.units.map((unit, index) => `<article class="unit-card">
          <span class="unit-number">${String(index + 1).padStart(2, "0")}</span>
          <h3>${escapeHtml(unit.title)}</h3>
          <p>${escapeHtml(unit.focus)}</p>
          <button class="card-action" type="button" data-action="open-unit" data-index="${index}">${t("revision.review")} <span aria-hidden="true">→</span></button>
        </article>`).join("")}
      </section>`;
  }

  function renderProgress() {
    const stats = getGradeStats(state.grade);
    const accuracy = stats.answered ? Math.round(stats.correct * 100 / stats.answered) : 0;
    return `<section class="hero">
      <div class="hero-copy">
        <p class="eyebrow">${t("progress.eyebrow")}</p>
        <h1>${t("progress.title")}</h1>
        <p>${t("progress.body")}</p>
      </div>
      <div class="hero-art" aria-hidden="true"><span class="hero-art-mark">✓</span><span>${t("progress.keepGoing")}</span></div>
    </section>
    <section class="grade-panel">
      <div><h2>${t("progress.overview")}</h2><p>${t("progress.mappedUnits", { grade: state.grade, total: stats.total })}</p></div>
      ${gradeSelect()}
    </section>
    <div class="stats-grid">
      <div class="stat-card"><strong>${stats.attempted}/${stats.total}</strong><span>${t("progress.unitsPractised")}</span></div>
      <div class="stat-card"><strong>${stats.correct}</strong><span>${t("progress.correctRecorded")}</span></div>
      <div class="stat-card"><strong>${stats.answered ? `${accuracy}%` : "—"}</strong><span>${t("progress.accuracy")}</span></div>
    </div>
    <div class="section-heading"><div><span class="section-kicker">${t("progress.bySubject")}</span><h2>${t("progress.momentum")}</h2><p>${t("progress.openSubject")}</p></div></div>
    <section class="progress-subject-list">
      ${getSubjects().map((item) => {
        const tried = item.units.filter((_, index) => getUnitProgress(state.grade, item.id, index)?.attempts > 0).length;
        const percentage = Math.round(tried * 100 / item.units.length);
        return `<div class="progress-subject">
          <strong>${escapeHtml(item.name)}</strong>
          <div class="progress-bar" role="progressbar" aria-label="${escapeHtml(t("progress.subjectProgress", { subject: item.name }))}" aria-valuenow="${percentage}" aria-valuemin="0" aria-valuemax="100"><span style="width:${percentage}%"></span></div>
          <span class="progress-count">${t("progress.subjectUnits", { tried, total: item.units.length })}</span>
          <button class="card-action" type="button" data-action="subject" data-subject="${escapeHtml(item.id)}">${t("progress.study")}</button>
        </div>`;
      }).join("")}
    </section>
    <div class="hero-actions"><button class="button button-outline" type="button" data-action="clear-progress">${t("progress.clear")}</button></div>`;
  }

  function createQuestions(units, subjectId) {
    return units.flatMap(({ unit, index }) => getUnitQuestions(unit).map((q, questionIndex, questions) => {
      const options = shuffle([q.correct, ...q.distractors]);
      return {
        unitIndex: index,
        unitTitle: unit.title,
        unitKey: unitKey(state.grade, subjectId, index),
        unitQuestionIndex: questionIndex,
        unitQuestionTotal: questions.length,
        prompt: q.prompt,
        options,
        correctIndex: options.indexOf(q.correct),
        explanation: q.explanation
      };
    }));
  }

  function shuffle(items) {
    const result = items.slice();
    for (let i = result.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  }

  function startQuiz(mode, unitOnly) {
    const current = getSubject();
    if (!current) return;
    clearInterval(state.quiz?.timerId);
    const selected = unitOnly
      ? [{ unit: current.units[state.unitIndex], index: state.unitIndex }]
      : current.units.map((unit, index) => ({ unit, index }));
    let questions = createQuestions(selected, current.id);
    // Apply subject-level question limit
    if (Number.isInteger(state.subjectQuestionLimit) && state.subjectQuestionLimit > 0 && state.subjectQuestionLimit < questions.length) {
      questions = shuffle(questions).slice(0, state.subjectQuestionLimit);
    }
    // Apply unit-level question limit (only for unit practice)
    if (unitOnly && Number.isInteger(state.unitQuestionLimit) && state.unitQuestionLimit > 0 && state.unitQuestionLimit < questions.length) {
      questions = shuffle(questions).slice(0, state.unitQuestionLimit);
    }
    state.returnScreen = state.screen === "unit" ? "unit" : "subject";
    state.quiz = {
      mode,
      questions,
      answers: {},
      flagged: {},
      index: 0,
      seconds: mode === "model" ? Math.max(180, questions.length * 75) : null,
      timerId: null
    };
    state.screen = "quiz";
    render();
    if (mode === "model") {
      state.quiz.timerId = window.setInterval(() => {
        if (!state.quiz || state.screen !== "quiz") return;
        state.quiz.seconds -= 1;
        const timer = document.getElementById("timer");
        if (timer) timer.textContent = formatTime(state.quiz.seconds);
        if (state.quiz.seconds <= 0) finishQuiz();
      }, 1000);
    }
  }

  function formatTime(seconds) {
    const safeSeconds = Math.max(0, seconds);
    const minutes = Math.floor(safeSeconds / 60);
    const remainder = safeSeconds % 60;
    return `${String(minutes).padStart(2, "0")}:${String(remainder).padStart(2, "0")}`;
  }

  function renderQuiz() {
    const current = getSubject();
    const quiz = state.quiz;
    if (!current || !quiz || !quiz.questions.length) return renderSubject();
    const q = quiz.questions[quiz.index];
    const selected = quiz.answers[quiz.index];
    const answered = Number.isInteger(selected);
    const practiceFeedback = quiz.mode === "practice" && answered;
    const feedbackIsCorrect = selected === q.correctIndex;
    return `<div class="quiz-shell">
      <div class="breadcrumbs">
        <button type="button" data-nav="home">${t("nav.subjects")}</button><span aria-hidden="true">/</span>
        <button type="button" data-action="subject" data-subject="${escapeHtml(current.id)}">${escapeHtml(current.name)}</button><span aria-hidden="true">/</span>
        <span>${t(quiz.mode === "model" ? "quiz.model" : "quiz.practice")}</span>
      </div>
      <div class="quiz-header">
        <div><p class="question-label">${escapeHtml(current.name)} · ${t(quiz.mode === "model" ? "quiz.model" : "quiz.practiceMode")}</p><h1>${t("quiz.questionCount", { current: quiz.index + 1, total: quiz.questions.length })}</h1><p>${t("grade.option", { grade: state.grade })} · ${escapeHtml(q.unitTitle)}${q.unitQuestionTotal > 1 ? ` · ${t("quiz.unitQuestion", { current: q.unitQuestionIndex + 1, total: q.unitQuestionTotal })}` : ""}</p></div>
        ${quiz.mode === "model" ? `<span class="timer" id="timer" aria-label="${t("quiz.timer")}">${formatTime(quiz.seconds)}</span>` : `<span class="mode-pill">${t("quiz.selfPaced")}</span>`}
      </div>
      <div class="quiz-progress" aria-label="${t("quiz.progress")}"><span style="width:${((quiz.index + 1) * 100 / quiz.questions.length)}%"></span></div>
      <section class="panel question-card">
        <span class="question-label">${t("quiz.chooseAnswer")}</span>
        <h2>${escapeHtml(q.prompt)}</h2>
        <div class="answer-list" role="group" aria-label="${t("quiz.answerChoices")}">
          ${q.options.map((option, index) => {
            const isSelected = selected === index;
            const isCorrect = practiceFeedback && index === q.correctIndex;
            const isIncorrect = practiceFeedback && isSelected && index !== q.correctIndex;
            return `<button class="answer-option ${isSelected ? "selected" : ""} ${isCorrect ? "correct" : ""} ${isIncorrect ? "incorrect" : ""}" type="button" data-action="answer" data-answer="${index}" aria-pressed="${isSelected}">
              <span class="answer-letter">${letters[index]}</span><span>${escapeHtml(option)}</span>
            </button>`;
          }).join("")}
        </div>
        ${practiceFeedback ? `<div class="explanation" role="status"><strong>${t(feedbackIsCorrect ? "quiz.right" : "quiz.notQuite")}</strong> ${escapeHtml(q.explanation)}</div>` : ""}
        <div class="quiz-footer">
          <div class="left-actions">
            <button class="button button-outline button-small" type="button" data-action="previous" ${quiz.index === 0 ? "disabled" : ""}>${t("quiz.previous")}</button>
            <button class="button button-outline button-small" type="button" data-action="flag">${t(quiz.flagged[quiz.index] ? "quiz.markedForReview" : "quiz.markForReview")}</button>
          </div>
          <span class="quiz-counter">${t("quiz.answered", { count: Object.keys(quiz.answers).length })}</span>
          <div class="right-actions">
            ${quiz.index < quiz.questions.length - 1
              ? `<button class="button button-ink button-small" type="button" data-action="next">${t("quiz.next")}</button>`
              : `<button class="button button-ink button-small" type="button" data-action="submit">${t(quiz.mode === "model" ? "quiz.submit" : "quiz.finish")}</button>`}
          </div>
        </div>
        <div class="navigator" aria-label="${t("quiz.navigator")}">
          ${quiz.questions.map((_, index) => `<button type="button" class="${index === quiz.index ? "current" : ""} ${Number.isInteger(quiz.answers[index]) ? "answered" : ""} ${quiz.flagged[index] ? "flagged" : ""}" data-action="go-question" data-index="${index}" aria-label="${t("quiz.goToQuestion", { index: index + 1 })}" aria-current="${index === quiz.index ? "step" : "false"}">${index + 1}</button>`).join("")}
        </div>
        <p class="legend">${t("quiz.legend")}</p>
      </section>
      <div class="hero-actions"><button class="button button-outline" type="button" data-action="leave-quiz">${t("quiz.leave")}</button></div>
    </div>`;
  }

  function finishQuiz() {
    const quiz = state.quiz;
    const current = getSubject();
    if (!quiz || !current) return;
    clearInterval(quiz.timerId);
    let score = 0;
    quiz.questions.forEach((q, index) => {
      const chosen = quiz.answers[index];
      if (chosen === q.correctIndex) score += 1;
      if (Number.isInteger(chosen)) {
        const prior = progress.units[q.unitKey] || { attempts: 0, correct: 0 };
        progress.units[q.unitKey] = {
          attempts: (prior.attempts || 0) + 1,
          correct: (prior.correct || 0) + (chosen === q.correctIndex ? 1 : 0),
          lastCorrect: chosen === q.correctIndex,
          lastAt: new Date().toISOString()
        };
      }
    });
    progress.sessions.unshift({
      grade: state.grade,
      subjectId: current.id,
      mode: quiz.mode,
      score,
      total: quiz.questions.length,
      at: new Date().toISOString()
    });
    progress.sessions = progress.sessions.slice(0, 40);
    saveProgress();
    state.quiz.score = score;
    state.quiz.finishedAt = new Date().toISOString();
    state.screen = "results";
    render();
  }

  function renderResults() {
    const current = getSubject();
    const quiz = state.quiz;
    if (!current || !quiz) return renderSubject();
    const total = quiz.questions.length;
    const score = quiz.score || 0;
    const percent = total ? Math.round(score * 100 / total) : 0;
    const comments = t(percent >= 80 ? "results.strong" : percent >= 50 ? "results.goodStart" : "results.reviewNotes");
    return `<div class="quiz-shell">
      <section class="results-hero">
        <p class="eyebrow">${t("results.complete", { grade: state.grade })}</p>
        <h1>${t(quiz.mode === "model" ? "results.modelTitle" : "results.practiceTitle")}</h1>
        <p>${escapeHtml(current.name)} · ${comments}</p>
        <div class="score-number">${score}<small>${t("results.score", { total, percent })}</small></div>
      </section>
      <div class="hero-actions">
        <button class="button button-ink" type="button" data-action="retake">${t("results.tryAgain")}</button>
        <button class="button button-outline" type="button" data-action="back-subject">${t("results.back")}</button>
        <button class="button button-outline" type="button" data-nav="progress">${t("results.myProgress")}</button>
      </div>
      <div class="section-heading"><div><span class="section-kicker">${t("results.review")}</span><h2>${t("results.remember")}</h2><p>${t("results.reviewGuide")}</p></div></div>
      <section class="review-list">
        ${quiz.questions.map((q, index) => {
          const chosen = quiz.answers[index];
          const wasCorrect = chosen === q.correctIndex;
          return `<article class="review-item">
            <h3>${index + 1}. ${escapeHtml(q.prompt)}</h3>
            <p class="${wasCorrect ? "mark-correct" : "mark-wrong"}">${Number.isInteger(chosen) ? (wasCorrect ? t("results.correct") : escapeHtml(t("results.answer", { answer: q.options[chosen] }))) : t("results.notAnswered")}</p>
            <p><strong>${t("results.answerLabel")}</strong> ${escapeHtml(q.options[q.correctIndex])}</p>
            <p>${escapeHtml(q.explanation)}</p>
            <p class="source-label">${t("results.unitLabel")} ${escapeHtml(q.unitTitle)}</p>
          </article>`;
        }).join("")}
      </section>
    </div>`;
  }

  function render() {
    updateInterfaceChrome();
    document.querySelectorAll(".nav-button").forEach((button) => {
      button.classList.toggle("active", button.dataset.nav === (state.screen === "progress" ? "progress" : "home"));
    });
    if (state.screen === "home") main.innerHTML = renderHome();
    else if (state.screen === "subject") main.innerHTML = renderSubject();
    else if (state.screen === "unit") main.innerHTML = renderUnit();
    else if (state.screen === "revision") main.innerHTML = renderRevision();
    else if (state.screen === "progress") main.innerHTML = renderProgress();
    else if (state.screen === "quiz") main.innerHTML = renderQuiz();
    else if (state.screen === "results") main.innerHTML = renderResults();
    else main.innerHTML = renderHome();
    if (state.screen === "home") {
      renderQrCode();
      const installButton = document.getElementById("install-app");
      if (installButton) installButton.hidden = !deferredInstallPrompt;
    }
  }

  function showToast(message) {
    toast.textContent = message;
    toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.remove("show"), 4200);
  }

  async function copyAppLink() {
    const appUrl = getAppBaseUrl();
    if (!appUrl) {
      showToast(t("home.phoneLinkNeeded"));
      return;
    }
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(appUrl);
      } else {
        const field = document.createElement("textarea");
        field.value = appUrl;
        field.setAttribute("readonly", "");
        field.style.position = "fixed";
        field.style.opacity = "0";
        document.body.appendChild(field);
        field.select();
        const copied = document.execCommand("copy");
        field.remove();
        if (!copied) throw new Error("Clipboard access is unavailable in this browser.");
      }
      showToast(t("home.linkCopied"));
    } catch (error) {
      console.warn("App link copy failed:", error);
      showToast(t("home.copyFailed"));
    }
  }

  function openAppLink() {
    const appUrl = getAppBaseUrl();
    if (!appUrl) {
      showToast(t("home.phoneLinkNeeded"));
      return;
    }
    const opened = window.open(appUrl, "_blank", "noopener");
    if (!opened) showToast(t("home.openBlocked"));
  }

  function stopQuizTimer() {
    clearInterval(state.quiz?.timerId);
    if (state.quiz) state.quiz.timerId = null;
  }

  function leaveQuiz() {
    stopQuizTimer();
    state.screen = state.returnScreen;
    render();
  }

  function handleNav(view) {
    if (state.screen === "quiz" && view !== "home") {
      if (!window.confirm(t("quiz.leaveConfirm"))) return;
    }
    if (state.screen === "quiz") stopQuizTimer();
    if (view === "progress") {
      state.screen = "progress";
    } else {
      state.screen = "home";
      state.subjectId = null;
      state.unitIndex = null;
    }
    render();
  }

  document.querySelector(".top-nav").addEventListener("click", (event) => {
    const button = event.target.closest("[data-nav]");
    if (button) handleNav(button.dataset.nav);
  });
  document.querySelector(".brand").addEventListener("click", (event) => {
    event.preventDefault();
    handleNav("home");
  });

  document.getElementById("language-select").addEventListener("change", (event) => {
    language = event.target.value === "am" ? "am" : "en";
    try {
      localStorage.setItem("learn-play-interface-language", language);
    } catch (error) {
      console.warn("Language preference write failed:", error);
      render();
      showToast(t("language.savedWarning"));
      return;
    }
    render();
  });

  main.addEventListener("input", (event) => {
    if (event.target.id !== "subject-search") return;
    state.search = event.target.value;
    const grid = document.getElementById("subject-grid");
    if (!grid) return;
    const filtered = getSubjects().filter((item) => {
      const search = state.search.trim().toLowerCase();
      return !search || `${item.name} ${item.overview}`.toLowerCase().includes(search);
    });
    grid.innerHTML = filtered.map(getSubjectCard).join("") || `<div class="empty-state">${t("home.noSubjects")}</div>`;
  });

  main.addEventListener("change", (event) => {
    if (event.target.id === "question-count-select") {
      state.unitQuestionLimit = event.target.value === "all" ? null : Number(event.target.value);
      return;
    }
    if (event.target.id === "subject-question-count-select") {
      state.subjectQuestionLimit = event.target.value === "all" ? null : Number(event.target.value);
      return;
    }
    if (event.target.id !== "grade-select") return;
    if (state.screen === "quiz") stopQuizTimer();
    state.grade = Number(event.target.value);
    state.screen = "home";
    state.subjectId = null;
    state.unitIndex = null;
    state.search = "";
    render();
  });

  main.addEventListener("click", (event) => {
    const button = event.target.closest("[data-action], [data-nav]");
    if (!button) return;
    const action = button.dataset.action;
    if (button.dataset.nav) {
      handleNav(button.dataset.nav);
      return;
    }
    if (action === "browse-subjects") {
      document.getElementById("subject-grid")?.scrollIntoView({ behavior: "smooth", block: "start" });
    } else if (action === "subject") {
      stopQuizTimer();
      state.subjectId = button.dataset.subject;
      state.unitIndex = null;
      state.screen = "subject";
      render();
    } else if (action === "open-unit") {
      state.unitIndex = Number(button.dataset.index);
      state.screen = "unit";
      render();
    } else if (action === "back-subject") {
      stopQuizTimer();
      state.screen = "subject";
      render();
    } else if (action === "practice-unit") {
      startQuiz("practice", true);
    } else if (action === "subject-practice") {
      startQuiz("practice", false);
    } else if (action === "subject-model") {
      startQuiz("model", false);
    } else if (action === "copy-app-link") {
      copyAppLink();
    } else if (action === "open-app-link") {
      openAppLink();
    } else if (action === "install-app") {
      installPwa();
    } else if (action === "revision") {
      state.screen = "revision";
      render();
    } else if (action === "answer" && state.quiz) {
      const answerIndex = Number(button.dataset.answer);
      state.quiz.answers[state.quiz.index] = answerIndex;
      render();
    } else if (action === "previous" && state.quiz && state.quiz.index > 0) {
      state.quiz.index -= 1;
      render();
    } else if (action === "next" && state.quiz && state.quiz.index < state.quiz.questions.length - 1) {
      state.quiz.index += 1;
      render();
    } else if (action === "go-question" && state.quiz) {
      state.quiz.index = Number(button.dataset.index);
      render();
    } else if (action === "flag" && state.quiz) {
      state.quiz.flagged[state.quiz.index] = !state.quiz.flagged[state.quiz.index];
      render();
    } else if (action === "submit" && state.quiz) {
      const unanswered = state.quiz.questions.length - Object.keys(state.quiz.answers).length;
      if (unanswered && !window.confirm(t(unanswered === 1 ? "quiz.unansweredOne" : "quiz.unansweredMany", { count: unanswered }))) return;
      finishQuiz();
    } else if (action === "leave-quiz") {
      leaveQuiz();
    } else if (action === "retake") {
      startQuiz(state.quiz?.mode || "practice", state.returnScreen === "unit");
    } else if (action === "clear-progress") {
      if (!window.confirm(t("progress.clearConfirm"))) return;
      progress = { units: {}, sessions: [] };
      saveProgress();
      render();
      showToast(t("progress.cleared"));
    }
  });

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredInstallPrompt = event;
    if (state.screen === "home") render();
  });
  window.addEventListener("appinstalled", () => {
    deferredInstallPrompt = null;
    if (state.screen === "home") render();
    showToast(t("home.installed"));
  });
  render();
  if (storageWarning) showToast(t(storageWarning));
  registerServiceWorker();
})();
