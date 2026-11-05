const ts = require('typescript');
const fs = require('fs');
const file = 'src/screens/AuthScreen.tsx';
const text = fs.readFileSync(file, 'utf8');
const src = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const d = src.parseDiagnostics[0];
console.log(d.start, d.length, JSON.stringify(text.slice(d.start - 30, d.start + 60)));
