import { useState, useSyncExternalStore } from 'react';
import { Trans } from '@lingui/react/macro';
import { t } from '@lingui/core/macro';
import { BrushBook } from '@/components/tsugi-icons';
import { appBridge } from '@/lib/hosts/shell/bridge';
import { readStoriesEnabled, writeStoriesEnabled, STORIES_ENABLED_KEY } from './story-state';

const EVENT = 'tsugi-story-preferences-change';
export function storiesEnabledNow(): boolean {
  try { return appBridge()?.storyCatalogue === true && readStoriesEnabled(window.localStorage); }
  catch { return false; }
}
function subscribe(notify: () => void) {
  const changed = (event: StorageEvent) => {
    if (event.key === STORIES_ENABLED_KEY || event.key === null) notify();
  };
  window.addEventListener(EVENT, notify);
  window.addEventListener('storage', changed);
  return () => {
    window.removeEventListener(EVENT, notify);
    window.removeEventListener('storage', changed);
  };
}
export function useStoriesEnabled() {
  return useSyncExternalStore(subscribe, storiesEnabledNow, () => false);
}
export function StoryOptInSettings() {
  const enabled = useStoriesEnabled();
  const [error, setError] = useState(false);
  function update(next: boolean) {
    setError(false);
    try { writeStoriesEnabled(window.localStorage, next); }
    catch { setError(true); }
    finally { window.dispatchEvent(new Event(EVENT)); }
  }
  return <section className="tsugi-app-general" aria-label={t({ id: "Story preferences", message: "Story preferences" })} data-ui="story-opt-in">
    <h3><BrushBook aria-hidden/><Trans id="AI Slop Stories">AI Slop Stories</Trans></h3>
    <label className="tsugi-reader-setting-toggle">
      <span><strong><Trans id="Show AI Slop Stories">Show AI Slop Stories</Trans></strong><small><Trans id="Watch long-form YouTube stories with their original pictures, animation and narration from Books and Manga. Search by title or creator, explore themes, or import a video link. Searches run only when you request them.">Watch long-form YouTube stories with their original pictures, animation and narration from Books and Manga. Search by title or creator, explore themes, or import a video link. Searches run only when you request them.</Trans></small></span>
      <input type="checkbox" checked={enabled} onChange={event=>update(event.target.checked)} />
    </label>
    <p><Trans id="Off by default. Turning this off closes the story hub and stops its active search or playback without removing saved viewing positions.">Off by default. Turning this off closes the story hub and stops its active search or playback without removing saved viewing positions.</Trans></p>
    {error && <p role="alert"><Trans id="Could not confirm the story preference was saved.">Could not confirm the story preference was saved.</Trans></p>}
  </section>;
}
