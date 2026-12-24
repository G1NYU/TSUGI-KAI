import React from 'react';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { LandscapeSpotlight } from '@/components/landscape-spotlight';
import { TsugiRail } from '@/components/shell/tsugi-rail';
import { WatchIcon } from '@/components/shell/watch-icons';
import { BrushBack as FiArrowLeft } from '@/components/tsugi-icons';
import { prepareReading } from '@/lib/hosts/shell/reading';

/** One-time native setup without a console window or manual script. */
export function ReadSetupPage({ openWelcome, onReady, openBooks, openLightNovels }: { openWelcome(): void; onReady(): void; openBooks?: () => void; openLightNovels?:() => void }) {
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState('');
  async function setup() {
    setBusy(true);
    setError('');
    try {
      await prepareReading();
      onReady();
    } catch (error) {
      setError(error instanceof Error ? error.message : t({ id: "Reading setup failed.", message: "Reading setup failed." }));
      setBusy(false);
    }
  }
  const setupLabel = busy ? t({ id: "Preparing…", message: "Preparing…" }) : error ? t({ id: "Retry setup", message: "Retry setup" }) : t({ id: "Set up reading", message: "Set up reading" });
  return <main data-page="read-setup" data-read-view="setup" className="tsugi-read-root tsugi-read-workspace yomi-workspace yomi-setup">
    <TsugiRail area="read" disabled={busy} className="tsugi-reading-rail" mediaClassName="tsugi-read-media-header">
      <nav className="tsugi-rail-local" aria-label={t({ id: "Reading sections", message: "Reading sections" })}>
        <span className="tsugi-rail-label"><Trans id="Read">Read</Trans></span>
        {openLightNovels && <button type="button" disabled={busy} onClick={openLightNovels} title={t({ id: "Light Novels", message: "Light Novels" })}><WatchIcon name="Novel"/><span><Trans id="Light Novels">Light Novels</Trans></span></button>}
        {openBooks && <button type="button" disabled={busy} onClick={openBooks} title={t({ id: "Books", message: "Books" })}><WatchIcon name="BookOpen"/><span><Trans id="Books">Books</Trans></span></button>}
      </nav>
    </TsugiRail>
    <div className="tsugi-reading-content">
      <LandscapeSpotlight
        designArea="read" localArtwork="/design/yomi/hero-torii.webp"
        readingHeader={{area:'setup',content:<header className="tsugi-reading-header"><h1><Trans id="Read">Read</Trans></h1></header>}}
        eyebrow={t({ id: 'Your reading space', message: 'Your reading space' })}
        title={t({ id: 'A world between pages.', message: 'A world between pages.' })}
        description={t({ id: 'Set up manga reading or open your local book collection.', message: 'Set up manga reading or open your local book collection.' })}
        actionLabel={setupLabel} onAction={() => void setup()} disabled={busy}
        actionFeedback={<div className="yomi-setup-feedback">
          {busy && <p role="status"><Trans id="Preparing reading engine… This may take a few minutes.">Preparing reading engine… This may take a few minutes.</Trans></p>}
          {error && <p role="alert" className="tsugi-read-error">{error}</p>}
        </div>}/>
      <section className="yomi-setup-details" aria-label={t({ id: 'Set up reading', message: 'Set up reading' })}>
        <div className="yomi-setup-detail">
          <WatchIcon name="Download"/>
          <div>
            <h2><Trans id="Set up reading">Set up reading</Trans></h2>
            <p><Trans id="Tsugi will download and verify its reading engine once. Internet access and a writable application folder are required. No separate Java or manga server installation is needed.">Tsugi will download and verify its reading engine once. Internet access and a writable application folder are required. No separate Java or manga server installation is needed.</Trans></p>
          </div>
        </div>
        <div className="yomi-setup-detail">
          <WatchIcon name="Plug"/>
          <div>
            <h2><Trans id="Mihon-compatible extensions">Mihon-compatible extensions</Trans></h2>
            <p><Trans id="Already use Mihon, Komikku or another Tachiyomi-compatible fork? Tsugi supports the same compatible extension repositories. After setup, add a trusted repository URL in Settings → Browse → Sources → Extension repositories, then install individual extensions from Extensions. Sources are not bundled, and compatibility varies by extension.">Already use Mihon, Komikku or another Tachiyomi-compatible fork? Tsugi supports the same compatible extension repositories. After setup, add a trusted repository URL in Settings → Browse → Sources → Extension repositories, then install individual extensions from Extensions. Sources are not bundled, and compatibility varies by extension.</Trans></p>
          </div>
        </div>
      </section>
      <div className="yomi-setup-actions">
        {openLightNovels&&<button type="button" className="tsugi-read-action" disabled={busy} onClick={openLightNovels}><WatchIcon name="Novel"/><span><Trans id="Open Light Novels">Open Light Novels</Trans></span></button>}
        {openBooks && <button type="button" className="tsugi-read-action" disabled={busy} onClick={openBooks}><WatchIcon name="BookOpen"/><span><Trans id="Open local books">Open local books</Trans></span></button>}
        <button type="button" className="yomi-setup-back" disabled={busy} onClick={openWelcome}><FiArrowLeft aria-hidden/><span><Trans id="Back to all media">Back to all media</Trans></span></button>
      </div>
    </div>
  </main>;
}
