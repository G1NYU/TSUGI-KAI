import React from 'react';
import { useSession } from '@/lib/jellyfin/session';
import { useFeature } from '@/lib/jellyfin/server-info';
import { appBridge } from '@/lib/hosts/shell/bridge';
import { AddonError, listAddonProfiles, refractServerStatus, recordRefractServer, type WatchProgress } from '@/lib/hosts/shell/stremio';
import type { BaseItemDto } from '@/lib/jellyfin/types';
import type { PlayerController } from './controller';
import { serverRefractScope, serverWatchIdentity, serverWatchProgress } from './server-refract-identity';

import { retryServerRefract } from './server-refract-retry';

const isTransient = (error: unknown) => error instanceof AddonError && ['network', 'busy'].includes(error.code);

type Binding = { profileId: number; scope: string; bindingId: string; threshold: number | null };
type Viewing = {
  base: string; userId: string; binding: Promise<Binding | null>;
  recorded: boolean; busy: boolean; pending?: WatchProgress;
};
const viewings = new Map<string, Viewing>();

async function captureBinding(base: string, userId: string): Promise<Binding | null> {
  const scope = await serverRefractScope(base, userId);
  if (!scope) return null;
  const { activeProfileId: profileId } = await listAddonProfiles();
  const status = await retryServerRefract(() => refractServerStatus(profileId, scope), isTransient);
  if (!status.enabled || !status.bindingId) return null;
  return { profileId, scope, bindingId: status.bindingId, threshold: status.threshold };
}

function viewingFor(id: string, base: string, userId: string): Viewing | null {
  const existing = viewings.get(id);
  if (existing) return existing.base === base && existing.userId === userId ? existing : null;
  const next: Viewing = {
    base, userId, binding: captureBinding(base, userId).catch(() => null), recorded: false, busy: false,
  };
  viewings.set(id, next);
  if (viewings.size > 64) {
    const oldest = viewings.keys().next().value;
    if (oldest !== undefined) viewings.delete(oldest);
  }
  return next;
}

/** Serialize samples, retain a pending completion during an in-flight call,
 * and let the native queue's durable viewing receipt settle retries. */
function submit(viewing: Viewing, id: string, progress: WatchProgress) {
  if (viewing.recorded) return;
  if (!viewing.pending?.completed || progress.completed) viewing.pending = progress;
  if (viewing.busy) return;
  viewing.busy = true;
  void (async () => {
    const binding = await viewing.binding;
    if (!binding) { viewing.pending = undefined; return; }
    while (viewing.pending && !viewing.recorded) {
      const current = viewing.pending;
      viewing.pending = undefined;
      if (!current.completed && (binding.threshold === null || current.positionMs * 100 < current.durationMs * binding.threshold)) continue;
      try {
        viewing.recorded = await retryServerRefract(() => recordRefractServer(binding.profileId, binding.scope, binding.bindingId, current, id), isTransient);
      } catch {
        // The native actor rejects stale profiles, revoked bindings and full queues.
        // Never switch accounts or claim success on a failed write.
      }
    }
  })().finally(() => { viewing.busy = false; });
}

/** Server history continues through PlaybackReporter. This opt-in observer
 * only feeds native Refract for exact, linked movies and episodes. */
export function useServerRefract(player: PlayerController, item: BaseItemDto, viewingId: string | undefined, eligible: boolean) {
  const { client, user } = useSession();
  const available = useFeatureGate();
  const enabled = eligible && available;
  const identity = React.useMemo(() => serverWatchIdentity(item), [item]);
  const active = React.useRef<{ viewing: Viewing; id: string; sample: () => void; complete: () => void } | null>(null);
  const latest = React.useRef({ player, viewingId, base: client.base, userId: user.Id });
  latest.current = { player, viewingId, base: client.base, userId: user.Id };
  const started = player.state.started && player.state.loaded;
  React.useEffect(() => {
    if (!enabled || !identity || !viewingId || !user.Id || !started) return;
    const viewing = viewingFor(viewingId, client.base, user.Id);
    if (!viewing) return;
    let last: WatchProgress | null = null;
    const update = (complete: boolean) => {
      const snapshot = latest.current;
      if (snapshot.viewingId !== viewingId || snapshot.base !== client.base || snapshot.userId !== user.Id) return;
      const current = snapshot.player;
      if (current.state.started && current.state.loaded && !current.state.error) {
        const sample = serverWatchProgress(identity, current.playhead.positionMs, current.state.durationMs, complete);
        if (sample) last = sample;
      }
      if (complete && last && !last.completed) {
        last = serverWatchProgress(identity, last.positionMs, last.durationMs, true);
      }
      if (last) submit(viewing, viewingId, last);
    };
    const observer = { viewing, id: viewingId, sample: () => update(false), complete: () => update(true) };
    active.current = observer;
    observer.sample();
    const timer = setInterval(observer.sample, 10_000);
    window.addEventListener('pagehide', observer.sample);
    return () => {
      clearInterval(timer);
      window.removeEventListener('pagehide', observer.sample);
      // The final sample is only safe if the controller still represents this
      // viewing; otherwise the last known observation remains authoritative.
      if (active.current === observer) {
        observer.sample();
        if (last) submit(viewing, viewingId, last);
        active.current = null;
      }
    };
  }, [enabled, identity, viewingId, user.Id, client.base, started]);
  return React.useCallback(() => active.current?.complete(), []);
}

function useFeatureGate() {
  const aio = useFeature('history');
  const bridge = appBridge();
  return aio && bridge?.platform === 'windows' && !!bridge.stremioAddons;
}
