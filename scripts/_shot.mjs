/**
 * 通用：按 route + 参数截图 + 输出正文文本
 *
 * 用法：node scripts/_shot.mjs Trade 600519 buy [outName]
 */
import { launch } from './_cdputil.mjs';

const RN = 'http://localhost:8081';
const route = process.argv[2] || '';
const code = process.argv[3] || '';
const side = process.argv[4] || '';
const out = process.argv[5] || `.tmp-shot-${route || 'home'}.png`;

const params = new URLSearchParams({ audit: '1', route });
if (code) params.set('code', code);
if (side) params.set('side', side);
const url = `${RN}/?${params.toString()}`;

const b = await launch(9400 + (process.pid % 50));
const ev = b.ev;

await ev(`location.href='${url}'`);
// 等启动页结束（3s）+ 深链导航完成
await new Promise((r) => setTimeout(r, 9000));

console.log('TEXT:', await ev(`document.body.innerText.replace(/\\n+/g,' | ').slice(0,1500)`));
await b.shot(out);
b.proc.kill();
process.exit(0);
