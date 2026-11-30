/**
 * Test database guard and cleanup for API integration tests.
 *
 * Every function that writes refuses to run unless DATABASE_URL points to the
 * dedicated "reservajato_test" database, so a missing or wrong variable can never
 * wipe the development database.
 */
// Relative path (not "@/server/db") so the Playwright global setup can load it too.
import { db } from "../../../src/server/db";

export { db };

export const TEST_DATABASE_NAME = "reservajato_test";

/** True only when DATABASE_URL is a valid URL whose database name is exactly reservajato_test. */
export function isTestDatabaseConfigured(): boolean {
  const url = process.env.DATABASE_URL;
  if (!url) return false;
  try {
    return new URL(url).pathname === `/${TEST_DATABASE_NAME}`;
  } catch {
    return false;
  }
}

function assertTestDatabase(): void {
  if (!isTestDatabaseConfigured()) {
    throw new Error(
      `Refusing to touch the database: DATABASE_URL must point to the "${TEST_DATABASE_NAME}" database (see tests/README.md)`,
    );
  }
}

/**
 * Application tables, children first (booking references service/bay/customer with
 * ON DELETE RESTRICT). Names follow the @@map of prisma/schema.prisma.
 */
const TABLES_CHILDREN_FIRST = [
  // notification references booking (ON DELETE CASCADE), deleted first anyway to keep the order explicit.
  "notification",
  "booking",
  "session",
  "customer",
  "time_off",
  "business_hours",
  "service",
  "bay",
  "owner",
  // car_wash_claim references car_wash (ON DELETE CASCADE), deleted first anyway (US18).
  "car_wash_claim",
  "car_wash",
  // Standalone tables (no foreign keys): rate-limit counters and the generated HMAC key.
  "rate_limit_hit",
  "app_secret",
];

let verifiedTables = false;

/** Fails loudly when the schema has a table this helper does not know how to clean. */
async function verifyKnownTables(): Promise<void> {
  if (verifiedTables) return;
  const rows = await db.$queryRawUnsafe<{ tablename: string }[]>(
    `SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`,
  );
  if (rows.length === 0) {
    throw new Error("The reservajato_test database has no tables: run the migrations (see tests/README.md)");
  }
  const unknown = rows.map((row) => row.tablename).filter((name) => !TABLES_CHILDREN_FIRST.includes(name));
  if (unknown.length > 0) {
    throw new Error(`tests/api/helpers/testDatabase.ts does not clean these new tables yet: ${unknown.join(", ")}`);
  }
  verifiedTables = true;
}

/**
 * Removes every row of the application tables (keeps _prisma_migrations).
 * Uses DELETE instead of TRUNCATE: TRUNCATE rewrites and fsyncs every table and took
 * several seconds per test on the Docker/WSL volume.
 */
export async function resetDatabase(): Promise<void> {
  assertTestDatabase();
  await verifyKnownTables();
  await db.$transaction(
    TABLES_CHILDREN_FIRST.map((table) => db.$executeRawUnsafe(`DELETE FROM "public"."${table}"`)),
  );
}

/**
 * Number of pairs of non-cancelled bookings that overlap on the same bay, checked
 * directly in Postgres with half-open ranges [starts_at, ends_at). Must always be 0.
 */
export async function countOverlappingActiveBookings(): Promise<number> {
  assertTestDatabase();
  const rows = await db.$queryRawUnsafe<{ count: bigint | number }[]>(`
    SELECT count(*) AS count
    FROM "booking" a
    JOIN "booking" b
      ON a."bay_id" = b."bay_id"
     AND a."id" < b."id"
     AND a."status" <> 'CANCELLED'
     AND b."status" <> 'CANCELLED'
     AND tstzrange(a."starts_at", a."ends_at", '[)') && tstzrange(b."starts_at", b."ends_at", '[)')
  `);
  return Number(rows[0]?.count ?? 0);
}

export async function disconnectDatabase(): Promise<void> {
  await db.$disconnect();
}
