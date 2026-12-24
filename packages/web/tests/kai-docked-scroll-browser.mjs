import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';

// Exercise the real useBoxOf hook using React, Chromium and actual DOM scroll
// and resize events; keep media playback/provider requests out of this check.
export async function verifyKaiDockedScroll({browser}) {
  const root=fileURLToPath(new URL('../',import.meta.url));
  const source=await readFile(new URL('../src/features/player/mini-player.tsx',import.meta.url),'utf8');
  const match=source.match(/const SETTLE_MS = 600;[\s\S]*?\n}\n(?=\n\/\*\* The video in a page's preview)/);
  assert.ok(match,'extract actual dock geometry hook');
  const bundle=await build({stdin:{contents:`import React from 'react';import {createRoot} from 'react-dom/client';type Box={x:number;y:number;width:number;height:number};${match[0]}
function Probe(){const box=useBoxOf(document.getElementById('dock')!);React.useLayoutEffect(()=>{window['lastBox']=box;},[box]);return null;}
const root=createRoot(document.getElementById('app')!);root.render(React.createElement(Probe));window['unmount']=()=>root.unmount();`,loader:'tsx',resolveDir:root},bundle:true,format:'iife',write:false,define:{'process.env.NODE_ENV':'"production"'}});
  const page=await browser.newPage({viewport:{width:800,height:600}});
  try {
    await page.setContent(`<style>body{height:1400px;margin:0}#parent,#unrelated{height:120px;overflow:auto}#dock{width:200px;height:60px;background:#888}.spacer{height:400px}</style><div id="parent"><div class="spacer"></div><div id="dock"></div><div class="spacer"></div></div><div id="unrelated"><div class="spacer"></div></div><div id="app"></div>`);
    await page.evaluate(()=>{const dock=document.getElementById('dock');const original=dock.getBoundingClientRect.bind(dock);window.reads=0;dock.getBoundingClientRect=()=>{window.reads++;return original()};});
    await page.addScriptTag({content:bundle.outputFiles[0].text});
    await page.waitForFunction(()=>window.lastBox?.width===200);await page.waitForTimeout(800);
    const unrelated=await page.evaluate(()=>{const before=window.reads;const target=document.getElementById('unrelated');for(let i=0;i<60;i++)target.dispatchEvent(new Event('scroll'));return window.reads-before;});
    assert.equal(unrelated,0,'unrelated nested scrolls never remeasure the dock');
    const before=await page.evaluate(()=>window.lastBox.y);
    await page.evaluate(()=>{document.getElementById('parent').scrollTop=50;});await page.waitForFunction(y=>window.lastBox.y===y-50,before);
    const top=await page.evaluate(()=>window.lastBox.y);
    await page.evaluate(()=>window.scrollTo(0,40));await page.waitForFunction(y=>window.lastBox.y===y-40,top);
    await page.evaluate(()=>document.getElementById('dock').style.width='230px');await page.waitForFunction(()=>window.lastBox.width===230);
    const cleanup=await page.evaluate(()=>{window.unmount();const before=window.reads;document.getElementById('parent').dispatchEvent(new Event('scroll'));return window.reads-before;});
    assert.equal(cleanup,0,'captured handler removed on unmount');
    console.log('PASS Kai docked scroll: 0/60 unrelated measurements, ancestor/document scroll, resize, cleanup.');
  } finally {await page.close();}
}
