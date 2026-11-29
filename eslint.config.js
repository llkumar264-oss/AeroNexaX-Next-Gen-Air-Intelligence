import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['node_modules/', 'coverage/'] },
  js.configs.recommended,
  {
    languageOptions: { ecmaVersion: 2024, sourceType: 'module' },
    rules: {
      eqeqeq: ['error', 'always'],
      'no-var': 'error',
      'prefer-const': 'error',
      'no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      'no-console': 'error',
      'no-implicit-globals': 'error',
      'no-eval': 'error',
      'no-new-func': 'error',
      'no-duplicate-imports': 'error',
      'object-shorthand': 'error',
      'prefer-template': 'error',
      complexity: ['error', 10],
      'max-depth': ['error', 3],
      'max-lines-per-function': ['error', { max: 60, skipComments: true, skipBlankLines: true }],
      'max-params': ['error', 4],
      'max-lines': ['error', { max: 250, skipBlankLines: true, skipComments: true }],
      'no-magic-numbers': ['warn', { ignore: [0, 1, -1, 2, 100], ignoreArrayIndexes: true }],
      'consistent-return': 'error',
      'no-param-reassign': 'error',
      'prefer-arrow-callback': 'error',
      'no-nested-ternary': 'error',
      curly: ['error', 'multi-line'],
      'no-else-return': 'error',
      'require-await': 'error',
    },
  },
  { files: ['src/**/*.js', 'test/**/*.js', '*.config.js'], languageOptions: { globals: globals.node } },
  { files: ['src/lib/logger.js'], rules: { 'no-console': 'off' } },
  { files: ['public/**/*.js'], languageOptions: { globals: globals.browser } },
  { files: ['src/domain/**/*.js'], languageOptions: { globals: {} } },
  {
    files: ['test/**/*.js', '*.config.js', 'src/domain/constants.js', 'src/lib/constants.js', 'src/domain/aqi.js'],
    rules: { 'no-magic-numbers': 'off', 'max-lines-per-function': 'off', 'max-lines': 'off' },
  },
];
