import { useSyncExternalStore } from 'react';

const ENABLED_KEY = 'tsugi-watch-amvs-enabled-v1';
const CHANGE_EVENT = 'tsugi-amv-preferences-change';

export function amvsEnabledNow(): boolean {
  try { return window.localStorage.getItem(ENABLED_KEY) === 'true'; }
  catch { return false; }
}

export function setAmvsEnabled(enabled: boolean): void {
  if (enabled) window.localStorage.setItem(ENABLED_KEY, 'true');
  else window.localStorage.removeItem(ENABLED_KEY);
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

function subscribe(notify: () => void) {
  const changed = (event: StorageEvent) => {
    if (event.key === ENABLED_KEY || event.key === null) notify();
  };
  window.addEventListener(CHANGE_EVENT, notify);
  window.addEventListener('storage', changed);
  return () => {
    window.removeEventListener(CHANGE_EVENT, notify);
    window.removeEventListener('storage', changed);
  };
}

export function useAmvsEnabled() {
  return useSyncExternalStore(subscribe, amvsEnabledNow, () => false);
}
