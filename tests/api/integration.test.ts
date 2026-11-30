/**
 * Single entry point of the API integration tests.
 *
 * Every suite truncates the shared "reservajato_test" database before each test, so they must
 * never run in parallel. Importing them from one test file keeps them in one worker, in order,
 * regardless of Vitest's file parallelism. Add new API suites (*.suite.ts) here.
 */
import { afterAll, vi } from "vitest";
import { disconnectDatabase, isTestDatabaseConfigured } from "./helpers/testDatabase";

// handle() in src/server/http.ts awaits connection() from next/server, which throws outside
// a Next.js request scope. Route handlers are called directly here, so it becomes a no-op.
// (vi.mock is hoisted above the imports, so it applies to every route module loaded below.)
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  connection: async () => {},
}));
import "./publicBookings.suite";
import "./publicDirectory.suite";
import "./pendingExpiry.suite";
import "./owner.suite";
import "./ownerSettings.suite";
import "./security.suite";
import "./whatsappNotifications.suite";
import "./unclaimedProfiles.suite";

if (!isTestDatabaseConfigured()) {
  console.warn(
    "[tests/api] API integration tests SKIPPED: DATABASE_URL does not point to reservajato_test (see tests/README.md). A skipped run is not an approval.",
  );
}

afterAll(async () => {
  await disconnectDatabase();
});
