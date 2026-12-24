import React from 'react';
import { MovieGlyph } from '@/components/movie-icons';

// Only pass the publicAddonLogo-filtered URL provided by the native manifest.
export function AddonLogo({logo}:{logo?:string}){
  const [failed,setFailed]=React.useState<string|undefined>();
  return <span className="tsugi-addon-logo" aria-hidden="true" data-ui="addon-logo">
    {logo&&failed!==logo?<img src={logo} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={()=>setFailed(logo)}/>:<MovieGlyph name="addons"/>}
  </span>;
}
