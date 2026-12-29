import { translatedProgrammeIds } from "@/lib/catalogueProgrammeSearch.server";
import { translatedAwardIds } from "@/lib/catalogueAwardSearch.server";
import { catalogueLanguage } from "@/lib/catalogueTranslation.server";
import {observeSearch} from "@/lib/searchMetrics";
import { searchText, textFilter } from "@/lib/searchText";
import {resolveDocumentStatuses} from "@/lib/documentReviews.server";
import {privateNoStoreJson} from "@/lib/apiResponse";
import { and, desc, eq, ilike, inArray, or, sql, type Column, type GetColumnData, type SQL, type SQLWrapper } from "drizzle-orm";
import { db } from "@/db";
import {
  applications,
  courses,
  essayVersions,
  journeyDeadlines,
  scholarships,
  studentActivities,
  successStories,
  universities,
  universityPrograms,
  userDocuments,
} from "@/db/schema";
import { guardStudent, serverError } from "@/lib/journey/api";
import { NAV_SECTIONS } from "@/lib/navSections";
import { localeFromRequest } from "@/lib/engineText";
import { localizeCity, localizeCountry, localizeDegreeLevel, localizeProgramName, localizeScholarshipProvider } from "@/lib/catalogLocalizer";

export const dynamic = "force-dynamic";

// JSON aggregation bypasses Drizzle's column-name mapping. Alias every scalar
// explicitly, including the date strings needed for document verification.
function hits<T extends Record<string, Column>>(columns: T) {
  const fields = Object.entries(columns).map(([name, column]) => [name, sql`${column}`.as(name)]);
  return db.select(Object.fromEntries(fields) as {
    [K in keyof T]: SQL.Aliased<GetColumnData<T[K]>>;
  });
}

// One pool checkout and one consistent snapshot across the bounded lists.
// Keep predicates, per-list limits and types on the individual query builders.
async function searchGroups<T extends Record<string, SQLWrapper & PromiseLike<unknown[]>>>(queries: T) {
  type Groups = { [K in keyof T]: Awaited<T[K]> };
  const lists = Object.entries(queries).map(([name, query]) =>
    sql`(select coalesce(json_agg(hit), '[]'::json) from (${query.getSQL()}) as hit) as ${sql.identifier(name)}`
  );
  const { rows } = await db.execute<Groups>(sql`select ${sql.join(lists, sql`, `)}`);
  return rows[0];
}

/**
 * GET /api/search?q=&profileId= — the global command search (spec §34).
 *
 * Finds the things a student actually has, not just the sidebar:
 *   Features · Universities · Programs · Scholarships · Applications · Tasks ·
 *   Documents · Stories · Courses
 *
 * EVERY result is scoped to the caller. The id in the query is checked against
 * the signed session cookie, and every student-scoped query filters on
 * `profile_id` — one student can never see another student's application or
 * document through search.
 */
