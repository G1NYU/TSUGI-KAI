import { useSyncExternalStore } from 'react';
import { appBridge } from './hosts/shell/bridge';

export type PlannerCandidate = { id: string; title: string; detail?: string };
type Pair = readonly [string, string];
export type MediaPlannerProvider = 'none' | 'nvidia' | 'gemini';
type Preference = Readonly<{ provider: MediaPlannerProvider; key: string }>;
const defaultPreference: Preference = { provider: 'none', key: '' };
let sessionPreference = defaultPreference;
const listeners = new Set<() => void>();

export function mediaPlannerPreference(): Preference {
  return sessionPreference;
}

function subscribePreference(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function useMediaPlannerPreference(): Preference {
  return useSyncExternalStore(subscribePreference, mediaPlannerPreference, () => defaultPreference);
}

export function setMediaPlannerPreference(provider: MediaPlannerProvider, key = '') {
  const sessionKey = provider === 'none' ? '' : key.trim().slice(0, 256);
  if (sessionPreference.provider === provider && sessionPreference.key === sessionKey) return;
  sessionPreference = { provider, key: sessionKey };
  listeners.forEach(listener => listener());
}
type Options = {
  kind: 'mix' | 'double-feature';
  prompt: string;
  candidates: readonly PlannerCandidate[];
  eligiblePairs?: readonly Pair[];
  preference?: Preference;
  signal: AbortSignal;
};
export type MediaPlan = { ids: string[]; reason?: string; provider: 'local' | 'nvidia' | 'gemini' | 'provider-unavailable' };
const LIMIT = 32;
const MAX_MIX = 8;

export function supportsMediaPlanner(): boolean {
  return appBridge()?.mediaPlanner === true;
}

function tokens(text: string): Set<string> {
  return new Set(text.normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []);
}

function localRanking(prompt: string, candidates: readonly PlannerCandidate[]) {
  const words = tokens(prompt);
  return candidates.map(candidate => {
    const title = tokens(candidate.title), detail = tokens(candidate.detail ?? '');
    const score = [...words].reduce((total, word) => total + (title.has(word) ? 2 : detail.has(word) ? 1 : 0), 0);
    return { candidate, score };
  }).sort((a, b) => b.score - a.score);
}

function askProvider(payload: object, signal: AbortSignal): Promise<unknown> {
  signal.throwIfAborted();
  const bridge = appBridge();
  if (!bridge?.mediaPlanner) return Promise.reject(new Error('unavailable'));
  const request = 'planner-' + crypto.randomUUID();
  return new Promise((resolve, reject) => {
    const finish = () => {
      clearTimeout(timer);
      unsubscribe();
      signal.removeEventListener('abort', abort);
    };
    const abort = () => { finish(); reject(signal.reason); };
    const timer = setTimeout(() => { finish(); reject(new Error('unavailable')); }, 23_000);
    const unsubscribe = bridge.subscribe(reply => {
      if (reply.type !== 'media-planner-result' || reply.request !== request) return;
      finish();
      if (reply.error) reject(new Error('unavailable'));
      else resolve(reply.data);
    });
    signal.addEventListener('abort', abort, { once: true });
    try { bridge.send({ type: 'media-planner-request', request, query: payload }); }
    catch { finish(); reject(new Error('unavailable')); }
  });
}

export type MediaQuestionDomain = 'media' | 'movies' | 'series' | 'anime' | 'music' | 'manga' | 'books' | 'light-novels';
export type MediaQuestionResult =
  | { status: 'answered'; answer: string }
  | { status: 'out-of-scope' }
  | { status: 'unavailable' };

export async function askMediaQuestion({domain, question, preference, signal}: {
  domain: MediaQuestionDomain;
  question: string;
  preference: Preference;
  signal: AbortSignal;
}): Promise<MediaQuestionResult> {
  signal.throwIfAborted();
  const {provider, key} = preference;
  const prompt = question.trim().replace(/\r\n?/g, '\n');
  if (provider === 'none' || !key || !prompt || prompt.includes(key) || new TextEncoder().encode(prompt).length > 2000) {
    return { status: 'unavailable' };
  }

  try {
    const response = await askProvider({ provider, key, kind: 'media-question', domain, prompt }, signal);
    const data = response as { status?: unknown; answer?: unknown } | null;
    if (data?.status === 'out-of-scope') return { status: 'out-of-scope' };
    if (data?.status === 'answered' && typeof data.answer === 'string') {
      const answer = data.answer.trim();
      if (answer && !answer.includes(key) && new TextEncoder().encode(answer).length <= 1600) {
        return { status: 'answered', answer };
      }
    }
  } catch {
    signal.throwIfAborted();
  }
  return { status: 'unavailable' };
}

export async function planMedia({kind, prompt, candidates, eligiblePairs, preference, signal}: Options): Promise<MediaPlan> {
  signal.throwIfAborted();
  const unique = [...new Map(candidates.filter(candidate => candidate.id && candidate.title.trim()).map(candidate => [candidate.id, candidate])).values()];
  const ranked = localRanking(prompt, unique);
  const localRankingIds = ranked.map(row => row.candidate.id);
  const scores = new Map(ranked.map(row => [row.candidate.id, row.score]));
  const validPairs = (eligiblePairs ?? []).filter(([a,b]) => a !== b && scores.has(a) && scores.has(b))
    .sort(([a,b],[c,d]) => scores.get(c)! + scores.get(d)! - scores.get(a)! - scores.get(b)!);
  const local = kind === 'mix' ? localRankingIds.slice(0, MAX_MIX) : [...(validPairs[0] ?? [])];
  if (!preference || preference.provider === 'none' || !preference.key || !local.length) {
    return { ids: local, provider: 'local' };
  }
  const {provider, key} = preference;

  const shortlist = [...new Set(kind === 'mix' ? localRankingIds.slice(0, LIMIT) : validPairs.slice(0, 16).flat())];
  const numbers = new Map(shortlist.map((id, index) => [id, index + 1]));
  const metadata = new Map(unique.map(row => [row.id, row]));
  const entries = shortlist.map((id,index) => {
    const item = metadata.get(id)!;
    return { id: index + 1, title: item.title.slice(0, 110), detail: item.detail?.slice(0, 165) ?? '' };
  });
  const choices = kind === 'double-feature' ? validPairs.slice(0, 16).map(([a,b]) => [numbers.get(a), numbers.get(b)]) : [];
  try {
    const response = await askProvider({ provider, key, kind, prompt: prompt.slice(0, 500), entries, choices }, signal);
    const data = response as { ids?: unknown; reason?: unknown } | null;
    const ids = data?.ids;
    if (!Array.isArray(ids) || !ids.length || ids.length > MAX_MIX || new Set(ids).size !== ids.length ||
      ids.some(id => !Number.isInteger(id) || id < 1 || id > shortlist.length) ||
      (kind === 'double-feature' && (ids.length !== 2 || !choices.some(([a,b]) => (a === ids[0] && b === ids[1]) || (b === ids[0] && a === ids[1]))))) {
      return { ids: local, provider: 'provider-unavailable' };
    }
    const reason = typeof data?.reason === 'string' ? data.reason.trim().slice(0, 240) : undefined;
    return { ids: ids.map(id => shortlist[id - 1]), reason, provider };
  } catch {
    signal.throwIfAborted();
    return { ids: local, provider: 'provider-unavailable' };
  }
}
