"use client";

import { createContext, useContext, useId, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { Check, Columns2, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import type { Locale } from "@/i18n/config";
import type { ComparisonRow } from "./ComparisonChart";
import styles from "./PublicCatalogCompare.module.css";

const Chart = dynamic(() => import("./ComparisonChart").then(module => module.ComparisonChart));
type Item = ComparisonRow & { values: string[]; href: string | null };
type Selection = { items: Item[]; toggle: (item: Item) => void; compare: string };
const CompareContext = createContext<Selection | null>(null);
const noUpdates = () => () => {};
const labels = {
  en: { compare: "Compare", open: "Compare side by side", clear: "Clear", close: "Close", remove: "Remove", field: "Field", website: "Official source", next: "Select one more to compare", scroll: "Scroll across for more" },
  uz: { compare: "Solishtirish", open: "Yonma-yon solishtirish", clear: "Tozalash", close: "Yopish", remove: "Olib tashlash", field: "Ko‘rsatkich", website: "Rasmiy manba", next: "Solishtirish uchun yana birini tanlang", scroll: "Qolganlarini ko‘rish uchun yon tomonga suring" },
  ru: { compare: "Сравнить", open: "Сравнить рядом", clear: "Сбросить", close: "Закрыть", remove: "Убрать", field: "Параметр", website: "Официальный источник", next: "Выберите ещё один вариант", scroll: "Прокрутите в сторону для сравнения" },
};

export function PublicCatalogCompare({ locale, fields, children }: { locale: Locale; fields: string[]; children: ReactNode }) {
  const copy = labels[locale];
  const [items, setItems] = useState<Item[]>([]);
  const [open, setOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  const toggle = (item: Item) => setItems(current => current.some(entry => entry.id === item.id)
    ? current.filter(entry => entry.id !== item.id)
    : current.length < 4 ? [...current, item] : current);
  return (
    <CompareContext.Provider value={{ items, toggle, compare: copy.compare }}>
      {children}
      {items.length > 0 && (
        <div className={styles.tray}>
          <span className={styles.count} aria-live="polite">{items.length} / 4
            {items.length === 1 && <span className="sr-only"> {copy.next}</span>}
          </span>
          <div className={styles.picks}>
            {items.map(item => (
              <Button variant="unstyled" key={item.id} onClick={() => toggle(item)} title={item.title}
                aria-label={`${copy.remove} · ${item.title}`}><span>{item.title}</span><X aria-hidden size={14} /></Button>
            ))}
          </div>
          <Button variant="primary" data-compare-open="" disabled={items.length < 2}
            onClick={() => { setOpen(true); dialog.current?.showModal(); }}>
            <Columns2 size={16} aria-hidden />{items.length === 1 ? copy.next : copy.open}
          </Button>
          <Button variant="ghost" onClick={() => setItems([])}>{copy.clear}</Button>
        </div>
      )}
      <dialog ref={dialog} aria-labelledby={heading} className={styles.dialog} onClose={() => setOpen(false)}>
        <header>
          <h2 id={heading}>{copy.open}</h2>
          <form method="dialog"><Button variant="ghost" type="submit" aria-label={copy.close}><span>{copy.close}</span><X aria-hidden size={18} /></Button></form>
        </header>
        {open && (
          <div className={styles.body}>
            <Chart items={items} locale={locale} />
            <p className={styles.hint}>{copy.scroll} ↔</p>
            <div className={styles.region} tabIndex={0} role="region" aria-label={copy.open}>
              <table>
                <thead><tr><th scope="col">{copy.field}</th>{items.map(item => <th scope="col" key={item.id}>{item.title}</th>)}</tr></thead>
                <tbody>
                  {fields.map((field, index) => (
                    <tr key={field} data-different={new Set(items.map(item => item.values[index])).size > 1}>
                      <th scope="row">{field}</th>
                      {items.map(item => <td key={item.id}>{item.values[index] || "—"}</td>)}
                    </tr>
                  ))}
                  <tr><th scope="row">{copy.website}</th>
                    {items.map(item => <td key={item.id}>{item.href ? <a href={item.href} target="_blank" rel="noopener noreferrer">{copy.website} ↗</a> : "—"}</td>)}
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        )}
      </dialog>
    </CompareContext.Provider>
  );
}

export function PublicCompareButton({ item }: { item: Item }) {
  const context = useContext(CompareContext);
  const hydrated = useSyncExternalStore(noUpdates, () => true, () => false);
  if (!context) return null;
  const selected = context.items.some(entry => entry.id === item.id);
  return (
    <Button variant="unstyled" className={styles.control}
      aria-pressed={selected} disabled={!hydrated || (!selected && context.items.length >= 4)} onClick={() => context.toggle(item)}>
      {selected ? <Check size={15} aria-hidden /> : <Columns2 size={15} aria-hidden />}{context.compare}
    </Button>
  );
}
