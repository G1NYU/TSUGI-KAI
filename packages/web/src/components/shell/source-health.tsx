import React from 'react';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { BrushDown, BrushRefresh } from '@/components/tsugi-icons';
import { evidenceState, operationResult, OPERATIONS, sourceHealth, type HealthSource, type HealthState, type SourceKind, type SourceOperation } from '@/lib/source-health';
import { extensionHealth } from '@/lib/extension-health';
import './source-health.css';

const stateLabels: Record<HealthState, React.ReactNode> = {
  online: <Trans>Online</Trans>,
  offline: <Trans>Offline</Trans>,
  limited: <Trans>Limited</Trans>,
  failed: <Trans>Check failed</Trans>,
  checking: <Trans>Checking…</Trans>,
  'not-checked': <Trans>Not checked</Trans>,
  expired: <Trans>Check again</Trans>,
  disabled: <Trans>Disabled</Trans>,
};

const operationLabels: Record<SourceOperation, React.ReactNode> = {
  catalogue: <Trans>Catalogue</Trans>,
  chapters: <Trans>Chapters</Trans>,
  stream: <Trans>Streams</Trans>,
};

const groupLabels: Record<SourceKind, React.ReactNode> = {
  manga: <Trans>Manga</Trans>,
  novel: <Trans>Light Novels</Trans>,
  watch: <Trans>Watch</Trans>,
  music: <Trans>Music</Trans>,
};

let now = Date.now();
const clockListeners = new Set<() => void>();
let clockTimer: ReturnType<typeof setInterval> | undefined;
function subscribeClock(listener: () => void) {
  clockListeners.add(listener);
  if (clockTimer === undefined) {
    now = Date.now();
    clockTimer = setInterval(() => {
      now = Date.now();
      for (const update of clockListeners) update();
    }, 30_000);
  }
  return () => {
    clockListeners.delete(listener);
    if (!clockListeners.size && clockTimer !== undefined) {
      clearInterval(clockTimer);
      clockTimer = undefined;
    }
  };
}
function useHealthTime() {
  React.useSyncExternalStore(sourceHealth.subscribe, sourceHealth.version, sourceHealth.version);
  return React.useSyncExternalStore(subscribeClock, () => now, () => now);
}

function HealthLabel({ state }: { state: HealthState }) {
  return <span className="tsugi-source-health-label" data-ui="source-health-label" data-health={state}>
    <span className="tsugi-source-health-dot" aria-hidden="true" />{stateLabels[state]}
  </span>;
}

export function SourceHealthBadge({ source, announce = false }: { source: HealthSource; announce?: boolean }) {
  const time = useHealthTime();
  return <span className="tsugi-source-health-inline" aria-live={announce ? 'polite' : undefined}>
    <HealthLabel state={evidenceState(source, sourceHealth.evidence(source), time)} />
  </span>;
}

export function SourceHealthCheck({ source, disabled, onCheck, compact = false, checking = false }: {
  source: HealthSource;
  disabled: boolean;
  onCheck: () => void;
  compact?: boolean;
  checking?: boolean;
}) {
  if (compact) {
    const unavailable = checking || disabled || !source.enabled;
    return <button type="button" className="tsugi-source-health-compact" title={t`Check source`}
      aria-disabled={unavailable || undefined} aria-busy={checking || undefined}
      onClick={() => { if (!unavailable) onCheck(); }}>
      <span className="tsugi-source-health-compact-face" aria-hidden="true"><BrushRefresh /></span>
      <span className="sr-only"><Trans>Check source</Trans>{' '}{source.name}</span>
    </button>;
  }
  return <button type="button" className="tsugi-read-action tsugi-source-health-check" disabled={disabled || !source.enabled}
    onClick={onCheck}><BrushRefresh aria-hidden /><Trans>Check source</Trans></button>;
}

const PAGE = 12;
const KINDS: readonly SourceKind[] = ['manga', 'novel', 'watch', 'music'];
type SourceHealthActions = Partial<Record<SourceKind, () => void>>;

export function SourceHealthSettings({ actions = {} }: { actions?: SourceHealthActions }) {
  const [expanded, setExpanded] = React.useState(false);
  const title = React.useId();
  const panel = React.useId();
  return <section className="tsugi-app-general" data-ui="source-health-settings" aria-labelledby={title}>
    <h3 id={title}>
      <button type="button" className="tsugi-source-health-toggle" aria-expanded={expanded} aria-controls={panel}
        onClick={() => setExpanded(value => !value)}>
        <span><Trans>Source Health</Trans></span>
        <BrushDown aria-hidden />
      </button>
    </h3>
    <div id={panel} className="tsugi-source-health-panel" hidden={!expanded}>
      {expanded && <SourceHealthReport actions={actions} />}
    </div>
  </section>;
}

