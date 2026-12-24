import { describe, expect, it } from 'vitest';
import { createHealthLedger, evidenceState, FRESH_FOR, healthSource, operationResult, readHealthFailure, sourceHealthDiagnostics } from '../src/lib/source-health';

describe('source health', () => {
  const manga = healthSource('manga', ['9223372036854775807', 'fixture.package', '2'], 'Private Source Name');
  const other = healthSource('manga', ['9223372036854775806', 'fixture.package', '2'], manga.name);
  const old = healthSource('manga', ['9223372036854775807', 'fixture.package', '1'], manga.name);
  const watch = healthSource('watch', [5, 1, '1.0'], 'Fixture Watch');
  const nextProfile = healthSource('watch', [6, 1, '1.0'], 'Fixture Watch');
  it('starts unchecked and associates success and failure with the exact source and operation', () => {
    let now = 100;
    const ledger = createHealthLedger(() => now);
    ledger.publish('manga', [manga, other]);
    const state = () => evidenceState(manga, ledger.evidence(manga), now);
    expect(state()).toBe('not-checked');
    const end = ledger.start(manga, 'catalogue');
    expect(state()).toBe('checking');
    end('online');
    expect(state()).toBe('online');
    ledger.start(manga, 'chapters')('limited');
    expect(state()).toBe('limited');
    expect(operationResult(ledger.evidence(manga), 'catalogue', now)?.state).toBe('online');
    expect(evidenceState(other, ledger.evidence(other), now)).toBe('not-checked');
    now += FRESH_FOR;
    expect(state()).toBe('expired');
    expect(operationResult(ledger.evidence(manga), 'chapters', now)).toBeUndefined();
  });
  it('ignores a stale completion after a second check or a profile switch', () => {
    const ledger = createHealthLedger(() => 100);
    ledger.publish('watch', [watch]);
    const late = ledger.start(watch, 'catalogue');
    ledger.start(watch, 'catalogue')('online');
    late('offline');
    expect(evidenceState(watch, ledger.evidence(watch), 100)).toBe('online');
    const pending = ledger.start(watch, 'stream');
    ledger.publish('watch', [nextProfile]);
    pending('offline');
    expect(ledger.evidence(watch)).toBeUndefined();
    expect(evidenceState(nextProfile, ledger.evidence(nextProfile), 100)).toBe('not-checked');
  });
  it('does not turn abortion, a new extension revision, or a disabled state into a good check', () => {
    const ledger = createHealthLedger(() => 100);
    ledger.publish('manga', [old]);
    ledger.start(old, 'catalogue')();
    expect(evidenceState(old, ledger.evidence(old), 100)).toBe('not-checked');
    ledger.start(old, 'catalogue')('online');
    ledger.publish('manga', [manga]);
    expect(ledger.evidence(old)).toBeUndefined();
    expect(ledger.evidence(manga)).toBeUndefined();
    ledger.publish('watch', [watch]);
    const disabled = { ...watch, enabled: false };
    const pending = ledger.start(watch, 'catalogue');
    ledger.publish('watch', [disabled]);
    pending('online');
    expect(evidenceState(disabled, ledger.evidence(watch), 100)).toBe('disabled');
    ledger.publish('watch', [watch]);
    expect(evidenceState(watch, ledger.evidence(watch), 100)).toBe('not-checked');
  });
  it('keeps transport failures separate from auth, rate limits, and ambiguous engine errors', () => {
    expect(readHealthFailure('watch', 'network')).toBe('offline');
    expect(readHealthFailure('watch', 'rate')).toBe('limited');
    expect(readHealthFailure('novel', new Error('lnreader-site-rate-limited'))).toBe('limited');
    expect(readHealthFailure('novel', new Error('lnreader-site-unavailable'))).toBe('offline');
    expect(readHealthFailure('manga', new Error('Reading server rejected the operation.'))).toBe('failed');
    expect(readHealthFailure('music', new Error('Request failed (HTTP 429).'))).toBe('limited');
  });
  it('keeps provider data, IDs, operation errors, and timestamps out of diagnostics', () => {
    const ledger = createHealthLedger(() => 123456789);
    ledger.publish('manga', [manga]);
    ledger.start(manga, 'catalogue')('failed');
    const report = sourceHealthDiagnostics(ledger, 123456789);
    expect(report.manga).toEqual({ total: 1, outcomes: { failed: 1 } });
    expect(JSON.stringify(report)).not.toMatch(/Private Source|fixture\.package|9223372036854775807|123456789/);
  });
});
