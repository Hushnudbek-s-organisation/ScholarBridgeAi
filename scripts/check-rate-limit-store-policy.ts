/**
 * The shared limiter's failure policy is deliberately different by operation:
 * ordinary authentication keeps its local fallback, but paid/provider-backed
 * work must not proceed on a per-instance budget if Postgres is unavailable.
 * This test points at an unused loopback port and never contacts a real DB.
 */

async function main() {
  process.env.DATABASE_URL = "postgresql://offline:offline@127.0.0.1:1/rate_limit_policy_test";
  process.env.PG_CONNECT_TIMEOUT_MS = "500";

  const { checkSharedRateLimit, reserveSharedSlot } = await import("../src/lib/rate-limit-shared");
  const closed = await checkSharedRateLimit(
    "test:fail-closed",
    { limit: 2, windowMs: 60_000 },
    "closed",
  );
  if (closed.ok || !closed.storeUnavailable || closed.retryAfterSec < 1) {
    throw new Error("Fail-closed mode did not reject work with a retryable store-unavailable result");
  }

  const closedSlot = await reserveSharedSlot(
    "test:reservation-fail-closed",
    { limit: 2, windowMs: 60_000 },
    "closed",
  );
  if (closedSlot.ok || !closedSlot.storeUnavailable) {
    throw new Error("Fail-closed reservation did not reject work when the shared store is unavailable");
  }

  const open = await checkSharedRateLimit("test:fail-open", { limit: 2, windowMs: 60_000 });
  if (!open.ok || open.storeUnavailable) {
    throw new Error("Default fail-open mode did not preserve the local fallback");
  }
  const openSlot = await reserveSharedSlot("test:reservation-fail-open", { limit: 2, windowMs: 60_000 });
  if (!openSlot.ok || openSlot.storeUnavailable) {
    throw new Error("Default reservation fallback did not preserve existing behavior");
  }

  const { pool } = await import("../src/db");
  await pool.end();
  console.log("✓ shared checks and reservations fail closed when opted in and preserve the default local fallback");
}

main().catch((error) => {
  console.error("✗ rate-limit store policy:", error);
  process.exitCode = 1;
});
