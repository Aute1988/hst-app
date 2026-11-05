#!/usr/bin/env node
/**
 * 打包产物终检 —— 逐个解压 release/ 下的 zip 并校验内容。
 *
 *   hst-app-full-*.zip    完整包（含 node_modules）→ 校验依赖完整、npm 包 dist 未被误删
 *   hst-app-source-*.zip  源码包（无依赖）      → 校验关键文件齐全、不含依赖
 *   hst-app-bundle-*.zip  bundle 包             → 校验双端 .hbc 存在
 *
 * 用法：node scripts/verify-release.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RELEASE = path.join(ROOT, 'release');
const TMP = path.join(ROOT, '.tmp-pkgcheck');

if (!fs.existsSync(RELEASE)) {
  console.error('release/ 下没有找到 zip');
  process.exit(1);
}

const zips = fs.readdirSync(RELEASE).filter((f) => f.endsWith('.zip')).sort();
if (!zips.length) {
  console.error('release/ 下没有找到 zip');
  process.exit(1);
}

let failed = 0;

for (const z of zips) {
  console.log(`\n▶ ${z}`);
  fs.rmSync(TMP, { recursive: true, force: true });
  fs.mkdirSync(TMP, { recursive: true });
  execFileSync('tar.exe', ['-xf', path.join(RELEASE, z), '-C', TMP], { stdio: 'inherit' });

  const walk = (dir, base = dir, out = []) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p, base, out);
      else out.push(path.relative(base, p).split(path.sep).join('/'));
    }
    return out;
  };
  const files = walk(TMP);
  const size = files.reduce((s, f) => s + fs.statSync(path.join(TMP, f)).size, 0);
  console.log(`  文件数: ${files.length}   解压后体积: ${(size / 1024 / 1024).toFixed(1)} MB`);

  const check = (label, ok, extra = '') => {
    console.log(`  ${ok ? '✓' : '✗'} ${label}${extra ? '  ' + extra : ''}`);
    if (!ok) failed++;
  };

  const REQUIRED = [
    'package.json', 'package-lock.json', 'app.json', 'index.ts',
    'babel.config.js', 'tsconfig.json', 'eas.json', 'eslint.config.js',
    'README-RN.md', 'docs/本地运行指南.md', 'docs/原型对比与修改规范.md',
    'assets/icon.png', 'assets/splash.png', 'assets/adaptive-icon.png',
  ];

  if (z.includes('full')) {
    // 完整包：依赖必须齐全
    for (const f of REQUIRED) check(`包含 ${f}`, files.includes(f));

    const srcTsx = files.filter((f) => f.startsWith('src/') && f.endsWith('.tsx')).length;
    check('src/ 页面与组件齐全', srcTsx >= 120, `(${srcTsx} 个 .tsx)`);

    const protoDirs = ['组件', '样式', '图标'].filter((d) => files.some((f) => f.startsWith(d + '/')));
    check('原型资源目录齐全', protoDirs.length === 3, `(${protoDirs.join(', ')})`);

    check('含 node_modules', files.some((f) => f.startsWith('node_modules/')));
    check('含 expo 入口', files.includes('node_modules/expo/bin/cli'));
    check('含 react-native', files.includes('node_modules/react-native/package.json'));
    check('含 .bin/tsc', files.some((f) => f.startsWith('node_modules/.bin/tsc')));

    // 关键回归点：npm 包自带的 dist/ 不能被误删
    const distPkgs = new Set();
    for (const f of files) {
      const m = f.match(/^(node_modules\/(?:@[^/]+\/)?[^/]+)\/dist\//);
      if (m) distPkgs.add(m[1]);
    }
    check('npm 包的 dist 未被误删', distPkgs.size >= 50, `(${distPkgs.size} 个包)`);

    check('不含 .git', !files.some((f) => f.includes('.git/')));
    check('不含根 dist', !files.some((f) => f.startsWith('dist/')));
    check('不含 release', !files.some((f) => f.startsWith('release/')));
  } else if (z.includes('source')) {
    for (const f of REQUIRED) check(`包含 ${f}`, files.includes(f));

    const srcTsx = files.filter((f) => f.startsWith('src/') && f.endsWith('.tsx')).length;
    check('src/ 页面与组件齐全', srcTsx >= 120, `(${srcTsx} 个 .tsx)`);

    const protoDirs = ['组件', '样式', '图标'].filter((d) => files.some((f) => f.startsWith(d + '/')));
    check('原型资源目录齐全', protoDirs.length === 3, `(${protoDirs.join(', ')})`);

    check('不含 node_modules', !files.some((f) => f.includes('node_modules')));
    check('不含 .git', !files.some((f) => f.includes('.git/')));
    check('不含构建产物 dist', !files.some((f) => f.startsWith('dist/')));
    check('不含 release', !files.some((f) => f.startsWith('release/')));
  } else {
    const android = files.filter((f) => f.includes('/android/') && f.endsWith('.hbc'));
    const ios = files.filter((f) => f.includes('/ios/') && f.endsWith('.hbc'));
    check('含 Android bundle', android.length === 1, `(${android[0] || ''})`);
    check('含 iOS bundle', ios.length === 1, `(${ios[0] || ''})`);
    check('含 metadata.json', files.includes('metadata.json'));
  }

  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(TMP, 'package.json'), 'utf8'));
    if (z.includes('bundle')) { /* bundle 包无 package.json */ }
    else check('package.json 可解析', !!pkg.name, `(${pkg.name}, ${Object.keys(pkg.dependencies).length} 个依赖)`);
  } catch (e) {
    if (!z.includes('bundle')) check('package.json 可解析', false, e.message);
  }
}

fs.rmSync(TMP, { recursive: true, force: true });
console.log(failed === 0 ? '\n✓ 打包产物终检全部通过' : `\n✗ 有 ${failed} 项未通过`);
process.exit(failed === 0 ? 0 : 1);
