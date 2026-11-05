// 打包脚本 —— 生成含依赖的 zip
// 用法: node scripts/pack.mjs [输出名]
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(process.cwd());
const name = process.argv[2] || '20261103';
const outFile = path.join(ROOT, `${name}.zip`);

if (fs.existsSync(outFile)) fs.rmSync(outFile);

/** 需要排除的目录 */
const EXCLUDE_DIRS = ['.git', '.expo', '.expo-shared', 'release', 'dist', 'web-build', 'android', 'ios'];
/** 需要排除的文件（`.web.err` / `.web.out` 被运行中的 dev server 占用，会导致打包中断） */
const EXCLUDE_FILES = ['.DS_Store', 'Thumbs.db', '.web.err', '.web.out'];

console.log(`打包中... (含 node_modules，输出 ${name}.zip)`);

/**
 * ⚠️ 不用 `ZipFile::CreateFromDirectory` ——
 *    它遇到**被占用 / 无权限**的单个文件会直接抛异常中断，
 *    留下一个**残缺**的 zip（实测只写了 84 个条目就停了）。
 *    这里改为**逐项添加 + 跳过失败文件**，保证包完整。
 */
const ps = `
$ErrorActionPreference='Continue'
Add-Type -AssemblyName System.IO.Compression.FileSystem
Add-Type -AssemblyName System.IO.Compression

$root = [System.IO.Path]::GetFullPath('${ROOT}')
$out  = [System.IO.Path]::GetFullPath('${outFile}')
$skip = @(${EXCLUDE_DIRS.map((d) => `'${d}'`).join(',')})
$skipFiles = @(${EXCLUDE_FILES.map((d) => `'${d}'`).join(',')})

if (Test-Path -LiteralPath $out) { Remove-Item -LiteralPath $out -Force }

$zip = [System.IO.Compression.ZipFile]::Open($out, [System.IO.Compression.ZipArchiveMode]::Create)
$added = 0
$failed = 0

function Add-Tree([string]$baseDir, [string]$prefix) {
  $items = Get-ChildItem -LiteralPath $baseDir -Force -ErrorAction SilentlyContinue
  foreach ($it in $items) {
    if ($it.PSIsContainer) {
      if ($skip -contains $it.Name) { continue }
      Add-Tree $it.FullName ($prefix + $it.Name + '/')
    } else {
      if ($skipFiles -contains $it.Name) { continue }
      if ($it.Name -like '*.zip') { continue }
      $entryName = $prefix + $it.Name
      try {
        [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
          $zip, $it.FullName, $entryName, [System.IO.Compression.CompressionLevel]::Optimal
        ) | Out-Null
        $script:added++
      } catch {
        $script:failed++
      }
    }
  }
}

# 顶层目录 / 文件（排除 zip 自身）
$top = Get-ChildItem -LiteralPath $root -Force -ErrorAction SilentlyContinue
foreach ($it in $top) {
  if ($it.PSIsContainer) {
    if ($skip -contains $it.Name) { continue }
    Add-Tree $it.FullName ($it.Name + '/')
  } else {
    if ($skipFiles -contains $it.Name) { continue }
    if ($it.Name -like '*.zip') { continue }
    try {
      [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
        $zip, $it.FullName, $it.Name, [System.IO.Compression.CompressionLevel]::Optimal
      ) | Out-Null
      $script:added++
    } catch {
      $script:failed++
    }
  }
}

$zip.Dispose()
Write-Output ("ADDED=" + $added + " FAILED=" + $failed)
`;

const encoded = Buffer.from(ps, 'utf16le').toString('base64');

const r = spawnSync(
  'powershell',
  ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
  { cwd: ROOT, timeout: 40 * 60 * 1000, encoding: 'buffer' },
);

const stderr = r.stderr ? r.stderr.toString('utf8') : '';
const stdout = r.stdout ? r.stdout.toString('utf8') : '';

if (!fs.existsSync(outFile)) {
  console.error('打包失败');
  console.error((stderr || stdout).slice(-2000));
  process.exit(1);
}

// 校验条目数
const size = (fs.statSync(outFile).size / 1024 / 1024).toFixed(1);
console.log(`完成: ${name}.zip  (${size} MB)`);
const m = stdout.match(/ADDED=(\d+) FAILED=(\d+)/);
if (m) console.log(`条目: ${m[1]} 个（跳过失败 ${m[2]}）`);
