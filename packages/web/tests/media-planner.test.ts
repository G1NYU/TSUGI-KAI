import { afterEach, describe, expect, it, vi } from 'vitest';

const bridge = vi.hoisted(() => ({ value: undefined as unknown }));
vi.mock('../src/lib/hosts/shell/bridge', () => ({ appBridge: () => bridge.value }));
import { askMediaQuestion, mediaPlannerPreference, planMedia, setMediaPlannerPreference, supportsMediaPlanner } from '../src/lib/media-planner';

const candidates = [
  { id: 'hidden:provider-x', title: 'The Shore', detail: 'Korean thriller' },
  { id: 'hidden:provider-y', title: 'The Witness', detail: 'Korean thriller' },
  { id: 'hidden:provider-z', title: 'Night Bus', detail: 'Korean comedy' },
];
const signal = () => new AbortController().signal;
const key = 'nvapi-test-only-fixture';
const preference = {provider: 'nvidia', key} as const;
function fakeProvider(data: unknown, error: string | null = null) {
  let reply: ((message: object) => void) | undefined;
  const unsubscribe = vi.fn(() => { reply = undefined; });
  const send = vi.fn((message: Record<string, unknown>) => {
    queueMicrotask(() => reply?.({ type: 'media-planner-result', request: message.request, data, error }));
  });
  bridge.value = { mediaPlanner: true, send, subscribe: (listener: typeof reply) => { reply = listener; return unsubscribe; } };
  return { send, unsubscribe };
}

afterEach(() => { bridge.value = undefined; setMediaPlannerPreference('none'); });

describe('media questions', () => {
  const request = () => ({ domain: 'anime' as const, question: ' What are some early mecha anime? ', preference, signal: signal() });
  it('sends only the explicit domain and question along the existing opt-in provider bridge', async () => {
    const { send, unsubscribe } = fakeProvider({ status:'answered', answer:'Early examples include Mazinger Z.' });
    expect(send).not.toHaveBeenCalled();
    await expect(askMediaQuestion(request())).resolves.toEqual({
      status:'answered', answer:'Early examples include Mazinger Z.',
    });
    expect(send.mock.calls[0][0].query).toEqual({
      provider:'nvidia', key, kind:'media-question', domain:'anime', prompt:'What are some early mecha anime?',
    });
    expect(unsubscribe).toHaveBeenCalledOnce();
  });

  it('does not send disabled, blank, oversized, or key-containing requests', async () => {
    const { send } = fakeProvider(null);
    const questions = [
      { ...request(), preference: {provider:'none', key:''} as const },
      { ...request(), question:'  ' },
      { ...request(), question:'é'.repeat(1001) },
      { ...request(), question:'What is ' + key + '?' },
    ];
    for (const data of questions) {
      await expect(askMediaQuestion(data)).resolves.toEqual({ status:'unavailable' });
    }
    expect(send).not.toHaveBeenCalled();
    bridge.value = undefined;
    await expect(askMediaQuestion(request())).resolves.toEqual({ status:'unavailable' });
  });

  it('separates an off-topic refusal from transport or malformed provider responses', async () => {
    fakeProvider({ status:'out-of-scope' });
    await expect(askMediaQuestion(request())).resolves.toEqual({ status:'out-of-scope' });
    for (const bad of [null, {ids:[1]}, {status:'answered', answer:key}, {status:'answered', answer:'x'.repeat(1601)}]) {
      fakeProvider(bad);
      await expect(askMediaQuestion(request())).resolves.toEqual({ status:'unavailable' });
    }
    fakeProvider(null, 'unavailable');
    await expect(askMediaQuestion(request())).resolves.toEqual({ status:'unavailable' });
  });

  it('releases the bridge listener after cancellation', async () => {
    const { unsubscribe } = fakeProvider({ status:'answered', answer:'A title.' });
    const controller = new AbortController();
    const result = askMediaQuestion({...request(), signal:controller.signal});
    controller.abort();
    await expect(result).rejects.toMatchObject({name:'AbortError'});
    expect(unsubscribe).toHaveBeenCalledOnce();
  });
});

