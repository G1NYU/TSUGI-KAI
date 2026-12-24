import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { epubFixture } from '../../packages/web/tests/ebook-fixtures.mjs';

const directory=process.argv[2];
if(!directory)throw Error('Missing isolated test web directory.');
const test=join(directory,'pocket-validation.js');
const fixture=epubFixture({title:'Pocket narration probe',speechBlocks:6});
let program=await readFile(new URL('./webview-probe.js',import.meta.url),'utf8');
if(!program.includes('__FIXTURE_BASE64__'))throw Error('Fixture anchor missing.');
program=program.replace('__FIXTURE_BASE64__',fixture.toString('base64'));
await writeFile(test,program,{flag:'wx'});
const index=join(directory,'index.html');
const page=await readFile(index,'utf8');
if(!page.includes('<head>'))throw Error('Head anchor missing.');
await writeFile(index,page.replace('<head>','<head><script src="/pocket-validation.js"></script>'));
