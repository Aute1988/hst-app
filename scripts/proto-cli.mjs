import { protoBody, protoClasses, protoTexts, cssFor } from './proto.mjs';

const args = process.argv.slice(2);
const mode = args[0];
const files = args.slice(1);

if (mode === 'body') {
  for (const f of files) {
    console.log('=== ' + f + ' ===');
    console.log(protoBody(f));
    console.log('');
  }
} else if (mode === 'classes') {
  for (const f of files) {
    console.log('=== ' + f + ' ===');
    console.log(protoClasses(f).join(' '));
    console.log('');
  }
} else if (mode === 'texts') {
  for (const f of files) {
    console.log('=== ' + f + ' ===');
    console.log(protoTexts(f).join(' | '));
    console.log('');
  }
} else if (mode === 'css') {
  for (const cls of files) {
    console.log('=== .' + cls + ' ===');
    for (const r of cssFor(cls)) console.log(`${r.sel} { ${r.body.replace(/\s+/g, ' ')} }`);
    console.log('');
  }
}
