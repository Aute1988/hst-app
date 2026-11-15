// eslint.config.js
const expoConfig = require('eslint-config-expo/flat');

module.exports = [
  ...expoConfig,
  {
    // 构建脚本运行在 Node 环境
    files: ['scripts/**/*.mjs', 'scripts/**/*.js'],
    languageOptions: {
      globals: {
        Buffer: 'readonly',
        process: 'readonly',
        console: 'readonly',
        __dirname: 'readonly',
      },
    },
    rules: {
      'no-console': 'off',
    },
  },
  {
    ignores: [
      'node_modules/**',
      'android/**',
      'ios/**',
      '.expo/**',
      '.tmp*/**',
      'dist/**',
      /**
       * ⚠️ `dist-web/` —— H5 导出产物（`expo export --platform web`）。
       *
       * ⚠️ **2026-11-15** —— 之前没被忽略 ⇒ `npm run lint` 会去 lint
       *   压缩后的 bundle 产物 ⇒ 报几百条 `no-var` / `no-undef` 假错误。
       */
      'dist-web/**',
      'release/**',
      'src/icons/generated/**',
    ],
  },
];
