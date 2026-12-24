import React from 'react';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { BiDownload, BiErrorCircle, BiSolidDownload } from 'react-icons/bi';
import { DropdownMenu, DropdownMenuItem } from '@aiostreams/ui/dropdown-menu';
import { ItemActionButton, ItemActionMenuContext, ItemActionTooltip } from '@/components/media/item-action-button';
import { cn } from '@aiostreams/ui/core/styling';
import { toast } from 'sonner';
import {
  type Download,
  downloadsHost,
  useDownloadOf,
  useEpisodesToDownload,
  useMayDownload,
} from '@/lib/downloads';
import { navigate, to } from '@/lib/paths';
import type { BaseItemDto } from '@/lib/jellyfin/types';
import { useVersionPicker } from '@/features/versions/version-picker';

/** Fills with the download; spins while there is nothing to measure yet. */
export function ProgressRing({ percent }: { percent: number | null }) {
  const r = 8;
  const length = 2 * Math.PI * r;
  return (
    <svg
      viewBox="0 0 20 20"
      aria-hidden
      className={cn('size-[1em]', percent == null && 'animate-spin')}
    >
      <circle
        cx="10"
        cy="10"
        r={r}
        fill="none"
        strokeWidth="2.5"
        className="stroke-white/20"
      />
      <circle
        cx="10"
        cy="10"
        r={r}
        fill="none"
        strokeWidth="2.5"
        strokeLinecap="round"
        className="stroke-current"
        strokeDasharray={length}
        strokeDashoffset={length * (1 - (percent ?? 25) / 100)}
        transform="rotate(-90 10 10)"
      />
    </svg>
  );
}

export function percentOf(download: Download): number | null {
  return download.total
    ? Math.min(100, Math.round((download.bytes / download.total) * 100))
    : null;
}

function describe(download: Download | undefined): string {
  if (!download) return t`Download`;
  switch (download.state) {
    case 'done':
      return t`Downloaded`;
    case 'sent':
      return t`In the app's downloads`;
    case 'failed':
    case 'needs-version':
      return t`Download needs attention`;
    case 'finding':
      return t`Finding a version to download`;
    case 'paused':
      return t`Download paused`;
    default: {
      const percent = percentOf(download);
      return percent == null ? t`Downloading` : t`Downloading, ${percent}%`;
    }
  }
}

/** An item's download: starts one, or shows how it is going and opens the list. */
export function DownloadButton({
  item,
  className,
}: {
  item: BaseItemDto;
  className?: string;
}) {
  const picker = useVersionPicker();
  const inMenu = React.useContext(ItemActionMenuContext);
  const download = useDownloadOf(item.Id);
  const mayDownload = useMayDownload();
  if (!downloadsHost() || (!download && !mayDownload)) return null;
  const state = download?.state;
  const label = describe(download);
  const progress = download && (download.state==='downloading'||download.state==='paused')
    ? percentOf(download) : null;
  const icon = !download ? (
    <BiDownload />
  ) : state === 'done' || state === 'sent' ? (
    <BiSolidDownload />
  ) : state === 'failed' || state === 'needs-version' ? (
    <BiErrorCircle />
  ) : (
    <ProgressRing percent={state === 'finding' ? null : percentOf(download)} />
  );
  return (
    <ItemActionTooltip
      trigger={
        <ItemActionButton
          data-ui="download-button"
          data-state={state}
          size="sm"
          intent={
            state === 'done' || state === 'sent'
              ? 'primary-subtle'
              : 'gray-subtle'
          }
          className={cn('rounded-full', className)}
          data-measured={progress!=null||undefined}
          icon={progress==null||inMenu?icon:<span aria-hidden="true" className="tsugi-transfer-percent">
            <span style={{transform:'scaleX('+progress/100+')'}}/>{progress}%
          </span>}
          aria-label={label}
          onClick={() =>
            download ? navigate(to.downloads) : picker.download([item])
          }
        />
      }
    >
      {label}
    </ItemActionTooltip>
  );
}

/** A show's downloads: the season on screen or all of it, everything or what is unwatched. */
export function ShowDownloadMenu({
  series,
  season,
  className,
}: {
  series: BaseItemDto;
  season?: BaseItemDto;
  className?: string;
}) {
  const picker = useVersionPicker();
  const episodes = useEpisodesToDownload();
  const mayDownload = useMayDownload();
  const seasonName = season?.Name;
  const inMenu = React.useContext(ItemActionMenuContext);
  const [expanded, setExpanded] = React.useState(false);
  const optionsId = React.useId();
  if (!mayDownload) return null;
  const run = (opts: { seasonId?: string; unwatched?: boolean }) =>
    void episodes(series.Id!, opts).then(
      (items) =>
        items.length
          ? picker.download(items)
          : toast(t`No episodes to download there`),
      () => toast.error(t`Could not list the episodes`)
    );
  if (inMenu) return (
    <>
      <ItemActionButton data-ui="item-action" data-name="download" intent="gray-basic"
        icon={<BiDownload />} aria-label={t`Download`} aria-expanded={expanded} aria-controls={optionsId}
        onClick={() => setExpanded(value=>!value)} />
      <div id={optionsId} data-ui="item-download-options" className="tsugi-item-menu-subgroup" hidden={!expanded}>
        {season && (<>
          <button type="button" className="tsugi-item-menu-row" onClick={() => run({ seasonId: season.Id! })}>{season.Name ?? t`This season`}</button>
          <button type="button" className="tsugi-item-menu-row" onClick={() => run({ seasonId: season.Id!, unwatched: true })}>{seasonName ? t`Unwatched in ${seasonName}` : t`Unwatched in this season`}</button>
        </>)}
        <button type="button" className="tsugi-item-menu-row" onClick={() => run({})}><Trans>The whole show</Trans></button>
        <button type="button" className="tsugi-item-menu-row" onClick={() => run({ unwatched:true })}><Trans>Everything unwatched</Trans></button>
      </div>
    </>
  );
  const menu = (
    <DropdownMenu
      data-ui="download-menu"
      trigger={
        <ItemActionButton
          data-ui="item-action"
          data-name="download"
          intent="gray-subtle"
          className={cn('rounded-full', className)}
          icon={<BiDownload />}
          aria-label={t`Download`}
        />
      }
    >
      {season && (
        <>
          <DropdownMenuItem onClick={() => run({ seasonId: season.Id! })}>
            {season.Name ?? t`This season`}
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() => run({ seasonId: season.Id!, unwatched: true })}
          >
            {seasonName
              ? t`Unwatched in ${seasonName}`
              : t`Unwatched in this season`}
          </DropdownMenuItem>
        </>
      )}
      <DropdownMenuItem onClick={() => run({})}>
        <Trans>The whole show</Trans>
      </DropdownMenuItem>
      <DropdownMenuItem onClick={() => run({ unwatched: true })}>
        <Trans>Everything unwatched</Trans>
      </DropdownMenuItem>
    </DropdownMenu>
  );
  return (
    <ItemActionTooltip trigger={<span className="inline-flex">{menu}</span>}>
      <Trans>Download</Trans>
    </ItemActionTooltip>
  );
}
