export function installClickFeedback(root: Document = document) {
  const motion = matchMedia('(prefers-reduced-motion: no-preference) and (forced-colors: none)');
  const playing = new WeakMap<HTMLElement, Animation>();
  root.addEventListener('click', event => {
    if (!motion.matches || !event.isTrusted || event.button !== 0 || !(event.target instanceof Element)) return;
    const action = event.target.closest('button,[role="button"],[role="tab"],a[data-ui="media-row-item"]');
    if (!(action instanceof HTMLElement) || action.matches(':disabled,[aria-disabled="true"],.tsugi-hold')
        || action.closest('[data-ui="window-controls"],[role="slider"],.UI-Switch__root,[data-no-click-feedback]')) return;

    playing.get(action)?.cancel();
    // A paint-only pulse does not move the click target or its keyboard focus ring.
    const animation = action.animate([
      { filter: 'brightness(1)' },
      { filter: 'brightness(.78)', offset: .26 },
      { filter: 'brightness(1)' },
    ], { duration: 155, easing: 'cubic-bezier(.2,.7,.35,1)', composite: 'add' });
    animation.id = 'tsugi-click-feedback';
    playing.set(action, animation);
  }, { capture: true, passive: true });
}
