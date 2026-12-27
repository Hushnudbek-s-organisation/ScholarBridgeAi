import { calculateFit, PRESETS } from "./flightFit";
import I18N from "./flight-copy.json";

// Interactions from the public landing design. Inputs and card content are local examples.
export function mountFlightLanding(root, initialLocale, authLabels, onMotionChange) {
  const controller = new AbortController();
  const { signal } = controller;
  const byId = id => root.querySelector("#" + id);
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  let headlineSwap = 0;
  let currentLang = initialLocale;
  let rotIndex = 0;

  const gpaSlider = byId("gpaSlider");
  const ieltsSlider = byId("ieltsSlider");
  const budgetSlider = byId("budgetSlider");

  const matchList = byId("liveMatchList");
  // A student may have switched languages since the server built this markup.
  const markupLanguage = root.querySelector(".lang-btn.is-active")?.dataset.lang;
  let previousRows;
  const sliders = [gpaSlider, ieltsSlider, budgetSlider];

  function computeFitAndMatches() {
    const dict = I18N[currentLang] || I18N.uz;
    const gpa = parseFloat(gpaSlider.value);
    const ielts = parseFloat(ieltsSlider.value);
    const budget = parseInt(budgetSlider.value, 10);

    byId("gpaValLabel").textContent = `${gpa.toFixed(1)} / 5.0`;
    byId("ieltsValLabel").textContent = ielts.toFixed(1);
    for (const slider of sliders) {
      const pct = (slider.valueAsNumber - Number(slider.min)) / (Number(slider.max) - Number(slider.min)) * 100;
      slider.style.setProperty("--fill", pct.toFixed(2) + "%");
    }
    const { overallFit, budgetLabel, rows } = calculateFit({ gpa, ielts, budget }, dict);
    byId("budgetValLabel").textContent = budgetLabel;
    budgetSlider.setAttribute("aria-valuetext", budgetLabel);
    byId("liveFitScore").textContent = `${overallFit}%`;
    const inlineFit = byId("inlineFitText");
    if (inlineFit) inlineFit.textContent = `${overallFit}%`;

    const circumference = 226.2;
    const offset = circumference - (overallFit / 100) * circumference;
    byId("fitGaugeCircle").style.strokeDashoffset = offset.toFixed(1);

    // The server already rendered the default example. Respect a range value
    // the browser restored, or one the student changed before hydration.
    if (rows !== previousRows) {
      if (previousRows !== undefined || currentLang !== markupLanguage || sliders.some(s => s.value !== s.defaultValue)) {
        matchList.innerHTML = rows;
      }
      previousRows = rows;
    }
  }

  const presets = root.querySelectorAll(".preset-pill");
  function selectPreset(selected) {
    for (const button of presets) {
      button.classList.toggle("is-active", button === selected);
      button.setAttribute("aria-pressed", String(button === selected));
    }
  }

  let fitFrame = 0;
  sliders.forEach((s) => {
    s.addEventListener("input", () => {
      if (fitFrame) return;
      fitFrame = requestAnimationFrame(() => {
        fitFrame = 0;
        if (root.querySelector(".preset-pill.is-active")) selectPreset(null);
        computeFitAndMatches();
      });
    }, { signal });
  });

  presets.forEach((btn) => {
    btn.addEventListener("click", () => {
      cancelAnimationFrame(fitFrame);
      fitFrame = 0;
      selectPreset(btn);
      const p = PRESETS[btn.dataset.preset];
      if (p) {
        gpaSlider.value = p.gpa;
        ieltsSlider.value = p.ielts;
        budgetSlider.value = p.budget;
        computeFitAndMatches();
      }
    }, { signal });
  });

  // Altimeter ticks
  const tickCount = 13;
  byId("altimeterTicks").innerHTML = Array.from({ length: tickCount }, (_, i) =>
    `<span class="altimeter-tick ${i % 3 === 0 ? "is-major" : ""}"></span>`
  ).join("");

  // Only the looping desktop marquee needs a second set. Keep the original
  // buttons mounted when the screen or motion preference changes.
  const motionControl = root.querySelector("[data-flight-motion]");
  const motionLabel = motionControl.querySelector("[data-i18n]");
  let paused = false;
  const staticRows = window.matchMedia("(max-width:1024px), (pointer:coarse), (prefers-reduced-motion:reduce)");
  const rows = [byId("marqueeRowTop"), byId("marqueeRowBottom")];
  function syncMarqueeCopies() {
    for (const row of rows) {
      const copies = row.querySelectorAll('.ui-window-card[aria-hidden="true"]');
      if (staticRows.matches || paused) {
        for (const copy of copies) copy.remove();
      } else if (!copies.length) {
        for (const card of Array.from(row.children)) {
          const copy = card.cloneNode(true);
          copy.setAttribute("aria-hidden", "true");
          copy.querySelector(".window-action").tabIndex = -1;
          row.append(copy);
        }
      }
    }
  }
  staticRows.addEventListener("change", syncMarqueeCopies, { signal });

  // On narrow screens browsers can treat a sliver of the next card as visible.
  // Center only keyboard focus, leaving touch swipes and clicks alone.
  byId("workspace").addEventListener("focusin", event => {
    if (event.target.matches(".window-action:focus-visible")) {
      event.target.scrollIntoView({ block: "nearest", inline: "center", behavior: "instant" });
    }
  }, { signal });

  // Complete Language Switcher
  function applyLanguage(lang) {
    clearTimeout(headlineSwap);
    byId("heroRotatingWord").classList.remove("is-swapping");
    rotIndex = 0;
    currentLang = lang;
    for (const signIn of root.querySelectorAll("[data-flight-sign-in]")) signIn.textContent = authLabels[lang].signIn;
    const menu = root.querySelector("[data-flight-menu]");
    if (menu) menu.setAttribute("aria-label", authLabels[lang].menu);
    const dict = I18N[lang] || I18N.uz;
    root.querySelectorAll("[data-i18n]").forEach((el) => {
      const k = el.getAttribute("data-i18n");
      if (dict[k] && el.textContent !== dict[k]) el.textContent = dict[k];
    });
    root.querySelectorAll("[data-i18n-aria]").forEach((el) => {
      const label = dict[el.getAttribute("data-i18n-aria")];
      if (typeof label === "string") el.setAttribute("aria-label", label);
    });
    root.querySelectorAll("[data-i18n-alt]").forEach((el) => {
      const label = dict[el.getAttribute("data-i18n-alt")];
      if (typeof label === "string") el.setAttribute("alt", label);
    });
    root.querySelectorAll("[data-lang]").forEach((b) => {
      const selected = b.getAttribute("data-lang") === lang;
      b.classList.toggle("is-active", selected);
      b.setAttribute("aria-pressed", String(selected));
    });
    const slot = byId("heroRotatingWord");
    if (slot && dict.rot_words) {
      slot.textContent = dict.rot_words[rotIndex % dict.rot_words.length];
    }
    computeFitAndMatches();
    syncMarqueeCopies();
    if (currentSection) requestScroll();
  }

  function rotateHeadline() {
    const slot = byId("heroRotatingWord");
    const dict = I18N[currentLang] || I18N.uz;
    if (document.hidden || !slot || !dict.rot_words) return;
    slot.classList.add("is-swapping");
    headlineSwap = window.setTimeout(() => {
      rotIndex = (rotIndex + 1) % dict.rot_words.length;
      slot.textContent = dict.rot_words[rotIndex];
      slot.classList.remove("is-swapping");
    }, 250);
  }
  let headline = 0;
  let headlineVisible = true;
  function syncHeadline() {
    clearInterval(headline);
    clearTimeout(headlineSwap);
    byId("heroRotatingWord").classList.remove("is-swapping");
    if (!paused && !reduced.matches && !document.hidden && headlineVisible) {
      headline = window.setInterval(rotateHeadline, 3600);
    }
  }
  const headlineObserver = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver(entries => {
    headlineVisible = entries[0].isIntersecting;
    syncHeadline();
  });
  headlineObserver?.observe(byId("heroRotatingWord"));
  motionControl.addEventListener("click", () => {
    paused = !paused;
    onMotionChange(paused);
    root.toggleAttribute("data-flight-paused", paused);
    motionLabel.dataset.i18n = paused ? "play_motion" : "pause_motion";
    motionLabel.textContent = I18N[currentLang][motionLabel.dataset.i18n];
    syncMarqueeCopies();
    syncHeadline();
  }, { signal });
  reduced.addEventListener("change", syncHeadline, { signal });
  document.addEventListener("visibilitychange", syncHeadline, { signal });
  syncHeadline();

  // Only animate content as it enters. It remains visible without JS.
  const reveal = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      reveal.unobserve(entry.target);
      if (!paused && !reduced.matches) entry.target.classList.add("flight-arrive");
    }
  });
  if (reveal) {
    root.querySelectorAll(".section-title, .bento-card, .finale-main-card, .finale-lang-card")
      .forEach(card => reveal.observe(card));
  }

  // Observe the stationary containers, not their moving children. Pausing
  // preserves the scroll position of both rows when a visitor returns.
  const loops = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver(entries => {
    for (const entry of entries) entry.target.toggleAttribute("data-offscreen", !entry.isIntersecting);
  });
  root.querySelectorAll(".giant-ticker-mask, .marquee-rows-stack").forEach(el => loops?.observe(el));

  // Load each background when the visitor reaches it.
  const scenes = root.querySelectorAll(".scene-stage .scene-layer");
  let activeSceneIdx = 0;
  function setActiveScene(idx) {
    if (idx === activeSceneIdx) return;
    scenes[idx].dataset.loaded = "";
    scenes[activeSceneIdx].classList.remove("is-active");
    scenes[idx].classList.add("is-active");
    activeSceneIdx = idx;
  }

  const sections = Array.from(root.querySelectorAll("main > section[id], #calculator")).reverse();
  const links = root.querySelectorAll('#flight-page-sections a[href^="#"]');
  let currentSection;
  function markSection(section) {
    if (section === currentSection) return;
    currentSection = section;
    for (const link of links) {
      const active = link.hash === "#" + section.id;
      link.classList.toggle("is-active", active);
      if (active) link.setAttribute("aria-current", "location");
      else link.removeAttribute("aria-current");
    }
  }

  const flightJet = byId("flightJet");
  const header = root.querySelector(".nav-shell");
  const ticks = root.querySelectorAll(".altimeter-tick");
  const altitude = byId("altimeterPct");
  let lastPercent = -1;
  let lastTick = -1;
  let scrollFrame = 0;
  function updateScroll() {
    scrollFrame = 0;
    const scrollY = window.scrollY || window.pageYOffset;
    const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    const progress = Math.min(1, Math.max(0, scrollY / maxScroll));

    // Account for the sticky header and a final section shorter than the viewport.
    const line = Math.max(160, window.innerHeight * 0.3);
    const section = scrollY > 0 && scrollY >= maxScroll - 1 ? sections[0]
      : sections.find(item => item.getBoundingClientRect().top <= line) || sections[sections.length - 1];

    const wide = window.innerWidth > 1024;
    header.classList.toggle("is-scrolled", scrollY > 12);
    markSection(section);
    const pctInt = Math.round(progress * 100);
    if (wide && pctInt !== lastPercent) {
      altitude.textContent = `${pctInt}%`;
      flightJet.style.transform = `translate3d(0, ${pctInt * 1.2}px, 0) rotate(180deg)`;
      lastPercent = pctInt;
    }
    const activeTick = Math.round(progress * (tickCount - 1));
    if (wide && activeTick !== lastTick) {
      ticks.forEach((tick, idx) => tick.classList.toggle("is-near", Math.abs(idx - activeTick) <= 1));
      lastTick = activeTick;
    }

    setActiveScene(progress < 0.28 ? 0 : progress < 0.58 ? 1 : progress < 0.84 ? 2 : 3);
  }

  function requestScroll() { if (!scrollFrame) scrollFrame = requestAnimationFrame(updateScroll); }
  window.addEventListener("scroll", requestScroll, { passive: true, signal });
  window.addEventListener("resize", requestScroll, { signal });

  if (sliders.some(s => s.value !== s.defaultValue)) selectPreset(null);
  applyLanguage(initialLocale);
  updateScroll();
  function dispose() {
    controller.abort();
    reveal?.disconnect();
    loops?.disconnect();
    headlineObserver?.disconnect();
    clearInterval(headline);
    clearTimeout(headlineSwap);
    cancelAnimationFrame(scrollFrame);
    cancelAnimationFrame(fitFrame);
  }
  return { setLanguage: applyLanguage, dispose };
}
