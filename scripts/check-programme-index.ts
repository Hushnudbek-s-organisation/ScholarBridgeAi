import assert from "node:assert/strict";
import { compileGroups, indexQuery, parsePreparedIndex, type Group } from "../src/lib/programmeIndex.server";
import { hasExactInstitution, searchUniversities } from "../src/lib/catalogueQuery";

const first: Group = {
  university_id: 6, world_ranking: 1, digest: "a".repeat(64),
  changed: JSON.stringify([[12, "Advanced Urbanism (PhD)", "Urbanism", "PhD",
    "Ilg'or shaharsozlik (PhD)", "Продвинутый урбанизм (докторская диссертация)"]]),
};
const second: Group = {
  university_id: 7, world_ranking: 1, digest: "b".repeat(64),
  changed: JSON.stringify([[2, "Computer Science", null, "Masters", null, null]]),
};

async function check() {
  const compiled = await compileGroups([first, second], new Map());
  const prepared = parsePreparedIndex(JSON.stringify([...compiled.schools]));
  // A match on the current digest can reuse labels but not school order.
  const statement = indexQuery(prepared);
  assert.deepEqual(statement.values, [[6, 7], [first.digest, second.digest]]);
  assert(!statement.text.includes(first.digest));
  const hits = await compileGroups([{ ...first, changed: null }, { ...second, changed: null }], prepared);
  assert.deepEqual(hits.ranked.map(row => row[0]), [2, 12]);
  assert.equal(hits.schools.get(6), prepared.get(6));
  assert(hits.ranked[1][4].includes(" ilgor urbanistika phd "));
  assert(hits.ranked[1][4].includes(" ilgor shaharsozlik phd "));
  assert(hits.ranked[1][5].some(alias => alias.includes("продвинутыи урбанизм")));
  const reordered = await compileGroups([{ ...first, changed: null }, { ...second, world_ranking: null, changed: null }], prepared);
  assert.deepEqual(reordered.ranked.map(row => row[0]), [12, 2]);

  // Renaming a public course, correcting a translation, and deactivating a
  // whole school all take effect without rebuilding the website.
  const renamed = await compileGroups([{
    ...first, digest: "c".repeat(64),
    changed: JSON.stringify([[12, "Coastal Planning", "Policy", null, "Sohilni rejalashtirish", "Планирование побережья"]]),
  }], prepared);
  assert(!renamed.schools.has(7));
  assert.equal(renamed.ranked[0][1], "Coastal Planning");
  assert.deepEqual(renamed.ranked[0].slice(2, 4), ["Policy", null]);
  assert(renamed.ranked[0][4].includes(" sohilni rejalashtirish "));
  assert(!JSON.stringify(renamed.ranked).includes("urbanistika"));
  const corrected = await compileGroups([{
    ...first, digest: "d".repeat(64),
    changed: JSON.stringify([[12, "Coastal Planning", "Policy", null, "Sohil rejasi", "Планирование побережья"]]),
  }], renamed.schools);
  assert(corrected.ranked[0][4].includes(" sohil rejasi "));
  assert(!JSON.stringify(corrected.ranked).includes("sohilni rejalashtirish"));
  assert.deepEqual((await compileGroups([], prepared)).ranked, []);
  await assert.rejects(compileGroups([{ ...first, digest: second.digest, changed: null }], prepared));
  assert.throws(() => parsePreparedIndex("invalid"));
  assert.throws(() => parsePreparedIndex('[[5,{"digest":"bad","titles":[]}]]'));

  const school = { id: 6, shortName: "MIT", country: "United States", name: "Massachusetts Institute of Technology (MIT)" };
  const snapshot = { unis: [school], programFieldsByUni: new Map<number, string[]>() };
  assert(hasExactInstitution(snapshot, "M.I.T."));
  assert(!hasExactInstitution(snapshot, "MIT sohil"));
  assert.deepEqual(searchUniversities(snapshot.unis, "MIT sohil", snapshot, new Map([[6, " sohil rejasi "]])), [school]);
  console.log("Verified public programme index refresh, ordering, removal and translated search.");
}

check().catch(error => { console.error(error); process.exitCode = 1; });
