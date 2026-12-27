import { requestPathSeedingEnabled } from "@/lib/db/requestSeeding";

/** Production web requests should never pay to load the catalogue fixtures.
 * Explicit admin and CLI imports still invoke the full seeder directly. */
export async function seedForRequest(target: "catalogue" | "courses" | "forum") {
  if (!requestPathSeedingEnabled()) return;
  const seed = await import("./seed");
  if (target === "courses") await seed.seedCourses();
  else if (target === "forum") await seed.seedForum();
  else await seed.seedDatabase();
}
