/* eslint-disable lingui/no-unlocalized-strings -- keyboard event and command identifiers */
export type PlayerShortcut = 'toggle' | 'seek-back' | 'seek-forward' | 'volume-down' | 'volume-up' | 'previous' | 'next';
type ShortcutKey = Pick<KeyboardEvent, 'key' | 'altKey' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'repeat' | 'isComposing' | 'defaultPrevented'>;

/** Scope is enforced by the player. Focused inputs/menus retain their own keys,
 * and a focused button or link still receives its normal Space activation. */
export function playerShortcut(event: ShortcutKey, ownsKeys: boolean, ownsSpace: boolean): PlayerShortcut | null {
  if (ownsKeys || event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return null;
  if (event.shiftKey) {
    if (event.repeat) return null;
    if (event.key === 'ArrowLeft') return 'previous';
    if (event.key === 'ArrowRight') return 'next';
    return null;
  }
  switch (event.key) {
    case ' ': return event.repeat || ownsSpace ? null : 'toggle';
    case 'ArrowLeft': return 'seek-back';
    case 'ArrowRight': return 'seek-forward';
    case 'ArrowUp': return 'volume-up';
    case 'ArrowDown': return 'volume-down';
    default: return null;
  }
}
