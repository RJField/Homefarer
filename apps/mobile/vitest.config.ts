import { defineConfig } from 'vitest/config';

// Tests for the app's own logic (the offline edit queue, dates), run in Node.
// React Native and Expo modules are stubbed in each test.
export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
  },
});
