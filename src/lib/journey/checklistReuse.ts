/** Suggested sources stay within the owning profile. A source on a checklist
 * does not share a file, send an essay or claim that a reviewer accepted it. */
type VaultFile = {
  id: number;
  profileId: number;
  docType: string;
  status: string;
  expiresAt: string | null;
  fileName: string | null;
  fileUrl: string | null;
};
type Essay = {
  id: number;
  profileId: number;
  universityId: number | null;
  essayType: string;
  content: string;
  wordCount: number;
  wordLimit: number | null;
  versionNumber: number;
};
type ChecklistItem = { section: string; itemKey: string };

export function evidenceType(row: ChecklistItem) {
  // Free-form and university-specific requirements remain student-owned.
  if (row.section === "documents" && /^documents?\.(passport|transcript|cv|ielts|toefl|sat)$/.test(row.itemKey)) return "document";
  if (row.section === "essays" && /^essays?\.(personal_statement|sop)$/.test(row.itemKey)) return "essay";
  return null;
}

export function checklistSources(
  profileId: number, universityId: number | null, through: string,
  documents: readonly VaultFile[], essays: readonly Essay[], selected: ReadonlySet<number>,
) {
  function documentFor(type: string) {
    const candidates = documents.filter((d) => d.profileId === profileId && d.docType === type);
    const explicit = candidates.filter((d) => selected.has(d.id));
    // Never silently replace a specifically linked file with another one.
    return (explicit.length ? explicit : candidates)
      .filter((d) => (d.status === "verified" || d.status === "uploaded")
        && !!(d.fileName?.trim() || d.fileUrl?.trim()) && (!d.expiresAt || d.expiresAt >= through))
      .sort((a, b) => Number(b.status === "verified") - Number(a.status === "verified") || b.id - a.id)[0];
  }
  function essayFor(type: string) {
    if (universityId == null) return undefined;
    const latest = essays.filter((e) => e.profileId === profileId && e.universityId === universityId
      && (e.essayType === type || (type === "personal_statement" && e.essayType === "sop")))
      .sort((a, b) => Number(b.essayType === type) - Number(a.essayType === type)
        || b.versionNumber - a.versionNumber || b.id - a.id)[0];
    if (!latest?.content.trim()) return undefined;
    const length = Math.max(latest.wordCount, latest.content.trim().split(/\s+/u).length);
    if (latest.wordLimit != null && length > latest.wordLimit) return undefined;
    return latest;
  }
  return (row: ChecklistItem) => {
    const type = evidenceType(row);
    const kind = row.itemKey.split(".")[1];
    return type === "document" ? documentFor(kind)?.id ?? null
      : type === "essay" ? essayFor(kind)?.id ?? null : null;
  };
}

/** Refresh only an untouched to-do or a completion with recorded provenance.
 * Historical completions without a source can also be manual. Leave them alone. */
export function evidenceRefresh(
  previous: ChecklistItem & { status: string; linkedType: string | null; linkedId: number | null },
  source: number | null,
) {
  const kind = evidenceType(previous);
  if (!kind || previous.linkedType !== kind) return null;
  if (previous.status !== "todo" && !(previous.status === "done" && previous.linkedId != null)) return null;
  const status = source == null ? "todo" : "done";
  if (previous.status === status && previous.linkedId === source) return null;
  return { status, linkedId: source };
}
