import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import { defineConfig, globalIgnores } from 'eslint/config';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const NETWORK_MESSAGE =
  'Network access is only allowed in src/ai/remote.ts (optional remote provider, off by default) and src/pdf/download.ts (the PDF of the tab, on a click). See docs/ARCHITECTURE.md.';

const NETWORK_GLOBALS = ['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource'];

const banGlobals = (names) => ['error', ...names.map((name) => ({ name, message: NETWORK_MESSAGE }))];

/** Catches `window.fetch`, `globalThis.fetch`, `self.fetch`, and the same for the other APIs. */
const networkMemberSelectors = NETWORK_GLOBALS.map((name) => ({
  selector: `MemberExpression[object.type='Identifier'][object.name=/^(window|self|globalThis)$/][property.name='${name}']`,
  message: NETWORK_MESSAGE,
}));

/**
 * Words that read the same in every locale: export formats, AI providers and models, the product name.
 * They may appear as literal JSX text; everything else goes through t() and public/_locales.
 */
const BRAND_WORDS = [
  'CSV',
  'TSV',
  'JSON',
  'Markdown',
  'Anthropic',
  'OpenAI',
  'ZeRegLens',
  'Gemini Nano',
  'Mistral',
  'Ollama',
  'vLLM',
  'URL',
  'API',
];
const BRAND_PATTERN = new RegExp(
  `(?<![\\p{L}\\p{N}])(?:${BRAND_WORDS.map((word) => word.replace(/ /g, '\\s+')).join('|')})(?![\\p{L}\\p{N}])`,
  'gu',
);
/**
 * URLs, hosts, ports, model ids: one token with a digit, or with `-`, `_`, `/` or `:` inside it. Never
 * translated. A trailing colon does not count, so the label "Model:" is still reported.
 */
const TECHNICAL_TOKEN = /(?<!\S)(?=\S*(?:\d|[_/:-]\S))\S+/gu;
const WORD = /\p{L}{3,}/u;
/** Attributes that users read or hear, so they must be translated. */
const LOCALIZED_ATTRIBUTES = new Set(['placeholder', 'aria-label', 'title', 'alt']);

/** True when the text still has a word of three letters or more once brand words and technical tokens are removed. */
function isHardCodedText(text) {
  return WORD.test(text.replace(BRAND_PATTERN, ' ').replace(TECHNICAL_TOKEN, ' '));
}

/** The string of a literal, or of a template literal without expressions; undefined for anything else. */
function staticString(node) {
  if (node?.type === 'Literal' && typeof node.value === 'string') return node.value;
  if (node?.type === 'TemplateLiteral') return node.quasis.map((quasi) => quasi.value.cooked ?? '').join(' ');
  return undefined;
}

/** Local rule: user-facing text in JSX must come from the locale files (see tests/i18n/locales.test.ts). */
const noHardCodedUiText = {
  meta: {
    type: 'suggestion',
    docs: { description: 'Disallow hard-coded user-facing text in JSX: use t() and public/_locales.' },
    schema: [],
    messages: {
      text: 'Hard-coded UI text "{{text}}": add a key to public/_locales (en, fr, de) and use t().',
      attribute: 'Hard-coded {{name}} "{{text}}": add a key to public/_locales (en, fr, de) and use t().',
    },
  },
  create(context) {
    const report = (node, messageId, text, name) => {
      context.report({ node, messageId, data: { text: text.trim().slice(0, 40), name } });
    };
    return {
      JSXText(node) {
        if (isHardCodedText(node.value)) report(node, 'text', node.value);
      },
      JSXExpressionContainer(node) {
        if (node.parent.type !== 'JSXElement' && node.parent.type !== 'JSXFragment') return;
        const text = staticString(node.expression);
        if (text !== undefined && isHardCodedText(text)) report(node, 'text', text);
      },
      JSXAttribute(node) {
        if (node.name.type !== 'JSXIdentifier' || !LOCALIZED_ATTRIBUTES.has(node.name.name)) return;
        const value = node.value?.type === 'JSXExpressionContainer' ? node.value.expression : node.value;
        const text = staticString(value);
        if (text !== undefined && isHardCodedText(text)) report(node, 'attribute', text, node.name.name);
      },
    };
  },
};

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

  // Network lockdown: the "processed locally by default" rule, enforced by the linter on every file...
  {
    rules: {
      'no-restricted-globals': banGlobals(NETWORK_GLOBALS),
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
  // ...except the two audited network modules: the remote provider...
  {
    files: ['src/ai/remote.ts'],
    rules: {
      'no-restricted-globals': 'off',
      'no-restricted-syntax': 'off',
    },
  },

  // ...and the PDF downloader, which gets `fetch` and nothing else.
  {
    files: ['src/pdf/download.ts'],
    rules: {
      'no-restricted-globals': banGlobals(NETWORK_GLOBALS.filter((name) => name !== 'fetch')),
    },
  },

  // Translated UI: no hard-coded text in JSX. A separate rule from no-restricted-syntax, so that the network
  // ban above keeps its own selectors and its "error" level on .tsx files.
  // Every UI literal now goes through t(), so a new one is an error.
  {
    files: ['src/**/*.tsx'],
    plugins: { zereglens: { rules: { 'no-hard-coded-ui-text': noHardCodedUiText } } },
    rules: {
      'zereglens/no-hard-coded-ui-text': 'error',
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
