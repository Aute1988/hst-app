const rroot = document.querySelector('[data-testid="route-Deposit"]');
const all = [...rroot.querySelectorAll('*')];
out.opts = all.filter((e) => getComputedStyle(e).flexWrap === 'wrap').map((e) => M(e, ['display','gap','margin','height','padding']));
out.fsh = all.filter((e) => getComputedStyle(e).fontWeight === '600' && getComputedStyle(e).fontSize === '13px' && e.children.length === 0).map((e) => M(e, ['marginBottom','display','fontSize']));
out.inputs = all.filter((e) => e.tagName === 'INPUT').map((e) => M(e, ['width','fontSize','height','padding']));
out.cardH = (() => { const e = all.find((x) => x.textContent === '选择币种' && x.children.length === 0); let p = e; for (let i=0;i<5&&p;i++){ p = p.parentElement; if (p && getComputedStyle(p).borderRadius === '14px') break; } return p ? M(p, ['padding','height']) : null; })();
out.amtRow = (() => { const e = all.find((x) => x.tagName === 'INPUT'); return e ? M(e.parentElement, ['display','alignItems','borderBottom','margin','height','width']) : null; })();
