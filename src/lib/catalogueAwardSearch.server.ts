import type { Locale } from "@/i18n/config";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { scholarships } from "@/db/schema";
import { catalogueLanguage } from "./catalogueTranslation.server";
import { localizeScholarshipProvider } from "./catalogLocalizer";
import { hasTerm, searchText } from "./searchText";

type Awards = ReadonlyArray<Pick<typeof scholarships.$inferSelect, "id" | "title" | "provider">>;
type Labels = Map<number, string>;
type Index = { until: number; labels: Promise<Labels> };
// The keys are the active public snapshot, never the request, student or query.
// Shared requests wait for the same indexed read. Refresh after a short delay
// so translations added to a previously unseen title can also be searched.
const indexes = new WeakMap<Awards, Partial<Record<Locale, Index>>>();

async function readLabels(rows: Awards, locale: Locale): Promise<Labels> {
  const raw = rows.map(({ title, provider }) => ({ title, provider }));
  const language = await catalogueLanguage(locale, { awardCard: raw }, { readOnly: true });
  const labels: Labels = new Map();
  for (const row of rows) {
    const title = language.text(row.title);
    const provider = language.text(row.provider, localizeScholarshipProvider(row.provider, locale));
    const extra = searchText([title !== row.title && title, provider !== row.provider && provider].filter(Boolean).join(" "));
    if (extra) labels.set(row.id, " " + extra + " ");
  }
  return labels;
}

export function awardLabels(rows: Awards, locale: Locale) {
  const group = indexes.get(rows) ?? {};
  const hit = group[locale];
  if (hit && hit.until > Date.now()) return hit.labels;
  const labels = readLabels(rows, locale).catch(() => {
    if (group[locale]?.labels === labels) delete group[locale];
    return new Map<number, string>();
  });
  group[locale] = { labels, until: Date.now() + 60_000 };
  indexes.set(rows, group);
  return labels;
}

// The SQL search still checks activity, permissions and applies its own limit.
// Only translated public aliases are candidates. Never send a student query
// to the translator or retain it in the index.
const latest: Partial<Record<Locale, Index>> = {};
function currentLabels(locale: Locale) {
  const hit = latest[locale];
  if (hit && hit.until > Date.now()) return hit.labels;
  // A keystroke must not read the revision or programme facts on every call.
  // Reuse the public labels briefly. The final SQL checks activity even if
  // a catalogue edit made this list of candidate IDs stale.
  // This narrow query does not build or freeze the browse snapshot. A student
  // opening search should never have to load award histories, facts or scores.
  const labels = db.select({
    id: scholarships.id, title: scholarships.title, provider: scholarships.provider,
  }).from(scholarships).where(eq(scholarships.isActive, true))
    .then(rows => readLabels(rows, locale));
  latest[locale] = { labels, until: Date.now() + 30_000 };
  return labels;
}

export async function translatedAwardIds(locale: Locale, normalized: string) {
  if (!normalized) return [];
  const words = normalized.split(" ");
  const result: number[] = [];
  try {
    const labels = await currentLabels(locale);
    for (const [id, haystack] of labels) {
      if (words.every(word => hasTerm(haystack, word))) result.push(id);
      if (result.length === 6) break;
    }
  } catch {
    delete latest[locale];
    // Original-language SQL search remains available during a cache outage.
  }
  return result;
}
