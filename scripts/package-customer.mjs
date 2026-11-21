#!/usr/bin/env node
/**
 * 客户交付包 —— 生成「混淆后的源码 + 完整依赖 + AES 加密 zip」
 *
 * 用法：
 *   node scripts/package-customer.mjs                       # 打包（**无密码**）
 *   node scripts/package-customer.mjs --pwd "xxx"           # 打包并加密
 *   node scripts/package-customer.mjs --out hst-src         # 自定义文件名
 *
 * 产物：
 *   release/hst-app-customer-<日期>.zip            （无密码，普通 zip）
 *   release/hst-app-customer-<日期>-encrypted.zip  （AES-256 加密）
 *
 * ⚠️ **2026-11-22 用户需求**
 *   ① **压缩包不要加任何密码** ⇒ 默认走普通 zip（双击即解压）。
 *   ② **只混淆 20% 源码** ⇒ 核心目录（api/store/utils/hooks/types）全混淆，
 *      「我的」Tab（MeScreen）与「交易」页（TradeScreen）全混淆，
 *      其余页面保持可读原样。详见下方 `OBFUSCATE_DIRS` / `OBFUSCATE_FILES`。
 *
 * ⚠️ **为什么要混淆而不是只加密**
 * 加密只是「防止随手转发」，客户拿到密码就能解开；
 * 混淆（标识符改名 + 控制流改写）让**即使解开也难以阅读/二次分发**。
 * 两者叠加才有意义。
 *
 * ⚠️ **关键约束（实测踩坑）**
 *  1. **不能用 `stringArray`** —— 它会把 `require('react')` 的参数变成
 *     `require(n(0xd9))` ⇒ Metro 静态分析失败：
 *     `ERROR  Error: src\App.js:Invalid call at line 1: require(n(0xd9))`
 *     ⇒ 只做标识符混淆，import/require 路径保持字面量。
 *  2. **`src/icons/generated/` 原样保留** —— 里面是中文文件名的相对引用
 *     （`export { 微信 } from './微信'`），编译成 .js 后 import 路径要同步改写，
 *     否则 Metro 报 `Unable to resolve module ../icons/generated`。
 *  3. **babel 必须用 `babel-preset-expo`** —— 与 Metro 保持一致，
 *     否则 JSX/runtime 行为不一致，编译产物在 RN 里跑不起来。
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const babel = require('@babel/core');
const JavaScriptObfuscator = require('javascript-obfuscator');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = path.join(ROOT, 'release');
const STAMP = new Date().toISOString().slice(0, 10).replace(/-/g, '');

const args = process.argv.slice(2);
const argOf = (n) => {
  const i = args.indexOf(n);
  return i >= 0 ? args[i + 1] : undefined;
};
const PASSWORD = argOf('--pwd') || process.env.HST_CUSTOMER_PWD || '';
const NO_ENCRYPT = args.includes('--no-encrypt');

/* ------------------------------------------------------------------ */
/* 混淆范围 —— 参数化                                                   */
/* ------------------------------------------------------------------ */
/**
 * ⚠️ **2026-11-22 用户需求** —— 「只混淆 20% 源码，我的这个页面要全部混淆」
 *
 * ## 方案（已与用户确认）
 *
 * | 范围 | 处理 |
 * |---|---|
 * | `src/api/` `src/store/` `src/utils/` `src/hooks/` `src/types/` | **全部混淆**（核心业务逻辑：接口、状态、工具、Hooks、类型） |
 * | `src/screens/MeScreen.tsx` | **全部混淆**（「我的」Tab —— 用户明确要求） |
 * | `src/screens/TradeScreen.tsx` | **全部混淆**（「交易」页 —— 用户明确要求） |
 * | 其余（screens 其他页 / components / theme / navigation / data / icons） | **保持可读原样**（.ts/.tsx 原文件，不编译不混淆） |
 *
 * ## 实测占比
 * 核心目录合计 497.5 KB / 全部源文件 2228.5 KB = **22.3%**
 * 加上两个指定页面（89.3 KB）⇒ 约 **26%**，满足「20% 左右 + 指定页面全混淆」。
 *
 * ## 为什么可以混合存在
 * 混淆产物是 `.js`，未混淆的是 `.tsx` ⇒ Metro 两者都能处理，
 * 页面之间互相 `import` 不受影响（`MeScreen` 被 `navigation` 引用时，
 * 解析到 `.js` 优先，未混淆页面引用 `api/` 时解析到混淆后的 `.js`）。
 */
