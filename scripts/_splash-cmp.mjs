import fs from 'node:fs';

const t = fs.readFileSync('C:/Users/Administrator/Downloads/Telegram Desktop/splash.html', 'utf8');
for (const kw of ['sp-slogan', 'sp-foot', 'sp-logo', 'sp-copy', 'sp-skip', 'sp-bar']) {
  const i = t.indexOf(kw, t.indexOf('<body'));
  console.log('=== ' + kw + ' ===');
  console.log(i < 0 ? 'NOT FOUND' : t.slice(i - 120, i + 500).replace(/[A-Za-z0-9+/=]{200,}/g, 'BASE64'));
  console.log();
}
