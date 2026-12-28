"use client";

import Image from "next/image";
import { PublicCatalogLink as Link } from "./PublicCatalogLink";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useLocaleContext } from "@/i18n/LocaleProvider";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { ThemeToggle } from "@/components/ThemeToggle";
import styles from "./PublicCatalogHeader.module.css";

const shortLabels = {
  en: ["Universities", "Scholarships", "Features"],
  uz: ["Universitetlar", "Grantlar", "Imkoniyatlar"],
  ru: ["Вузы", "Стипендии", "Функции"],
};

/** Keep all three destinations in view, including on a 320px phone. */
export function PublicCatalogHeader() {
  const pathname = usePathname();
  const router = useRouter();
  const meta = useTranslations("meta");
  const nav = useTranslations("nav");
  const catalog = useTranslations("publicCatalog");
  const features = useTranslations("publicFeatures");
  const { locale } = useLocaleContext();
  const [universities, scholarships, tools] = shortLabels[locale];

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 shadow-xs backdrop-blur-sm">
      <div className={styles.bar}>
        <Link href="/" aria-label={meta("appName")} className={styles.brand}>
          <Image src="/landing/flight/logo.webp" alt="" width={32} height={32} unoptimized />
          <span>{meta("appName")}</span>
        </Link>
        <div className={styles.controls}>
          <LanguageSwitcher compact onLocaleChange={() => router.refresh()} />
          <ThemeToggle />
        </div>
        <nav aria-label={catalog("catalogNavigation")}>
          <Link href="/universities" aria-current={pathname.startsWith("/universities") ? "page" : undefined}>
            <span>{nav("universities")}</span><span>{universities}</span>
          </Link>
          <Link href="/scholarships" aria-current={pathname.startsWith("/scholarships") ? "page" : undefined}>
            <span>{nav("scholarships")}</span><span>{scholarships}</span>
          </Link>
          <Link href="/features" aria-current={pathname === "/features" ? "page" : undefined}>
            <span>{features("navLabel")}</span><span>{tools}</span>
          </Link>
        </nav>
      </div>
    </header>
  );
}
