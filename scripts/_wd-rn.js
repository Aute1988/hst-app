const rows=[];
const walk=(el,d)=>{
  for(const c of el.children){
    const cs=getComputedStyle(c);
    const r2=c.getBoundingClientRect();
    const own=[...c.childNodes].filter(n=>n.nodeType===3).map(n=>n.textContent).join('').replace(/\s+/g,' ').trim();
    rows.push({d,tag:c.tagName,cls:String(c.className).slice(0,60),own,fs:cs.fontSize,fw:cs.fontWeight,color:cs.color,ta:cs.textAlign,lh:cs.lineHeight,m:cs.margin,p:cs.padding,x:+(r2.x-rr.x).toFixed(1),y:+(r2.y-rr.y).toFixed(1),w:+r2.width.toFixed(1),h:+r2.height.toFixed(1)});
    walk(c,d+1);
  }
};
walk(sc,0);
out.rows=rows;
out.html=sc.innerHTML.slice(0,6000);
