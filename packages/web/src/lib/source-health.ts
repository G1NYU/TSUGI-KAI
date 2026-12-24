export type SourceKind = 'manga' | 'novel' | 'watch' | 'music';
export type SourceOperation = 'catalogue' | 'chapters' | 'stream';
export type HealthOutcome = 'online' | 'offline' | 'limited' | 'failed';
export type HealthState = HealthOutcome | 'checking' | 'not-checked' | 'expired' | 'disabled';
export type HealthSource = Readonly<{ kind: SourceKind; key: string; name: string; enabled: boolean }>;
export type HealthResult = Readonly<{ state: HealthOutcome; at: number }>;
type Slot = { request: number; checking: boolean; result?: HealthResult };
type Evidence = Partial<Record<SourceOperation, Slot>>;

export const OPERATIONS: readonly SourceOperation[] = ['catalogue', 'chapters', 'stream'];
export const FRESH_FOR = 15 * 60_000;
const LIMIT = 512;

export function healthSource(kind: SourceKind, identifiers: readonly (string | number)[], name: string, enabled = true): HealthSource {
  // Identity components come from existing provider IDs, never from connection URLs.
  return { kind, key: JSON.stringify([kind, ...identifiers]), name, enabled };
}

export function evidenceState(source: HealthSource, evidence: Evidence | undefined, now: number): HealthState {
  if (!source.enabled) return 'disabled';
  const slots = OPERATIONS.flatMap(operation => evidence?.[operation] ?? []);
  if (slots.some(slot => slot.checking)) return 'checking';
  const results = slots.flatMap(slot => slot.result ? [slot.result] : []);
  const fresh = results.filter(result => now - result.at < FRESH_FOR);
  if (!fresh.length) return results.length ? 'expired' : 'not-checked';
  if (fresh.every(row => row.state === 'online')) return 'online';
  if (fresh.some(row => row.state === 'online' || row.state === 'limited')) return 'limited';
  return fresh.every(row => row.state === 'offline') ? 'offline' : 'failed';
}

export function operationResult(evidence: Evidence | undefined, operation: SourceOperation, now: number) {
  const result = evidence?.[operation]?.result;
  return result && now - result.at < FRESH_FOR ? result : undefined;
}

export function readHealthFailure(kind: SourceKind, reason: unknown): HealthOutcome {
  const code = reason instanceof Error ? reason.message : reason;
  if (kind === 'novel') {
    if (code === 'lnreader-site-unavailable') return 'offline';
    if (['lnreader-site-denied', 'lnreader-site-rate-limited', 'lnreader-site-moved', 'lnreader-source-unsupported', 'lnreader-empty-chapter'].includes(String(code))) return 'limited';
  }
  if (kind === 'watch') {
    if (code === 'network') return 'offline';
    if (code === 'auth' || code === 'rate' || code === 'unsupported-resource' || code === 'configuration-required') return 'limited';
  }
  if (kind === 'music' && typeof code === 'string' && /^Request failed \(HTTP (401|403|429)\)\.$/.test(code)) return 'limited';
  // A bridge, parser, or extension error is not proof that its site is offline.
  return 'failed';
}

export function createHealthLedger(clock = Date.now) {
  let seq = 0, version = 0;
  const evidence = new Map<string, Evidence>();
  const inventories = new Map<SourceKind, readonly HealthSource[]>();
  const listeners = new Set<() => void>();
  const notify = () => { version += 1; for (const listener of listeners) listener(); };
  const set = (key: string, record: Evidence) => {
    evidence.delete(key);
    evidence.set(key, record);
    if (evidence.size > LIMIT) {
      const oldest = evidence.keys().next().value;
      if (oldest !== undefined) evidence.delete(oldest);
    }
    notify();
  };
  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    version: () => version,
    list: () => [...inventories.values()].flat(),
    evidence: (source: HealthSource) => evidence.get(source.key),
    publish(kind: SourceKind, rows: readonly HealthSource[]) {
      const next = new Map<string, HealthSource>();
      for (const row of rows) if (row.kind === kind && next.size < LIMIT) next.set(row.key, row);
      const old = inventories.get(kind) ?? [];
      const list = [...next.values()];
      if (old.length === list.length && old.every((row, i) => row.key === list[i].key && row.name === list[i].name && row.enabled === list[i].enabled)) return;
      for (const row of old) if (!next.has(row.key) || !next.get(row.key)?.enabled) evidence.delete(row.key);
      inventories.set(kind, list);
      notify();
    },
    forget(source: HealthSource) { if (evidence.delete(source.key)) notify(); },
    start(source: HealthSource, operation: SourceOperation) {
      const request = ++seq;
      const previous = evidence.get(source.key) ?? {};
      if (!source.enabled) return (_outcome?: HealthOutcome) => {};
      set(source.key, { ...previous, [operation]: { request, checking: true, result: previous[operation]?.result } });
      // Later requests, removals and profile changes invalidate older completions.
      return (outcome?: HealthOutcome) => {
        const current = evidence.get(source.key), slot = current?.[operation];
        if (!current || slot?.request !== request || !slot.checking) return;
        set(source.key, { ...current, [operation]: { request, checking: false, result: outcome ? { state: outcome, at: clock() } : slot.result } });
      };
    },
  };
}

export const sourceHealth = createHealthLedger();

/** Only counts and fixed state labels leave the on-device panel. */
export function sourceHealthDiagnostics(ledger = sourceHealth, now = Date.now()) {
  const sources = ledger.list();
  return Object.fromEntries((['manga', 'novel', 'watch', 'music'] as const).map(kind => {
    const rows = sources.filter(source => source.kind === kind);
    const outcomes: Partial<Record<HealthState, number>> = {};
    for (const source of rows) {
      const state = evidenceState(source, ledger.evidence(source), now);
      outcomes[state] = (outcomes[state] ?? 0) + 1;
    }
    return [kind, { total: rows.length, outcomes }];
  }));
}
