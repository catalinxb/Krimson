import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  globalIgnores(['dist', 'coverage', 'playwright-report', 'test-results', 'backend/node_modules', 'backend/coverage']),
  {
    files: ['**/*.{js,jsx}'],
    extends: [
      js.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
      parserOptions: {
        ecmaVersion: 'latest',
        ecmaFeatures: { jsx: true },
        sourceType: 'module',
      },
    },
    rules: {
      // Components are often destructured as `icon: Icon` and only used in JSX
      'no-unused-vars': ['error', { varsIgnorePattern: '^[A-Z_]', argsIgnorePattern: '^_|^[A-Z]', caughtErrors: 'none' }],
    },
  },
  // Context/hook modules intentionally export hooks alongside their provider components
  {
    files: ['src/context/**/*.jsx', 'src/components/feedback.jsx', 'src/components/kit.jsx', 'src/components/ui/**'],
    rules: { 'react-refresh/only-export-components': 'off' },
  },
  // Frontend unit tests use Vitest globals
  {
    files: ['src/**/*.test.{js,jsx}', 'src/test/**/*.js'],
    languageOptions: { globals: { ...globals.browser, ...globals.node, ...globals.vitest } },
  },
  // Backend: Node.js CommonJS, tests run under Jest
  {
    files: ['backend/**/*.js'],
    languageOptions: { sourceType: 'commonjs', globals: { ...globals.node, ...globals.jest } },
    rules: { 'react-refresh/only-export-components': 'off' },
  },
  // Tooling and end-to-end tests run in Node
  {
    files: ['e2e/**/*.js', '*.config.js'],
    languageOptions: { globals: globals.node },
  },
])
