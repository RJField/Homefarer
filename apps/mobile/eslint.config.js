// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*', 'public/*'],
  },
  {
    rules: {
      // Apostrophes and quotes in <Text> are plain text in React Native, not HTML.
      'react/no-unescaped-entities': 'off',
    },
  },
]);
