"use client";

import Link, { useLinkStatus } from "next/link";
import { useState, type ComponentProps } from "react";
import { useTranslations } from "next-intl";
import styles from "./PublicCatalogLink.module.css";

function Loading() {
  const t = useTranslations("common");
  return <span className={styles.pending} role="status"><span className="sr-only">{t("loading")}</span></span>;
}

function NavigationFeedback() {
  const { pending } = useLinkStatus();
  return pending ? <Loading /> : null;
}

/** A catalogue can contain dozens of links. Only warm a specific profile
 * after deliberate interest. Scrolling or tabbing across a list stays cheap. */
export function PublicCatalogLink({ href, children, ...props }: Omit<ComponentProps<typeof Link>, "prefetch" | "href"> & { href: string }) {
  const [intent, setIntent] = useState<string | null>(null);
  function consider(link: HTMLAnchorElement, selector: string) {
    if (intent === href || !/^\/(universities|scholarships)\/\d+$/.test(href)) return;
    window.setTimeout(() => {
      if (link.isConnected && link.matches(selector)) setIntent(href);
    }, 220);
  }
  return (
    <Link {...props} href={href} prefetch={intent === href}
      onPointerEnter={event => {
        if (event.pointerType === "mouse") consider(event.currentTarget, ":hover");
      }}
      onFocus={event => consider(event.currentTarget, ":focus-visible")}>
      {children}
      <NavigationFeedback />
    </Link>
  );
}
