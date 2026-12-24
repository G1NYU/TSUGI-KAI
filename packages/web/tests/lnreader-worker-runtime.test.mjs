import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Worker,MessageChannel } from 'node:worker_threads';

const workerURL=new URL('../public/tsugi-novels/worker.mjs',import.meta.url).href;
const start=`
const {parentPort,MessagePort}=require('node:worker_threads');
globalThis.self=globalThis;
globalThis.MessagePort=MessagePort;
import(${JSON.stringify(workerURL)}).then(()=>parentPort.on('message', data=>self.onmessage({data})));
`;
const origin='https://novels.example.org';
const base=`const {fetchApi}=require('@libs/fetch');
module.exports.default={id:'runtime-fixture',site:'${origin}',version:'1.0.0',
popularNovels:async()=>[], searchNovels:async()=>[], parseChapter:async()=>'<p>A sample paragraph.</p>',`;
function run(impl,operation,allowMadara,transport){
  const worker=new Worker(start,{eval:true});
  const script=base+impl+'};';
  const {port1,port2}=new MessageChannel();
  return new Promise((resolve,reject)=>{
    const cleanup=()=>{clearTimeout(timer);port1.close();void worker.terminate();};
    const timer=setTimeout(()=>{cleanup();reject(new Error('worker timeout'));},10_000);
    worker.on('error',error=>{cleanup();reject(error);});
    port1.on('message',row=>{
      if(row.kind==='get'||row.kind==='madara'){
        try{
          const answer=transport(row);
          port1.postMessage({request:row.request,status:200,url:row.url,text:JSON.stringify(answer)});
        }catch(error){cleanup();reject(error);}
        return;
      }
      cleanup();
      try{resolve(row.kind==='error'?{error:row.code}:JSON.parse(row.text));}catch(error){reject(error);}
    });
    worker.postMessage({script,operation,allowMadara,args:'[]',port:port2},[port2]);
  });
}

test('standard URL parameters and header values work without passing source headers to the host',async()=>{
  const result=await run(`parseNovel:async()=>{
    if(typeof process!=='undefined'||typeof XMLHttpRequest!=='undefined'||typeof WebSocket!=='undefined')throw Error('privilege regression');
    const url=new URL('/search?a=x&a=y&keep=2#local','${origin}');
    url.searchParams.set('a','c/d');url.searchParams.append('q','雪 light');url.hash='';
    const h=new Headers({'Accept':'application/json'});h.append('X-Site-Data','one');
    if(h.get('accept')!=='application/json')throw Error('invalid header data');
    return (await fetchApi(url,{headers:h})).json();
  }`,'parseNovel',false,row=>{
    assert.equal(row.url,origin+'/search?a=c%2Fd&keep=2&q=%E9%9B%AA+light');
    assert.equal(row.kind,'get');assert.equal(Object.hasOwn(row,'headers'),false);
    return {readable:true};
  });
  assert.deepEqual(result,{readable:true});
});

test('ordinary global fetch uses the worker broker without transferring credentials or accepting writes',async()=>{
  const result=await run(`parseNovel:async()=>{
    const url=new URL('/fiction?q=serial','${origin}');
    const response=await fetch(url,{headers:{Authorization:'secret'},credentials:'include',redirect:'follow'});
    return [response.ok,response.status,response.url,response.headers.get('set-cookie'),await response.json()];
  }`,'parseNovel',false,row=>{
    assert.deepEqual(row,{kind:'get',request:1,url:origin+'/fiction?q=serial'});
    return {readable:true};
  });
  assert.deepEqual(result,[true,200,origin+'/fiction?q=serial',null,{readable:true}]);
  for(const options of ['{method:"POST"}','{method:"HEAD"}','{body:"anything"}']){
    assert.deepEqual(await run(`parseNovel:async()=>fetch('${origin}/novel/sample/ajax/chapters/',${options})`,
      'parseNovel',true,()=>assert.fail('an unsupported request reached the transport')),{error:'unsupported'});
  }
});

test('both Madara chapter-list variants use only the typed request',async()=>{
  for(const [path,id,opts] of [
    ['/novel/sample/ajax/chapters/','','{method:"POST"}'],
    ['/wp-admin/admin-ajax.php','42','{method:"POST",body:form}'],
  ]){
    const result=await run(`parseNovel:async()=>{
      const form=new FormData();form.append('action','manga_get_chapters');form.append('manga','42');
      return (await fetchApi('${origin}${path}',${opts})).json();
    }`,'parseNovel',true,row=>{
      assert.equal(row.kind,'madara');assert.equal(row.url,origin+path);
      assert.equal(row.postId,id);assert.equal(Object.hasOwn(row,'body'),false);
      return {chapters:[{name:'Chapter 1'}]};
    });
    assert.deepEqual(result,{chapters:[{name:'Chapter 1'}]});
  }
});

test('ordinary packages and different write operations cannot use the chapter-list request',async()=>{
  const refuse=()=>assert.fail('write request escaped the sandbox');
  assert.deepEqual(await run(
    `parseNovel:async()=>fetchApi('${origin}/novel/sample/ajax/chapters/',{method:"POST"})`,
    'parseNovel',false,refuse),{error:'unsupported'});
  for(const suffix of ['/account/delete','/novel/sample/ajax/chapters/?mode=update']){
    assert.deepEqual(await run(
      `parseNovel:async()=>fetchApi('${origin}${suffix}',{method:"POST"})`,
      'parseNovel',true,refuse),{error:'unsupported'});
  }
});

test('an ordinary not-found becomes a typed local error, not a protected source retry',async()=>{
  const result=await run(`parseNovel:()=>{
    const api=require('@libs/pluginError');
    try{api.checkResponse({ok:false,status:404,url:'${origin}/missing'},{notFoundCode:api.PluginError.NovelNotFound});}
    catch(e){return [e.code,e.status,api.isPluginError(e),api.isPluginError(new Error('untyped'))];}
  }`,'parseNovel',false,()=>assert.fail('local error accessed network'));
  assert.deepEqual(result,['NovelNotFound',404,true,false]);
});
