import { defineConfig } from "vitest/config";

// Integration tests run against a real Postgres. Point TEST_DATABASE_URL at an
// empty database you don't mind being wiped.
export default defineConfig({
  test: {
    globalSetup: ["./test/global-setup.ts"],
    fileParallelism: false,
    env: {
      DATABASE_URL: process.env.TEST_DATABASE_URL ?? "postgres://homefarer:homefarer@localhost:5432/homefarer_test",
      BETTER_AUTH_SECRET: "test-secret-that-is-at-least-32-characters-long",
      PUBLIC_URL: "http://localhost:3000",
    },
  },
});
