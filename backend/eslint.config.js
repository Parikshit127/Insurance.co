// eslint.config.js — §3.3 boundary rules
import boundaries from 'eslint-plugin-boundaries';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  ...tseslint.configs.strictTypeChecked,
  {
    plugins: { boundaries },
    languageOptions: {
      parserOptions: {
        project: './tsconfig.json',
        tsconfigRootDir: import.meta.dirname,
      },
    },
    settings: {
      'boundaries/elements': [
        { type: 'api',            pattern: 'src/modules/*/api/**' },
        { type: 'application',    pattern: 'src/modules/*/application/**' },
        { type: 'domain',         pattern: 'src/modules/*/domain/**' },
        { type: 'infrastructure', pattern: 'src/modules/*/infrastructure/**' },
        { type: 'platform',       pattern: 'src/infrastructure/**' },
        { type: 'common',         pattern: 'src/common/**' },
      ],
    },
    rules: {
      'boundaries/element-types': ['error', {
        default: 'disallow',
        rules: [
          { from: 'api',            allow: ['application', 'domain', 'common'] },
          { from: 'application',    allow: ['domain', 'infrastructure', 'common', 'platform'] },
          { from: 'domain',         allow: ['domain', 'common'] },
          { from: 'infrastructure', allow: ['domain', 'common', 'platform'] },
          { from: 'platform',       allow: ['platform', 'common', 'domain'] },
          { from: 'common',         allow: ['common', 'platform'] },
        ],
      }],
    },
  },
  // domain/ may not import Prisma or infrastructure
  {
    files: ['src/modules/*/domain/**'],
    rules: {
      'no-restricted-imports': ['error', {
        patterns: [{
          group: ['@prisma/client', '**/infrastructure/**'],
          message: 'domain/ must stay pure — move this into infrastructure/',
        }],
      }],
    },
  },
);
