// Isolated EPUB annotation adapter. Only resolved ranges inside the currently
// open local book are painted. No user note body, HTML, href or
// network destination is accepted by this module.
const STYLE='::highlight(tsugi-epub-note){background-color:rgba(222,143,80,.47)}';
const CONTEXT=48, MAX_SECTION=1_000_000, MAX_TEXT=500, MAX_CFI=4_000, MAX_NOTES=600;
const ID=/^[a-f0-9]{32}$/u, SHA=/^[a-f0-9]{64}$/u;
const validLocator=value=>typeof value==='string'&&value.length<=MAX_CFI&&value.startsWith('epubcfi(')&&value.endsWith(')')&&!/[\x00-\x1f\x7f]/u.test(value);
const validToken=value=>typeof value==='string'&&ID.test(value);
const validQuote=value=>!!value&&typeof value==='object'&&Object.keys(value).length===5&&Number.isSafeInteger(value.from)&&value.from>=0&&value.from<MAX_SECTION&&
  typeof value.text==='string'&&value.text.length<=MAX_TEXT&&value.text.trim().length>0&&typeof value.before==='string'&&value.before.length<=CONTEXT&&
  typeof value.after==='string'&&value.after.length<=CONTEXT&&typeof value.sectionDigest==='string'&&SHA.test(value.sectionDigest);
const validRow=row=>!!row&&typeof row==='object'&&Object.keys(row).length===3&&validToken(row.id)&&validLocator(row.locator)&&validQuote(row.quote);
const goodSection=section=>Number.isSafeInteger(section)&&section>=0&&section<5000;

async function textDigest(text){
  const bytes=new TextEncoder().encode(text);
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
}
function bodyRange(doc,from,to){
  const root=doc.body;if(!root||from<0||to<=from)return;
  const walker=doc.createTreeWalker(root,NodeFilter.SHOW_TEXT);
  let at=0,range;
  for(let node=walker.nextNode();node;node=walker.nextNode()){
    const count=node.textContent?.length??0;
    if(!range&&from<at+count){range=doc.createRange();range.setStart(node,from-at);}
    if(range&&to<=at+count){range.setEnd(node,to-at);return range;}
    at+=count;
  }
}
export function exactEpubQuoteMatch(section,quote){
  if(typeof section!=='string'||section.length>MAX_SECTION||!validQuote(quote))return undefined;
  const {text,before,after}=quote;
  let candidate;
  for(let at=section.indexOf(text);at>=0;at=section.indexOf(text,at+1)){
    const beforeMatches=before?section.slice(Math.max(0,at-before.length),at)===before:at===0;
    const afterMatches=after?section.slice(at+text.length,at+text.length+after.length)===after:at+text.length===section.length;
    if(!beforeMatches||!afterMatches)continue;
    if(candidate!==undefined)return undefined;
    candidate=at;
  }
  return candidate;
}

