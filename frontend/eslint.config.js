import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'
import { defineConfig, globalIgnores } from 'eslint/config'

const HEX_COLOR = '/#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})\\b/i'
const TAG_COLOR_NAME = '/^(magenta|pink|red|volcano|orange|yellow|gold|lime|green|cyan|blue|geekblue|purple|success|processing|warning|error)(-inverse)?$/'
const HEX_MESSAGE = 'Take colours from theme.useToken(), or define them in src/theme/: a fixed hex value does not follow the theme.'

export default defineConfig([
  // '.vite' is Vite's generated dependency pre-bundle cache (antd.js, recharts.js,
  // chunk-*.js) — vendored build output, not source to lint.
  globalIgnores(['dist', '.vite']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
    },
    rules: {
      // A leading underscore marks a binding that is deliberately kept but
      // unused — a prop retained for API shape, an ignored callback arg.
      '@typescript-eslint/no-unused-vars': ['error', {
        argsIgnorePattern: '^_',
        varsIgnorePattern: '^_',
        caughtErrorsIgnorePattern: '^_',
      }],
    },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/theme/**'],
    rules: {
      'no-restricted-syntax': ['error',
        {
          selector: `JSXOpeningElement[name.name='Tag'] > JSXAttribute[name.name='color'] Literal[value=${TAG_COLOR_NAME}]`,
          message: 'Tags are neutral: use <StatusTag> for a status and <RuleTag> for a required or banned part.',
        },
        { selector: `Literal[value=${HEX_COLOR}]`, message: HEX_MESSAGE },
        { selector: `TemplateElement[value.raw=${HEX_COLOR}]`, message: HEX_MESSAGE },
      ],
    },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': ['error', {
        patterns: [{ group: ['@ant-design/icons', '@ant-design/icons/**'], message: 'Use src/components/icons/, or draw the missing icon there: antd icons have another stroke width.' }],
      }],
    },
  },
])
