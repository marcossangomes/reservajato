/**
 * Single entry point of the API integration tests.
 *
 * Every suite truncates the shared "reservajato_test" database before each test, so they must
 * never run in parallel. Importing them from one test file keeps them in one worker, in order,
 * regardless of Vitest's file parallelism. Add new API suites (*.suite.ts) here.
 */
import { afterAll, beforeAll, vi } from "vitest";
import {
  acquireTestDatabaseLock,
  disconnectDatabase,
  isTestDatabaseConfigured,
  releaseTestDatabaseLock,
} from "./helpers/testDatabase";

// handle() in src/server/http.ts awaits connection() from next/server, which throws outside
// a Next.js request scope. Route handlers are called directly here, so it becomes a no-op.
// (vi.mock is hoisted above the imports, so it applies to every route module loaded below.)
// after() throws outside a request scope too; tests/api/helpers/afterTasks.ts keeps that default
// and lets a suite capture the post-response tasks (owner push, outbox dispatch).
vi.mock("next/server", async (importOriginal) => {
  const { testAfter } = await import("./helpers/afterTasks");
  return {
    ...(await importOriginal<typeof import("next/server")>()),
    connection: async () => {},
    after: testAfter,
  };
});
import "./publicBookings.suite";
import "./publicDirectory.suite";
import "./pendingExpiry.suite";
import "./owner.suite";
import "./ownerSettings.suite";
import "./security.suite";
import "./whatsappNotifications.suite";
import "./unclaimedProfiles.suite";
import "./pushNotifications.suite";
import "./directorySearch.suite";
import "./pushOnlyNotices.suite";

if (!isTestDatabaseConfigured()) {
  console.warn(
    "[tests/api] API integration tests SKIPPED: DATABASE_URL does not point to reservajato_test (see tests/README.md). A skipped run is not an approval.",
  );
}

// Other processes (other agents) may run these suites against the same database: wait for them.
beforeAll(async () => {
  if (isTestDatabaseConfigured()) await acquireTestDatabaseLock();
}, 20 * 60 * 1000);

afterAll(async () => {
  await disconnectDatabase();
  await releaseTestDatabaseLock();
});
