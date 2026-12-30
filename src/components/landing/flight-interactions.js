import { calculateFit, PRESETS } from "./flightFit";
import { mountFlightSearch } from "./flightSearch";
import I18N from "./flight-copy.json";

// Interactions from the public landing design. Inputs and card content are local examples.
export function mountFlightLanding(root, initialLocale, authLabels, onPause) {
  const controller = new AbortController();
  const { signal } = controller;
  const byId = id => root.querySelector("#" + id);
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  let currentLang = initialLocale;

  const gpaSlider = byId("gpaSlider");
  const ieltsSlider = byId("ieltsSlider");
  const budgetSlider = byId("budgetSlider");

  const matchRows = Array.from(byId("liveMatchList").children, row => ({
    row,
    icon: row.querySelector("use"),
    name: row.querySelector(".match-row__title"),
    subtitle: row.querySelector(".match-row__sub > span"),
    score: row.querySelector("strong"),
    fill: row.querySelector(".match-track > span"),
  }));
  const setLabel = (node, label) => {
    if (node.textContent !== label) node.textContent = label;
  };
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
    const { overallFit, budgetLabel, matches } = calculateFit({ gpa, ielts, budget }, dict);
    byId("budgetValLabel").textContent = budgetLabel;
    budgetSlider.setAttribute("aria-valuetext", budgetLabel);
    setLabel(byId("liveFitScore"), `${overallFit}%`);
    const inlineFit = byId("inlineFitText");
    if (inlineFit) setLabel(inlineFit, `${overallFit}%`);

    const circumference = 226.2;
    const offset = circumference - (overallFit / 100) * circumference;
    byId("fitGaugeCircle").style.strokeDashoffset = offset.toFixed(1);

    // Keep each row mounted so the numerical label and its bar stay in sync.
    matches.forEach((match, index) => {
      const slot = matchRows[index];
      if (!slot.row.classList.contains("match-" + match.icon)) {
        slot.row.className = "match-row match-" + match.icon;
        slot.icon.setAttribute("href", "#match-" + match.icon);
      }
      setLabel(slot.name, match.name);
      setLabel(slot.subtitle, match.subtitle);
      setLabel(slot.score, match.score + "%");
      slot.fill.style.transform = "scaleX(" + match.score / 100 + ")";
    });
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

  const syncSearch = mountFlightSearch(root, signal, () => I18N[currentLang]);
  const switchGroups = [
    { region: ".campus-deck", buttons: "data-turn", input: "visit", surface: ".deck-stack" },
    { region: ".tool-studio", buttons: "data-move", input: "guide-chapter", surface: ".demo-stack" },
  ];
  // Radio groups provide keyboard access even without the interaction bundle.
  // Navigation arrows and swipe are additional ways to move through each group.
  for (const { region, buttons, input, surface } of switchGroups) {
    const parent = root.querySelector(region);
    const choices = [...parent.querySelectorAll('input[name="' + input + '"]')];
    function next(delta) {
      const index = choices.findIndex(choice => choice.checked);
      const target = choices[(index + delta + choices.length) % choices.length];
      target.click();
    }
    for (const button of parent.querySelectorAll("[" + buttons + "]")) {
      button.hidden = false;
      button.addEventListener("click", () => next(Number(button.getAttribute(buttons))), { signal });
    }
    parent.querySelector(".chapter-arrows")?.removeAttribute("hidden");
    const panel = parent.querySelector(surface);
    let touch;
    panel.addEventListener("touchstart", event => {
      touch = event.touches.length === 1 && !event.target.closest("label, input, button")
        ? event.touches[0] : null;
    }, { passive: true, signal });
    panel.addEventListener("touchend", event => {
      const start = touch;
      touch = null;
      const end = event.changedTouches[0];
      if (!start || !end || start.identifier !== end.identifier || event.touches.length) return;
      const dx = end.clientX - start.clientX;
      const dy = end.clientY - start.clientY;
      if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.7) next(dx < 0 ? 1 : -1);
    }, { passive: true, signal });
  }
  const motionControl = root.querySelector("[data-flight-motion]");
  const motionLabel = motionControl.querySelector("[data-i18n]");
  let paused = false;
  const reveal = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      reveal.unobserve(entry.target);
      if (!paused && !reduced.matches) entry.target.classList.add("flight-arrive");
    }
  }, { threshold: 0.08 });
  root.querySelectorAll(".reveal").forEach(section => reveal?.observe(section));

  const header = root.querySelector(".nav-shell");
  const progressLine = header.querySelector(".read-line");
  const silk = root.querySelector(".sky-field svg");
  const targets = [...root.querySelectorAll("main > section[id]")];
  const links = [...root.querySelectorAll('.nav-shell a[href^="#"]:not(.nav-brand)')];
  let lastKnown = "", scrollFrame = 0, end = 1, headerHeight = 0;
  let bounds = [];
  let refresh = true;
  function updateScroll() {
    scrollFrame = 0;
    const pos = Math.max(0, window.scrollY);
    if (refresh) {
      // Read layout only after viewport or content changes. Scroll frames
      // use the saved offsets, including after switching the language.
      bounds = targets.map(section => [section.id, section.getBoundingClientRect().top + pos]);
      end = Math.max(1, document.documentElement.scrollHeight - innerHeight);
      headerHeight = header.offsetHeight;
      refresh = false;
    }
    const line = pos + Math.max(headerHeight + 18, innerHeight * .26);
    const current = pos > 0 && pos >= end - 1 ? 'start'
      : bounds.findLast(([, top]) => top <= line)?.[0] || "hero";
    if (current !== lastKnown) {
      lastKnown = current;
      links.forEach(el => {
        if (el.hash === "#" + current) el.setAttribute("aria-current", "location");
        else el.removeAttribute("aria-current");
      });
    }
    header.classList.toggle("is-scrolled", pos > 6);
    progressLine.style.transform = "scaleX(" + Math.min(1, pos / end) + ")";
    const lift = paused || reduced.matches ? 0 : Math.min(54, Math.floor(pos * .105));
    silk.style.transform = "translate3d(0," + lift + "px,0)";
  }
  function scroll() {
    if (!scrollFrame) scrollFrame = requestAnimationFrame(updateScroll);
  }
  function measure() {
    refresh = true;
    scroll();
  }
  const resize = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
  targets.forEach(section => resize?.observe(section));
  window.addEventListener("scroll", scroll, { passive: true, signal });
  window.addEventListener("resize", measure, { signal });
  reduced.addEventListener("change", measure, { signal });
  motionControl.addEventListener("click", () => {
    paused = !paused;
    onPause?.(paused);
    root.toggleAttribute("data-flight-paused", paused);
    motionLabel.dataset.i18n = paused ? "play_motion" : "pause_motion";
    motionLabel.textContent = I18N[currentLang][motionLabel.dataset.i18n];
    scroll();
  }, { signal });

  function applyLanguage(lang) {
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
      if (typeof label === "string" && !el.hasAttribute("data-flight-theme")) el.setAttribute("aria-label", label);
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
    syncSearch();
    computeFitAndMatches();
    measure();
  }
  if (sliders.some(s => s.value !== s.defaultValue)) selectPreset(null);
  applyLanguage(initialLocale);
  root.setAttribute("data-ready", "");
  function dispose() {
    controller.abort();
    root.removeAttribute("data-ready");
    resize?.disconnect();
    reveal?.disconnect();
    cancelAnimationFrame(scrollFrame);
    cancelAnimationFrame(fitFrame);
  }
  return { setLanguage: applyLanguage, dispose };
}
