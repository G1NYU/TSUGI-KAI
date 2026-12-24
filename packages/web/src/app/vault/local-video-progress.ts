import { storedMap } from '../../lib/storage';

const MAX_POSITION_MS = 604_800_000;
const jobs = storedMap<number>('tsugi-vault-video-progress-v1', 500);
const validJob = (id: string) => /^vault-[a-zA-Z0-9_-]{1,58}$/.test(id);

export function vaultVideoResume(id: string): number {
  if (!validJob(id)) return 0;
  const ms = jobs.get(id);
  return typeof ms === 'number' && Number.isInteger(ms) && ms > 0 && ms <= MAX_POSITION_MS
    ? ms : 0;
}

export function forgetVaultVideoResume(id: string) {
  if (validJob(id)) jobs.set(id, undefined);
}

export function rememberVaultVideoResume(id: string, position: number, duration: number) {
  if (!validJob(id) || !Number.isFinite(position) || !Number.isFinite(duration) ||
    duration <= 0 || duration > MAX_POSITION_MS) return;
  if (position < 1000 || position >= duration - 1500) forgetVaultVideoResume(id);
  else jobs.set(id, Math.floor(position));
}
