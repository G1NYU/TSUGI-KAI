/** Dev-only, offline audit of a pinned upstream release archive using the
 * production WASM worker. Never contacts a source or executes its JS in Node.
 * Run after prepare-novel-worker with Node 24 and a parsed local archive:
 * node tests/audit-lnreader-catalog.mjs <archive-root> <commit> [output.json] [--madara-fixtures] */
import { readFile,writeFile } from 'node:fs/promises';
import { sep,resolve } from 'node:path';
import { Worker,MessageChannel } from 'node:worker_threads';
import { compatibleNovelPackages,parseNovelRepositoryRevision } from '../src/app/read/lnreader-extension-package.ts';

const [local,pin,out,fixtureMode]=process.argv.slice(2);
if(!local||!pin)throw Error('Both an upstream archive root and pinned commit are required');
const archive=resolve(local);
const workerURL=new URL('../public/tsugi-novels/worker.mjs',import.meta.url).href;
const bootstrap=`
const {parentPort,MessagePort}=require('node:worker_threads');
globalThis.self=globalThis;
globalThis.MessagePort=MessagePort;
import(${JSON.stringify(workerURL)}).then(()=>parentPort.on('message', data=>self.onmessage({data})));
`;
const raw=JSON.parse(await readFile(resolve(archive,'.dist/plugins.min.json'),'utf8'));
const index='https://raw.githubusercontent.com/LNReader/lnreader-plugins/plugins/v3.0.0/.dist/plugins.min.json';
const eligible=compatibleNovelPackages(raw,parseNovelRepositoryRevision(index,pin));
const checked=new Array(eligible.length);
let cursor=0;
function probe(script, operation, args=[], fixtureOrigin, fixtureParagraph='A fixture chapter paragraph.'){
  const worker=new Worker(bootstrap,{eval:true});
  const {port1,port2}=new MessageChannel();
  return new Promise(resolve=>{
    let ended=false;
    const finish=result=>{
      if(ended)return;
      ended=true;
      clearTimeout(timer);
      port1.close();
      void worker.terminate();
      resolve(result);
    };
    const timer=setTimeout(()=>finish({code:'audit-timeout'}),30000);
    worker.on('error',()=>finish({code:'audit-error'}));
    port1.on('message',msg=>{
      if(msg.kind==='get'||msg.kind==='madara'){
        if(!fixtureOrigin)return finish({code:'first-public-request'});
        let url;
        try{url=new URL(msg.url);}catch{return finish({code:'invalid-fixture-url'});}
        if(url.origin!==fixtureOrigin)return finish({code:'outside-fixture-origin'});
        const chapter1=fixtureOrigin+'/novel/sample/chapter-1/';
        const chapter2=fixtureOrigin+'/novel/sample/chapter-2/';
        let text;
        if(msg.kind==='madara'){
          if(url.pathname==='/wp-admin/admin-ajax.php'&&msg.postId!=='42'||
            url.pathname.endsWith('/ajax/chapters/')&&msg.postId!=='')return finish({code:'incorrect-fixture-index'});
          text='<ul><li class="wp-manga-chapter"><a href="'+chapter2+'">Chapter 2</a></li>'+
            '<li class="wp-manga-chapter"><a href="'+chapter1+'">Chapter 1</a></li></ul>';
        }else if(operation==='parseChapter'){
          text='<section class="text-left"><p>'+fixtureParagraph+'</p></section><script>this should not appear</script>';
        }else{
          text='<div class="post-title"><h1>Audit novel</h1></div><div id="manga-chapters-holder" data-id="42"></div>';
        }
        port1.postMessage({request:msg.request,status:200,url:url.href,text});
        return;
      }
      if(msg.kind==='error')return finish({code:msg.code});
      try{
        const data=JSON.parse(msg.text);
        return finish(operation==='describe'||fixtureOrigin?{code:'result',data}:{code:Array.isArray(data)&&data.length===0?'empty':'local-result'});
      }catch{ return finish({code:'invalid-result'}); }
    });
    worker.postMessage({script,operation,args:JSON.stringify(args),port:port2,allowMadara:!!fixtureOrigin},[port2]);
  });
}
async function scan(){
  for(;;){
    const i=cursor++;
    if(i>=eligible.length)return;
    const entry=eligible[i];
    const url=new URL(entry.bundle), relative=decodeURIComponent(url.pathname.split('/'+pin+'/')[1]??'');
    const file=resolve(archive,relative);
    if(!file.startsWith(archive+sep)||!relative.startsWith('.js/'))throw Error('Invalid archive path');
    const row={id:entry.id,language:entry.language,family:/\[([a-z0-9_-]+)\]\.js$/i.exec(file)?.[1]??'independent'};
    let script;
    try{script=await readFile(file,'utf8');}catch{/* missing bundle is reported */}
    if(!script||script.length>1024*1024){checked[i]={...row,describe:'bundle-unavailable'};continue;}
    const modules=[...new Set([...script.matchAll(/\brequire\(\s*["']([^"'\r\n]{1,100})["']\s*\)/g)].map(m=>m[1]))].sort();
    const flags={
      anyPOST:/method\s*:\s*["']POST["']/i.test(script),
      directFetch:/(?:\bglobalThis\.fetch|(?:^|[^.\w])fetch\()/m.test(script),
      urlSearchParams:/\.searchParams\.(?:append|set|delete|sort)\(/.test(script),
      textDecoding:/\bTextDecoder\b/.test(script),
      base64Encoding:/\bbtoa\s*\(/.test(script),
    };
    const desc=await probe(script,'describe');
    let describe=desc.code==='result'?'described':desc.code;
    if(describe==='described'){
      const {id,site,version}=desc.data??{};
      let origin;
      try{origin=new URL(site).origin;}catch{/* invalid site */}
      if(id!==entry.id||version!==entry.version||origin!==entry.sourceOrigin)describe='metadata-mismatch';
    }
    const result={...row,modules,flags,describe};
    if(describe==='described'){
      result.browse=(await probe(script,'popularNovels',[1,{}])).code;
      result.search=(await probe(script,'searchNovels',['TSUGI compatibility audit',1])).code;
      if(fixtureMode==='--madara-fixtures'&&row.family==='madara'){
        const detail=await probe(script,'parseNovel',['novel/sample/'],entry.sourceOrigin);
        const first=detail.data?.chapters?.[0];
        result.fixture=detail.code==='result'?(first?.path==='novel/sample/chapter-1/'?'index-ok':'unexpected-chapter-list'):detail.code;
        if(result.fixture==='index-ok'){
          const accepted='A fixture chapter paragraph.';
          // This upstream template variant transforms the article text.
          const encoded=row.id==='dragontea'?accepted.replace(/[A-Za-z]/g,c=>String.fromCharCode((c<='Z'?155:219)-c.charCodeAt(0))):accepted;
          const chapter=await probe(script,'parseChapter',[first.path],entry.sourceOrigin,encoded);
          result.fixture=chapter.code==='result'&&Array.isArray(chapter.data)&&chapter.data.join(' ').trim()===accepted?
            'index-and-chapter-ok':chapter.code==='result'?'unexpected-chapter-text':chapter.code;
        }
      }
    }
    checked[i]=result;
  }
}
await Promise.all(Array.from({length:3},scan));
const count=values=>values.reduce((map,value)=>(map[value]=(map[value]??0)+1,map),Object.create(null));
const summary={pin,total:raw.length,eligible:eligible.length,
  packages:count(checked.map(r=>r.describe)),browse:count(checked.map(r=>r.browse??'not-runnable')),
  search:count(checked.map(r=>r.search??'not-runnable')),templates:count(checked.map(r=>r.family)),
  madaraFixtures:count(checked.filter(r=>r.fixture).map(r=>r.fixture)),
  modules:count(checked.flatMap(r=>r.modules??[])),
  staticFlags:count(checked.flatMap(r=>Object.entries(r.flags??{}).filter(([,v])=>v).map(([k])=>k)))};
if(out)await writeFile(out,JSON.stringify({summary,packages:checked},null,2)+'\n');
console.log(JSON.stringify(summary,null,2));
