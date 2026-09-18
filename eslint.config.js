import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import { defineConfig, globalIgnores } from 'eslint/config';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const NETWORK_MESSAGE =
  'Network access is only allowed in src/ai/remote.ts (optional remote provider, off by default). See docs/ARCHITECTURE.md.';

const NETWORK_GLOBALS = ['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource'];

/** Catches `window.fetch`, `globalThis.fetch`, `self.fetch`, and the same for the other APIs. */
const networkMemberSelectors = NETWORK_GLOBALS.map((name) => ({
  selector: `MemberExpression[object.type='Identifier'][object.name=/^(window|self|globalThis)$/][property.name='${name}']`,
  message: NETWORK_MESSAGE,
}));

export default defineConfig([
  globalIgnores(['.output/', '.wxt/', 'node_modules/', 'coverage/', 'tests/fixtures/']),

  js.configs.recommended,
  tseslint.configs.strictTypeChecked,
  tseslint.configs.stylisticTypeChecked,

  {
    languageOptions: {
      globals: { ...globals.browser, ...globals.webextensions },
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },

  {
    rules: {
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
    },
  },

  // Network lockdown: the sovereignty promise, enforced by the linter on every file...
  {
    rules: {
      'no-restricted-globals': ['error', ...NETWORK_GLOBALS.map((name) => ({ name, message: NETWORK_MESSAGE }))],
      'no-restricted-syntax': [
        'error',
        ...networkMemberSelectors,
        {
          selector: "MemberExpression[property.name='sendBeacon'], MemberExpression[property.value='sendBeacon']",
          message: NETWORK_MESSAGE,
        },
      ],
    },
  },
  // ...except the single audited network module.
  {
    files: ['src/ai/remote.ts'],
    rules: {
      'no-restricted-globals': 'off',
      'no-restricted-syntax': 'off',
    },
  },

  // Tests mock freely.
  {
    files: ['tests/**/*.{ts,tsx}'],
    rules: {
      '@typescript-eslint/no-non-null-assertion': 'off',
      '@typescript-eslint/unbound-method': 'off',
    },
  },

  // Plain JS and config files are not part of the TS project: lint them without type information.
  {
    files: ['**/*.{js,mjs,cjs}'],
    extends: [tseslint.configs.disableTypeChecked],
    languageOptions: { globals: globals.node },
  },

  // Must stay last: turns off every formatting rule that would fight Prettier.
  prettier,
]);
