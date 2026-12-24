import React from 'react';
import { checkTsugiRelease, readTsugiAutoCheck, supportsTsugiReleaseCheck } from '@/lib/hosts/shell/tsugi-release';

let checked=false;
export function TsugiReleasePrompt(){
  React.useEffect(()=>{
    if(checked||!supportsTsugiReleaseCheck()||!readTsugiAutoCheck())return;
    const timer=window.setTimeout(()=>{
      if(checked||!readTsugiAutoCheck())return;
      checked=true;
      void checkTsugiRelease().catch(()=>{});
    },3000);
    return ()=>window.clearTimeout(timer);
  },[]);
  return null;
}
