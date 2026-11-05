const rows=[];
const walk=(el,d)=>{
  for(const c of el.children){
    const cs=getComputedStyle(c);
    const r2=c.getBoundingClientRect();
    const own=[...c.childNodes].filter(n=>n.nodeType===3);
    const ownText=own.map(n=>n.textContent).join('').replace(/\s+/g,' ').trim();
    const rects=[];
    for(const n of own){
      if(!n.textContent.trim())continue;
      try{
        const rg=document.createRange();rg.selectNodeContents(n);
        for(const x of rg.getClientRects()){
          if(x.width>0&&x.height>0)rects.push({x:+(x.x-base.x).toFixed(1),y:+(x.y-base.y).toFixed(1),w:+x.width.toFixed(1),h:+x.height.toFixed(1)});
        }
      }catch(e){}
    }
    rows.push({d,tag:c.tagName,cls:String(c.className).slice(0,40),own:ownText,fs:cs.fontSize,fw:cs.fontWeight,color:cs.color,ta:cs.textAlign,ls:cs.letterSpacing,m:cs.margin,p:cs.padding,x:+(r2.x-base.x).toFixed(1),y:+(r2.y-base.y).toFixed(1),w:+r2.width.toFixed(1),h:+r2.height.toFixed(1)});
    walk(c,d+1);
  }
};
walk(root,0);
out.rows=rows;
out.html=root.innerHTML.slice(0,4000);
