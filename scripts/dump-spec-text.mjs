import fs from 'node:fs';
import path from 'node:path';

const SPEC = '.tmp-spec';
const cov = JSON.parse(fs.readFileSync(path.join(SPEC, 'coverage.json'), 'utf8'));
const idx = fs.readFileSync(path.join(SPEC, '_index.txt'), 'utf8').trim().split('\n').map(l => l.split('\t'));
const idxMap = new Map(idx.map(([id, p]) => [id, p]));

const out = [];
for (let i = 0; i < 84; i++) {
  const id = String(i).padStart(2, '0');
  const f = path.join(SPEC, id + '.md');
  const md = fs.readFileSync(f, 'utf8');
  const text = (md.split('--TEXT--')[1] || '').split('--STRUCT--')[0].trim();
  const c = cov.find(x => x.page === idxMap.get(id)) || {};
  out.push('===== ' + id + ' ' + idxMap.get(id) + ' =====');
  out.push('RN: ' + (c.files || []).join(', '));
  out.push('MISSING(' + (c.missing || []).length + '/' + (c.total || 0) + '): ' + (c.missing || []).join(' | '));
  out.push('--TEXT--');
  out.push(text);
  out.push('');
}
fs.writeFileSync('.tmp-spec/dump-all-text.txt', out.join('\n'), 'utf8');
console.log('bytes', fs.statSync('.tmp-spec/dump-all-text.txt').size);
