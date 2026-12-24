(() => {
  if (window.top !== window || window.aiostreamsApp) return;
  const listeners = new Set();
  let idle = true;
  const sendRaw = (message) => window.ipc.postMessage(JSON.stringify(message));
  let restoreObserver;
  const send = (message) => {
    if (restoreObserver && message.type === 'window-maximize') restoreObserver.beforeClick();
    // Pointer-enter can request a preview before the idle timer fires.
    // Track it too so a subsequent scroll cannot leave stale pixels cached.
    if (restoreObserver && message.type === 'prepare-window-restore' && !message.invalidate) {
      restoreObserver.onPreviewRequest();
    }
    sendRaw(message);
    if (__PLATFORM__ === 'windows' && message.type === 'watch-home-window-frames') {
      if (message.active && message.overlapReplacement) {
        restoreObserver ||= observeMoviesRestore();
      } else {
        restoreObserver?.stop();
        restoreObserver = undefined;
      }
    }
  };

  function observeMoviesRestore() {
    let timer;
    let due = 0;
    let primed = false;
    let maximized = false;
    let stopped = false;
    const abort = new AbortController();
    const settings = { signal: abort.signal, capture: true };
    const caption = '[data-ui="window-controls"], [data-name="maximise"], [data-name="minimise"], [data-name="close"]';
    const eligible = () => maximized && !document.hidden && document.hasFocus()
      && !!document.querySelector('[data-window-restore-intent="true"]');
    const moving = () => document.getAnimations().some(animation => {
      const target = animation.effect?.target;
      return animation.playState === 'running' && !target?.closest?.(caption);
    }) || !!document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]')
      || // Static poster canvases paint once. Their width/height writes already
      // invalidate the snapshot through the observer; they are not playback.
      Array.from(document.querySelectorAll('video, canvas:not([data-ui="artwork"])')).some(element =>
        element.checkVisibility?.({ checkOpacity: true, checkVisibilityCSS: true }) !== false
          && element.getBoundingClientRect().width > 0);
    const invalidate = reason => {
      if (primed) sendRaw({ type: 'prepare-window-restore', invalidate: true, reason });
      primed = false;
    };
    const schedule = (wait = 180) => {
      if (stopped || !maximized) {
        clearTimeout(timer);
        timer = undefined;
        return;
      }
      // Invalidate immediately, but do not query the catalogue on every scroll
      // or mutation. Extend a pending quiet period without replacing its timer.
      const next = performance.now() + wait;
      if (timer === undefined || next < due) {
        clearTimeout(timer);
        timer = setTimeout(prepare, wait);
      }
      due = next;
    };
    const dirty = reason => {
      invalidate(reason);
      schedule();
    };
    // There is no prepared maximized frame to invalidate in a restored window.
    const visibleChange = reason => { if (maximized) dirty(reason); };
    function prepare() {
      timer = undefined;
      if (stopped || !maximized) return;
      const remaining = due - performance.now();
      if (remaining > 0) {
        timer = setTimeout(prepare, Math.ceil(remaining));
        return;
      }
      if (!eligible()) return invalidate('ineligible');
      if (moving()) return schedule(260);
      primed = true;
      sendRaw({ type: 'prepare-window-restore', opportunistic: true });
      schedule(3850);
    }
    // A hover or press on a caption button does not change the catalogue.
    // Keep the prepared frame through that feedback, but invalidate on any
    // structural change or a mixed batch containing actual page mutations.
    const captionFeedback = records => records.every(record =>
      record.type === 'attributes' &&
      ['class', 'data-state', 'data-hovered', 'data-pressed', 'data-focus-visible'].includes(record.attributeName) &&
      record.target.closest?.(caption));
    const observer = new MutationObserver(records => {
      if (maximized && (!primed || !captionFeedback(records))) dirty('content');
    });
    const onMessage = message => {
      if (message.type !== 'window-state' || maximized === message.maximized) return;
      maximized = message.maximized === true;
      // A fresh observation starts before preparing any maximized snapshot.
      // Disconnecting while restored also drops queued windowed mutations.
      if (maximized) observer.observe(document.documentElement, {
        attributes: true, childList: true, characterData: true, subtree: true,
      });
      else observer.disconnect();
      dirty('native-state');
    };
    listeners.add(onMessage);
    sendRaw({ type: 'window-state' });
    const events = {
      scroll: 'scroll', resize: 'resize', blur: 'focus', focus: 'focus',
      visibilitychange: 'visibility', load: 'load', input: 'input',
    };
    for (const [event, reason] of Object.entries(events)) {
      window.addEventListener(event, () => visibleChange(reason), settings);
    }
    document.fonts?.addEventListener('loadingdone', () => visibleChange('fonts'), settings);
    return {
      onPreviewRequest() {
        if (maximized) primed = true;
      },
      beforeClick() {
        if (!maximized) return;
        const records = observer.takeRecords();
        if (records.length && !captionFeedback(records)) dirty('content-at-click');
        else if (!eligible()) dirty('ineligible');
        else if (moving()) dirty('motion-at-click');
      },
      stop() {
        stopped = true;
        clearTimeout(timer);
        invalidate('scope');
        observer.disconnect();
        abort.abort();
        listeners.delete(onMessage);
      },
    };
  }

  Object.defineProperty(window, '__aiostreamsAppReceive', {
    value(message) {
      const own = message.type === 'player-state' && !message.external;
      if (own && 'idle' in message) idle = message.idle !== false;
      for (const listener of listeners) {
        try {
          listener(message);
        } catch (error) {
          console.error(error);
        }
      }
    },
  });

  window.aiostreamsApp = Object.freeze({
    protocol: __PROTOCOL__,
    version: __VERSION__,
    platform: __PLATFORM__,
    miniPlayer: true,
    youtubeMusic: true,
    youtubeMusicQuality: true,
    deezerMetadata: true,
    vaultYouTubePlaylists: __PLATFORM__ === 'windows',
    vaultVideo: __PLATFORM__ === 'windows',
    youtubeMusicMoods: true,
    youtubeMusicPaging: true,
    youtubeMusicDiscography: true,
    youtubeMusicArtistRadio: true,
    youtubeMusicAlbumRadio: true,
    youtubeMusicLyrics: true,
    storyCatalogue: __PLATFORM__ === 'windows',
    amvCatalogue: __PLATFORM__ === 'windows',
    soundcloudMusic: __PLATFORM__ === 'windows',
    musicNetwork: __PLATFORM__ === 'windows',
    nativeMusicAudio: true,
    nativeMusicOutputs: __PLATFORM__ === 'windows',
    nativeMusicGapless: __PLATFORM__ === 'windows',
    nativeMusicCrossfade: true,
    torbox: __PLATFORM__ === 'windows',
    reading: __READING__,
    readingWebview: __READING_WEBVIEW__,
    readingSetup: __READING_SETUP__,
    novelSources: __PLATFORM__ === 'windows' && __READING_SETUP__,
    backupStore: __BACKUP_STORE__,
    musicFloating: __PLATFORM__ === 'windows' && __BACKUP_STORE__,
    traktTracking: __TRAKT_TRACKING__,
    traktHype: __TRAKT_HYPE__,
    communityMediaThreads: __COMMUNITY_MEDIA_THREADS__,
    communityThreads: Object.freeze(__COMMUNITY_THREADS__),
    mediaPlanner: __MEDIA_PLANNER_PREVIEW__ && __BACKUP_STORE__,
    musicBrainzAlbum: __PLATFORM__ === 'windows' && __BACKUP_STORE__,
    musicBrainzCatalogue: __PLATFORM__ === 'windows' && __BACKUP_STORE__,
    musicBrainzCredits: __PLATFORM__ === 'windows' && __BACKUP_STORE__,
    musicBrainzEditions: __PLATFORM__ === 'windows' && __BACKUP_STORE__,
    musicBrainzAppearances: __PLATFORM__ === 'windows' && __BACKUP_STORE__,
    musicFloatingCatalogue: __PLATFORM__ === 'windows' && __BACKUP_STORE__,
    musicTaskbar: __PLATFORM__ === 'windows' && __BACKUP_STORE__,
    musicDesktopPreferences: __PLATFORM__ === 'windows' && __BACKUP_STORE__,
    musicDlna: __PLATFORM__ === 'windows' && __BACKUP_STORE__,
    browserAudioMeter: __PLATFORM__ === 'windows' && __BACKUP_STORE__,
    stremioAddons: __BACKUP_STORE__,
    simkl: __PLATFORM__ === 'windows' && __BACKUP_STORE__,
    tsugiReleaseCheck: __TSUGI_RELEASE_CHECK__,
    tsugiReleaseInstall: __TSUGI_RELEASE_INSTALL__,
    tsugiInstalledVersion: __TSUGI_INSTALLED_VERSION__,
    tsugiInstalledCommit: __TSUGI_INSTALLED_COMMIT__,
    subtitleFontFiles: __PLATFORM__ === 'windows' && __BACKUP_STORE__,
    readerPocket: __PLATFORM__ === 'windows' && __BACKUP_STORE__,
    pip: __PIP__,
    hours24: __HOURS24__,
    device: __DEVICE__,
    send,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  });

  // Errors go to the app's log file, where a user can find them for a report.
  const MAX_REPORTS = 100;
  let reports = 0;
  let lastReport = '';
  const describe = (value) =>
    value instanceof Error
      ? value.stack || `${value.name}: ${value.message}`
      : typeof value === 'string'
        ? value
        : (() => {
            try {
              return JSON.stringify(value);
            } catch {
              return String(value);
            }
          })();
  const report = (message) => {
    if (!message || message === lastReport || reports >= MAX_REPORTS) return;
    lastReport = message;
    reports++;
    send({ type: 'web-error', message });
    if (reports === MAX_REPORTS)
      send({
        type: 'web-error',
        message: 'further errors from this page are not logged',
      });
  };
  window.addEventListener('error', (e) =>
    report(
      e.error ? describe(e.error) : `${e.message} (${e.filename}:${e.lineno})`
    )
  );
  window.addEventListener('unhandledrejection', (e) =>
    report(`unhandled rejection: ${describe(e.reason)}`)
  );
  const consoleError = console.error;
  console.error = (...args) => {
    report(args.map(describe).join(' '));
    consoleError.apply(console, args);
  };

  window.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'F11') {
        e.preventDefault();
        send({ type: 'fullscreen' });
      }
    },
    true
  );

  const KEY_NAMES = {
    ' ': 'SPACE',
    '#': 'SHARP',
    Enter: 'ENTER',
    Escape: 'ESC',
    Tab: 'TAB',
    Backspace: 'BS',
    Delete: 'DEL',
    Insert: 'INS',
    Home: 'HOME',
    End: 'END',
    PageUp: 'PGUP',
    PageDown: 'PGDWN',
    ArrowLeft: 'LEFT',
    ArrowRight: 'RIGHT',
    ArrowUp: 'UP',
    ArrowDown: 'DOWN',
  };
  const mpvKey = (e) => {
    const key =
      KEY_NAMES[e.key] ??
      (e.key.length === 1 || /^F\d{1,2}$/.test(e.key) ? e.key : null);
    if (!key) return null;
    const mods = [e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.metaKey && 'Meta'];
    // mpv names a shifted character by the character itself.
    if (e.shiftKey && key.length > 1) mods.push('Shift');
    return [...mods.filter(Boolean), key].join('+');
  };

  // Keys the page leaves alone reach mpv, so input.conf bindings still work.
  window.addEventListener('keydown', (e) => {
    const target = e.target;
    if (idle || target?.closest?.('input, textarea, select, [contenteditable]'))
      return;
    setTimeout(() => {
      const key = !e.defaultPrevented && mpvKey(e);
      if (key) send({ type: 'player-key', key });
    });
  });
})();
