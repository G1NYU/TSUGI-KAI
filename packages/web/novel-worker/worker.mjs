import { newQuickJSWASMModuleFromVariant } from 'quickjs-emscripten-core';
import browserRelease from '@jitl/quickjs-singlefile-browser-release-sync';
import guest from 'tsugi-novel-guest-bundle';
const operations = new Set(['describe','popularNovels','searchNovels','parseNovel','parsePage','parseChapter']);
let busy = false;
const LOOKUPS = 4;
const MAX_INPUT = 1024 * 1024;
const MAX_TEXT = 1024 * 1024;
const MAX_OUTPUT = 850_000;

self.onmessage = event => {
  if (busy) return;
  busy = true;
  const { script, operation, args, port, allowMadara } = event.data ?? {};
  if (!(port instanceof MessagePort)) return;
  if (typeof script !== 'string' || script.length > MAX_INPUT || !operations.has(operation) ||
      typeof args !== 'string' || args.length > 4096) { port.postMessage({kind:'error',code:'invalid'}); port.close(); return; }
  void execute(port, script, operation, args, allowMadara===true);
};

async function execute(port, script, operation, args, allowMadara) {
  const started = Date.now();
  const end = started + 24_000;
  // Full public catalogue pages and chapter indexes take longer than the
  // miniature fixtures. This remains a cumulative, worker-only CPU budget.
  let remainingCpu = 1800;
  let entry = Date.now();
  const q = await newQuickJSWASMModuleFromVariant(browserRelease).catch(() => undefined);
  if (!q) { port.postMessage({kind:'error',code:'engine'}); port.close(); return; }
  const vm = q.newContext();
  const runtime = vm.runtime;
  runtime.setMemoryLimit(30 * 1024 * 1024);
  runtime.setMaxStackSize(320 * 1024);
  runtime.setInterruptHandler(() => remainingCpu < Date.now() - entry || Date.now() >= end);
  let live = true;
  let next = 0;
  let deadline;
  const transfers = new Map();
  const budget = fn => {
    entry = Date.now();
    try { return fn(); }
    finally { remainingCpu -= Date.now() - entry; }
  };
  let failExecution;
  const executionFailed = new Promise((_,reject) => { failExecution=reject; });
  // An exhausted interrupt budget can prevent QuickJS from delivering a
  // promise rejection. Surface the limit now instead of waiting 24 seconds.
  const runJobs = () => {
    const result = budget(() => runtime.executePendingJobs(100));
    if (result.error) result.error.dispose();
    if (remainingCpu <= 0) failExecution(new Error('TSUGI_CPU_LIMIT'));
  };
  const fetchText = vm.newFunction('__tsugiFetchText', (arg, operationKind, postIdArg) => {
    const url = vm.typeof(arg) === 'string' ? vm.getString(arg) : '';
    const kind = operationKind && vm.typeof(operationKind)==='string' ? vm.getString(operationKind) : '';
    const postId = postIdArg && vm.typeof(postIdArg)==='string' ? vm.getString(postIdArg) : '';
    if(kind && (kind!=='madara'||!allowMadara||operation!=='parseNovel'||postId&&!/^\d{1,9}$/.test(postId)))
      return {error:vm.newError('Unsupported request')};
    if (operation === 'describe' || !url || url.length > 2048 || next >= LOOKUPS)
      return {error:vm.newError('Source request denied')};
    const request = ++next;
    const pending = vm.newPromise();
    transfers.set(request, pending);
    port.postMessage(kind==='madara'?{kind,request,url,postId}:{kind:'get',request,url});
    return pending.handle;
  });
  const parseURL = vm.newFunction('__tsugiParseURL', (input, base) => {
    if (vm.typeof(input) !== 'string') return vm.undefined;
    const value = vm.getString(input);
    const parent = base && vm.typeof(base) === 'string' ? vm.getString(base) : undefined;
    if (value.length > 4096 || (parent?.length ?? 0) > 4096) return vm.undefined;
    try {
      const { href, origin, protocol, host, hostname, port, pathname, search, hash, username, password } = new URL(value,parent);
      return vm.newString(JSON.stringify({ href, origin, protocol, host, hostname, port, pathname, search, hash, username, password }));
    } catch { return vm.undefined; }
  });
  const decodeBase64 = vm.newFunction('__tsugiDecodeBase64', input => {
    if (vm.typeof(input) !== 'string') return vm.undefined;
    const value = vm.getString(input);
    if (value.length > MAX_TEXT) return vm.undefined;
    try { return vm.newString(atob(value)); }
    catch { return vm.undefined; }
  });
  const errors = reason => {
    const value = typeof reason?.message === 'string' ? reason.message : '';
    if (remainingCpu <= 0 || value === 'TSUGI_CPU_LIMIT') return 'limit';
    if (value === 'Source blocked this request') return 'denied';
    return /TSUGI_UNSUPPORTED_|^Unsupported request$/.test(value) ? 'unsupported' : 'source';
  };
  port.onmessage = event => {
    const { request, text, status, url } = event.data ?? {};
    const transfer = transfers.get(request);
    if (!live || !transfer) return;
    transfers.delete(request);
    if (typeof text === 'string' && text.length <= MAX_TEXT &&
        (status === undefined || status === 404 || Number.isInteger(status)&&status>=200&&status<300) &&
        (url === undefined || typeof url === 'string' && url.length <= 2048)) {
      const handle = vm.newString(JSON.stringify({text,status:status??200,url}));
      try { transfer.resolve(handle); } finally { handle.dispose(); }
    } else {
      const handle = vm.newError('Source unavailable');
      try { transfer.reject(handle); } finally { handle.dispose(); }
    }
    runJobs();
    transfer.dispose();
  };
  let promise;
  const values = [script,operation,args].map(str=>vm.newString(str));
  try {
    vm.setProp(vm.global, '__tsugiFetchText', fetchText);
    vm.setProp(vm.global, '__tsugiParseURL', parseURL);
    vm.setProp(vm.global, '__tsugiDecodeBase64', decodeBase64);
    const init = budget(() => vm.unwrapResult(vm.evalCode(guest,'bundled-novel-guest.js')));
    init.dispose();
    const runner = vm.getProp(vm.global,'__tsugiRunPlugin');
    try { promise = budget(() => vm.unwrapResult(vm.callFunction(runner,vm.undefined,...values))); }
    finally { runner.dispose(); }
    const result = vm.resolvePromise(promise);
    runJobs();
    const settled = await Promise.race([result,executionFailed,new Promise((_,reject)=>{
      deadline=setTimeout(()=>reject(new Error('Source unavailable')),Math.max(1,end-Date.now()));
    })]);
    const output = vm.unwrapResult(settled);
    try {
      if (vm.typeof(output) !== 'string') throw new Error('Invalid source output');
      const text = vm.getString(output);
      if (text.length > MAX_OUTPUT) throw new Error('Source output exceeds limit');
      port.postMessage({kind:'result',text});
    } finally { output.dispose(); }
  } catch (reason) { port.postMessage({kind:'error',code:errors(reason)}); }
  finally {
    live = false;
    clearTimeout(deadline);
    promise?.dispose();
    values.forEach(handle=>handle.dispose());
    fetchText.dispose();
    parseURL.dispose();
    decodeBase64.dispose();
    for (const pending of transfers.values()) pending.dispose();
    port.close();
    vm.dispose();
  }
}
