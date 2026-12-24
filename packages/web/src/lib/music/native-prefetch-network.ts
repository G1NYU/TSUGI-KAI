type ConnectionHints = EventTarget & { saveData?: boolean; effectiveType?: string };
type NetworkHints = { onLine?: boolean; connection?: Pick<ConnectionHints, 'saveData' | 'effectiveType'> };

export function nativePrefetchNetworkAllowed(navigator: NetworkHints): boolean {
  const { onLine, connection } = navigator;
  // Browser hints are optional; do not infer Wi-Fi or change the prior behavior when unknown.
  return onLine !== false && connection?.saveData !== true
    && !/^(?:slow-2g|2g|3g)$/.test(connection?.effectiveType ?? '');
}

export function observeNativePrefetchNetwork(
  browser: EventTarget, navigator: Pick<Navigator, 'onLine'> & { connection?: ConnectionHints },
  change: (allowed: boolean) => void,
): () => void {
  let allowed = nativePrefetchNetworkAllowed(navigator);
  const update = () => {
    const next = nativePrefetchNetworkAllowed(navigator);
    if (next === allowed) return;
    allowed = next;
    change(allowed);
  };
  const connection = navigator.connection;
  connection?.addEventListener('change', update);
  browser.addEventListener('online', update);
  browser.addEventListener('offline', update);
  return () => {
    connection?.removeEventListener('change', update);
    browser.removeEventListener('online', update);
    browser.removeEventListener('offline', update);
  };
}
