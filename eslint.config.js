const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');
const prettierConfig = require('eslint-config-prettier/flat');

module.exports = defineConfig([
  expoConfig,
  prettierConfig,
  {
    // The Supabase function runs on Deno and is checked with `deno lint`; only its pure
    // logic, shared with the app's tests, goes through this config.
    ignores: [
      'dist/*',
      'drizzle/*',
      '.expo/*',
      'supabase/functions/**/*.ts',
      '!supabase/functions/*/estimate.ts',
    ],
  },
]);
