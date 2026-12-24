/** Reserve exactly the rendered mini-player height, including wrapped status text.
 * The player is a direct child of the Music workspace and can mount/unmount
 * when switching between the mini, listening-dock and expanded presentations. */
export function observeMiniPlayerInset(root: HTMLElement): () => void {
  const property = '--oto-measured-player-height';
  let player: HTMLElement | null = null;
  const sync = () => {
    const height = player?.getBoundingClientRect().height ?? 0;
    if (height > 0) {
      const value = `${height}px`;
      if (root.style.getPropertyValue(property) !== value) root.style.setProperty(property, value);
    } else {
      root.style.removeProperty(property);
    }
  };
  const resize = new ResizeObserver(sync);
  const update = () => {
    const next = root.querySelector<HTMLElement>(':scope > .oto-mini-player');
    if (next !== player) {
      resize.disconnect();
      player = next;
      if (player) resize.observe(player, { box: 'border-box' });
    }
    sync();
  };
  const mutations = new MutationObserver(update);
  mutations.observe(root, { childList: true });
  update();
  return () => {
    mutations.disconnect();
    resize.disconnect();
    root.style.removeProperty(property);
  };
}
