// 打包发布 zip（纯 Node 实现，处理中文路径 + 大量小文件）
// 用法: node scripts/pack-zip.cjs <out.zip>
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const ROOT = process.cwd();
const OUT = path.resolve(ROOT, process.argv[2] || '202611030724.zip');

const EXCLUDE_DIRS = new Set([
  '.git', '.expo', '.expo-shared',
  '.tmp', '.tmp-web', '.tmp-icons-backup',
  'release', 'dist', 'dist-web',
  'android', 'dark',
]);

const EXCLUDE_FILES = new Set(['audit-out.txt', '.web.err', '.web.out']);

const ALLOW_EXT = new Set([
  '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.json',
  '.html', '.css', '.md', '.txt', '.yml', '.yaml',
  '.png', '.jpg', '.jpeg', '.gif', '.svg', '.webp', '.ico',
  '.woff', '.woff2', '.ttf',
  '.gradle', '.properties', '.pro', '.xml', '.kt', '.java',
  '.sh', '.bat', '.ps1', '.m', '.mm', '.h', '.c', '.cpp',
  '.podspec', '.lock', '.map',
]);

function isExcludedFile(name) {
  if (EXCLUDE_FILES.has(name)) return true;
  if (name.startsWith('.tmp') || name.startsWith('.audit-')) return true;
  if (/^\.[fp rt]-/.test(name)) return true;
  const ext = path.extname(name).toLowerCase();
  if (!ext) return false;
  return !ALLOW_EXT.has(ext);
}

/* ---------------- ZIP 写入 ---------------- */
const chunks = [];
let offset = 0;
const central = [];

const CRC_TABLE = new Int32Array(256);
for (let n = 0; n < 256; n++) {
  let k = n;
  for (let j = 0; j < 8; j++) k = k & 1 ? 0xedb88320 ^ (k >>> 1) : k >>> 1;
  CRC_TABLE[n] = k;
}

function crc32(buf) {
  let crc = -1;
  for (let i = 0; i < buf.length; i++) crc = (crc >>> 8) ^ CRC_TABLE[(crc ^ buf[i]) & 0xff];
  return (crc ^ -1) >>> 0;
}

function write(u8) {
  chunks.push(u8);
  offset += u8.length;
}

/** DOS 时间戳 */
function dosTime(d) {
  const time =
    ((d.getHours() & 31) << 11) | ((d.getMinutes() & 63) << 5) | ((d.getSeconds() / 2) & 31);
  const date =
    (((d.getFullYear() - 1980) & 127) << 9) | (((d.getMonth() + 1) & 15) << 5) | (d.getDate() & 31);
  return { time, date };
}

function addFile(name, fullPath) {
  const data = fs.readFileSync(fullPath);
  const nameBuf = Buffer.from(name, 'utf8');
  const crc = crc32(data);
  const deflated = zlib.deflateRawSync(data, { level: 6 });
  const useDeflate = deflated.length < data.length;
  const body = useDeflate ? deflated : data;
  const method = useDeflate ? 8 : 0;
  const { time, date } = dosTime(fs.statSync(fullPath).mtime);

  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);           // version needed
  local.writeUInt16LE(0x0800, 6);       // flags: UTF-8 名称
  local.writeUInt16LE(method, 8);
  local.writeUInt16LE(time, 10);
  local.writeUInt16LE(date, 12);
  local.writeUInt32LE(crc, 14);
  local.writeUInt32LE(body.length, 18);
  local.writeUInt32LE(data.length, 22);
  local.writeUInt16LE(nameBuf.length, 26);
  local.writeUInt16LE(0, 28);

  const entry = {
    nameBuf, crc, method, time, date,
    compSize: body.length, rawSize: data.length,
    localOffset: offset,
  };
  central.push(entry);
  write(local);
  write(nameBuf);
  write(body);
}

function addDir(name) {
  const nameBuf = Buffer.from(name + '/', 'utf8');
  const { time, date } = dosTime(new Date());
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(0x0800, 6);
  local.writeUInt16LE(0, 8);           // stored
  local.writeUInt16LE(time, 10);
  local.writeUInt16LE(date, 12);
  local.writeUInt32LE(0, 14);
  local.writeUInt32LE(0, 18);
  local.writeUInt32LE(0, 22);
  local.writeUInt16LE(nameBuf.length, 26);
  local.writeUInt16LE(0, 28);
  central.push({ nameBuf, crc: 0, method: 0, time, date, compSize: 0, rawSize: 0, localOffset: offset });
  write(local);
  write(nameBuf);
}

function addTree(dirAbs, dirRel) {
  let entries;
  try {
    entries = fs.readdirSync(dirAbs, { withFileTypes: true });
  } catch (e) {
    console.error('READDIR FAIL', dirAbs, e.message);
    return;
  }
  for (const e of entries) {
    const abs = path.join(dirAbs, e.name);
    const rel = dirRel ? `${dirRel}/${e.name}` : e.name;
    let st;
    try {
      st = fs.lstatSync(abs);
    } catch {
      continue;
    }
    if (st.isSymbolicLink()) continue;
    if (st.isDirectory()) {
      addTree(abs, rel);
    } else if (st.isFile()) {
      try {
        addFile(rel, abs);
      } catch (err) {
        console.error('ADD FAIL', rel, err.message);
      }
    }
  }
}

/* ---------------- 执行 ---------------- */
const top = fs.readdirSync(ROOT, { withFileTypes: true });
for (const e of top) {
  if (e.isDirectory()) {
    if (EXCLUDE_DIRS.has(e.name)) continue;
    addTree(path.join(ROOT, e.name), e.name);
  } else {
    if (isExcludedFile(e.name)) continue;
    try {
      addFile(e.name, path.join(ROOT, e.name));
    } catch {
      /* 跳过 */
    }
  }
}

const cdStart = offset;
for (const e of central) {
  const h = Buffer.alloc(46);
  h.writeUInt32LE(0x02014b50, 0);
  h.writeUInt16LE(0x031e, 4);         // version made by (UNIX)
  h.writeUInt16LE(20, 6);
  h.writeUInt16LE(0x0800, 8);
  h.writeUInt16LE(e.method, 10);
  h.writeUInt16LE(e.time, 12);
  h.writeUInt16LE(e.date, 14);
  h.writeUInt32LE(e.crc, 16);
  h.writeUInt32LE(e.compSize, 20);
  h.writeUInt32LE(e.rawSize, 24);
  h.writeUInt16LE(e.nameBuf.length, 28);
  h.writeUInt16LE(0, 30);
  h.writeUInt16LE(0, 32);
  h.writeUInt16LE(0, 34);
  h.writeUInt16LE(0, 36);
  h.writeUInt32LE(0o644 << 16, 38);
  h.writeUInt32LE(e.localOffset, 42);
  write(h);
  write(e.nameBuf);
}
const cdSize = offset - cdStart;

const end = Buffer.alloc(22);
end.writeUInt32LE(0x06054b50, 0);
end.writeUInt16LE(0, 4);
end.writeUInt16LE(0, 6);
end.writeUInt16LE(central.length, 8);
end.writeUInt16LE(central.length, 10);
end.writeUInt32LE(cdSize, 12);
end.writeUInt32LE(cdStart, 16);
end.writeUInt16LE(0, 20);
write(end);

fs.writeFileSync(OUT, Buffer.concat(chunks));
console.log(`打包完成: ${OUT}`);
console.log(`条目数: ${central.length}`);
console.log(`大小: ${(fs.statSync(OUT).size / 1024 / 1024).toFixed(1)} MB`);
