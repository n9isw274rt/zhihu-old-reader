// ESLint 10 扁平配置。只做正确性/可维护性检查，不追求改代码风格。
import js from '@eslint/js';
import globals from 'globals';

// 既有代码里大量 `catch (e) {}` 只是吞掉异常，不引入新风格规则；
// unused 参数/捕获变量也不强制改（回调签名要保留）。
const sharedRules = {
  'no-empty': ['error', { allowEmptyCatch: true }],
  'no-unused-vars': ['error', { args: 'none', caughtErrors: 'none', ignoreRestSiblings: true }],
};

export default [
  {
    ignores: ['dist/**', 'node_modules/**', 'doc/img/**'],
  },
  {
    ...js.configs.recommended,
    rules: { ...js.configs.recommended.rules, ...sharedRules },
  },
  {
    files: ['v3.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'script',
      globals: globals.browser,
    },
  },
  {
    files: ['scripts/**/*.mjs', 'tests/**/*.mjs', 'eslint.config.mjs'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: globals.node,
    },
  },
];
