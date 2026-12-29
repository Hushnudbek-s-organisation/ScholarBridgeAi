import { readFileSync, writeFileSync } from "node:fs";
import { db, pool } from "@/db";
import { appConfig, savedScholarships, scholarships, studentProfiles, universities, userDocuments, courses, courseModules, lessons, auditLogs, universityPrograms, sources, universityRankings } from "@/db/schema";
import { catalogueKey } from "@/lib/catalogueTranslationText.server";
import { catalogueSamples } from "./catalogueSamples";
import { hashPassword } from "@/lib/password";

async function main() {
  const target = new URL(process.env.DATABASE_URL!);
  if (target.hostname !== "127.0.0.1" || !/^\/sb_e2e_\d+$/.test(target.pathname)) throw new Error("Use a disposable browser test database");
  await pool.query(readFileSync("supabase/add_google_sign_in.sql", "utf8"));
  if(process.env.E2E_CONTINUATION_SCHEMA==="1")await(await import("./continuation-schema")).continuationFixtureSchema();
  for (const [text, uz, ru] of catalogueSamples) {
    await pool.query("INSERT INTO public.catalogue_translations (source_hash,uz,ru) VALUES ($1,$2,$3)", [catalogueKey(text), uz, ru]);
  }
  // Expose all student panes in this disposable audit fixture only.
  await db.insert(appConfig).values({ key: "nav_hidden_items", value: "[]" });
  const password = "Phase12-E2E-Only-Password-2026!";
  const [student] = await db.insert(studentProfiles).values({
    name: "Phase 12 E2E Student",
    email: "phase12-e2e-student@example.test",
    passwordHash: hashPassword(password),
    targetMajor: "Computer Science",
    degreeLevel: "Bachelor",
    country: "Uzbekistan",
    preferredCountries: '["Germany"]',
    gpa: 3.6,
    gpaScale: 4,
    budgetAnnualUsd: 25000,
    isPremium: true,
    premiumUntil: new Date(Date.now() + 30 * 86400000),
    onboardingCompleted: true,
  }).returning();
  const [admin] = await db.insert(studentProfiles).values({
    name: "Site Audit Admin", email: "site-audit-admin@example.test",
    passwordHash: hashPassword(password), degreeLevel: "Bachelor", isAdmin: true,
    isPremium: true, premiumUntil: new Date(Date.now() + 86400000), onboardingCompleted: true,
  }).returning();
  const [other] = await db.insert(studentProfiles).values({
    name: "Phase 12 E2E Other Student",
    email: "phase12-e2e-other@example.test",
    passwordHash: hashPassword("Different-E2E-Password-Only-2026!"),
    targetMajor: "Biology",
    degreeLevel: "Bachelor",
    country: "Uzbekistan",
    isPremium: true,
    premiumUntil: new Date(Date.now() + 30 * 86400000),
    onboardingCompleted: true,
  }).returning();

  const [verifiedUniversity] = await db.insert(universities).values({
    name: "Phase12 E2E Verified University",
    country: "Germany",
    city: "Berlin",
    worldRanking: 2,
    degreeLevel: "Bachelor",
    programMajor: "Computer Science",
    annualTuitionUsd: 12000,
    annualLivingEstUsd: 15000,
    minIelts: 6.5,
    postStudyWorkVisaYears: 2,
    description: "Disposable browser-test university record.",
    websiteUrl: "https://verified-e2e.example.test",
    sourceUrl: "https://verified-e2e.example.test/admissions",
    verificationStatus: "verified",
    lastVerifiedAt: new Date("2026-10-22T00:00:00.000Z"),
    isActive: true,
  }).returning();
  const [rankingSource] = await db.insert(sources).values({
    url: "https://verified-e2e.example.test/rankings",
    title: "FICTIONAL disposable QS ranking fixture",
    domain: "verified-e2e.example.test",
    sourceType: "official_ranking",
    isOfficial: true,
    isVerified: true,
  }).returning({ id: sources.id });
  await db.insert(universityRankings).values({
    universityId: verifiedUniversity.id, rankingProvider: "QS Quacquarelli Symonds",
    rankingName: "QS World University Rankings", rankingYear: 2027, rank: 2, rankLabel: "#2",
    sourceId: rankingSource.id, verifiedAt: new Date(), verificationStatus: "verified",
  });
  const [unverifiedUniversity] = await db.insert(universities).values({
    name: "Phase12 E2E Unverified University",
    country: "Netherlands",
    city: "Utrecht",
    worldRanking: 1,
    degreeLevel: "Bachelor",
    programMajor: "Computer Science",
    annualTuitionUsd: 99999,
    annualLivingEstUsd: 88888,
    minIelts: 8,
    postStudyWorkVisaYears: 7,
    description: "Disposable unverified browser-test record; numeric fields must remain undisclosed.",
    websiteUrl: "https://unverified-e2e.example.test",
    verificationStatus: "unverified",
    lastVerifiedAt: null,
    isActive: true,
  }).returning();

  let fixtureProgramId:number|null=null;
  let fixtureOtherProgramId: number | null = null;
  if(process.env.E2E_CONTINUATION_SCHEMA==="1"){
    const [program]=await db.insert(universityPrograms).values({universityId:verifiedUniversity.id,name:"FICTIONAL browser Computer Science programme",degree:"Bachelor",field:"Computer Science",sourceUrl:"https://verified-e2e.example.test/programme",programUrl:"https://verified-e2e.example.test/programme",lastVerifiedAt:new Date("2026-11-07"),isVerified:true,verificationStatus:"verified",isActive:true}).returning();fixtureProgramId=program.id;
    const [otherProgram] = await db.insert(universityPrograms).values({
      universityId: verifiedUniversity.id,
      name: "FICTIONAL Coastal Engineering",
      degree: "Master",
      field: "Engineering",
      sourceUrl: "https://verified-e2e.example.test/coastal",
      programUrl: "https://verified-e2e.example.test/coastal",
      lastVerifiedAt: new Date("2026-11-07"),
      isVerified: true,
      verificationStatus: "verified",
      isActive: true,
    }).returning();
    fixtureOtherProgramId = otherProgram.id;
    await db.insert(sources).values({url:"https://verified-e2e.example.test/programme",title:"FICTIONAL isolated publisher ownership",domain:"verified-e2e.example.test",isOfficial:true,isVerified:true,sourceType:"official_university"});
  }

  const deadlineDate = new Date(Date.now() + 45 * 86400000).toISOString().slice(0, 10);
  const [scholarship] = await db.insert(scholarships).values({
    title: "Phase12 E2E Unverified Scholarship",
    provider: "E2E Test Provider",
    country: "Germany",
    coverageType: "tuition",
    description: "Disposable unverified scholarship fixture.",
    requirements: "E2E fixture only.",
    websiteUrl: "https://scholarship-e2e.example.test",
    deadline: deadlineDate,
    deadlineDate,
    verificationStatus: "unverified",
    isActive: true,
  }).returning();
  await db.insert(savedScholarships).values({ profileId: student.id, scholarshipId: scholarship.id, status: "Saved" });
  await db.insert(userDocuments).values({
    profileId: student.id,
    docType: "passport",
    title: "Phase12 E2E Passport",
    fileName: "e2e-passport.pdf",
    status: "uploaded",
  });
  await db.insert(userDocuments).values({
    profileId: other.id,
    docType: "passport",
    title: "Other Student Private Passport",
    fileName: "private.pdf",
    status: "uploaded",
  });

  const [course] = await db.insert(courses).values({ title: "Second-pass E2E course", description: "Disposable learning-concurrency fixture", isPublished: true }).returning();
  const [module] = await db.insert(courseModules).values({ courseId: course.id, title: "Fixture module" }).returning();
  const [lesson] = await db.insert(lessons).values({ moduleId: module.id, title: "Fixture lesson", videoUrl: "https://example.invalid/local-fixture", durationSeconds: 100 }).returning();

  await db.insert(auditLogs).values([{ entityType: "config", entityId: 0, fieldChanged: "e2e_zero_filter" }, { entityType: "config", entityId: student.id, fieldChanged: "e2e_nonzero_filter" }]);

  const fixturePath = process.env.E2E_FIXTURE_FILE;
  if (!fixturePath) throw new Error("E2E_FIXTURE_FILE must point to the disposable fixture manifest");
  writeFileSync(fixturePath, JSON.stringify({
    fixtureProgramId,
    fixtureOtherProgramId,
    fixturePublisherUrl:"https://verified-e2e.example.test/programme",
    courseId: course.id,
    lessonId: lesson.id,
    adminEmail: admin.email,
    adminPassword: password,
    studentId: student.id,
    studentEmail: student.email,
    studentPassword: password,
    otherProfileId: other.id,
    verifiedUniversityId: verifiedUniversity.id,
    unverifiedUniversityId: unverifiedUniversity.id,
    scholarshipId: scholarship.id,
    verifiedUniversityName: verifiedUniversity.name,
    unverifiedUniversityName: unverifiedUniversity.name,
    scholarshipTitle: scholarship.title,
    scholarshipDeadline: deadlineDate,
    ownDocumentLabel: "Phase12 E2E Passport",
    otherDocumentLabel: "Other Student Private Passport",
  }, null, 2), { mode: 0o600 });
  console.log("Created disposable E2E fixtures using the application schema and password hasher.");
  await pool.end();
}

void main().catch(async (error) => {
  console.error(error);
  await pool.end().catch(() => undefined);
  process.exitCode = 1;
});
