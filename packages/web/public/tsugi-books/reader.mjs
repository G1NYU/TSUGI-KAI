// Runs only on the separate ebook origin. No native bridge, account data,
// remote book URL or arbitrary JavaScript commands are part of this protocol.
import { createEpubNotes } from './epub-notes.mjs';

const stage = document.querySelector('#stage');
const allowedParent = location.origin === 'http://tsugi-books.localhost'
  ? 'http://aiostreams.localhost'
  : location.hostname === 'localhost' && location.protocol === 'http:'
    ? 'http://127.0.0.1:' + location.port : '';
const send = (type, data = {}) => parent.postMessage({channel:'tsugi-ebook', type, ...data}, allowedParent);
let view, ebookNotes, pdf, page = 1, rendering, sequence = 0, opened = false;
let font = 18, flow = 'paginated', tone = 'app', family = 'serif', line = 1.65, measure = 'balanced', alignment = 'publisher', wantsCover = true;
const pages = {
  dark: ['#15171b','#e8e6df','dark'],
  warm: ['#261b17','#f2e7db','dark'],
  paper: ['#f5efdc','#30291e','light'],
  light: ['#ffffff','#202020','light'],
};
let appPage = pages.dark;
let paragraphSpacing = null, pageMargin = null, customWidth = 640;
let pdfFit = 'width', pdfZoom = 100, pdfRotation = 0;
let ready = false, navigating = false, searchSequence = 0;
let speechCapture, speechHighlight;
let autoFrame=0, columns=1;
let fontWeight=null, letterSpacing=null, indentParagraphs=false, dropCap=false;
const attached = new WeakSet();
function installKeys(doc) {
  if (!doc || attached.has(doc)) return;
  attached.add(doc);
  for(const action of ['pointerdown','wheel','touchstart','keydown'])doc.addEventListener(action,stopAutoScroll,{capture:true,passive:true});
  for(const action of ['wheel','touchmove'])doc.addEventListener(action,suspendNarrationFollow,{capture:true,passive:true});
  doc.addEventListener('selectionchange',()=>{if(doc.getSelection()?.isCollapsed===false)suspendNarrationFollow();});
  doc.addEventListener('pointerdown',event=>{
    // A native scrollbar drag is manual reading navigation too.
    if(event.target===view?.renderer||event.target===stage||event.target?.closest?.('a[href]'))suspendNarrationFollow();
  },{capture:true,passive:true});
  doc.addEventListener('keydown', event => {
    const element = event.target;
    if (event.defaultPrevented || event.isComposing || event.altKey ||
        element?.closest?.('input,textarea,select,button,[contenteditable]:not([contenteditable="false"]),[role="textbox"]')) return;
    const key=event.key.toLowerCase();
    if(event.ctrlKey||event.metaKey){
      if(ready&&key==='f'&&view?.renderer?.setStyles&&!event.repeat&&!event.shiftKey){event.preventDefault();send('desk-shortcut',{key:'search'});}
      return;
    }
    if(event.shiftKey){
      if(ready&&view&&!event.repeat&&(key==='j'||key==='k')){
        event.preventDefault();send('desk-shortcut',{key:key==='j'?'chapter-next':'chapter-previous'});
      }
      return;
    }
    if (event.key === 'Escape') { send('exit-fullscreen'); return; }
    if(ready&&!event.repeat&&['c','b','f','s','t'].includes(key)){
      event.preventDefault();send('desk-shortcut',{key});return;
    }
    if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End','PageUp','PageDown',' ','j','k'].includes(event.key))suspendNarrationFollow();
    const direction = { ArrowLeft:'left', ArrowRight:'right', PageUp:'prev', PageDown:'next', j:'next', k:'prev' }[event.key];
    if (!ready || typeof direction !== 'string') return;
    event.preventDefault();
    void navigate(direction).catch(()=>send('error'));
  });
}
async function navigate(direction) {
  if (!ready || navigating) return;
  navigating = true;
  try {
    if (pdf) {
      const delta = direction === 'left' || direction === 'prev' ? -1 : 1;
      const next = Math.min(pdf.numPages,Math.max(1,page+delta));
      if (next !== page) { page=next; await renderPDF(); }
    } else if (view?.renderer) {
      if (direction === 'left') await view.goLeft();
      else if (direction === 'right') await view.goRight();
      else if (direction === 'prev') await view.prev();
      else await view.next();
    }
  } finally { navigating=false; }
}
const finite = (n,min,max,fallback) => typeof n === 'number' && Number.isFinite(n) ? Math.max(min,Math.min(max,n)) : fallback;
const clean = value => typeof value === 'string' ? value.slice(0,1000) : '';
// App palettes use opaque six-digit hex or opaque RGB. Never embed raw message
// text in the isolated EPUB's stylesheet, even from the verified parent.
function asHex(value) {
  if (typeof value !== 'string' || value.length > 32) return null;
  if (/^#[0-9a-f]{6}$/iu.test(value)) return value.toLowerCase();
  const match = /^rgb\(\s*(\d{1,3})(?:\s*,\s*|\s+)(\d{1,3})(?:\s*,\s*|\s+)(\d{1,3})\s*\)$/u.exec(value);
  if (!match) return null;
  const channels = match.slice(1).map(Number);
  if (channels.some(channel => channel > 255)) return null;
  return '#'+channels.map(channel => channel.toString(16).padStart(2,'0')).join('');
}
function updateAppColors({ appBackground, appForeground }) {
  const bg = asHex(appBackground), fg = asHex(appForeground);
  if (!bg || !fg || (appPage[0] === bg && appPage[1] === fg)) return false;
  const [r,g,b] = [1,3,5].map(i => {
    const c = parseInt(bg.slice(i,i+2),16) / 255;
    return c <= .04045 ? c / 12.92 : ((c+.055) / 1.055) ** 2.4;
  });
  appPage = [bg,fg,r*.2126 + g*.7152 + b*.0722 > .179 ? 'light' : 'dark'];
  return true;
}
function applyStyle() {
  const [background, foreground, scheme] = tone === 'app' ? appPage : pages[tone];
  stage.style.background = background;
  stage.style.color = foreground;
  stage.style.colorScheme = scheme;
  const renderer = view?.renderer;
  if (!renderer) return;
  const set = (name, value) => { if (renderer.getAttribute(name) !== value) renderer.setAttribute(name,value); };
  set('max-inline-size', (measure === 'custom' ? customWidth : {narrow:520,balanced:640,wide:760}[measure])+'px');
  applyColumns();
  for (const edge of ['top','right','bottom','left']) {
    const name = 'margin-'+edge;
    if (pageMargin===null) { if (renderer.hasAttribute(name)) renderer.removeAttribute(name); }
    else set(name,pageMargin+'px');
  }
  set('flow', flow);
  const fontStyle = family === 'publisher' ? '' : 'font-family:'+(family === 'sans' ? 'system-ui, sans-serif' : 'Georgia, serif')+' !important;';
  const alignmentStyle = alignment === 'publisher' ? '' : 'text-align:'+alignment+' !important;';
  const weightStyle=fontWeight===null?'':'font-weight:'+fontWeight+' !important;';
  const letterStyle=letterSpacing===null?'':'letter-spacing:'+letterSpacing+'px !important;';
  const indentStyle=indentParagraphs?' p { text-indent:1.45em !important; } p:first-of-type { text-indent:0 !important; }':'';
  const capStyle=dropCap?' :is(body,section,article) > p:first-of-type::first-letter { float:inline-start; font-size:2.9em !important; line-height:.9; margin-inline-end:.14em; }':'';
  const paragraphStyle = paragraphSpacing === null ? '' : ' p { margin-block-start:0 !important; margin-block-end:'+paragraphSpacing+'em !important; }';
  renderer.setStyles?.('html { color-scheme: '+scheme+'; background:'+background+' !important; color:'+foreground+' !important; --theme-bg-color:'+background+'; } body, p { '+fontStyle+' font-size:'+font+'px !important; line-height:'+line+' !important; '+alignmentStyle+weightStyle+letterStyle+' }'+paragraphStyle+indentStyle+capStyle+' ::highlight(tsugi-epub-speech) { background: #e8bc78; color: #281d14; }');

}
function applyColumns(){
  const renderer=view?.renderer;
  if(!renderer?.setStyles)return;
  // A wide app window can still have a narrow reading canvas when both
  // side panels are open. Adapt to the width of the actual isolated canvas.
  const value=columns===2&&flow==='paginated'&&stage.clientWidth>=720?'2':'1';
  if(renderer.getAttribute('max-column-count')!==value)renderer.setAttribute('max-column-count',value);
}
function appearance(message) {
  font = finite(message.font,12,42,font);
  line = finite(message.line,1.35,2.15,line);
  family = ['sans','publisher'].includes(message.family) ? message.family : 'serif';
  alignment = ['start','justify'].includes(message.alignment) ? message.alignment : 'publisher';
  fontWeight=[400,500,600].includes(message.fontWeight)?message.fontWeight:null;
  letterSpacing=finite(message.letterSpacing,-.5,2,null);
  indentParagraphs=message.indentParagraphs===true;
  dropCap=message.dropCap===true;
  paragraphSpacing = finite(message.paragraphSpacing,0,1.5,null);
  pageMargin = finite(message.pageMargin,0,64,null);
  measure = ['narrow','wide','custom'].includes(message.measure) ? message.measure : 'balanced';
  customWidth = Math.round(finite(message.customWidth,320,1200,640));
  tone = ['app','dark','warm','paper','light'].includes(message.tone) ? message.tone : tone;
  updateAppColors(message);
  flow = message.flow === 'scrolled' ? 'scrolled' : 'paginated';
  columns = message.columns===2?2:1;
  const fit = ['width','page','actual','custom'].includes(message.pdfFit) ? message.pdfFit : pdfFit;
  const zoom = finite(message.pdfZoom,50,200,pdfZoom);
  const rotation = [0,90,180,270].includes(message.pdfRotation) ? message.pdfRotation : pdfRotation;
  const relayout = fit !== pdfFit || (fit === 'custom' && zoom !== pdfZoom) || rotation !== pdfRotation;
  pdfFit = fit; pdfZoom = zoom; pdfRotation = rotation;
  applyStyle();
  return relayout;
}
function flatten(items, depth=0, output=[]) {
  if (depth>8 || !Array.isArray(items)) return output;
  for (const item of items) {
    if (output.length>=500) break;
    if (typeof item?.href==='string' && typeof item?.label==='string' && item.href.length<=4000)
      output.push({label:clean(item.label),target:item.href,depth});
    flatten(item?.subitems,depth+1,output);
  }
  return output;
}
// Convert embedded raster art to a bounded PNG inside the isolated renderer.
async function thumbnail(source, width, height) {
  if (!wantsCover || !width || !height || width*height > 24_000_000) return;
  const scale=Math.min(1,320/width,480/height);
  const canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(width*scale));
  canvas.height=Math.max(1,Math.round(height*scale));
  canvas.getContext('2d').drawImage(source,0,0,canvas.width,canvas.height);
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
  if(blob && blob.size<=512*1024){wantsCover=false;send('cover',{cover:blob});}
}
async function epubCover(book) {
  if(!wantsCover)return;
  const blob=await book.getCover?.();
  if(!(blob instanceof Blob)||!['image/png','image/jpeg','image/webp','image/gif'].includes(blob.type)||blob.size>8*1024*1024)return;
  const image=await createImageBitmap(blob);
  try{await thumbnail(image,image.width,image.height);}finally{image.close();}
}
function scrollFraction(scroll, size, viewport) {
  return Math.max(0, Math.min(1, scroll / Math.max(1, size-viewport)));
}
async function renderPDF(preserveScroll = false) {
  const id = ++sequence, number = page;
  rendering?.cancel();
  const current = await pdf.getPage(number);
  if (id !== sequence) return;
  const rotation = (current.rotate + pdfRotation) % 360;
  const first = current.getViewport({scale:1,rotation});
  const fitWidth = Math.min(2,Math.max(.05,(stage.clientWidth-24)/first.width));
  const fitHeight = Math.min(2,Math.max(.05,(stage.clientHeight-24)/first.height));
  const desired = pdfFit==='page' ? Math.min(fitWidth,fitHeight) :
    pdfFit==='actual' ? 1 : pdfFit==='custom' ? pdfZoom/100 : fitWidth;
  const ratio = Math.min(2,window.devicePixelRatio||1);
  const area = first.width*first.height;
  if (!Number.isFinite(area) || area<=0) throw Error('Invalid PDF page size');
  // Keep large scans/zoom bounded. The small headroom leaves room for canvas
  // integer rounding when the requested size reaches the pixel budget.
  const scale = Math.min(desired,Math.sqrt(23_900_000/area)/ratio);
  const viewport = current.getViewport({scale,rotation});
  const width = Math.ceil(viewport.width*ratio), height = Math.ceil(viewport.height*ratio);
  if (!Number.isFinite(width*height) || width*height>24_000_000) throw Error('Page too large');
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  canvas.style.width = viewport.width+'px'; canvas.style.height = viewport.height+'px';
  const task = current.render({canvasContext:canvas.getContext('2d'),viewport,transform:ratio===1?null:[ratio,0,0,ratio,0,0]});
  rendering = task;
  try { await task.promise; } catch(error) {
    if (id!==sequence || error?.name==='RenderingCancelledException') return;
    throw error;
  }
  if (id!==sequence) return;
  const samePage = preserveScroll && stage.dataset.page === String(number);
  const top = samePage ? scrollFraction(stage.scrollTop,stage.scrollHeight,stage.clientHeight) : 0;
  const left = samePage ? scrollFraction(Math.abs(stage.scrollLeft),stage.scrollWidth,stage.clientWidth) : 0;
  stage.replaceChildren(canvas);
  stage.dataset.page=String(number);
  stage.scrollTop=top*Math.max(0,stage.scrollHeight-stage.clientHeight);
  stage.scrollLeft=left*Math.max(0,stage.scrollWidth-stage.clientWidth);
  if (number===1 && wantsCover) await thumbnail(canvas,canvas.width,canvas.height).catch(()=>{});
  if (id===sequence) send('progress',{position:number,fraction:number/pdf.numPages});
}
async function open(message) {
  const file=message.file;
  if (opened || !(file instanceof File) || file.size<=0 || file.size>128*1024*1024) throw Error('Invalid local file');
  const bytes=new Uint8Array(await file.slice(0,5).arrayBuffer());
  opened=true;
  wantsCover=message.hasCover!==true;
  appearance(message);
  if (/\.pdf$/i.test(file.name) && bytes.join(',')==='37,80,68,70,45') {
    const engine=await import('./engine/vendor/pdfjs/pdf.mjs');
    engine.GlobalWorkerOptions.workerSrc=new URL('./engine/vendor/pdfjs/pdf.worker.mjs',import.meta.url).href;
    pdf=await engine.getDocument({
      data:new Uint8Array(await file.arrayBuffer()),isEvalSupported:false,enableXfa:false,cMapPacked:true,
      cMapUrl:new URL('./engine/vendor/pdfjs/cmaps/',import.meta.url).href,
      standardFontDataUrl:new URL('./engine/vendor/pdfjs/standard_fonts/',import.meta.url).href,
    }).promise;
    if(pdf.numPages<1||pdf.numPages>20000)throw Error('Unsupported page count');
    page=Math.trunc(finite(message.position,1,pdf.numPages,1)); stage.classList.add('pdf');
    await renderPDF();
    ready=true;
    send('opened',{title:file.name.replace(/\.pdf$/i,''),format:'pdf',pages:pdf.numPages,toc:[]});
  } else if (/\.epub$/i.test(file.name) && bytes[0]===80 && bytes[1]===75 && bytes[2]===3 && bytes[3]===4) {
    const engine=await import('./engine/view.js');
    // Force a normal EPUB MIME/name so other Foliate formats are never selected.
    const book=await engine.makeBook(new File([file],'local.epub',{type:'application/epub+zip'}));
    if(!book?.sections?.length||book.sections.length>5000)throw Error('Unsupported EPUB');
    view=document.createElement('foliate-view');
    view.addEventListener('external-link',event=>event.preventDefault());
    // Foliate emits each loaded chapter document; key events do not bubble
    // out of its nested, script-disabled EPUB iframe.
    view.addEventListener('load',event=>{installKeys(event.detail?.doc);requestAnimationFrame(()=>ebookNotes?.render());});
    function publishLocation(detail) {
      if (typeof detail?.cfi==='string' && detail.cfi.length<=4000) {
        const chapter = detail.tocItem?.href;
        const minutes=typeof detail.time?.total==='number'&&Number.isFinite(detail.time.total)?finite(detail.time.total,0,20000,0):undefined;
        send('progress',{position:detail.cfi,fraction:finite(detail.fraction,0,1,0),chapter:typeof chapter==='string' && chapter.length<=4000 ? chapter : '',minutes,section:detail.section?.current});
      }
    }
    view.addEventListener('relocate',event=>{ if (ready) {publishLocation(event.detail);ebookNotes?.render();} });
    stage.append(view);
    await view.open(book);
    applyStyle();
    await view.init({lastLocation:typeof message.position==='string'&&message.position.startsWith('epubcfi(')?message.position:null,showTextStart:true});
    ready=true;
    ebookNotes=createEpubNotes(view,send);
    for (const {doc} of view.renderer.getContents?.()??[]) installKeys(doc);
    const raw=book.metadata?.title;
    const title=typeof raw==='string'?raw:raw&&typeof raw==='object'?Object.values(raw).find(v=>typeof v==='string'):'';
    const bookLanguages=book.metadata?.language;
    const language=typeof bookLanguages==='string'?bookLanguages:Array.isArray(bookLanguages)?bookLanguages.find(v=>typeof v==='string'):undefined;
    send('opened',{title:clean(title)||file.name.replace(/\.epub$/i,''),format:'epub',language:typeof language==='string'?language.slice(0,48):undefined,toc:flatten(book.toc),reflowable:typeof view.renderer.setStyles === 'function'});
    publishLocation(view.lastLocation);
    void epubCover(book).catch(()=>{});
  } else throw Error('Unsupported book type');
}
async function findPassages(message) {
  if(!ready||!view?.renderer?.setStyles||typeof message.request!=='string'||!(/^[a-f0-9]{32}$/u.test(message.request))||
    typeof message.query!=='string'||message.query.length>120||/[\x00-\x1f\x7f]/u.test(message.query))return;
  const query=message.query.trim();
  if(query.length<2)return;
  const request=message.request, sequence=++searchSequence, deadline=performance.now()+4000;
  const rows=[];
  let limited=false, sections=0;
  const clip=value=>typeof value==='string'?value.slice(0,240):'';
  try {
    for await(const part of view.search({query,wholeWords:false})) {
      if(sequence!==searchSequence)return;
      if(part==='done')break;
      if(typeof part.progress==='number'&&++sections>400){limited=true;break;}
      for(const row of part.subitems??[]){
        if(rows.length>=40){limited=true;break;}
        const target=row?.cfi;
        if(typeof target!=='string'||target.length>4000||!/^epubcfi\([^\x00-\x1f\x7f]+\)$/u.test(target))continue;
        rows.push({target,label:clip(part.label),before:clip(row.excerpt?.pre),match:clip(row.excerpt?.match),after:clip(row.excerpt?.post)});
      }
      if(limited||performance.now()>=deadline){limited=true;break;}
    }
  } catch { limited=true; }
  if(sequence===searchSequence)send('desk-search-result',{request,rows,limited});
}
const SPEECH_RANGE='tsugi-epub-speech';
function clearSpokenPassage(){
  if(speechHighlight?.registry.get(SPEECH_RANGE)===speechHighlight?.entry)speechHighlight?.registry.delete(SPEECH_RANGE);
  speechHighlight=undefined;
}
function captureSpokenText(request,prepared=false,follow=false){
  if(!ready||!view?.renderer?.setStyles||typeof request!=='string'||!(/^[a-f0-9]{32}$/u.test(request)))return;
  clearSpokenPassage();
  const here=view.lastLocation, section=here?.section?.current;
  const visible=here?.range,start=visible?.startContainer;
  const doc=start?.ownerDocument;
  const paragraphs=[],blocks=[];
  const maxParagraphs=prepared?2000:60,maxText=prepared?48000:24000,maxBlock=prepared?24000:2500;
  let limited=false,startOffset=0;
  if(doc?.body && view.renderer.getContents().some(item=>item.index===section&&item.doc===doc)){
    const selector='h1,h2,h3,h4,p,li,blockquote,dd,dt';
    const candidates=doc.body.querySelectorAll(selector);
    const walker=doc.createTreeWalker(doc.body,NodeFilter.SHOW_ELEMENT);
    const collapsedToBody=visible.collapsed&&start===doc.body;
    const frame=doc.defaultView?.frameElement?.getBoundingClientRect();
    const viewport=view.renderer.getBoundingClientRect();
    const range=doc.createRange();
    let total=0, walked=0;
    for(let node=walker.nextNode();node&&walked++<12000;node=walker.nextNode()){
      if(!node.matches(selector)||node.querySelector(selector)||node.closest('[hidden],[aria-hidden=true],nav,script,style'))continue;
      const raw=node.textContent??'',source=raw.trim();
      if(!source)continue;
      if(!paragraphs.length){
        range.selectNodeContents(node);
        // Foliate may put the leading edge on a containing div rather than
        // a paragraph. Compare DOM positions instead of falling back to the
        // start of the chapter. A collapsed body has no trustworthy position.
        if(collapsedToBody){
          if(!frame||!Array.from(range.getClientRects()).some(r=>r.width>0&&r.height>0&&
              r.right+frame.left>viewport.left&&r.left+frame.left<viewport.right&&
              r.bottom+frame.top>viewport.top&&r.top+frame.top<viewport.bottom))continue;
        }else{
          const at=range.comparePoint(start,visible.startOffset);
          if(at>0)continue;
          if(at===0&&node.contains(start)){
            range.setEnd(start,visible.startOffset);
            startOffset=Math.max(0,range.toString().length-(raw.length-raw.trimStart().length));
            if(startOffset>=source.length){startOffset=0;continue;}
            const prefix=/[\p{L}\p{M}\p{N}'’]+$/u.exec(source.slice(Math.max(0,startOffset-48),startOffset));
            if(prefix&&/[\p{L}\p{M}\p{N}'’]/u.test(source[startOffset]??''))startOffset-=prefix[0].length;
          }
        }
      }
      if(paragraphs.length>=maxParagraphs||source.length>Math.min(maxBlock,maxText-total)){
        if(prepared){limited=true;break;}
        if(paragraphs.length>=maxParagraphs||total>=maxText)break;
      }
      const text=source.slice(0,Math.min(maxBlock,maxText-total));
      paragraphs.push(text);blocks.push(node);total+=text.length;
    }
    if(prepared&&walked>=12000)limited=true;
    if(!paragraphs.length&&!candidates.length&&doc.body.innerText){
      const source=doc.body.innerText.trim();
      if(prepared&&source.length>maxBlock)limited=true;
      else if(source)paragraphs.push(source.slice(0,maxBlock));
    }
  }
  speechCapture={request,section,blocks,enabled:follow,follow,suspended:false};
  send('desk-speech-excerpt',{request,section,paragraphs,startOffset,limited});
}
function suspendNarrationFollow(){
  if(!speechCapture?.follow||speechCapture.suspended)return;
  speechCapture.suspended=true;
  send('desk-speech-follow-paused',{request:speechCapture.request});
}
function speechLine(block,offset){
  const doc=block.ownerDocument;
  const raw=block.textContent??'';
  let at=offset+raw.length-raw.trimStart().length;
  const walker=doc.createTreeWalker(block,NodeFilter.SHOW_TEXT);
  for(let node=walker.nextNode();node;node=walker.nextNode()){
    if(at>=node.length){at-=node.length;continue;}
    const range=doc.createRange();
    range.setStart(node,at);
    range.setEnd(node,at+((node.data.codePointAt(at)??0)>0xffff?2:1));
    return range;
  }
}
function highlightSpokenPassage(message){
  if(message.request!==speechCapture?.request)return;
  clearSpokenPassage();
  if(message.enabled===true&&!speechCapture.enabled)speechCapture.suspended=false;
  speechCapture.enabled=message.enabled===true;
  speechCapture.follow=message.follow===true;
  if(message.active!==true){speechCapture=undefined;return;}
  if(!Number.isInteger(message.index)||speechCapture.section!==view?.lastLocation?.section?.current)return;
  const renderer=view?.renderer;
  const block=speechCapture.blocks[message.index],doc=block?.ownerDocument;
  if(!block?.isConnected||!renderer?.setStyles)return;
  const registry=doc.defaultView?.CSS?.highlights,Ctor=doc.defaultView?.Highlight;
  if(registry&&typeof Ctor==='function'){
    const range=doc.createRange();range.selectNodeContents(block);
    const entry=new Ctor(range);
    registry.set(SPEECH_RANGE,entry);speechHighlight={registry,entry};
  }
  if(!speechCapture.follow||speechCapture.suspended||!Number.isSafeInteger(message.offset)||message.offset<0||message.offset>=24000)return;
  // Never move a selected passage out from under the pointer. The frame
  // gates pending progress messages locally before the shell sees the pause.
  if(doc.getSelection()?.isCollapsed===false){suspendNarrationFollow();return;}
  const anchor=speechLine(block,message.offset);
  const line=anchor&&Array.from(anchor.getClientRects()).find(rect=>rect.width>0&&rect.height>0);
  const frame=doc.defaultView?.frameElement?.getBoundingClientRect();
  if(!line||!frame)return;
  const viewport=renderer.getBoundingClientRect();
  const top=line.top+frame.top,bottom=line.bottom+frame.top,left=line.left+frame.left,right=line.right+frame.left;
  // Let the reader stay still while the audible line is in view. Native
  // anchor navigation handles EPUB column breaks, RTL and vertical writing,
  // and avoids focus changes and decorative turns during narration.
  if(top<viewport.top-1||bottom>viewport.bottom+1||left<viewport.left-1||right>viewport.right+1)
    return renderer.scrollToAnchor(anchor,false,false).catch(()=>{});
}
function stopAutoScroll(){
  if(!autoFrame)return;
  cancelAnimationFrame(autoFrame);
  autoFrame=0;
  if(view?.renderer?.setStyles)view.renderer.subpixelOffset=0;
  send('desk-scroll-state',{playing:false});
}
function startAutoScroll(speed){
  stopAutoScroll();
  const renderer=view?.renderer, section=view?.lastLocation?.section?.current;
  if(!ready||document.hidden||!renderer?.setStyles||!renderer.scrolled||renderer.scrollProp!=='scrollTop'||
    !Number.isInteger(section)||typeof speed!=='number'||!Number.isFinite(speed)||speed<10||speed>100){
    send('desk-scroll-state',{playing:false});return;
  }
  let previous=performance.now(),carry=0;
  send('desk-scroll-state',{playing:true});
  const tick=now=>{
    const room=renderer.viewSize-renderer.end;
    if(document.hidden||view.renderer!==renderer||!renderer.scrolled||view.lastLocation?.section?.current!==section||
      !Number.isFinite(room)||room<3){stopAutoScroll();return;}
    carry+=Math.min(50,Math.max(0,now-previous))*speed/1000;previous=now;
    const delta=Math.min(Math.floor(carry),Math.floor(room)-2);
    if(delta>=1){
      const offset=renderer.containerPosition;renderer.containerPosition=offset+delta;carry-=delta;
      if(renderer.containerPosition<=offset){stopAutoScroll();return;}
    }
    renderer.subpixelOffset=Math.min(carry,.99);
    autoFrame=requestAnimationFrame(tick);
  };
  autoFrame=requestAnimationFrame(tick);
}
async function handle(message) {
  switch(message.type) {
    case 'hello':send('ready');break;
    case 'open':await open(message);break;
    case 'next':case 'prev':case 'left':case 'right':suspendNarrationFollow();stopAutoScroll();await navigate(message.type);break;
    case 'go':
      suspendNarrationFollow();stopAutoScroll();
      if(view?.renderer && typeof message.target==='string' && message.target.length<=4000)await view.goTo(message.target);
      else if(pdf && typeof message.target==='number'){page=Math.trunc(finite(message.target,1,pdf.numPages,page));await renderPDF();}
      break;
    case 'desk-seek':
      suspendNarrationFollow();stopAutoScroll();
      if(ready&&view?.renderer&&typeof message.fraction==='number'&&Number.isFinite(message.fraction)&&message.fraction>=0&&message.fraction<=1)
        await view.goToFraction(message.fraction);
      break;
    case 'desk-search':await findPassages(message);break;
    case 'desk-search-cancel':searchSequence++;view?.clearSearch?.();break;
    case 'desk-speech-text':captureSpokenText(message.request,message.prepared===true,message.follow===true);break;
    case 'desk-speech-progress':await highlightSpokenPassage(message);break;
    case 'desk-speech-resume-follow':if(message.request===speechCapture?.request)speechCapture.suspended=false;break;
    case 'desk-speech-clear':clearSpokenPassage();speechCapture=undefined;break;
    case 'desk-scroll-start':startAutoScroll(message.speed);break;
    case 'desk-scroll-stop':stopAutoScroll();break;
    case 'app-colors':if(opened&&updateAppColors(message)&&tone==='app')applyStyle();break;
    case 'appearance':stopAutoScroll();if(appearance(message)&&pdf&&ready)await renderPDF(true);break;
    case 'notes-capture':await ebookNotes?.capture(message.request);break;
    case 'notes-highlights':ebookNotes?.update(message.rows);break;
    case 'notes-jump':suspendNarrationFollow();await ebookNotes?.jump(message.id);break;
  }
}
if(window.parent!==window && allowedParent) {
  installKeys(document);
  window.addEventListener('message',event=>{
    if(event.origin!==allowedParent||event.source!==parent||event.data?.channel!=='tsugi-ebook')return;
    void handle(event.data).catch(()=>send('error'));
  });
  let timer;
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stopAutoScroll();});
  window.addEventListener('pagehide',stopAutoScroll);
  window.addEventListener('resize',()=>{stopAutoScroll();applyColumns();clearTimeout(timer);timer=setTimeout(()=>{if(pdf&&ready)void renderPDF(true).catch(()=>send('error'));},180);});
  send('ready');
}
