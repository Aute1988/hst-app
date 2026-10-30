#!/usr/bin/env node
/**
 * 生成 App 图标 / 启动图资源（assets/）。
 *
 * 依赖：sharp
 * 输出：
 *   assets/icon.png            1024x1024  应用图标
 *   assets/adaptive-icon.png   1024x1024  Android 自适应图标前景
 *   assets/splash.png          1284x2778  启动图
 *   assets/favicon.png          64x64     Web favicon
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'assets');

fs.mkdirSync(OUT, { recursive: true });

/** 应用图标 SVG：品牌橙红 + 深色 V 形标志 */
const APP_ICON = `
<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#FF8A3D"/>
      <stop offset="0.55" stop-color="#FF5A3C"/>
      <stop offset="1" stop-color="#F4511E"/>
    </linearGradient>
    <linearGradient id="sh" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#FFFFFF" stop-opacity="0.30"/>
      <stop offset="1" stop-color="#FFFFFF" stop-opacity="0"/>
    </linearGradient>
  </defs>
  <rect width="1024" height="1024" fill="url(#bg)"/>
  <circle cx="512" cy="512" r="380" fill="#FFFFFF" opacity="0.10"/>
  <path d="M236 340 L512 700 L788 340 L676 340 L512 552 L348 340 Z" fill="#FFFFFF"/>
  <path d="M300 760 H724" stroke="#FFFFFF" stroke-width="52" stroke-linecap="round" opacity="0.92"/>
  <rect width="1024" height="1024" fill="url(#sh)"/>
</svg>`;

/** Android 自适应图标前景：安全区内居中 */
const ADAPTIVE = `
<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  <path d="M356 400 L512 640 L668 400 L592 400 L512 512 L432 400 Z" fill="#FFFFFF"/>
  <path d="M392 700 H632" stroke="#FFFFFF" stroke-width="42" stroke-linecap="round"/>
</svg>`;

/** 启动图：居中 Logo + 标语 */
const SPLASH = `
<svg xmlns="http://www.w3.org/2000/svg" width="1284" height="2778" viewBox="0 0 1284 2778">
  <defs>
    <linearGradient id="hero" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#0A1F5C"/>
      <stop offset="0.55" stop-color="#1546C8"/>
      <stop offset="1" stop-color="#36A8FF"/>
    </linearGradient>
  </defs>
  <rect width="1284" height="2778" fill="#FFFFFF"/>
  <rect width="1284" height="1860" fill="url(#hero)"/>
  <circle cx="642" cy="880" r="300" fill="#FFFFFF" opacity="0.08"/>
  <g transform="translate(642 880) scale(3.4) translate(-256 -256)">
    <path d="M236 340 L512 700 L788 340 L676 340 L512 552 L348 340 Z" fill="#FFFFFF"/>
    <path d="M300 760 H724" stroke="#FFFFFF" stroke-width="52" stroke-linecap="round" opacity="0.92"/>
  </g>
  <text x="642" y="1420" font-family="PingFang SC, Microsoft YaHei, sans-serif"
        font-size="96" font-weight="800" fill="#FFFFFF" text-anchor="middle" letter-spacing="8">华盛通</text>
  <text x="642" y="1510" font-family="PingFang SC, Microsoft YaHei, sans-serif"
        font-size="44" fill="#FFFFFF" opacity="0.88" text-anchor="middle" letter-spacing="6">投资全球 · 一站掌握</text>
</svg>`;

async function writeSvg(svg, file) {
  const buf = Buffer.from(svg);
  await sharp(buf).png().toFile(path.join(OUT, file));
  console.log(`  ok  ${file}`);
}

async function main() {
  await writeSvg(APP_ICON, 'icon.png');
  await writeSvg(ADAPTIVE, 'adaptive-icon.png');
  await writeSvg(SPLASH, 'splash.png');
  await writeSvg(APP_ICON, 'favicon.png');

  // 缩放到实际需要的尺寸
  await sharp(path.join(OUT, 'icon.png'))
    .resize(64, 64)
    .png()
    .toFile(path.join(OUT, 'favicon.png'));
  console.log('  ok  favicon.png (64x64)');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
