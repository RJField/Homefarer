import { defineConfig } from "vitest/config";

// Integration tests run against a real Postgres. Point TEST_DATABASE_URL at an
// empty database you don't mind being wiped.
export default defineConfig({
  test: {
    globalSetup: ["./test/global-setup.ts"],
    fileParallelism: false,
    // The files already run one at a time against one database, so let them
    // share a module cache instead of re-importing the whole server for each
    // file. That import was most of the test time (about 2s a file in CI).
    isolate: false,
    env: {
      DATABASE_URL: process.env.TEST_DATABASE_URL ?? "postgres://homefarer:homefarer@localhost:5432/homefarer_test",
      BETTER_AUTH_SECRET: "test-secret-that-is-at-least-32-characters-long",
      PUBLIC_URL: "http://localhost:3000",
      // Tests make lots of people; test/sign-ups.test.ts checks invite-only on its own.
      SIGN_UPS: "open",
    },
  },
});
