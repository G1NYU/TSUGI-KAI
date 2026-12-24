import { describe, expect, it } from 'vitest';
import { createExtensionHealth, sourceReportedIssue } from '../src/lib/extension-health';
import { FRESH_FOR } from '../src/lib/source-health';

const repo = 'https://reader.example.invalid/index.pb';
const pkg = { storeIndexUrl: repo, pkgName: 'org.tsugi.fixture', versionCodeLong: '42' };
const other = { ...pkg, storeIndexUrl: 'https://another.example.invalid/index.pb' };
describe('passive extension availability', () => {
  it('does not turn a never-opened package red or reuse evidence across versions and repositories', () => {
    const ledger = createExtensionHealth(() => 12345);
    expect(ledger.status(pkg, [])).toBe('not-checked');
    ledger.record(pkg, '1', 'en', 'catalogue', 'issue');
    expect(ledger.status(pkg, ['en'])).toBe('recent-issue');
    expect(ledger.status(pkg, ['fr'])).toBe('not-checked');
    expect(ledger.status(other, [])).toBe('not-checked');
    expect(ledger.status({ ...pkg, versionCodeLong: '43' }, [])).toBe('not-checked');
  });
  it('keeps variant and operation outcomes distinct and expires old red results', () => {
    let now = 100;
    const ledger = createExtensionHealth(() => now);
    ledger.record(pkg, '1', 'en', 'catalogue', 'issue');
    ledger.record(pkg, '2', 'fr', 'catalogue', 'responded');
    expect(ledger.status(pkg, [])).toBe('mixed');
    expect(ledger.status(pkg, ['fr'])).toBe('catalogue-responded');
    ledger.record(pkg, '1', 'en', 'catalogue', 'responded');
    expect(ledger.status(pkg, [])).toBe('catalogue-responded');
    ledger.record(pkg, '1', 'en', 'chapters', 'responded');
    expect(ledger.status(pkg, [])).toBe('chapter-list-responded');
    now += FRESH_FOR;
    expect(ledger.status(pkg, [])).toBe('not-checked');
  });
  it('retains the exact recent outcome across reload and ignores malformed local records', () => {
    let value = '{"not":"an array"}';
    const store = { getItem: () => value, setItem: (_: string, raw: string) => { value = raw; } };
    expect(createExtensionHealth(() => 100, store).status(pkg, [])).toBe('not-checked');
    createExtensionHealth(() => 100, store).record(pkg, '2', 'fr', 'catalogue', 'issue');
    expect(createExtensionHealth(() => 101, store).status(pkg, [])).toBe('recent-issue');
  });
  it('leaves generic bridge or app failures unverified rather than treating them as source failures', () => {
    expect(sourceReportedIssue('Reading server rejected the operation.')).toBe(false);
    expect(sourceReportedIssue('Could not verify the source catalogue response.')).toBe(false);
    expect(sourceReportedIssue(new Error('Source extension reported access denied.'))).toBe(true);
    expect(sourceReportedIssue('Source catalogue request was rejected.')).toBe(true);
  });
});
