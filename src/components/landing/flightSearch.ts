import type copy from "./flight-copy.json";

type Labels = (typeof copy)["en"];
type Destination = { name: string; href: string; category: "school" | "all" | "award" | "example" };

function destinations(rows: unknown, query: string, labels: Labels) {
  const choices: Destination[] = [];
  if (Array.isArray(rows)) {
    for (const row of rows.slice(0, 4)) {
      if (Number.isSafeInteger(row?.id) && row.id > 0 && typeof row.name === "string" && row.name.trim()) {
        choices.push({ name: row.name, href: "/universities/" + row.id, category: "school" });
      }
    }
  }
  const search = new URLSearchParams({ search: query });
  choices.push(
    { name: labels.search_all, href: "/universities?" + search, category: "all" },
    { name: labels.search_awards, href: "/scholarships?" + search, category: "award" },
  );
  return choices;
}

/**
 * Enhance the public GET form only after hydration. The form and the two
 * catalogues work independently of the optional name lookup.
 */
export function mountFlightSearch(root: HTMLElement, signal: AbortSignal, labels: () => Labels) {
  const form = root.querySelector<HTMLFormElement>(".campus-search")!;
  const input = form.querySelector<HTMLInputElement>("input")!;
  const list = form.querySelector<HTMLElement>("[role=listbox]")!;
  input.setAttribute("role", "combobox");
  input.setAttribute("aria-controls", list.id);
  input.setAttribute("aria-autocomplete", "list");
  input.setAttribute("aria-expanded", "false");

  let timer = 0;
  let request: AbortController | undefined;
  let active = -1;
  let composing = false;

  function cancelLookup() {
    window.clearTimeout(timer);
    request?.abort();
    request = undefined;
    list.removeAttribute("aria-busy");
  }

  function clearSelection() {
    list.children[active]?.removeAttribute("aria-selected");
    active = -1;
    input.removeAttribute("aria-activedescendant");
  }

  function close() {
    cancelLookup();
    clearSelection();
    list.hidden = true;
    input.setAttribute("aria-expanded", "false");
  }

  // A phone keyboard can shrink the visible viewport without resizing the page.
  // Move only when typing would leave less than two rows below the field.
  const viewport = window.visualViewport;
  function makeRoom() {
    if (!viewport || viewport.scale !== 1 || document.activeElement !== input || list.hidden) return;
    const bounds = form.getBoundingClientRect();
    const room = Math.floor(viewport.height + viewport.offsetTop - bounds.bottom - 24);
    const lift = Math.min(Math.max(0, bounds.top - viewport.offsetTop - 86), Math.max(0, 220 - room));
    if (lift > 0) window.scrollBy({ top: lift, behavior: "instant" });
    list.style.setProperty("--visible-room", Math.max(64, Math.floor(room + lift)) + "px");
  }
  viewport?.addEventListener("resize", makeRoom, { signal });

  function show(choices: Destination[]) {
    clearSelection();
    list.replaceChildren(...choices.map(({ name, href, category }, index) => {
      const option = document.createElement("a");
      option.id = "campus-result-" + index;
      option.href = href;
      option.setAttribute("role", "option");
      option.tabIndex = -1;
      option.dataset.category = category;
      option.textContent = name;
      return option;
    }));
    const preview = choices[0]?.category === "example";
    list.toggleAttribute("data-examples", preview);
    list.setAttribute("aria-label", preview ? labels().quick_title : labels().search_choices);
    if (preview) list.dataset.heading = labels().quick_title;
    const opening = list.hidden;
    list.hidden = false;
    list.scrollTop = 0;
    if (opening) makeRoom();
    input.setAttribute("aria-expanded", "true");
  }

  function examples() {
    const copy = labels();
    // Real catalogue links, without a lookup or any personal search history.
    show([
      { name: copy.quick_cs, href: "/universities?" + new URLSearchParams({ search: copy.quick_cs }), category: "example" },
      { name: copy.quick_global, href: "/scholarships?coverage=full", category: "example" },
      { name: copy.quick_location, href: "/universities?country=Germany", category: "example" },
      { name: copy.quick_tech, href: "/universities?search=ETH+Zurich", category: "example" },
      { name: copy.quick_nus, href: "/universities?search=NUS", category: "example" },
    ]);
  }

  // Start with the campuses already on the page. While the request is in
  // flight or offline, a matching photo and a matching suggestion lead to the
  // same profile. The live list replaces this preview before keyboard selection.
  const featured = Array.from(root.querySelectorAll<HTMLAnchorElement>(".campus-link"), link => {
    const label = link.querySelector("strong")?.textContent?.trim() ?? "";
    const id = Number(link.getAttribute("href")?.match(/^\/universities\/(\d+)$/)?.[1]);
    const name = label === "MIT" ? "Massachusetts Institute of Technology (MIT)" : label;
    return { name, id, words: name.toLowerCase().split(/[^a-z]+/).filter(Boolean) };
  });
  function lookup() {
    cancelLookup();
    const query = input.value.trim();
    if (composing) return close();
    if (!query) return examples();
    // Keep both submit destinations available on slow/offline connections.
    const terms = query.toLowerCase().replaceAll(".", "").split(/\s+/);
    const preview = query.length >= 3 && terms.some(word => word.length >= 3 && word !== "university" && word !== "of")
      ? featured.filter(row => terms.every(term => row.words.some(word => word.startsWith(term))))
      : [];
    show(destinations(preview, query, labels()));
    if (query.length < 2) return;
    timer = window.setTimeout(async () => {
      const current = new AbortController();
      request = current;
      list.setAttribute("aria-busy", "true");
      const timeout = window.setTimeout(() => current.abort(), 4000);
      try {
        const params = new URLSearchParams({ view: "suggest", term: query });
        const response = await fetch("/api/universities?" + params, { signal: current.signal });
        if (!response.ok) return;
        const { suggestions } = await response.json();
        if (request !== current || current.signal.aborted || active !== -1 || input.value.trim() !== query) return;
        if (Array.isArray(suggestions)) show(destinations(suggestions, query, labels()));
      } catch {
        // No suggestions are required to submit the search.
      } finally {
        clearTimeout(timeout);
        if (request === current) {
          request = undefined;
          list.removeAttribute("aria-busy");
        }
      }
    }, 190);
  }

  input.addEventListener("compositionstart", () => { composing = true; close(); }, { signal });
  input.addEventListener("compositionend", () => { composing = false; lookup(); }, { signal });
  input.addEventListener("input", lookup, { signal });
  input.addEventListener("click", () => {
    if (list.hidden) lookup();
  }, { signal });
  input.addEventListener("focus", lookup, { signal });
  input.addEventListener("keydown", event => {
    if (composing || event.isComposing) return;
    if (event.key === "Tab") close();
    else if (event.key === "Escape" && !list.hidden) {
      event.preventDefault();
      close();
    } else if (event.key === "Enter" && active !== -1) {
      event.preventDefault();
      (list.children[active] as HTMLAnchorElement).click();
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (list.hidden) lookup();
      if (list.hidden) return;
      event.preventDefault();
      // Freeze this list while navigating so a late response cannot change the target of Enter.
      cancelLookup();
      const n = list.children.length;
      const next = event.key === "ArrowDown" ? (active + 1) % n : active <= 0 ? n - 1 : active - 1;
      clearSelection();
      active = next;
      const item = list.children[active];
      input.setAttribute("aria-activedescendant", item.id);
      item.setAttribute("aria-selected", "true");
      item.scrollIntoView({ block: "nearest", behavior: "instant" });
    }
  }, { signal });
  list.addEventListener("pointerdown", () => cancelLookup(), { signal });
  list.addEventListener("click", close, { signal });
  form.addEventListener("submit", close, { signal });
  const leave = (event: Event) => {
    if (!list.hidden && event.target instanceof Node && !form.contains(event.target)) close();
  };
  document.addEventListener("pointerdown", leave, { signal });
  document.addEventListener("focusin", leave, { signal });
  signal.addEventListener("abort", cancelLookup, { once: true });
  return () => {
    input.placeholder = labels().search_hint;
    if (!list.hidden || (document.activeElement === input && input.value.trim())) lookup();
  };
}
