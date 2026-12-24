import React from 'react';
import { readRequest } from '@/lib/hosts/shell/reading';
import { FRESH_FOR } from '@/lib/source-health';

type Row = { pkgName: string; versionCodeLong?: string; storeIndexUrl?: string | null; isInstalled: boolean; isObsolete: boolean };
const STATUSES = ['website-responded', 'website-refused', 'website-error', 'verification-required', 'rate-limited', 'unverified'] as const;
export type WebsiteStatus = typeof STATUSES[number];
const MAX_CHECKS = 24;
const CHECK_WINDOW = FRESH_FOR;
export function isWebsiteWarning(status?: WebsiteStatus) {
  return status === 'website-refused' || status === 'website-error';
}
function identity(row: Row) { return JSON.stringify([row.storeIndexUrl, row.pkgName, row.versionCodeLong]); }

/** An opt-in, view-scoped queue with no source code, chapter reads or background crawl. */
export function useExtensionWebsiteStatus(rows: readonly Row[] | undefined, enabled: boolean) {
  const panel = React.useRef<HTMLElement>(null);
  const buffer = React.useRef(new Map<string, { status: WebsiteStatus; at: number }>());
  const spent = React.useRef<number[]>([]);
  const pending = React.useRef(false);
  const wake = React.useRef<(() => void) | null>(null);
  const [, refresh] = React.useReducer(n => n + 1, 0);
  React.useEffect(() => {
    if (!enabled || !rows?.length) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    const panelNode = panel.current;
    const schedule = (delay = 350) => {
      clearTimeout(timer);
      if (live) timer = setTimeout(() => { void check(); }, delay);
    };
    wake.current = schedule;
    async function check() {
      if (!live || pending.current || !panelNode?.isConnected || document.visibilityState === 'hidden') return;
      const now = Date.now();
      spent.current = spent.current.filter(at => now - at < CHECK_WINDOW);
      if (spent.current.length >= MAX_CHECKS) { schedule(CHECK_WINDOW - (now - spent.current[0]) + 50); return; }
      // Rows share the section's scroll ancestors. Calculate the clip once
      // per pass; do not loop through computed styles for every extension.
      let top = 0, bottom = window.innerHeight;
      // The desktop shell fixes its canvas to the viewport, so HTML and
      // BODY can have zero layout height. Their overflow is already
      // represented by the viewport bounds above.
      for (let ancestor: HTMLElement | null = panelNode;
        ancestor && ancestor !== document.body && ancestor !== document.documentElement;
        ancestor = ancestor.parentElement) {
        if (!['auto', 'scroll', 'hidden', 'clip'].includes(getComputedStyle(ancestor).overflowY)) continue;
        const clip = ancestor.getBoundingClientRect();
        top = Math.max(top, clip.top); bottom = Math.min(bottom, clip.bottom);
      }
      const nodes = [...panelNode.querySelectorAll<HTMLElement>('[data-extension-package]')];
      const byPackage = new Map(rows?.map(row => [row.pkgName, row]));
      const seen = nodes.filter(node => {
        const box = node.getBoundingClientRect();
        return Math.min(box.bottom, bottom) - Math.max(box.top, top) >= 24;
      });
      const row = seen.map(node => byPackage.get(node.dataset.extensionPackage ?? '')).find(candidate =>
        candidate && !candidate.isInstalled && !candidate.isObsolete && candidate.storeIndexUrl && candidate.versionCodeLong &&
        now - (buffer.current.get(identity(candidate))?.at ?? -Infinity) >= FRESH_FOR);
      if (!row?.storeIndexUrl || !row.versionCodeLong) return;
      spent.current.push(now);
      pending.current = true;
      let status: WebsiteStatus = 'unverified';
      try {
        const response = await readRequest<{ status: WebsiteStatus }>({
          kind: 'extension-website-status', package: row.pkgName, version: row.versionCodeLong, store: row.storeIndexUrl,
        });
        if (STATUSES.includes(response.status)) status = response.status;
      } catch { /* No response is not evidence that a source is broken. */ }
      finally {
        pending.current = false;
        buffer.current.delete(identity(row));
        buffer.current.set(identity(row), { status, at: Date.now() });
        if (buffer.current.size > 128) {
          const oldest = buffer.current.keys().next().value;
          if (oldest) buffer.current.delete(oldest);
        }
        if (wake.current) { refresh(); wake.current(); }
      }
    }
    const onScroll = () => schedule();
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onScroll);
    document.addEventListener('visibilitychange', onScroll);
    const expiry = setInterval(() => { refresh(); schedule(); }, 30_000);
    schedule(650);
    return () => {
      live = false; wake.current = null; clearTimeout(timer); clearInterval(expiry);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onScroll);
      document.removeEventListener('visibilitychange', onScroll);
    };
  }, [enabled, rows]);
  return {
    panel,
    status(row: Row) {
      const result = buffer.current.get(identity(row));
      return result && Date.now() - result.at < FRESH_FOR ? result.status : undefined;
    },
  };
}