import {measuredPage} from "@/db/performance";
export async function GET(req: Request) {
  return measuredPage("search",()=>readPage(req));
}
async function readPage(req: Request) {
  const { searchParams } = new URL(req.url);
  const q = (searchParams.get("q") ?? "").trim().slice(0, 200);
  const locale = localeFromRequest(req);
  const g = await guardStudent(req, searchParams.get("profileId"));
  if (!g.ok) return g.response;
  const { profileId } = g.value;

  try {
    // Features first — they are always available and are what a newcomer
    // searching in their own words ("viza", "grant", "insho") needs most.
    // Each destination is listed, and so is every tab inside it, so the old
    // feature names (Answer Vault, Test Planner, My Chances) still land on the
    // right tab instead of the top of a hub.
    const features = [
      ...NAV_SECTIONS.filter((s) => s.id !== "profile").map((s) => ({
        kind: "feature" as const,
        id: s.id,
        title: s.label,
        subtitle: s.description,
        group: s.group,
        tab: s.id,
      })),
      ...NAV_SECTIONS.flatMap((s) =>
        s.panes.map((p) => ({
          kind: "feature" as const,
          id: `${s.id}/${p.id}`,
          title: `${s.label} — ${p.label}`,
          subtitle: p.description,
          group: s.group,
          tab: `${s.id}/${p.id}`,
        }))
      ),
    ];

    if (q.length < 2) {
      return privateNoStoreJson({ query: q, results: features.slice(0, 12), counts: { features: features.length } });
    }

    // Limit only after applying token boundaries in each SQL subquery.
    // Regex syntax comes from this fixed expression, never from the user's input.
    const normalized = searchText(q);
    const code = /^[a-z]{2,3}$/.test(normalized) && /^[a-z.\s]+$/i.test(q) ? normalized : null;
    const literal = (code ?? q).replace(/[\\%_]/g, "\\$&");
    const like = `%${literal}%`;
    const matches = (column: Column) => code
      ? sql`${column} ~* ${"(^|[^[:alnum:]])" + code + "($|[^[:alnum:]])"}`
      : ilike(column, like);
    const matchFeature = textFilter(q);
    const found: {
      kind: string; site?:string; universityId?: number;
      id: string | number;
      title: string;
      subtitle: string;
      group: string;
      tab: string;
    }[] = [];

    const featureHits = features.filter(
      (f) => matchFeature(`${f.title} ${f.subtitle}`)
    );
    found.push(...featureHits);

    const [awardIds, programmeIds] = await Promise.all([
      translatedAwardIds(locale, normalized), translatedProgrammeIds(locale, normalized),
    ]);
    const { unis: matchedUnis, programs, schs, apps, docs, stories, courseRows, tasks, activities, essays } = await searchGroups({
      unis: hits({ site:universities.websiteUrl, id: universities.id, name: universities.name, shortName: universities.shortName, country: universities.country, city: universities.city })
        .from(universities)
        .where(and(eq(universities.isActive, true), or(matches(universities.name), matches(universities.shortName), matches(universities.city), matches(universities.country))))
        .orderBy(sql`case when ${ilike(universities.shortName, literal)} then 0 when ${ilike(universities.name, literal + "%")} then 1 else 2 end`, universities.worldRanking, universities.id)
        .limit(6),
      programs: hits({
        id: universityPrograms.id, name: universityPrograms.name,
        universityId: universityPrograms.universityId, school: universities.name, degree: universityPrograms.degree,
      }).from(universityPrograms)
        .innerJoin(universities, eq(universities.id, universityPrograms.universityId))
        .where(and(eq(universities.isActive, true), eq(universityPrograms.isActive, true),
          or(matches(universityPrograms.name), matches(universityPrograms.field),
            programmeIds.length ? inArray(universityPrograms.id, programmeIds) : undefined)))
        .orderBy(sql`case when ${ilike(universityPrograms.name, literal)} then 0 else 1 end`, universities.worldRanking, universityPrograms.id)
        .limit(5),
      schs: hits({ id: scholarships.id, title: scholarships.title, provider: scholarships.provider, country: scholarships.country })
        .from(scholarships)
        .where(and(eq(scholarships.isActive, true), or(
          matches(scholarships.title), matches(scholarships.provider), matches(scholarships.country),
          awardIds.length ? inArray(scholarships.id, awardIds) : undefined,
        )))
        .limit(6),
      apps: hits({ id: applications.id, universityName: applications.universityName, programName: applications.programName })
        .from(applications)
        .where(
          and(
            eq(applications.profileId, profileId),
            or(matches(applications.universityName), matches(applications.programName))
          )
        )
        .orderBy(desc(applications.updatedAt))
        .limit(6),
      docs: hits({
        // Include every field bound by documentIdentity, never the file content.
        id: userDocuments.id, title: userDocuments.title, status: userDocuments.status,
        docType: userDocuments.docType, verificationNote: userDocuments.verificationNote,
        fileUrl: userDocuments.fileUrl, fileName: userDocuments.fileName,
        fileSizeBytes: userDocuments.fileSizeBytes, mimeType: userDocuments.mimeType,
        expiresAt: userDocuments.expiresAt, issuedAt: userDocuments.issuedAt,
      })
        .from(userDocuments)
        .where(and(eq(userDocuments.profileId, profileId), matches(userDocuments.title)))
        .limit(6),
      stories: hits({ id: successStories.id, admittedUniversity: successStories.admittedUniversity, major: successStories.major })
        .from(successStories)
        .where(
          and(
            eq(successStories.status, "published"),
            or(matches(successStories.admittedUniversity), matches(successStories.major))
          )
        )
        .limit(6),
      courseRows: hits({ id: courses.id, title: courses.title, description: courses.description })
        .from(courses)
        .where(and(eq(courses.isPublished, true), matches(courses.title)))
        .limit(4),
      tasks: hits({ id: journeyDeadlines.id, title: journeyDeadlines.title, kind: journeyDeadlines.kind })
        .from(journeyDeadlines)
        .where(and(eq(journeyDeadlines.profileId, profileId), matches(journeyDeadlines.title)))
        .limit(5),
      activities: hits({ id: studentActivities.id, title: studentActivities.title, category: studentActivities.category })
        .from(studentActivities)
        .where(and(eq(studentActivities.profileId, profileId), matches(studentActivities.title)))
        .limit(5),
      essays: hits({ id: essayVersions.id, title: essayVersions.title, essayType: essayVersions.essayType })
        .from(essayVersions)
        .where(and(eq(essayVersions.profileId, profileId), matches(essayVersions.title)))
        .limit(5),
    });

    const exact = matchedUnis.filter(u => [u.shortName, u.name, u.name.replace(/\s*\([^()]+\)\s*$/, "")]
      .some(value => value && searchText(value) === normalized));
    const unis = exact.length ? exact : matchedUnis;
    // Only public results. A search can also return essays, drafts and files,
    // whose contents must remain completely outside the translation service.
    const language = await catalogueLanguage(locale, { schoolCard: unis, programmeCard: programs, awardCard: schs });
    const label = (en: string, uz: string, ru: string) => ({ en, uz, ru })[locale];
    for (const u of unis)
      // The row id travels on the `scholarbridge:focus-record` event, so the
      // tab stays a real section id the sidebar already understands.
      found.push({ kind: "university", site:u.site, id: u.id, title: u.name, subtitle: `${language.text(u.city, localizeCity(u.city, locale))}, ${localizeCountry(u.country, locale)}`, group: "explore", tab: "universities/search" });
    for (const p of programs)
      found.push({ kind: "program", id: p.id, universityId: p.universityId, title: language.programme(p.name, localizeProgramName(p.name, locale)),
        subtitle: [p.school, localizeDegreeLevel(p.degree, locale)].filter(Boolean).join(" · "), group: "explore", tab: "universities/search" });
    for (const s of schs)
      found.push({ kind: "scholarship", id: s.id, title: language.text(s.title), subtitle: `${language.text(s.provider, localizeScholarshipProvider(s.provider, locale))} · ${localizeCountry(s.country, locale)}`, group: "explore", tab: "scholarships/browse" });
    for (const a of apps)
      found.push({ kind: "application", id: a.id, title: a.universityName || label("Application", "Ariza", "Заявка"), subtitle: a.programName ?? label("Your application", "Arizangiz", "Ваша заявка"), group: "applications", tab: "applications/workspace" });
    for (const d of await resolveDocumentStatuses(docs))
      found.push({ kind: "document", id: d.id, title: d.title, subtitle: `${d.docType} · ${d.status}`, group: "applications", tab: "materials/documents" });
    for (const s of stories)
      found.push({ kind: "story", id: s.id, title: s.admittedUniversity, subtitle: s.major ?? label("Admission story", "Qabul tarixi", "История поступления"), group: "plan", tab: "profile/stories" });
    for (const c of courseRows)
      found.push({ kind: "course", id: c.id, title: c.title, subtitle: c.description ?? label("Course", "Kurs", "Курс"), group: "help", tab: "community/courses" });
    for (const t of tasks)
      found.push({ kind: "task", id: t.id, title: t.title, subtitle: t.kind, group: "applications", tab: "tasks/tasks" });
    for (const a of activities)
      found.push({ kind: "activity", id: a.id, title: a.title, subtitle: a.category, group: "plan", tab: "profile/activities" });
    for (const e of essays)
      found.push({ kind: "essay", id: e.id, title: e.title || e.essayType, subtitle: label("Essay", "Insho", "Эссе"), group: "applications", tab: "materials/essays" });

    observeSearch("global",q,found.length);
    return privateNoStoreJson({
      query: q,
      results: found.slice(0, 30),
      counts: {
        features: featureHits.length,
        universities: unis.length,
        programs: programs.length,
        scholarships: schs.length,
        applications: apps.length,
        documents: docs.length,
        stories: stories.length,
        courses: courseRows.length,
        tasks: tasks.length,
        activities: activities.length,
        essays: essays.length,
      },
    });
  } catch (err) {
    return serverError("search GET", err);
  }
}