export function createEpubNotes(view,send){
  let indexed=new Map();
  const decorated=new WeakSet();
  const sectionDigests=new WeakMap();
  let frame=0,paintVersion=0;
  function digestFor(doc,text){
    const cached=sectionDigests.get(doc);
    if(cached?.text===text)return cached.value;
    const value=textDigest(text).catch(()=>undefined);
    sectionDigests.set(doc,{text,value});
    return value;
  }
  const disabled=typeof view.renderer?.setStyles!=='function';
  function captureRange(){
    const contents=(view.renderer.getContents?.()??[]).slice(0,12);
    for(const {doc,index} of contents){
      if(!doc?.body||!goodSection(index))continue;
      const selection=doc.getSelection();
      if(!selection||selection.isCollapsed||selection.rangeCount!==1)continue;
      const range=selection.getRangeAt(0);
      if(!doc.body.contains(range.startContainer)||!doc.body.contains(range.endContainer))continue;
      const text=range.toString();
      if(!text.trim()||text.length>MAX_TEXT)continue;
      const section=doc.body.textContent??'';
      if(section.length>MAX_SECTION)continue;
      const prefix=doc.createRange();prefix.selectNodeContents(doc.body);prefix.setEnd(range.startContainer,range.startOffset);
      const from=prefix.toString().length;
      if(section.slice(from,from+text.length)!==text)continue;
      const locator=view.getCFI(index,range);
      if(!validLocator(locator))continue;
      return {section,index,locator,from,text};
    }
  }
  async function capture(request){
    if(!validToken(request))return;
    try{
      const selected=!disabled&&captureRange();
      if(selected){
        const {section,index,locator,from,text}=selected;
        const quote={from,text,before:section.slice(Math.max(0,from-CONTEXT),from),after:section.slice(from+text.length,from+text.length+CONTEXT),sectionDigest:await textDigest(section)};
        send('notes-selection',{request,value:{index,locator,quote}});return;
      }
    }catch{/* No safe selection in the current layout. */}
    send('notes-selection',{request,value:null});
  }
  function update(rows){
    if(disabled||!Array.isArray(rows)||rows.length>MAX_NOTES)return;
    const next=new Map(), ids=new Set();
    for(const row of rows){
      if(!validRow(row)||ids.has(row.id))return;
      ids.add(row.id);
      try{
        const {index,anchor}=view.resolveCFI(row.locator);
        if(!goodSection(index)||typeof anchor!=='function')continue;
        next.set(index,[...(next.get(index)??[]),{...row,anchor}]);
      }catch{/* An invalid or old CFI is not followed. */}
    }
    indexed=next;
    render();
  }
  function render(){
    if(disabled||frame)return;
    frame=requestAnimationFrame(()=>{frame=0;void paint(++paintVersion).catch(()=>{});});
  }
  async function paint(version){
    const source=indexed;
    const contents=(view.renderer.getContents?.()??[]).slice(0,12).map(({doc,index})=>({doc,index,section:doc?.body?.textContent??''}));
    const digests=await Promise.all(contents.map(({doc,index,section})=>doc?.body&&source.has(index)&&section.length<=MAX_SECTION?digestFor(doc,section):undefined));
    if(version!==paintVersion||source!==indexed)return;
    const found=new Map();
    for(const [docIndex,{doc,index,section}] of contents.entries()){
      const digest=digests[docIndex];
      const window=doc?.defaultView, registry=window?.CSS?.highlights;
      if(!doc?.body||!registry||typeof window.Highlight!=='function'||doc.body.textContent!==section)continue;
      const rows=source.get(index)??[];
      if(!rows.length){registry.delete('tsugi-epub-note');continue;}
      if(!decorated.has(doc)){
        const style=doc.createElementNS('http://www.w3.org/1999/xhtml','style');style.textContent=STYLE;
        (doc.head??doc.documentElement).append(style);decorated.add(doc);
      }
      const ranges=[];
      for(const row of rows){
        const {text,before,after}=row.quote;
        if(!found.has(row.id))found.set(row.id,false);
        try{
          if(section.length>MAX_SECTION)continue;
          // CFI is a hint, not proof: confirm the surrounding text before
          // painting; use a unique exact quote/context if the range moved.
          const toRange=()=>{
            const anchor=row.anchor(doc);
            if(!anchor||anchor.collapsed||anchor.toString()!==text||!doc.body.contains(anchor.startContainer)||!doc.body.contains(anchor.endContainer))return;
            const prefix=doc.createRange();prefix.selectNodeContents(doc.body);prefix.setEnd(anchor.startContainer,anchor.startOffset);
            const from=prefix.toString().length,to=from+text.length;
            // Sections may be chunked; check both available neighbours.
            if(before&&section.slice(Math.max(0,from-before.length),from)!==before)return;
            if(after&&section.slice(to,to+after.length)!==after)return;
            return anchor;
          };
          const anchored=digest===row.quote.sectionDigest?toRange():undefined;
          const moved=anchored?undefined:exactEpubQuoteMatch(section,row.quote);
          const range=anchored??(moved===undefined?undefined:bodyRange(doc,moved,moved+text.length));
          if(range){ranges.push(range);found.set(row.id,true);}
        }catch{/* Leave the note visible in the notebook without a highlight. */}
      }
      if(ranges.length)registry.set('tsugi-epub-note',new window.Highlight(...ranges));else registry.delete('tsugi-epub-note');
    }
    if(found.size)send('notes-availability',{rows:[...found].map(([id,resolved])=>({id,resolved}))});
  }
  async function jump(id){
    if(!validToken(id)||disabled)return;
    const match=[...indexed.values()].flat().find(row=>row.id===id);
    if(!match)return;
    try{await view.goTo(match.locator);render();}catch{/* Unavailable remains in the notebook. */}
  }
  return {capture,update,render,jump};
}
