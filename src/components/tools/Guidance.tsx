"use client";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { useText, card, read, useSaved } from "./common";
import { Compass, MapPinned, Timer, FolderCheck, ClipboardCheck } from "lucide-react";
const defaults = { size: "normal", accent: "indigo", still: false, hand: "right", simple: false, lite: false };
const key = (owner: number) => "sb:display:" + owner;
export function Display({ owner }: { owner: number }) {
  const t = useText(),
    [p, S] = useSaved(key(owner), defaults);
  function change(next: Partial<typeof defaults>) {
    S({ ...p, ...next });
    window.dispatchEvent(new Event("sb-display"));
  }
  return (
    <details className="my-3 text-sm">
      <summary className="cursor-pointer py-2 font-semibold">
        {t("Ko‘rinish va Scholly", "Appearance & Scholly", "Оформление и Scholly")}
      </summary>
      <div className="grid gap-3 py-3 sm:grid-cols-2">
        <label>
          Scholly · {t("O‘lcham", "Size", "Размер")}
          <select
            className="sb-field block w-full rounded-control border p-2"
            value={p.size}
            onChange={(e) => change({ size: e.target.value })}
          >
            {[
              ["small", "S"],
              ["normal", "M"],
              ["large", "L"],
            ].map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("Asosiy tugmalar", "Primary buttons", "Основные кнопки")}
          <select
            className="sb-field block w-full rounded-control border p-2"
            value={p.accent}
            onChange={(e) => change({ accent: e.target.value })}
          >
            <option value="indigo">{t("Binafsha-ko‘k","Indigo","Индиго")}</option>
            <option value="blue">{t("Ko‘k","Blue","Синий")}</option>
            <option value="teal">{t("Ko‘kimtir yashil","Teal","Бирюзовый")}</option>
          </select>
        </label>
        <label>
          <input type="checkbox" checked={p.still} onChange={(e) => change({ still: e.target.checked })} />{" "}
          {t("Kamroq harakat", "Reduce motion", "Меньше движения")}
        </label>
        <label>
          <input
            type="checkbox"
            checked={p.hand === "left"}
            onChange={(e) => change({ hand: e.target.checked ? "left" : "right" })}
          />{" "}
          {t("Scholly chapda", "Scholly on left", "Scholly слева")}
        </label>
        <label>
          <input type="checkbox" checked={!!p.lite} onChange={e=>change({lite:e.target.checked})}/>{" "}
          {t("Kam internet · rasmlarni talab bo‘yicha yuklash","Low data · load images on request","Экономия трафика · фото по запросу")}
        </label>
        <label>
          <input type="checkbox" checked={p.simple} onChange={(e) => change({ simple: e.target.checked })} />{" "}
          {t("Sodda bosh sahifa", "Simple dashboard", "Упрощённая главная")}
        </label>
      </div>
    </details>
  );
}
export function QuickStart({ owner }: { owner: number }) {
  const t = useText();
  return (
    <details className="min-w-0">
      <summary className="cursor-pointer py-2 font-semibold">
        <Compass size={16} className="me-1 inline" />
        {t("Tezkor amallar", "Quick actions", "Быстрые действия")}
      </summary>
      <div className="mb-3 grid gap-2 sm:grid-cols-2">
        {[
          ["universities/search", t("Universitet", "University", "Вуз"), MapPinned],
          ["study-plan/tests", t("Sinov testi", "Mock exam", "Пробный тест"), Timer],
          ["materials/documents", t("Hujjatlar", "Documents", "Документы"), FolderCheck],
          ["applications/tracker", t("Arizalar", "Applications", "Заявки"), ClipboardCheck],
        ].map(([id, label, Icon]) => (
          <Button
            key={String(id)}
            variant="outline"
            size="sm"
            onClick={() => window.dispatchEvent(new CustomEvent("sb-start", { detail: id }))}
          >
            <Icon size={15} />
            {String(label)}
          </Button>
        ))}
      </div>
      <Button size="sm" onClick={() => window.dispatchEvent(new CustomEvent("sb-start", { detail: "tour" }))}>
        {t("Sayt bilan tanishish", "Take a guided tour", "Пройти тур")}
      </Button>
      <Display owner={owner} />
    </details>
  );
}
const steps = ["universities/search", "study-plan/tests", "materials/documents", "applications/tracker"];
export function Guidance({ owner, go, routes }: { owner: number; go: (id: string) => void; routes: string[] }) {
  const t = useText(),
    [step, N] = useState(-1);
  const active = steps.filter((x) => routes.includes(x)),
    route = active[step];
  useEffect(() => {
    const el = document.documentElement;
    function sync() {
      const p = read(key(owner), defaults);
      el.dataset.sbSize = p.size;
      el.dataset.sbHand = p.hand;
      el.dataset.sbAccent = p.accent;
      el.toggleAttribute("data-sb-still", p.still);
      el.toggleAttribute("data-sb-simple", p.simple);
      el.toggleAttribute("data-sb-lite",!!p.lite);
    }
    function start(e: Event) {
      const id = (e as CustomEvent<string>).detail;
      if (id === "tour") {
        const first = steps.find((x) => routes.includes(x));
        if (first) {
          go(first);
          N(0);
        }
      } else if (routes.includes(id)) go(id);
    }
    sync();
    window.addEventListener("sb-display", sync);
    window.addEventListener("sb-start", start);
    return () => {
      window.removeEventListener("sb-display", sync);
      window.removeEventListener("sb-start", start);
      for (const name of ["size", "hand", "accent", "still", "simple", "lite"]) el.removeAttribute("data-sb-" + name);
    };
  }, [owner, go, routes]);
  useEffect(() => {
    if (!route) return;
    let node: HTMLElement | null = null;
    function focus() {
      const current = document.querySelector<HTMLElement>('[data-guide="' + route + '"] :is(button,summary)');
      if (current && current !== node) {
        node?.removeAttribute("data-sb-focus");
        node = current;
        node.setAttribute("data-sb-focus", "");
        node.scrollIntoView({ block: "center" });
        node.focus({ preventScroll: true });
      }
    }
    const observer = new MutationObserver(focus);
    observer.observe(document.body, { subtree: true, childList: true });
    focus();
    function keydown(e: KeyboardEvent) {
      if (e.key === "Escape") N(-1);
    }
    window.addEventListener("keydown", keydown);
    return () => {
      node?.removeAttribute("data-sb-focus");
      observer.disconnect();
      window.removeEventListener("keydown", keydown);
    };
  }, [route]);
  if (!route) return null;
  return (
    <aside
      role="region"
      className={card + " fixed inset-x-3 bottom-24 z-40 mx-auto max-w-sm shadow-xl sm:start-auto sm:end-6"}
    >
      <b>
        Scholly · {step + 1}/{active.length}
      </b>
      <p>
        {
          [
            t(
              "Xaritani ochib, shahar tanlang. Universitet nomi uning sahifasini ochadi.",
              "Open the map, choose a city and select a university.",
              "Откройте карту, выберите город и вуз.",
            ),
            t(
              "Mashq vositalarini oching. Sinov imtihoni va taqvim shu yerda.",
              "Expand practice tools to find mocks and the calendar.",
              "Раскройте тренировки для тестов и календаря.",
            ),
            t(
              "Tanlangan rasm matnini o‘qish yoki bir nechta hujjatni ZIP qilish mumkin.",
              "Scan an image or pack selected files in a ZIP.",
              "Распознайте изображение или соберите ZIP.",
            ),
            t(
              "Bu yerda arizangizni CV va esse bilan solishtiring.",
              "Check the application against your CV and essay.",
              "Сверьте заявку с резюме и эссе.",
            ),
          ][steps.indexOf(route)]
        }
      </p>
      <div className="flex gap-2">
        <Button variant="ghost" onClick={() => N(-1)}>
          {t("Yopish", "Close", "Закрыть")}
        </Button>
        {active[step + 1] && (
          <Button
            onClick={() => {
              go(active[step + 1]);
              N(step + 1);
            }}
          >
            {t("Keyingi", "Next", "Далее")} →
          </Button>
        )}
      </div>
    </aside>
  );
}
