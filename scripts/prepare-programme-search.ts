import { writeFile } from "node:fs/promises";
import { join } from "node:path";

/** Optional production accelerator. Normal local/desktop/CI builds never
 * require a database. The deployed worker rechecks live membership and
 * translations before reusing any of these public title groups. */
async function prepare() {
  if (process.env.RENDER !== "true" || !process.env.DATABASE_URL ||
      process.env.NEXT_OUTPUT_STANDALONE === "1") return;
  const { pool } = await import("../src/db");
  try {
    const { readProgrammeDirectory, programmeIndexFile } = await import("../src/lib/programmeIndex.server");
    const directory = await readProgrammeDirectory(pool, new Map());
    const file = join(process.cwd(), ".next", programmeIndexFile);
    await writeFile(file, JSON.stringify([...directory.schools]), { mode: 0o600 });
    console.log("Prepared public programme names", directory.schools.size, directory.ranked.length);
  } catch {
    console.warn("Public programme names will be prepared by the running server.");
  }
  try {
    const { cardIndexFile, prepareCardIndex } = await import("../src/lib/universityCardSummary.server");
    const cards = await prepareCardIndex();
    await writeFile(join(process.cwd(), ".next", cardIndexFile), JSON.stringify(cards), { mode: 0o600 });
    console.log("Prepared public university card groups", cards.programmes.length, cards.deadlines.length);
  } finally {
    await pool.end();
  }
}

prepare().catch(() => {
  // Optional tables and temporary database unavailability must never block a
  // deployment. Do not print connection details or queries from driver errors.
  console.warn("Public card evidence will be prepared by the running server.");
});
