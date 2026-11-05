import fs from 'node:fs';
const s = fs.readFileSync('20261102.html', 'utf8');

function grab(marker) {
  const i = s.indexOf(marker);
  if (i < 0) throw new Error('not found: ' + marker);
  const seg = s.slice(i);
  const m = seg.match(/base64,([A-Za-z0-9+/=]+)/);
  return m ? m[1] : null;
}

const scene = grab('<img class="scene"');
const arrow = grab('class="arrow"');
const avatar = grab('advisor-avatar');
console.log('scene', scene && scene.length);
console.log('arrow', arrow && arrow.length);
console.log('avatar', avatar && avatar.length);

if (scene) fs.writeFileSync('assets/oa-scene.png', Buffer.from(scene, 'base64'));
if (arrow) fs.writeFileSync('assets/oa-arrow.png', Buffer.from(arrow, 'base64'));
if (avatar) fs.writeFileSync('assets/oa-advisor.jpg', Buffer.from(avatar, 'base64'));