describe('media planner', () => {
  it('uses the selected Gemini provider only on a requested preview and clears a previous provider key', async () => {
    const { send } = fakeProvider({ ids: [1] });
    expect(mediaPlannerPreference()).toEqual({ provider:'none', key:'' });
    setMediaPlannerPreference('nvidia', key);
    setMediaPlannerPreference('gemini');
    expect(mediaPlannerPreference()).toEqual({ provider:'gemini', key:'' });
    setMediaPlannerPreference('gemini', '  gemini-unit-fixture  ');
    expect(send).not.toHaveBeenCalled();
    const result = await planMedia({ kind:'mix', prompt:'Korean thriller', candidates,
      preference:mediaPlannerPreference(), signal:signal() });
    expect(result.provider).toBe('gemini');
    expect(send.mock.calls[0][0].query).toMatchObject({ provider:'gemini', key:'gemini-unit-fixture' });
    setMediaPlannerPreference('none', 'ignored');
    expect(mediaPlannerPreference()).toEqual({ provider:'none', key:'' });
  });

  it('uses the existing eligible pairs, never any single title, with no network by default', async () => {
    const { send } = fakeProvider({ ids: [1,2] });
    expect(supportsMediaPlanner()).toBe(true);
    const plan = await planMedia({kind:'double-feature', prompt:'Korean thriller', candidates,
      eligiblePairs: [[candidates[1].id,candidates[2].id],[candidates[0].id,candidates[1].id]], signal:signal()});
    expect(plan).toEqual({ provider:'local', ids: [candidates[0].id,candidates[1].id] });
    expect(send).not.toHaveBeenCalled();
    const empty = await planMedia({kind:'double-feature',prompt:'Korean thriller', candidates, preference, eligiblePairs: [], signal:signal()});
    expect(empty.ids).toEqual([]);
    expect(send).not.toHaveBeenCalled();
  });

  it('grounds results in the shortlist and does not send original ids or playback data', async () => {
    const { send, unsubscribe } = fakeProvider({ ids: [2,1], reason:'Two tense stories.' });
    const result = await planMedia({kind:'mix',prompt:'Korean thriller', candidates, preference, signal:signal()});
    expect(result).toEqual({ provider:'nvidia', ids:[candidates[1].id,candidates[0].id], reason:'Two tense stories.' });
    const request = send.mock.calls[0][0];
    const query = request.query as { entries: unknown[] };
    expect(query.entries).toEqual(candidates.map(({title,detail},index) => ({id:index+1,title,detail})));
    expect(JSON.stringify(request)).not.toContain('hidden:provider');
    expect(unsubscribe).toHaveBeenCalledOnce();
  });

  it.each([{ids:[1,3]}, {ids:[1,1]}, {ids:[1,99]}, {ids:['1',2]}])('rejects unauthorized ids in %o', async data => {
    fakeProvider(data);
    const result = await planMedia({kind:'double-feature',prompt:'Korean thriller', candidates,preference,
      eligiblePairs: [[candidates[0].id,candidates[1].id]], signal:signal()});
    expect(result).toEqual({provider:'provider-unavailable',ids:[candidates[0].id,candidates[1].id]});
  });

  it('preserves local results on transport failure', async () => {
    fakeProvider(null, 'unavailable');
    const result = await planMedia({kind:'mix', prompt:'Witness', candidates,preference,signal:signal()});
    expect(result.provider).toBe('provider-unavailable');
    expect(result.ids[0]).toBe(candidates[1].id);
  });

  it('cleans up an aborted request without returning fallback selections', async () => {
    const {unsubscribe} = fakeProvider({ ids: [1] });
    const controller = new AbortController();
    const result = planMedia({kind:'mix',prompt:'Korean thriller', candidates,preference,signal:controller.signal});
    controller.abort();
    await expect(result).rejects.toMatchObject({name:'AbortError'});
    expect(unsubscribe).toHaveBeenCalledOnce();
  });
});
