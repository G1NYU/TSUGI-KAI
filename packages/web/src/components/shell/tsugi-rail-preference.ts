import { useSyncExternalStore } from 'react';

const key = 'tsugi-sidebar-v1';
const legacyKeys = ['tsugi-watch-sidebar', 'tsugi-music-sidebar', 'tsugi-read-sidebar', 'tsugi-vault-sidebar', 'tsugi-home-sidebar'];
const listeners = new Set<() => void>();
let sessionChoice: boolean | undefined;

function readExpanded() {
  if (sessionChoice !== undefined) return sessionChoice;
  try {
    const saved = localStorage.getItem(key);
    if (saved === 'expanded' || saved === 'collapsed') return saved === 'expanded';
    // The old rails saved independently. Preserve an explicit expanded
    // preference if none of the other hubs was deliberately collapsed.
    const previous = legacyKeys.map(name => localStorage.getItem(name));
    return !previous.includes('collapsed') && previous.includes('expanded');
  } catch {
    return false;
  }
}

function announce() {
  listeners.forEach(listener => listener());
}

function subscribe(listener: () => void) {
  function storageChanged(event: StorageEvent) {
    if (event.key === key || event.key === null) listener();
  }
  listeners.add(listener);
  window.addEventListener('storage', storageChanged);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', storageChanged);
  };
}

function toggle() {
  const expanded = !readExpanded();
  try {
    localStorage.setItem(key, expanded ? 'expanded' : 'collapsed');
    sessionChoice = undefined;
  } catch {
    sessionChoice = expanded;
  }
  announce();
}

export function useTsugiRailPreference() {
  return [useSyncExternalStore(subscribe, readExpanded, () => false), toggle] as const;
}
