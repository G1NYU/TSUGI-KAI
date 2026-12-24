import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { TsugiIcon } from './tsugi-icons';
import tsugiPictorialMark from '@/assets/design/tsugi-pictorial-mark.svg';

/** Approved coral / ink square, split by a transparent diagonal cut.
 * Decorative when used beside a label; meaningful controls provide their own accessible name. */
export function TsugiPictorialMark({className=''}:{className?:string}={}) {
  return <img src={tsugiPictorialMark} alt="" aria-hidden="true" data-ui="tsugi-pictorial-mark" className={'tsugi-pictorial-mark '+className} width={28} height={28} draggable={false}/>;
}

/** Retain the original wordmark at brand anchors; use the approved square in compact controls. */
export function TsugiBrand({
  className = '',
  markOnly = false,
}: {
  /** Compact navigation: the new pictorial mark, not the former brush seal. */
  markOnly?: boolean;
  className?: string;
}) {
  return (
    <span className={`inline-flex items-center justify-center ${className}`} data-ui="tsugi-brand" aria-label={t`Tsugi`}>
      {markOnly?<TsugiPictorialMark/>:<span className="tsugi-brand-wordmark text-lg font-semibold tracking-[0.01em] text-[--tsugi-ink]">
        <Trans>Tsugi</Trans>
      </span>}
    </span>
  );
}

/** Use the 24px outline family of the movie sidebar throughout Tsugi. */
export function TsugiMediaIcon({ area, className = '' }: { area: 'video' | 'music' | 'read' | 'vault'; className?: string }) {
  return <TsugiIcon name={area === 'read' ? 'book' : area} className={'tsugi-media-icon ' + className} />;
}

/** Adapters for the existing navigation components, which accept icon types. */
export function TsugiMusicIcon({ className }: { className?: string }) { return <TsugiMediaIcon area="music" className={className} />; }
export function TsugiReadIcon({ className }: { className?: string }) { return <TsugiMediaIcon area="read" className={className} />; }

export function TsugiVaultIcon({ className }: { className?: string }) { return <TsugiMediaIcon area="vault" className={className} />; }
