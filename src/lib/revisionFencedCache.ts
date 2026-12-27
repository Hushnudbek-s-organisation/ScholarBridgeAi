import type { AsyncTtlCache } from "./asyncTtlCache";

export class CacheRevisionChangedError extends Error {
  constructor() {
    super("Data changed during both bounded snapshot attempts; retry instead of serving an old successful snapshot");
    this.name = "CacheRevisionChangedError";
  }
}

/** Validate a newly loaded snapshot again after it resolves. If a write
 * raced the load, retry once with the new revision. */
export async function revisionFencedCache<T>(
  cache: AsyncTtlCache<string, T>,
  key: () => Promise<string>,
  load: () => Promise<T>,
): Promise<T> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const settled = cache.settledSingleton();
    const before = await key();
    const request = cache.getOrCreate(before, load);
    // This revision was already read AFTER the cached load finished. Exact
    // promise identity also rules out expiry or replacement during the read.
    if (request === settled) return request;

    const value = await request;
    if (before === await key()) return value;
    cache.invalidate(before);
  }
  throw new CacheRevisionChangedError();
}
