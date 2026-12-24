import { appBridge } from './bridge';
import type { DeezerRead } from '@/lib/music/deezer-radio';

export function supportsDeezerMetadata():boolean {
  return typeof window!=='undefined'&&appBridge()?.deezerMetadata===true;
}

let sequence=0;
export const readDeezerMetadata:DeezerRead=(lookup,signal)=>{
  const bridge=typeof window!=='undefined'?appBridge():undefined;
  if(!bridge?.deezerMetadata)return Promise.reject(new Error('Deezer metadata is unavailable.'));
  if(signal.aborted)return Promise.reject(new DOMException('','AbortError'));
  const request='deezer-'+(++sequence);
  return new Promise((resolve,reject)=>{
    const finish=()=>{
      clearTimeout(timer);
      unsubscribe();
      signal.removeEventListener('abort',abort);
    };
    const abort=()=>{finish();reject(new DOMException('','AbortError'));};
    const timer=setTimeout(()=>{finish();reject(new Error('Deezer metadata timed out.'));},6500);
    const unsubscribe=bridge.subscribe(message=>{
      if(message.type!=='deezer-metadata-result'||message.request!==request)return;
      finish();
      if(message.error||!Array.isArray(message.data))reject(new Error('Deezer metadata is unavailable.'));
      else resolve(message.data);
    });
    signal.addEventListener('abort',abort,{once:true});
    try{bridge.send({type:'deezer-metadata-lookup',request,lookup});}
    catch{finish();reject(new Error('Deezer metadata is unavailable.'));}
  });
};
