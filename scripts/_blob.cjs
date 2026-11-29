/**
 * 临时 —— 诊断某个 git blob 的原始字节 + 编码
 * 用法：node scripts/_blob.cjs <ref> <path>
 */
const { execFileSync } = require('node:child_process');

const ref = process.argv[2] || 'HEAD';
const file = process.argv[3] || 'src/api/config.ts';

const buf = execFileSync('git', ['cat-file', 'blob', `${ref}:${file}`], {
  maxBuffer: 64 * 1024 * 1024,
});
console.log(`${ref}:${file}`);
console.log('bytes =', buf.length);
console.log('first 8 =', [...buf.slice(0, 8)].join(','));
console.log('BOM utf8  =', buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf);
console.log('BOM utf16le=', buf[0] === 0xff && buf[1] === 0xfe);
console.log('--- first 120 bytes as latin1 ---');
console.log(buf.slice(0, 120).toString('latin1'));
