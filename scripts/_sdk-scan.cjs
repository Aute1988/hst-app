const fs = require('fs');
const path = require('path');

function listAll(dir, depth, max) {
  if (depth > max) return [];
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  const out = [];
  for (const e of entries) {
    if (!e.isDirectory()) continue;
    if (e.name === '.git' || e.name === 'node_modules') continue;
    const p = path.join(dir, e.name);
    out.push(p);
    out.push(...listAll(p, depth + 1, max));
  }
  return out;
}

const root = process.argv[2];
const needle = process.argv[3] || 'expo-root-project';
for (const d of listAll(root, 0, 5)) {
  let files;
  try {
    files = fs.readdirSync(d);
  } catch {
    continue;
  }
  for (const f of files) {
    if (!/\.(gradle|kts|kt|toml|properties)$/.test(f)) continue;
    const p = path.join(d, f);
    let g;
    try {
      g = fs.readFileSync(p, 'utf8');
    } catch {
      continue;
    }
    if (!g.includes(needle)) continue;
    console.log('== ' + p);
    g.split('\n').forEach((l, i) => {
      if (new RegExp(needle, 'i').test(l) || /compileSdk|targetSdk|minSdk|buildTools/.test(l)) {
        console.log((i + 1) + ': ' + l.trim());
      }
    });
  }
}