const OBFUSCATE_DIRS = ['api', 'store', 'utils', 'hooks', 'types'];
const OBFUSCATE_FILES = [
  path.join('screens', 'MeScreen.tsx'),
  path.join('screens', 'TradeScreen.tsx'),
];

/* ------------------------------------------------------------------ */
/* 打包内容清单 —— 采用「白名单」                                       */
/* ------------------------------------------------------------------ */
/**
 * ⚠️ **采用「白名单」而不是「黑名单」**
 *
 * 用黑名单（列出要排除的）⇒ 以后仓库里新增任何文件都会被自动打包进去，
 * 容易漏掉内部资料。改成白名单（**只有明确列出的才打包**）⇒ 默认安全。
 */
const KEEP_TOP = [
  // ── 应用源码 ──
  'src',            // ⚠️ 由混淆流程生成（src/icons/generated 原样保留）
  'assets',         // 图标 / 启动图
  'plugins',        // expo config plugin（withAtts：iOS ATS 白名单）
  // ── 工程配置 ──
  'app.json',       // Expo 配置（bundleId / 权限 / build-properties）
  'package.json',
  'package-lock.json',
  'babel.config.js',
  'tsconfig.json',
  'index.ts',       // 入口（会重写为指向混淆后的 src/App.js）
  'eas.json',       // 客户若要用 EAS 云端构建，需要它
];

/**
 * ⚠️ **明确不包含**（内部资料 / 我们的工具 / 构建产物）：
 *
 *   .git .github .expo .expo-shared      git 与 CI
 *   android ios                          原生工程（由 expo prebuild 生成）
 *   dist dist-web release backup         构建产物 / 源码快照
 *   docs                                 后端接口缺陷清单 / 接线状态 / 给后端的确认单
 *   shots                                审计截图
 *   图标 格式 组件 20261102_files 样式     原型 HTML / 图标源 / 组件原型
 *   AGENTS.md README-RN.md PRD-*.md       协作约定 / 内部文档
 *   .env.production                      构建期开关（客户用自己的）
 *   codemagic.yaml                       我们的云端构建通道
 *   scripts                              审计脚本（scripts/audit-*.mjs 等）
 *   eslint.config.js                     lint 混淆产物会报错，且不是客户必需
 */

/* ------------------------------------------------------------------ */
/* 1. 混淆 src/                                                        */
/* ------------------------------------------------------------------ */
const GENERATED_REL = path.join('icons', 'generated');

function collectTs(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (abs.endsWith(GENERATED_REL)) continue; // generated 跳过
      out.push(...collectTs(abs));
    } else if (/\.(ts|tsx)$/.test(e.name) && !e.name.endsWith('.d.ts')) {
      out.push(abs);
    }
  }
  return out;
}

/**
 * 混淆配置。
 *
 * ⚠️ `stringArray: false` 是**必须**的 —— 见文件头「关键约束 1」。
 */
const OBF_CONF = {
  compact: true,
  identifierNamesGenerator: 'mangled',
  renameGlobals: false,     // 不改全局名 ⇒ 避免破坏模块导出语义
  stringArray: false,       // ⚠️ 必须 false（Metro 静态分析）
  transformObjectKeys: false,
  selfDefending: false,
  debugProtection: false,
  splitStrings: false,
  unicodeEscapeSequence: false,
  numbersToExpressions: false,
  deadCodeInjection: false,
  controlFlowFlattening: false,
};

