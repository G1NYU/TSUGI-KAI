// Floating transport is separate from the shared viewport-anchored rail.
export async function assertMusicRailPlayerSeam(page, label, mini = true) {
  try {
    await page.waitForFunction(expectMini => {
      const root = document.querySelector('[data-page="music"]');
      const rail = root?.querySelector('[data-ui="tsugi-desktop-rail"]');
      const player = root?.querySelector(':scope > .oto-mini-player');
      if (!rail || Boolean(player) !== expectMini) return false;
      const bounds = rail.getBoundingClientRect();
      const bar = player?.getBoundingClientRect();
      return bounds.width > 0 && bounds.height > 0 && (!bar || bar.height > 0) &&
        Math.abs(bounds.bottom-innerHeight)<=1 && (!bar||
          (bar.bottom<innerHeight-7 && bar.left>=bounds.right+5 && bar.right<=innerWidth-5 &&
            Math.abs((bar.left+bar.right)/2-(bounds.right+innerWidth)/2)<=2));
    }, mini, { timeout: 5000 });
  } catch (cause) {
    const metrics = await page.evaluate(() => {
      const root = document.querySelector('[data-page="music"]');
      const rail = root?.querySelector('[data-ui="tsugi-desktop-rail"]');
      const player = root?.querySelector(':scope > .oto-mini-player');
      return {railBottom:rail?.getBoundingClientRect().bottom,playerTop:player?.getBoundingClientRect().top,
        playerHeight:player?.getBoundingClientRect().height,viewportHeight:innerHeight,
        reserved:root && getComputedStyle(root).getPropertyValue('--tsugi-player-height')};
    });
    throw new Error(label + ': Music rail stays flush with the window and the player floats beside it: ' + JSON.stringify(metrics), { cause });
  }
}
