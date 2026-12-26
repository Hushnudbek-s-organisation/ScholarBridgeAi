import { calculateFit, PRESETS } from "./flightFit";
import I18N from "./flight-copy.json";

const SCHOLLY_THUMBNAIL = "/landing/flight/scholly.webp";

// Interactions from the public landing design. Inputs and card content are local examples.
export function mountFlightLanding(root, initialLocale, authLabels) {
  const controller = new AbortController();
  const { signal } = controller;
  const byId = id => root.querySelector("#" + id);
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  const flightMotion = window.matchMedia("(min-width: 1025px) and (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)");
  let headlineSwap = 0;
    let currentLang = initialLocale;
    let rotIndex = 0;

    const gpaSlider = byId("gpaSlider");
    const ieltsSlider = byId("ieltsSlider");
    const budgetSlider = byId("budgetSlider");

    const matchList = byId("liveMatchList");
    let previousRows;

    function computeFitAndMatches() {
      const dict = I18N[currentLang] || I18N.uz;
      const gpa = parseFloat(gpaSlider.value);
      const ielts = parseFloat(ieltsSlider.value);
      const budget = parseInt(budgetSlider.value, 10);

      byId("gpaValLabel").textContent = `${gpa.toFixed(1)} / 5.0`;
      byId("ieltsValLabel").textContent = ielts.toFixed(1);
      const { overallFit, budgetLabel, rows } = calculateFit({ gpa, ielts, budget }, dict);
      byId("budgetValLabel").textContent = budgetLabel;
      budgetSlider.setAttribute("aria-valuetext", budgetLabel);
      byId("liveFitScore").textContent = `${overallFit}%`;
      const inlineFit = byId("inlineFitText");
      if (inlineFit) inlineFit.textContent = `${overallFit}%`;

      const circumference = 226.2;
      const offset = circumference - (overallFit / 100) * circumference;
      byId("fitGaugeCircle").style.strokeDashoffset = offset.toFixed(1);

      if (rows !== previousRows) {
        if (previousRows !== undefined || matchList.innerHTML !== rows) matchList.innerHTML = rows;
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
    [gpaSlider, ieltsSlider, budgetSlider].forEach((s) => {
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

    // Localized 6 Workspace Windows (3 top row, 3 bottom row)
    function getWorkspaceWindows(lang) {
      if (lang === "en") {
        return {
          top: [
            {
              tag: "01 // PERSONAL DASHBOARD",
              title: "Unified Command Center",
              metric: "Live Dashboard ↗",
              html: `<img loading="lazy" decoding="async" class="window-thumb-img" src="/landing/flight/dashboard.webp" alt="ScholarBridge Dashboard" />`
            },
            {
              tag: "02 // FULL SCHOLARSHIPS",
              title: "100% Grants & Stipends",
              metric: "Stipendium · DAAD · GKS ↗",
              html: `
                <div style="display:flex;flex-direction:column;gap:7px;font-size:12px">
                  <div style="padding:9px 12px;border-radius:12px;background:rgba(245,208,138,0.12);display:flex;justify-content:space-between">
                    <strong>Danube Scholarship</strong><span style="color:var(--gold)">100% Grant</span>
                  </div>
                  <div style="padding:9px 12px;border-radius:12px;background:rgba(52,211,153,0.12);display:flex;justify-content:space-between">
                    <strong>DAAD Germany</strong><span style="color:var(--emerald)">€934/mo + Tuition</span>
                  </div>
                  <div style="padding:9px 12px;border-radius:12px;background:rgba(56,189,248,0.12);display:flex;justify-content:space-between">
                    <strong>GKS Korea</strong><span style="color:var(--accent)">Airfare + 100%</span>
                  </div>
                </div>
              `
            },
            {
              tag: "03 // AI SOP REVIEW",
              title: "Motivation Essay Critique",
              metric: "Score: 9.1 / 10 ↗",
              html: `
                <div style="display:flex;flex-direction:column;gap:7px;font-size:12px">
                  <div style="padding:9px 12px;border-radius:12px;background:rgba(255,255,255,0.05);display:flex;justify-content:space-between">
                    <span>Clarity of goals &amp; evidence</span><strong style="color:var(--emerald)">9.4 / 10</strong>
                  </div>
                  <div style="padding:9px 12px;border-radius:12px;background:rgba(255,255,255,0.05);display:flex;justify-content:space-between">
                    <span>Programme alignment</span><strong style="color:var(--gold)">8.9 / 10</strong>
                  </div>
                </div>
              `
            }
          ],
          bottom: [
            {
              tag: "04 // AI ADVISOR",
              title: "Scholly AI Grounded Q&A",
              metric: "Official rules only ↗",
              html: `
                <div style="display:flex;flex-direction:column;gap:8px;font-size:12px">
                  <div style="padding:9px 12px;border-radius:12px;background:rgba(255,255,255,0.06)">
                    “Which CS programmes in Germany accept IELTS 7.0?”
                  </div>
                  <div style="padding:9px 12px;border-radius:12px;background:rgba(52,211,153,0.12);color:var(--emerald);display:flex;align-items:center;gap:8px">
                    <img loading="lazy" decoding="async" src="${SCHOLLY_THUMBNAIL}" alt="Scholly" style="width:24px;height:24px" />
                    <span>Compare language and funding requirements in the catalogue.</span>
                  </div>
                </div>
              `
            },
            {
              tag: "05 // WEEKLY ROADMAP",
              title: "Deadline & Document Tracker",
              metric: "14 days left ↗",
              html: `
                <div style="display:flex;flex-direction:column;gap:7px;font-size:12px">
                  <div style="padding:8px 10px;border-radius:10px;background:rgba(255,255,255,0.04);display:flex;justify-content:space-between">
                    <span>● Official transcript translation</span><strong style="color:var(--emerald)">Done</strong>
                  </div>
                  <div style="padding:8px 10px;border-radius:10px;background:rgba(255,255,255,0.04);display:flex;justify-content:space-between">
                    <span>● Stipendium grant cutoff</span><strong style="color:var(--accent)">14d left</strong>
                  </div>
                </div>
              `
            },
            {
              tag: "06 // VISA & DEPARTURE",
              title: "Embassy Interview Practice",
              metric: "F-1 & Schengen ↗",
              html: `
                <div style="padding:12px;border-radius:14px;background:rgba(0,0,0,0.32);font-size:12px">
                  <div style="color:var(--gold);font-family:var(--font-mono);font-size:10.5px;margin-bottom:4px">● EMBASSY QUESTION REHEARSAL</div>
                  <div style="color:#fff;margin-bottom:6px">“Why did you choose TU Munich for your degree?”</div>
                  <div style="color:var(--emerald)">✓ Clear answer · Financial proof verified</div>
                </div>
              `
            }
          ]
        };
      }
      if (lang === "ru") {
        return {
          top: [
            {
              tag: "01 // ЛИЧНЫЙ КАБИНЕТ",
              title: "Главная панель управления",
              metric: "Live Кабинет ↗",
              html: `<img loading="lazy" decoding="async" class="window-thumb-img" src="/landing/flight/dashboard.webp" alt="Панель ScholarBridge" />`
            },
            {
              tag: "02 // ПОЛНЫЕ ГРАНТЫ",
              title: "100% Гранты и стипендии",
              metric: "Stipendium · DAAD · GKS ↗",
              html: `
                <div style="display:flex;flex-direction:column;gap:7px;font-size:12px">
                  <div style="padding:9px 12px;border-radius:12px;background:rgba(245,208,138,0.12);display:flex;justify-content:space-between">
                    <strong>Danube Scholarship</strong><span style="color:var(--gold)">100% Грант</span>
                  </div>
                  <div style="padding:9px 12px;border-radius:12px;background:rgba(52,211,153,0.12);display:flex;justify-content:space-between">
                    <strong>DAAD Германия</strong><span style="color:var(--emerald)">€934/мес + Обучение</span>
                  </div>
                  <div style="padding:9px 12px;border-radius:12px;background:rgba(56,189,248,0.12);display:flex;justify-content:space-between">
                    <strong>GKS Корея</strong><span style="color:var(--accent)">Перелет + 100%</span>
                  </div>
                </div>
              `
            },
            {
              tag: "03 // AI ПРОВЕРКА SOP",
              title: "Анализ мотивационного письма",
              metric: "Оценка: 9.1 / 10 ↗",
              html: `
                <div style="display:flex;flex-direction:column;gap:7px;font-size:12px">
                  <div style="padding:9px 12px;border-radius:12px;background:rgba(255,255,255,0.05);display:flex;justify-content:space-between">
                    <span>Четкость целей и аргументов</span><strong style="color:var(--emerald)">9.4 / 10</strong>
                  </div>
                  <div style="padding:9px 12px;border-radius:12px;background:rgba(255,255,255,0.05);display:flex;justify-content:space-between">
                    <span>Соответствие программе вуза</span><strong style="color:var(--gold)">8.9 / 10</strong>
                  </div>
                </div>
              `
            }
          ],
          bottom: [
            {
              tag: "04 // AI КОНСУЛЬТАНТ",
              title: "Вопросы и ответы Scholly AI",
              metric: "Официальные данные ↗",
              html: `
                <div style="display:flex;flex-direction:column;gap:8px;font-size:12px">
                  <div style="padding:9px 12px;border-radius:12px;background:rgba(255,255,255,0.06)">
                    «Какие IT-программы в Германии доступны с IELTS 7.0?»
                  </div>
                  <div style="padding:9px 12px;border-radius:12px;background:rgba(52,211,153,0.12);color:var(--emerald);display:flex;align-items:center;gap:8px">
                    <img loading="lazy" decoding="async" src="${SCHOLLY_THUMBNAIL}" alt="Scholly" style="width:24px;height:24px" />
                    <span>TU Munich, RWTH Aachen и Saarland — по официальным правилам.</span>
                  </div>
                </div>
              `
            },
            {
              tag: "05 // ПЛАН ПО НЕДЕЛЯМ",
              title: "Контроль дедлайнов и документов",
              metric: "Осталось 14 дней ↗",
              html: `
                <div style="display:flex;flex-direction:column;gap:7px;font-size:12px">
                  <div style="padding:8px 10px;border-radius:10px;background:rgba(255,255,255,0.04);display:flex;justify-content:space-between">
                    <span>● Перевод диплома и оценок</span><strong style="color:var(--emerald)">Готово</strong>
                  </div>
                  <div style="padding:8px 10px;border-radius:10px;background:rgba(255,255,255,0.04);display:flex;justify-content:space-between">
                    <span>● Дедлайн гранта Stipendium</span><strong style="color:var(--accent)">14 дней</strong>
                  </div>
                </div>
              `
            },
            {
              tag: "06 // ВИЗА И ВЫЛЕТ",
              title: "Подготовка к интервью в посольстве",
              metric: "F-1 & Schengen ↗",
              html: `
                <div style="padding:12px;border-radius:14px;background:rgba(0,0,0,0.32);font-size:12px">
                  <div style="color:var(--gold);font-family:var(--font-mono);font-size:10.5px;margin-bottom:4px">● ТРЕНИРОВКА ВОПРОСОВ ПОСОЛЬСТВА</div>
                  <div style="color:#fff;margin-bottom:6px">«Почему вы выбрали именно университет TU Munich?»</div>
                  <div style="color:var(--emerald)">✓ Ответ четкий · Финансовые документы проверены</div>
                </div>
              `
            }
          ]
        };
      }
      return {
        top: [
          {
            tag: "01 // SHAXSIY KABINET",
            title: "Boshqaruv paneli",
            metric: "Boshqaruv paneli ↗",
            html: `<img loading="lazy" decoding="async" class="window-thumb-img" src="/landing/flight/dashboard.webp" alt="ScholarBridge boshqaruv paneli" />`
          },
          {
            tag: "02 // TO‘LIQ GRANTLAR",
            title: "To‘liq grant va stipendiyalar",
            metric: "Stipendium · DAAD · GKS ↗",
            html: `
              <div style="display:flex;flex-direction:column;gap:7px;font-size:12px">
                <div style="padding:9px 12px;border-radius:12px;background:rgba(245,208,138,0.12);display:flex;justify-content:space-between">
                  <strong>Danube Scholarship</strong><span style="color:var(--gold)">100% Grant</span>
                </div>
                <div style="padding:9px 12px;border-radius:12px;background:rgba(52,211,153,0.12);display:flex;justify-content:space-between">
                  <strong>DAAD (Germaniya)</strong><span style="color:var(--emerald)">€934/oy + Kontrakt</span>
                </div>
                <div style="padding:9px 12px;border-radius:12px;background:rgba(56,189,248,0.12);display:flex;justify-content:space-between">
                  <strong>GKS (Koreya)</strong><span style="color:var(--accent)">Aviachipta + 100%</span>
                </div>
              </div>
            `
          },
          {
            tag: "03 // AI SOP TEKSHIRUVI",
            title: "Motivatsion xat tahlili",
            metric: "Baho: 9.1 / 10 ↗",
            html: `
              <div style="display:flex;flex-direction:column;gap:7px;font-size:12px">
                <div style="padding:9px 12px;border-radius:12px;background:rgba(255,255,255,0.05);display:flex;justify-content:space-between">
                  <span>Maqsad va dalillar aniqligi</span><strong style="color:var(--emerald)">9.4 / 10</strong>
                </div>
                <div style="padding:9px 12px;border-radius:12px;background:rgba(255,255,255,0.05);display:flex;justify-content:space-between">
                  <span>Universitetga moslik</span><strong style="color:var(--gold)">8.9 / 10</strong>
                </div>
              </div>
            `
          }
        ],
        bottom: [
          {
            tag: "04 // AI MASLAHATCHI",
            title: "Scholly AI bilan suhbat",
            metric: "Rasmiy ma’lumotlar ↗",
            html: `
              <div style="display:flex;flex-direction:column;gap:8px;font-size:12px">
                <div style="padding:9px 12px;border-radius:12px;background:rgba(255,255,255,0.06)">
                  “IELTS 7.0 bilan Germaniyada qaysi IT dasturlar bor?”
                </div>
                <div style="padding:9px 12px;border-radius:12px;background:rgba(52,211,153,0.12);color:var(--emerald);display:flex;align-items:center;gap:8px">
                  <img loading="lazy" decoding="async" src="${SCHOLLY_THUMBNAIL}" alt="Scholly" style="width:24px;height:24px" />
                  <span>TU Munich, RWTH Aachen va Saarland — rasmiy talablar asosida.</span>
                </div>
              </div>
            `
          },
          {
            tag: "05 // HAFTALIK REJA",
            title: "Muddatlar va hujjatlar",
            metric: "14 kun qoldi ↗",
            html: `
              <div style="display:flex;flex-direction:column;gap:7px;font-size:12px">
                <div style="padding:8px 10px;border-radius:10px;background:rgba(255,255,255,0.04);display:flex;justify-content:space-between">
                  <span>● Diplom va baholar tarjimasi</span><strong style="color:var(--emerald)">Tayyor</strong>
                </div>
                <div style="padding:8px 10px;border-radius:10px;background:rgba(255,255,255,0.04);display:flex;justify-content:space-between">
                  <span>● Stipendium grant dedlayni</span><strong style="color:var(--accent)">14 kun</strong>
                </div>
              </div>
            `
          },
          {
            tag: "06 // VIZA VA PARVOZ",
            title: "Elchixona suhbatiga tayyorgarlik",
            metric: "F-1 & Schengen ↗",
            html: `
              <div style="padding:12px;border-radius:14px;background:rgba(0,0,0,0.32);font-size:12px">
                <div style="color:var(--gold);font-family:var(--font-mono);font-size:10.5px;margin-bottom:4px">● ELCHIXONA SAVOLI MASHQI</div>
                <div style="color:#fff;margin-bottom:6px">“Nega aynan TU Munich universitetini tanladingiz?”</div>
                <div style="color:var(--emerald)">✓ Javob aniq · Moliyaviy hujjat tasdiqlangan</div>
              </div>
            `
          }
        ]
      };
    }

    function renderWin(w) {
      return `
        <article class="ui-window-card liquid-glass">
          <button type="button" class="window-action" data-flight-start
            aria-label="${w.title} · ${I18N[currentLang].cta_create_profile}"></button>
          <div>
            <div class="window-chrome">
              <div class="window-dots">
                <span class="window-dot window-dot--r"></span>
                <span class="window-dot window-dot--y"></span>
                <span class="window-dot window-dot--g"></span>
              </div>
              <span class="window-title-pill">${w.tag}</span>
            </div>
            <div class="window-body">${w.html}</div>
          </div>
          <div class="window-foot">
            <h4>${w.title}</h4>
            <span>${w.metric}</span>
          </div>
        </article>
      `;
    }

    // Only the looping desktop marquee needs a second set. Keep the original
    // buttons mounted when the screen or motion preference changes.
    const staticRows = window.matchMedia("(max-width:1024px), (pointer:coarse), (prefers-reduced-motion:reduce)");
    const rows = [byId("marqueeRowTop"), byId("marqueeRowBottom")];
    function syncMarqueeCopies() {
      for (const row of rows) {
        const copies = row.querySelectorAll('.ui-window-card[aria-hidden="true"]');
        if (staticRows.matches) {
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

    function renderMarqueeWindows(lang) {
      const wins = getWorkspaceWindows(lang);
      rows[0].innerHTML = wins.top.map(renderWin).join("");
      rows[1].innerHTML = wins.bottom.map(renderWin).join("");
      syncMarqueeCopies();
    }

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
      renderMarqueeWindows(lang);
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
    function syncHeadline() {
      clearInterval(headline);
      clearTimeout(headlineSwap);
      byId("heroRotatingWord").classList.remove("is-swapping");
      if (!reduced.matches && !document.hidden) headline = window.setInterval(rotateHeadline, 2900);
    }
    reduced.addEventListener("change", syncHeadline, { signal });
    document.addEventListener("visibilitychange", syncHeadline, { signal });
    syncHeadline();

    // Only animate content as it enters. It remains visible without JS.
    const reveal = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        reveal.unobserve(entry.target);
        if (!reduced.matches) entry.target.classList.add("flight-arrive");
      }
    });
    if (reveal) {
      root.querySelectorAll(".section-header-center, .bento-card, .finale-main-card, .finale-lang-card")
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

    const sections = Array.from(root.querySelectorAll("main > section[id]")).reverse();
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

    const flightPath = byId("scrollFlightCurve");
    const flightActive = byId("scrollFlightActive");
    const flightJet = byId("flightJet");
    let totalLen;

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

      // Read the SVG geometry before changing styles or the altimeter text.
      const wide = window.innerWidth > 1024;
      if (flightMotion.matches && flightPath && flightJet) {
        const firstFrame = totalLen === undefined;
        if (firstFrame) totalLen = flightPath.getTotalLength();
        const drawLen = totalLen * progress;
        const pt = flightPath.getPointAtLength(drawLen);
        const nextPt = flightPath.getPointAtLength(Math.min(totalLen, drawLen + 8));
        const angle = Math.atan2(nextPt.y - pt.y, nextPt.x - pt.x) * (180 / Math.PI);
        const sx = (pt.x / 1440) * window.innerWidth;
        const sy = (pt.y / 900) * window.innerHeight;
        if (firstFrame && flightActive) flightActive.style.strokeDasharray = String(totalLen);
        if (flightActive) flightActive.style.strokeDashoffset = `${Math.max(0, totalLen - drawLen)}`;
        flightJet.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) rotate(${angle.toFixed(1)}deg)`;
      }

      markSection(section);
      const pctInt = Math.round(progress * 100);
      if (wide && pctInt !== lastPercent) {
        altitude.textContent = `${String(pctInt).padStart(3, "0")} %`;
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

    // Subtle Starfield Canvas
    const canvas = byId("constellationCanvas");
    let ctx;
    let stars = 0;
    let pts = [];
    function initCanvas() {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
      pts = Array.from({ length: 28 }, () => ({
        x: Math.random() * canvas.width,
        y: Math.random() * canvas.height,
        vx: (Math.random() - 0.5) * 0.25,
        vy: (Math.random() - 0.5) * 0.25,
        r: Math.random() * 1.5 + 0.6
      }));
    }
    function drawCanvas() {
      if (!ctx || document.hidden) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        p.x += p.vx; p.y += p.vy;
        if (p.x < 0 || p.x > canvas.width) p.vx *= -1;
        if (p.y < 0 || p.y > canvas.height) p.vy *= -1;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(255,255,255,0.5)";
        ctx.fill();
      }

    }
    function syncStars() {
      if (document.hidden || !flightMotion.matches) {
        clearInterval(stars);
        stars = 0;
        return;
      }
      ctx ??= canvas.getContext("2d");
      if (!ctx) return;
      if (!stars || canvas.width !== window.innerWidth || canvas.height !== window.innerHeight) {
        initCanvas();
        drawCanvas();
      }
      if (!stars) stars = window.setInterval(drawCanvas, 100);
    }
    window.addEventListener("resize", syncStars, { signal });
    document.addEventListener("visibilitychange", syncStars, { signal });
    flightMotion.addEventListener("change", () => { syncStars(); requestScroll(); }, { signal });
    syncStars();
    applyLanguage(initialLocale);
    updateScroll();
    function dispose() {
      controller.abort();
      reveal?.disconnect();
      loops?.disconnect();
      clearInterval(stars);
      clearInterval(headline);
      clearTimeout(headlineSwap);
      cancelAnimationFrame(scrollFrame);
      cancelAnimationFrame(fitFrame);
    }
    return { setLanguage: applyLanguage, dispose };
}
