// Bundle these pure parsing dependencies into the guest, never expose host JS
// objects to a plugin. No browser, filesystem, cookies or challenge helpers.
import { load } from 'cheerio/slim';
import { Parser, parseDocument } from 'htmlparser2';
import dayjs from 'dayjs';

const rawRequest = globalThis.__tsugiFetchText;
delete globalThis.__tsugiFetchText;
const parseURL = globalThis.__tsugiParseURL;
delete globalThis.__tsugiParseURL;
const decodeBase64 = globalThis.__tsugiDecodeBase64;
delete globalThis.__tsugiDecodeBase64;
globalThis.atob = value => {
  const decoded = decodeBase64(String(value));
  if (decoded === undefined) throw new TypeError('Invalid base64 text');
  return decoded;
};

// URL and form helpers operate on text only. Resolving a URL does not
// authorize it; the same-origin guards still validate every request.
const formEncode=value=>encodeURIComponent(value).replace(/%20/g,'+').replace(/[!'()~]/g,c=>'%'+c.charCodeAt(0).toString(16).toUpperCase());
const formDecode=value=>{
  const plain=value.replace(/\+/g,' ');
  try{return decodeURIComponent(plain);}
  catch{return plain.replace(/(%[\da-f]{2})+/gi,part=>{try{return decodeURIComponent(part);}catch{return '\uFFFD';}});}
};
class FormParams {
  #values=[];
  #changed;
  constructor(init='',changed) {
    this.#changed=changed;
    if(typeof init==='string'){
      for(const field of init.replace(/^\?/,'').split('&')){
        if(!field)continue;
        const sep=field.indexOf('=');
        this.#values.push([formDecode(sep<0?field:field.slice(0,sep)),formDecode(sep<0?'':field.slice(sep+1))]);
      }
    }else{
      const entries=init&&typeof init[Symbol.iterator]==='function'?init:init&&typeof init==='object'?Object.entries(init):[];
      for(const [key,value] of entries)this.#values.push([String(key),String(value)]);
    }
  }
  append(key,value){this.#values.push([String(key),String(value)]);this.#changed?.(this.toString());}
  set(key,value){
    const name=String(key),text=String(value);let replaced=false;
    this.#values=this.#values.filter(row=>{
      if(row[0]!==name)return true;
      if(replaced)return false;
      row[1]=text;replaced=true;return true;
    });
    if(!replaced)this.#values.push([name,text]);
    this.#changed?.(this.toString());
  }
  get(key){return this.#values.find(row=>row[0]===String(key))?.[1]??null;}
  getAll(key){return this.#values.filter(row=>row[0]===String(key)).map(row=>row[1]);}
  has(key){return this.get(key)!==null;}
  delete(key){this.#values=this.#values.filter(row=>row[0]!==String(key));this.#changed?.(this.toString());}
  sort(){this.#values.sort(([a],[b])=>a<b?-1:a>b?1:0);this.#changed?.(this.toString());}
  toString(){return this.#values.map(([k,v])=>formEncode(k)+'='+formEncode(v)).join('&');}
  *[Symbol.iterator](){for(const row of this.#values)yield [...row];}
  entries(){return this[Symbol.iterator]();}
}
globalThis.URLSearchParams=FormParams;
class SourceURL {
  #prefix;
  #search;
  #params;
  constructor(input,base) {
    const fields = parseURL(String(input),base===undefined?undefined:String(base));
    if (!fields) throw new TypeError('Invalid URL');
    const {href, search, ...rest}=JSON.parse(fields);
    Object.assign(this,rest);
    this.#prefix=href.slice(0,href.length-search.length-this.hash.length);
    // The host serializes an explicit empty query before a fragment as '?'.
    if(!search&&this.#prefix.endsWith('?'))this.#prefix=this.#prefix.slice(0,-1);
    this.#search=search;
    this.#params=new FormParams(search,encoded=>{this.#search=encoded?'?'+encoded:'';});
  }
  get search(){return this.#search;}
  set search(value){
    const text=String(value);
    this.#search=text?(text.startsWith('?')?text:'?'+text):'';
    this.#params=new FormParams(this.#search,encoded=>{this.#search=encoded?'?'+encoded:'';});
  }
  get href(){return this.#prefix+this.#search+this.hash;}
  get searchParams(){return this.#params;}
  toString(){return this.href;}
  toJSON(){return this.href;}
}
globalThis.URL=SourceURL;

// Value-only Web API constructors needed by shipped extensions. Header
// values never reach the host; arbitrary FormData is never transmitted.
class TextFormData extends FormParams {
  append(key,value){if(typeof value!=='string')throw new TypeError('Only text form fields are supported');super.append(key,value);}
  set(key,value){if(typeof value!=='string')throw new TypeError('Only text form fields are supported');super.set(key,value);}
}
globalThis.FormData=TextFormData;
class SourceHeaders {
  #fields=new Map();
  constructor(init){
    const all=init&&typeof init[Symbol.iterator]==='function'?init:init&&typeof init==='object'?Object.entries(init):[];
    for(const [name,value] of all)this.append(name,value);
  }
  append(name,value){const previous=this.get(name);this.set(name,previous===null?value:previous+', '+value);}
  set(name,value){
    const key=String(name).toLowerCase(), text=String(value).trim();
    if(!/^[a-z0-9!#$%&'*+.^_`|~-]+$/.test(key)||/[\u0000\r\n]/.test(text))throw new TypeError('Invalid header');
    this.#fields.set(key,text);
  }
  get(name){return this.#fields.get(String(name).toLowerCase())??null;}
  has(name){return this.get(name)!==null;}
  delete(name){this.#fields.delete(String(name).toLowerCase());}
  entries(){return this.#fields.entries();}
  [Symbol.iterator](){return this.entries();}
}
globalThis.Headers=SourceHeaders;
globalThis.console=Object.freeze(Object.fromEntries(['log','info','debug','warn','error'].map(name=>[name,()=>{}])));
// Public pages may reference CDN scripts in an inert response. Reject an
// actual challenge document, never run the scripts or request their paths.
const challenge=/(?:<title>\s*Just a moment[.!]*\s*<\/title>|id=["']challenge-form["']|_cf_chl_opt|id=["']anubis_challenge["'])/i;

const fetchApi = async (value, init) => {
  const url = value instanceof SourceURL ? value.href : value;
  const method=init?.method?String(init.method).toUpperCase():'GET';
  if(typeof url!=='string')throw new Error('Unsupported request');
  let kind='', postId='';
  if(method==='POST'){
    const target=new SourceURL(url);
    if(target.search||target.hash)throw new Error('Unsupported request');
    // Request only the exact anonymous Madara chapter-list operation. The
    // worker and native broker independently restrict the active source.
    if(/\/ajax\/chapters\/?$/.test(target.pathname)&&!init.body)kind='madara';
    else if(target.pathname==='/wp-admin/admin-ajax.php'&&init.body instanceof TextFormData){
      const fields=[...init.body];
      const id=init.body.get('manga');
      if(fields.length!==2||init.body.get('action')!=='manga_get_chapters'||!id||!/^\d{1,9}$/.test(id))
        throw new Error('Unsupported request');
      kind='madara';postId=id;
    }else throw new Error('Unsupported request');
  }else if(method!=='GET'||init?.body)throw new Error('Unsupported request');
  // Site cookies and custom agent/header spoofing are not supported.
  const raw = JSON.parse(await rawRequest(url,kind,postId));
  const { text, status } = raw;
  if (challenge.test(text.slice(0,144000))) throw new Error('Source blocked this request');
  return Object.freeze({ok:status>=200&&status<300,status,url:raw.url??url,headers:Object.freeze({get:()=>null}),
    text:async()=>text,json:async()=>JSON.parse(text)});
};
// Some LNReader bundles use the platform's fetch rather than @libs/fetch.
// Give them the exact same public GET transport, never an ambient browser fetch.
globalThis.fetch = async (input, init) => {
  if(init?.method && String(init.method).toUpperCase()!=='GET') throw new Error('Unsupported request');
  return fetchApi(input,init);
};
async function fetchText(url,init) {
  const response = await fetchApi(url,init);
  if (!response.ok) throw new Error('Source page not found');
  return response.text();
}
const pluginCodes=Object.freeze(Object.fromEntries([
  'Captcha','Cloudflare','RateLimited','NotFound','NovelNotFound','ChapterNotFound',
  'AuthRequired','EmptyContent','InvalidResponse','NetworkError',
].map(code=>[code,code])));
const codedError=(code,options)=>{
  const error=new Error(options?.message||String(code));
  error.name='PluginError';
  error.code=code;
  if(Number.isInteger(options?.status))error.status=options.status;
  if(typeof options?.url==='string')error.url=options.url;
  return error;
};
const httpPluginError=(status,message,url)=>codedError(
  {401:'AuthRequired',403:'Cloudflare',404:'NotFound',429:'RateLimited',503:'Cloudflare'}[status]??'NetworkError',
  {status,message,url}
);
const modules = Object.freeze({
  'cheerio': Object.freeze({ load }),
  'htmlparser2': Object.freeze({ Parser, parseDocument }),
  'dayjs': dayjs,
  '@libs/fetch': Object.freeze({ fetchText, fetchApi }),
  '@libs/isAbsoluteUrl': Object.freeze({ isUrlAbsolute: value => typeof value === 'string' && /^https:\/\//i.test(value) }),
  '@libs/novelStatus': Object.freeze({ NovelStatus: Object.freeze(Object.fromEntries(
    ['Unknown','Ongoing','Completed','Licensed','PublishingFinished','Cancelled','OnHiatus','STUB','Inactive'].map(x=>[x,x]))) }),
  '@libs/filterInputs': Object.freeze({ FilterTypes: Object.freeze({
    TextInput:'Text',Picker:'Picker',CheckboxGroup:'Checkbox',Switch:'Switch',ExcludableCheckboxGroup:'XCheckbox',MultiText:'MultiText',
  }) }),
  '@libs/storage': (() => {
    const values = new Map();
    const memory = Object.freeze({ get: key=>values.get(key), set:(key,value)=>values.set(key,value), remove:key=>values.delete(key),
      getItem:key=>values.get(key)??null, setItem:(key,value)=>values.set(key,value), removeItem:key=>values.delete(key) });
    return Object.freeze({ storage:memory, localStorage:memory, sessionStorage:memory });
  })(),
  '@libs/pluginError': Object.freeze({
    isChallengeHtml:text=>challenge.test(String(text).slice(0,144000)),
    checkResponse:(response,options)=>{
      if(response.ok||(response.status===404&&options?.search))return response;
      if(response.status===404&&options?.notFoundCode)throw codedError(options.notFoundCode,{status:404,message:options.message,url:response.url});
      throw httpPluginError(response.status,options?.message,response.url);
    },
    assertNoChallenge:text=>{if(challenge.test(String(text).slice(0,144000)))throw new Error('Source blocked this request');},
    PluginError:pluginCodes,createPluginError:codedError,
    isPluginError:error=>error instanceof Error&&Object.hasOwn(pluginCodes,error.code),
    httpError:httpPluginError,
  }),
});
const require = name => {
  if (!Object.hasOwn(modules,name)) throw new Error('TSUGI_UNSUPPORTED_MODULE');
  return modules[name];
};
const stringify = JSON.stringify.bind(JSON);
const parse = JSON.parse.bind(JSON);
const done = Promise.resolve.bind(Promise);

globalThis.__tsugiRunPlugin = (script, operation, input) => {
  delete globalThis.__tsugiRunPlugin;
  const module = { exports: {} };
  const init = Function('require','module','exports','"use strict";\n'+script);
  init(require,module,module.exports);
  const plugin = module.exports.default;
  if (!plugin || !['popularNovels','searchNovels','parseNovel','parseChapter'].every(op=>typeof plugin[op]==='function'))
    throw new Error('TSUGI_UNSUPPORTED_PLUGIN');
  if (operation === 'describe') return done(stringify({
    id:plugin.id, site:plugin.site, version:plugin.version,
  }));
  if (typeof plugin[operation] !== 'function') throw new Error('TSUGI_UNSUPPORTED_OPERATION');
  const args = parse(input);
  if (operation === 'popularNovels') {
    // LNReader passes the source's own defaults even with no filter edits.
    args[1] = { showLatestNovels:false, filters:plugin.filters ?? {} };
  }
  return done(plugin[operation](...args)).then(result => {
    if (operation !== 'parseChapter') return stringify(result);
    if (typeof result !== 'string' || result.length > 768 * 1024) throw new Error('Invalid chapter');
    if (challenge.test(result.slice(0,144000))) throw new Error('Source blocked this request');
    const doc = load(result,{},false);
    doc('script,style,svg,iframe,canvas,object,embed,form,head,video,audio,template,button,nav').remove();
    doc('br').replaceWith('\n');
    doc('p,blockquote,h1,h2,h3,h4,h5,h6,li,hr,section,div').each((_, node) => {
      doc(node).before('\n\n').after('\n\n');
    });
    const blocks = doc.root().text().split(/\n[\t ]*\n+/).map(value=>value.replace(/[\t ]+/g,' ').trim()).filter(Boolean);
    return stringify(blocks.slice(0, 3200));
  });
};
