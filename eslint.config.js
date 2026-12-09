import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';

// Guard rules enforcing SHOPPIII_SPEC.md §2 (assistant, not a bot).
// Do not weaken or disable these. They apply to every source file.
const guardMessage = 'Forbidden by SHOPPIII_SPEC.md §2: the extension never acts on Shopee for the user.';

export default tseslint.config(
  { ignores: ['.output/**', '.wxt/**', 'node_modules/**', 'dist/**', 'pwa/dist/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.{ts,tsx,js,mjs}'],
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
      'no-eval': 'error',
      'no-implied-eval': 'error',
      'no-new-func': 'error',
      'no-restricted-syntax': [
        'error',
        { selector: "CallExpression[callee.property.name='click']", message: `${guardMessage} (C1: no programmatic click)` },
        { selector: "CallExpression[callee.property.name='dispatchEvent']", message: `${guardMessage} (C1/C2: no synthetic events)` },
        { selector: "CallExpression[callee.property.name=/^(submit|requestSubmit)$/]", message: `${guardMessage} (C1: no form submit)` },
        {
          selector: "NewExpression[callee.name=/^(MouseEvent|PointerEvent|KeyboardEvent|InputEvent|TouchEvent|FocusEvent|WheelEvent)$/]",
          message: `${guardMessage} (C2: no simulated input)`,
        },
        { selector: "CallExpression[callee.property.name='reload']", message: `${guardMessage} (C4: never reload Shopee pages)` },
        { selector: "MemberExpression[property.name=/^cookies?$/]", message: `${guardMessage} (C5: never touch cookies)` },
      ],
    },
  },
  {
    // The E2E harness plays the USER (clicks mock pages it serves itself). It never ships in the extension.
    files: ['scripts/smoke-e2e.mjs'],
    languageOptions: { globals: { chrome: 'readonly' } },
    rules: { 'no-restricted-syntax': 'off' },
  },
  {
    // The PWA's service worker runs in a ServiceWorkerGlobalScope.
    files: ['pwa/public/sw.js'],
    languageOptions: { globals: { ...globals.serviceworker } },
  },
);