function SourceHealthReport({ actions }: { actions: SourceHealthActions }) {
  const time = useHealthTime();
  const [limit, setLimit] = React.useState(PAGE);
  const rows = sourceHealth.list();
  let shown = 0;
  return <>
    <p><Trans>See what worked in this session. Check a source in its workspace. TSUGI does not check sources in the background.</Trans></p>
    <p><Trans>A working catalogue does not guarantee every chapter or stream. Results expire after 15 minutes.</Trans></p>
    <div className="flex flex-wrap gap-2">{KINDS.map(kind => actions[kind] && <button key={kind} type="button" className="tsugi-read-action" onClick={actions[kind]}>{groupLabels[kind]}</button>)}</div>
    {!rows.length && <p><Trans>Open Manga Browse, Light Novels, Watch Addons or Music Sources to see your sources here.</Trans></p>}
    {KINDS.map(kind => {
      const group = rows.filter(row => row.kind === kind);
      if (!group.length || shown >= limit) return null;
      const visible = group.slice(0, limit - shown);
      shown += visible.length;
      return <div key={kind} className="tsugi-source-health-group">
        <h4>{groupLabels[kind]}</h4>
        <ul>{visible.map(source => {
          const evidence = sourceHealth.evidence(source);
          return <li key={source.key} className="tsugi-source-health-summary-row">
            <div className="tsugi-source-health-summary-title">{source.name}</div>
            <HealthLabel state={evidenceState(source, evidence, time)} />
            {source.enabled && <div className="tsugi-source-health-operations">
              {OPERATIONS.map(operation => {
                const result = operationResult(evidence, operation, time);
                return result && <span key={operation}>{operationLabels[operation]}: {stateLabels[result.state]}{' '}
                  <time dateTime={new Date(result.at).toISOString()}>{new Date(result.at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</time></span>;
              })}
            </div>}
          </li>;
        })}</ul>
      </div>;
    })}
    {rows.length > limit && <button type="button" className="tsugi-read-action" onClick={() => setLimit(count => count + PAGE)}><Trans>Show more sources</Trans></button>}
  </>;
}

export function useExtensionHealthTime() {
  React.useSyncExternalStore(extensionHealth.subscribe, extensionHealth.revision, extensionHealth.revision);
  return Math.max(Date.now(), React.useSyncExternalStore(subscribeClock, () => now, () => now));
}

const extensionStates = {
  'not-checked': { color: 'not-checked', label: <Trans id="Availability not checked">Availability not checked</Trans> },
  'recent-issue': { color: 'failed', label: <Trans id="Recent source issue">Recent source issue</Trans> },
  mixed: { color: 'limited', label: <Trans id="Mixed source results">Mixed source results</Trans> },
  'catalogue-responded': { color: 'not-checked', label: <Trans id="Catalogue responded recently">Catalogue responded recently</Trans> },
  'chapter-list-responded': { color: 'not-checked', label: <Trans id="Chapter list loaded recently">Chapter list loaded recently</Trans> },
  'upstream-broken': { color: 'failed', label: <Trans id="Upstream marked broken">Upstream marked broken</Trans> },
  'website-responded': { color: 'not-checked', label: <Trans id="Website responded">Website responded</Trans> },
  'website-refused': { color: 'failed', label: <Trans id="Website refused this check">Website refused this check</Trans> },
  'website-error': { color: 'failed', label: <Trans id="Website error">Website error</Trans> },
  'verification-required': { color: 'limited', label: <Trans id="Website needs verification">Website needs verification</Trans> },
  'rate-limited': { color: 'limited', label: <Trans id="Website rate-limited the check">Website rate-limited the check</Trans> },
  unverified: { color: 'not-checked', label: <Trans id="Website could not be verified">Website could not be verified</Trans> },
} as const;

export function ExtensionHealthBadge({ status }: { status: keyof typeof extensionStates }) {
  const state = extensionStates[status];
  return <span className="tsugi-source-health-label" data-ui="preinstall-health" data-health={state.color}>
    <span className="tsugi-source-health-dot" aria-hidden="true" />{state.label}
  </span>;
}
