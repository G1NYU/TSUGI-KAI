// Build the audited worker from lockfile-pinned packages. No plugin is bundled
// or executed at build time. Keep all untrusted runtime execution in QuickJS.
import { build } from 'esbuild';
import { mkdir, readFile, readdir, realpath, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';

const root=fileURLToPath(new URL('../',import.meta.url));
const dir=join(root,'public','tsugi-novels');
await mkdir(dir,{recursive:true});
const guest=await build({absWorkingDir:root,entryPoints:['novel-worker/guest-shims.mjs'],bundle:true,metafile:true,
  write:false,platform:'browser',format:'iife',target:'es2020',minify:true,legalComments:'inline'});
const worker=await build({absWorkingDir:root,entryPoints:['novel-worker/worker.mjs'],bundle:true,metafile:true,
  write:false,platform:'browser',format:'esm',target:'es2020',minify:true,legalComments:'inline',
  plugins:[{name:'bundled-novel-guest',setup(api) {
    api.onResolve({filter:/^tsugi-novel-guest-bundle$/},()=>({path:'guest',namespace:'tsugi-novel'}));
    api.onLoad({filter:/.*/,namespace:'tsugi-novel'},()=>({contents:guest.outputFiles[0].text,loader:'text'}));
  }}]});
const notices=new Map();
for(const path of [...Object.keys(guest.metafile.inputs),...Object.keys(worker.metafile.inputs)]) {
  if(!path.includes('node_modules'))continue;
  const file=await realpath(resolve(root,path));
  let base=dirname(file);
  while (base.includes('node_modules')) {
    let identity;
    try{identity=JSON.parse(await readFile(join(base,'package.json'),'utf8'));}catch{}
    if(identity?.name&&identity?.version) {
      const key=identity.name+' '+identity.version;
      if(!notices.has(key)){
        const files=(await readdir(base)).filter(name=>/^(?:license|licence|copying|notice)(?:[. _-].+)?$/i.test(name));
        const values=await Promise.all(files.map(name=>readFile(join(base,name),'utf8')));
        if(values.length)notices.set(key,values.join('\n'));
      }
      break;
    }
    const parent=dirname(base);
    if(parent===base)break;
    base=parent;
  }
}
if(![...notices.keys()].some(name=>name.startsWith('@jitl/quickjs-singlefile-browser-release-sync ')))throw new Error('Missing QuickJS notices.');
await writeFile(join(dir,'LICENSES.txt'),[...notices.entries()].sort().map(([name,value])=>name+'\n'+value.trim()+'\n').join('\n'));
await writeFile(join(dir,'worker.mjs'),worker.outputFiles[0].text);
console.log('Prepared isolated TSUGI Light Novel worker.');
