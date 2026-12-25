import './styles.css';
import './tsugi-typefaces.css';
import './tsugi-type-scale.css';
import './design-system.css';
import './tsugi-count-badge.css';
import './tsugi-dropdowns.css';
import './tsugi-search-controls.css';
import './tsugi-liquid-glass.css';
import './tsugi-expressive-slider.css';
import './components/interaction-motion.css';
import './components/media/card-context-menu.css';
import './tsugi-field-focus.css';
import './components/shell/settings-blueprint.css';
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';

import React from 'react';
import ReactDOM from 'react-dom/client';
import { i18n } from '@lingui/core';
import { I18nProvider } from '@lingui/react';
import {
  onlineManager,
  QueryClient,
  QueryClientProvider,
} from '@tanstack/react-query';
import { floatingBridge } from './lib/music/floating-player';
import { persister } from './lib/cache';
import { followReachable } from './lib/jellyfin/connection';
import { startI18n } from './lib/i18n';
import { setupTv } from './lib/tv';
import { installLiquidGlass } from './lib/liquid-glass';
import { installClickFeedback } from './lib/click-feedback';

const createQueryClient = () => new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: false,
      persister,
      // Runs even while the server is out of reach, so saved copies still load.
      networkMode: 'offlineFirst',
    },
  },
});

const container = document.getElementById('root')!;
installLiquidGlass();
installClickFeedback();
// React listens at its root and at the body, where portals go, for every event
// it knows, so the browser would build and send one as each CSS transition and
// animation starts, which nothing uses. Their ends are used.
const UNUSED = /^(transition(run|start|cancel)|animation(start|iteration))$/;
for (const el of [container, document.body]) {
  const listen = el.addEventListener;
  el.addEventListener = function (
    this: HTMLElement,
    ...args: Parameters<HTMLElement['addEventListener']>
  ) {
    if (!UNUSED.test(args[0])) listen.apply(this, args);
  };
}

// The isolated Windows control surface does not mount the main application,
 // player, router, account sessions, media graph or server reachability polling.
if (floatingBridge()) {
  document.getElementById('splash')?.remove();
  document.documentElement.dataset.tsugiFloating = 'true';
  void Promise.all([startI18n(true), import('./app/music/floating-player')]).then(([, { FloatingPlayer }]) =>
    ReactDOM.createRoot(container).render(
      <React.StrictMode><I18nProvider i18n={i18n}><FloatingPlayer /></I18nProvider></React.StrictMode>
    )
  );
} else {
  onlineManager.setEventListener(followReachable);
  setupTv();
  const queryClient = createQueryClient();
  // The page waits for its language, so it never shows English first.
  void Promise.all([startI18n(), import('./app')]).then(([, { default: JellyfinWebApp }]) =>
    ReactDOM.createRoot(container).render(
      <React.StrictMode>
        <I18nProvider i18n={i18n}>
          <QueryClientProvider client={queryClient}>
            <JellyfinWebApp />
          </QueryClientProvider>
        </I18nProvider>
      </React.StrictMode>
    )
  );
}
