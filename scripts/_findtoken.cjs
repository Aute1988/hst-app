const fs = require('fs');
const dir = 'C:/Users/Administrator/.cursor/projects/d-Users-Administrator-Desktop-hst/agent-transcripts';
const files = fs.readdirSync(dir).filter(f => f.endsWith('.jsonl'));
for (const f of files) {
  const s = fs.readFileSync(dir + '/' + f, 'utf8');
  const lines = s.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (/GITHUB_TOKEN/.test(l)) {
      // print only short snippets around token-ish assignments
      const m = l.match(/GITHUB_TOKEN[^\n]{0,120}/g);
      if (m) console.log(f, '|', m.join(' ~ ').slice(0, 400));
    }
  }
}
