export function selectIndependentVerifiers(specification, registered) {
  const names = specification.split(',').map(name => name.trim());
  if (names.some(name => name.length === 0)) {
    throw new Error('TSUGI_BROWSER_VERIFIERS requires a nonempty comma-separated list of exact verifier names');
  }
  const byName = new Map(registered);
  const seen = new Set();
  return names.map(name => {
    if (seen.has(name)) throw new Error('Duplicate TSUGI_BROWSER_VERIFIERS name: ' + name);
    if (!byName.has(name)) throw new Error('Unknown TSUGI_BROWSER_VERIFIERS name: ' + name);
    seen.add(name);
    return [name, byName.get(name)];
  });
}

// Never pass this browser to a second verifier. If Chromium dies, only its own
// verifier should fail. Keep both errors when the verifier and cleanup fail.
export async function withFreshVerifierBrowser(launch, operation) {
  let browser;
  try { browser = await launch(); }
  catch (error) {
    // Chromium can crash in libdbus before opening any browser context on the
    // hosted runner. Retry that exact startup crash once; no verifier has run.
    if (!/browserType\.launch/.test(String(error)) || !/Received signal 11|SIGSEGV/.test(String(error))) throw error;
    console.warn('Chromium startup crashed before the verifier; retrying fresh process once.');
    try { browser = await launch(); }
    catch (retry) { throw new AggregateError([error, retry], 'Chromium startup failed on both attempts'); }
  }
  let result;
  try {
    result = await operation(browser);
  } catch (failure) {
    try {
      await browser.close();
    } catch (cleanup) {
      throw new AggregateError([failure, cleanup], 'Browser verifier and its cleanup both failed');
    }
    throw failure;
  }
  await browser.close();
  return result;
}

export async function runRemainingIndependentVerifiers(entries, attempted, verifyIndependent, provideBrowser) {
  for (const [name, verify] of entries) {
    if (!attempted.has(name)) await verifyIndependent(name, verify, provideBrowser);
  }
}
