import React from 'react';

/** A conditionally mounted dialog otherwise loses the browser's return target
 * when React removes it after Save. Do not steal focus from a new route/modal. */
export function useNativeMusicDialog(dialog: React.RefObject<HTMLDialogElement | null>, trigger?: HTMLElement) {
  React.useLayoutEffect(() => {
    const node = dialog.current;
    if (!node || node.open) return;
    const active = document.activeElement;
    const opener = trigger ?? (active instanceof HTMLElement && !node.contains(active) ? active : null);
    node.showModal();
    return () => {
      if (node.open) node.close();
      requestAnimationFrame(() => {
        if (!opener?.isConnected || !opener.getClientRects().length || opener.matches(':disabled') ||
            opener.closest('[hidden], [inert]') || document.querySelector('dialog[open]')) return;
        const focus = document.activeElement;
        if (focus === document.body || focus === document.documentElement || !focus?.isConnected)
          opener.focus({ preventScroll: true });
      });
    };
  }, [dialog, trigger]);
}
