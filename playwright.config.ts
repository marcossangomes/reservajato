import { defineConfig } from "@playwright/test";
import {
  E2E_BASE_URL,
  E2E_BOOKING_TOKEN_SECRET,
  E2E_DATABASE_URL,
  E2E_DIST_DIR,
  E2E_PORT,
} from "./e2e/support/scenario";

// Owner: qa. The E2E run uses the dedicated reservajato_test database (never the dev one) and a
// production build (next build + next start), so it catches what users would really get.
process.env.DATABASE_URL = E2E_DATABASE_URL;

export default defineConfig({
  testDir: "e2e",
  // One shared database and one seeded CarWash: specs run in order, one at a time.
  fullyParallel: false,
  workers: 1,
  retries: 1,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [["list"], ["html", { open: "never" }]],
  globalSetup: "./e2e/global-setup.ts",
  use: {
    baseURL: E2E_BASE_URL,
    locale: "pt-BR",
    timezoneId: "America/Sao_Paulo",
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "mobile",
      use: {
        browserName: "chromium",
        viewport: { width: 360, height: 740 },
        isMobile: true,
        hasTouch: true,
      },
    },
  ],
  // Own build folder (.next-qa) and port 3100: never the default .next (the user's app on port 3000).
  webServer: {
    command: `npm run build && npm run start -- -p ${E2E_PORT}`,
    url: `${E2E_BASE_URL}/entrar`,
    reuseExistingServer: false,
    timeout: 600_000,
    env: {
      DATABASE_URL: E2E_DATABASE_URL,
      PORT: String(E2E_PORT),
      NEXT_DIST_DIR: E2E_DIST_DIR,
      // Required in production builds (src/server/secret.ts); a fixed test-only value, never a real secret.
      BOOKING_TOKEN_SECRET: E2E_BOOKING_TOKEN_SECRET,
    },
    stdout: "ignore",
    stderr: "pipe",
  },
});
