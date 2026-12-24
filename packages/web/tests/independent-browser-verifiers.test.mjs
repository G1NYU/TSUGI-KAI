import assert from 'node:assert/strict';
import { test } from 'vitest';
import { runRemainingIndependentVerifiers, selectIndependentVerifiers, withFreshVerifierBrowser } from './independent-browser-verifiers.mjs';

test('the explicit list validates all exact names before returning and preserves requested order', () => {
  const a = () => 'a';
  const b = () => 'b';
  const entries = [['verifyA', a], ['verifyB', b]];
  assert.deepEqual(selectIndependentVerifiers(' verifyB , verifyA ', entries), [['verifyB', b], ['verifyA', a]]);
  for (const selection of ['', ' ', 'verifyA,,verifyB', 'verifyA,']) {
    assert.throws(() => selectIndependentVerifiers(selection, entries), /nonempty comma-separated list/);
  }
  assert.throws(() => selectIndependentVerifiers('verifyA, verifyA', entries), /Duplicate .*verifyA/);
  assert.throws(() => selectIndependentVerifiers('verifyA, verifya', entries), /Unknown .*verifya/);
});

test('each remaining case gets a fresh process, even after a crash or launch failure, and all failures remain recorded', async () => {
  const events = [];
  const failures = [];
  const attempted = new Set(['music-first']);
  let launched = 0;
  let live = 0;
  const launch = async () => {
    assert.equal(live, 0, 'previous browser was closed before launching the next');
    const id = ++launched;
    events.push('launch' + id);
    if (id === 2) throw new Error('could not start Chromium');
    live++;
    return { id, close: async () => { live--; events.push('close' + id); } };
  };
  const make = (name, crash = false) => [name, async browser => {
    events.push(name + browser.id);
    if (crash) throw new Error('Target crashed');
  }];
  const verifyIndependent = async (name, verify, useBrowser) => {
    attempted.add(name);
    try { await useBrowser(verify); }
    catch (error) { failures.push(new Error(name, { cause: error })); }
  };
  await runRemainingIndependentVerifiers([
    make('music-first'), make('crashed', true), make('launch-error'), make('survives'),
  ], attempted, verifyIndependent, verify => withFreshVerifierBrowser(launch, verify));
  assert.deepEqual(events, ['launch1', 'crashed1', 'close1', 'launch2', 'launch3', 'survives3', 'close3']);
  assert.deepEqual(failures.map(error => [error.message, error.cause.message]), [
    ['crashed', 'Target crashed'], ['launch-error', 'could not start Chromium'],
  ]);
  assert.equal(live, 0);
});

test('cleanup is awaited once and cannot replace the original assertion failure', async () => {
  const original = new Error('assertion');
  const cleanup = new Error('cleanup');
  let closed = 0;
  const launch = async () => ({ close: async () => { closed++; throw cleanup; } });
  await assert.rejects(withFreshVerifierBrowser(launch, async () => { throw original; }),
    error => error instanceof AggregateError && error.errors[0] === original && error.errors[1] === cleanup);
  assert.equal(closed, 1);
  await assert.rejects(withFreshVerifierBrowser(launch, async () => true), error => error === cleanup);
  assert.equal(closed, 2);
});
