import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist', 'release', 'node_modules', 'scripts', '.claude'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
);