async function buildObfuscatedSrc(stageDir) {
  const srcRoot = path.join(ROOT, 'src');
  const outRoot = path.join(stageDir, 'src');
  fs.rmSync(outRoot, { recursive: true, force: true });
  fs.mkdirSync(outRoot, { recursive: true });

  // ① generated 图标原样保留（中文文件名的相对 import，编译后无法安全改写）
  const genSrc = path.join(srcRoot, GENERATED_REL);
  const genOut = path.join(outRoot, GENERATED_REL);
  fs.mkdirSync(path.dirname(genOut), { recursive: true });
  fs.cpSync(genSrc, genOut, { recursive: true });

  // ② 决定哪些文件要混淆 / 哪些原样复制
  const allFiles = collectTs(srcRoot);
  const obfSet = new Set();
  for (const f of allFiles) {
    const rel = path.relative(srcRoot, f);
    const top = rel.split(path.sep)[0];
    if (OBFUSCATE_DIRS.includes(top)) {
      obfSet.add(f);
      continue;
    }
    if (OBFUSCATE_FILES.includes(rel)) {
      obfSet.add(f);
    }
  }

  const obfFiles = allFiles.filter((f) => obfSet.has(f));
  const plainFiles = allFiles.filter((f) => !obfSet.has(f));

  // 总代码量（用于算混淆占比）
  const totalBytes = allFiles.reduce((s, f) => s + fs.statSync(f).size, 0);
  const obfBytes = obfFiles.reduce((s, f) => s + fs.statSync(f).size, 0);
  console.log(
    `  混淆 ${obfFiles.length}/${allFiles.length} 个文件` +
      `（${(obfBytes / 1024).toFixed(0)} KB / ${(totalBytes / 1024).toFixed(0)} KB` +
      ` = ${((obfBytes / totalBytes) * 100).toFixed(1)}%）`,
  );

  // ③ 原样复制（未混淆）—— 保持 .ts/.tsx 扩展名，Metro 可直接编译
  for (const f of plainFiles) {
    const rel = path.relative(srcRoot, f);
    const dest = path.join(outRoot, rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(f, dest);
  }

  // ④ 逐文件 babel 编译 + 混淆（输出 .js）
  let ok = 0;
  const failed = [];
  for (const f of obfFiles) {
    const rel = path.relative(srcRoot, f).replace(/\.tsx?$/, '.js');
    const dest = path.join(outRoot, rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    try {
      const res = await babel.transformFileAsync(f, {
        cwd: ROOT,
        root: ROOT,
        presets: [['babel-preset-expo', { jsxImportSource: 'react' }]],
        babelrc: false,
        configFile: false,
        sourceMaps: false,
      });
      const obf = JavaScriptObfuscator.obfuscate(res.code, OBF_CONF);
      fs.writeFileSync(dest, obf.getObfuscatedCode(), 'utf8');
      ok++;
    } catch (e) {
      failed.push({ f: path.relative(ROOT, f), err: String(e.message).split('\n')[0].slice(0, 140) });
    }
  }
  console.log(`  混淆完成：${ok}/${obfFiles.length} 个文件`);
  if (failed.length) {
    for (const x of failed.slice(0, 10)) console.log(`    [失败] ${x.f} -> ${x.err}`);
    throw new Error(`有 ${failed.length} 个文件混淆失败，中止`);
  }
  return ok;
}

/* ------------------------------------------------------------------ */
/* 2. 组装交付目录                                                      */
/* ------------------------------------------------------------------ */
function copyInto(stageDir, name) {
  const src = path.join(ROOT, name);
  if (!fs.existsSync(src)) {
    console.log(`  [跳过] ${name}（不存在）`);
    return false;
  }
  const dest = path.join(stageDir, name);
  fs.cpSync(src, dest, { recursive: true });
  return true;
}

async function main() {
  /**
   * ⚠️ **2026-11-22** —— 允许「完全不带密码」。
   * 之前 `--no-encrypt` 只是「不加密」，但仍走 `tar` 打包；
   * 现在：**无密码时**用普通 zip（`tar -a -c -f`），可直接双击解压。
   */
  const needPwd = !NO_ENCRYPT && !!PASSWORD;

  const stage = path.join(os.tmpdir(), `hst-customer-${Date.now()}`);
  fs.mkdirSync(stage, { recursive: true });
  console.log(`[1/4] 混淆源码（暂存：${stage}）...`);
  await buildObfuscatedSrc(stage);

  console.log('[2/4] 复制项目文件...');
  for (const name of KEEP_TOP) {
    if (name === 'src') continue; // 已在上面生成
    copyInto(stage, name);
  }
  // 入口改为指向混淆后的 src/App.js
  fs.writeFileSync(
    path.join(stage, 'index.ts'),
    [
      "import * as SplashScreen from 'expo-splash-screen';",
      "import { registerRootComponent } from 'expo';",
      "import App from './src/App';",
      '',
      'void SplashScreen.preventAutoHideAsync();',
      'registerRootComponent(App);',
      '',
    ].join('\n'),
    'utf8',
  );

  console.log('[3/4] 复制依赖（node_modules）...');
  const nmSrc = path.join(ROOT, 'node_modules');
  const nmDest = path.join(stage, 'node_modules');
  fs.cpSync(nmSrc, nmDest, {
    recursive: true,
    filter: (s) => {
      const rel = path.relative(nmSrc, s);
      if (!rel) return true;
      // 剔除 Windows 专属原生二进制（~37 MB）—— 客户在 macOS/Linux 上用不了
      if (/(^|[\\/])(@[^\\/]+[\\/])?[^\\/]*-(win32|windows)-[^\\/]+([\\/]|$)/.test(rel)) return false;
      return true;
    },
  });

  console.log('[4/4] 打包...');
  const baseName = argOf('--out') || `hst-app-customer-${STAMP}`;
  const zipPath = path.join(OUT_DIR, `${baseName}${needPwd ? '-encrypted' : ''}.zip`);
  fs.mkdirSync(OUT_DIR, { recursive: true });
  if (fs.existsSync(zipPath)) fs.rmSync(zipPath);

  if (!needPwd) {
    // ⚠️ 普通 zip（**无密码**）—— tar -a 会按扩展名选 zip 格式
    execFileSync('tar', ['-a', '-c', '-f', zipPath, '--options', 'hdrcharset=UTF-8', '-C', stage, '.']);
  } else {
    // 用 python + pyzipper 做 AES-256 加密（Windows 自带 tar 不支持加密 zip）
    const py = [
      'import os, sys, pyzipper',
      'stage, out, pwd = sys.argv[1], sys.argv[2], sys.argv[3].encode("utf-8")',
      'with pyzipper.AESZipFile(out, "w", compression=pyzipper.ZIP_DEFLATED, encryption=pyzipper.WZ_AES) as z:',
      '    z.setpassword(pwd)',
      '    for root, dirs, files in os.walk(stage):',
      '        for f in files:',
      '            p = os.path.join(root, f)',
      '            z.write(p, os.path.relpath(p, stage))',
      'print("encrypted zip written")',
      '',
    ].join('\n');
    const pyFile = path.join(stage, '_zipenc.py');
    fs.writeFileSync(pyFile, py, 'utf8');
    execFileSync('python', [pyFile, stage, zipPath, PASSWORD], { stdio: 'inherit' });
    fs.rmSync(pyFile, { force: true });
  }

  const mb = (fs.statSync(zipPath).size / 1024 / 1024).toFixed(1);
  console.log('');
  console.log('交付包：');
  console.log(`   ${zipPath}  (${mb} MB)`);
  console.log(`   密码：${needPwd ? PASSWORD : '（无密码）'}`);

  // 暂存目录清理（放 node_modules 副本很占空间）
  fs.rmSync(stage, { recursive: true, force: true });
}

main().catch((e) => {
  console.error('打包失败：' + e.message);
  process.exit(1);
});
