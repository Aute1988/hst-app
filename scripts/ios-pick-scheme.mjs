/**
 * 从 `xcodebuild -list -json` 的输出中挑出一个可用的 scheme。
 *
 * 用法：xcodebuild -workspace "$WS" -list -json | node scripts/ios-pick-scheme.mjs [首选名]
 *
 * 优先返回与传入「首选名」相同的 scheme；否则返回第一个非 Pods/Tests 的 scheme。
 * 找不到时输出空行。
 */
import fs from 'node:fs';

const preferred = process.argv[2] || '';

let raw = '';
try {
  raw = fs.readFileSync(0, 'utf8');
} catch {
  process.stdout.write('');
  process.exit(0);
}

/** xcodebuild -list -json 可能输出多个 JSON 文档（前面带警告文本） */
function parseJsonLoose(text) {
  const start = text.indexOf('{');
  if (start < 0) return null;
  let depth = 0;
  let end = -1;
  for (let i = start; i < text.length; i++) {
    if (text[i] === '{') depth++;
    else if (text[i] === '}') {
      depth--;
      if (depth === 0) {
        end = i + 1;
        break;
      }
    }
  }
  if (end < 0) return null;
  try {
    return JSON.parse(text.slice(start, end));
  } catch {
    return null;
  }
}

const data = parseJsonLoose(raw);
const schemes = data?.workspace?.schemes ?? [];

if (preferred && schemes.includes(preferred)) {
  process.stdout.write(preferred);
  process.exit(0);
}

const fallback = schemes.find((s) => !/(^Pods|Tests?$)/i.test(s));
process.stdout.write(fallback ?? '');
