import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import React from 'react';
import {
  BiBell,
  BiExpand,
  BiHeart,
  BiPlay,
  BiReset,
  BiSolidBell,
  BiSolidHeart,
  BiTv,
} from 'react-icons/bi';
import { Button, IconButton } from '@aiostreams/ui/button';
import { cn } from '@aiostreams/ui/core/styling';
import { useSession } from '@/lib/jellyfin/session';
import { landscapeUrls } from '@/lib/artwork/urls';
import { airTime, dayLabel, duration, episodeCode } from '@/lib/format';
import { useSetFavorite } from '@/lib/jellyfin/watch-state';
import { useDockRef } from '@/lib/playback/dock';
import {
  airedShare,
  caughtUp,
  endOf,
  startOf,
} from '@/features/live-tv/live-tv';
import type { BaseItemDto } from '@/lib/jellyfin/types';
import { CachedImage } from '@/components/cached-image';
import { StationLogo } from '@/features/live-tv/station-logo';

const LATER = 4;

function timeRange(p: BaseItemDto): string {
  const from = p.StartDate ? airTime(p.StartDate) : null;
  const to = p.EndDate ? airTime(p.EndDate) : null;
  return from && to ? `${from} – ${to}` : (from ?? '');
}

/**
 * Where the playing channel shows, which the mini player draws its video into.
 * Before anything plays, the channel's art stands in.
 */
export function Preview({
  channel,
  programme,
  playing,
  onPress,
  className,
  directory=false,
}: {
  channel?: BaseItemDto;
  programme?: BaseItemDto;
  playing: boolean;
  onPress(): void;
  className?: string;
  directory?: boolean;
}) {
  const { client } = useSession();
  const dock = useDockRef();
  const sources = programme
    ? landscapeUrls(client, programme, { maxWidth: 1280 })
    : [];
  return (
    <button
      ref={dock}
      type="button"
      data-ui="live-preview"
      data-playing={playing || undefined}
      aria-label={playing ? t`Full screen` : t`Watch`}
      disabled={!playing && !channel}
      className={cn('tsugi-live-preview', className)}
      onClick={onPress}
    >
      {!playing && (
        <PreviewArtwork
          key={JSON.stringify([channel?.Id, sources])}
          channel={channel}
          sources={sources}
          directory={directory}
        />
      )}
    </button>
  );
}

function PreviewArtwork({
  channel,
  sources,
  directory,
}: {
  channel?: BaseItemDto;
  sources: string[];
  directory:boolean;
}) {
  const [index, setIndex] = React.useState(0);
  const [loaded, setLoaded] = React.useState(false);
  const src = sources[index];
  const number=channel?.ChannelNumber;
  return (
    <span
      className="tsugi-live-preview-media"
      data-artwork={loaded || undefined}
    >
      {src && (
        <CachedImage
          key={src}
          src={src}
          alt=""
          className="tsugi-live-preview-art"
          data-loaded={loaded || undefined}
          onLoad={(event) => {
            const { naturalWidth, naturalHeight } = event.currentTarget;
            if (naturalHeight && naturalWidth / naturalHeight < 1.3) {
              event.currentTarget.style.objectFit = 'scale-down';
            }
            setLoaded(true);
          }}
          onError={() => {
            setLoaded(false);
            setIndex(index + 1);
          }}
        />
      )}
      {directory&&channel&&<span className="tsugi-live-stage-badges" aria-hidden="true">
        <span className="tsugi-live-stage-label"><i/><Trans>Live TV</Trans></span>
        {number&&<span className="tsugi-live-number-badge">{t`Channel ${number}`}</span>}
      </span>}
      <span className="tsugi-live-preview-identity" aria-hidden="true">
        {(!loaded || directory) && (
          <span className="tsugi-live-preview-logo">
            {channel ? <StationLogo channel={channel} width={104} /> : <BiTv />}
          </span>
        )}
        {channel && (
          <span className="tsugi-live-preview-play">
            <BiPlay />{directory&&<><span><Trans>Preview live stream</Trans></span><i className="tsugi-live-equalizer"><b/><b/><b/><b/></i></>}
          </span>
        )}
      </span>
      {directory&&channel&&<span className="tsugi-live-stage-footer" aria-hidden="true"><span>{channel.Name}</span><span className="tsugi-live-key-hint"><kbd>↑</kbd><kbd>↓</kbd><Trans>Switch</Trans><kbd><Trans>Enter</Trans></kbd><Trans>Watch</Trans></span></span>}
    </span>
  );
}

export function ChannelDetails({
  channel,
  current,
  programmes,
  now,
  playing,
  compact,
  onWatch,
}: {
  channel: BaseItemDto;
  current: BaseItemDto | undefined;
  programmes: BaseItemDto[] | undefined;
  now: number;
  playing: boolean;
  compact: boolean;
  onWatch(): void;
}) {
  const number = channel.ChannelNumber;
  const later = (programmes ?? [])
    .filter((p) => startOf(p) > now)
    .slice(0, LATER);
  const left = current ? duration(endOf(current) - now) : '';
  const code = current?.IsSeries
    ? episodeCode(current.ParentIndexNumber, current.IndexNumber)
    : '';
  const programmeNotes =
    current?.Overview || later.length > 0 ? (
      <div className="tsugi-live-programme-notes">
        {current?.Overview && (
          <p className="tsugi-live-details-meta line-clamp-3">
            {current.Overview}
          </p>
        )}
        {later.length > 0 && (
          <div data-ui="channel-later" className="tsugi-live-upcoming">
            <h3>
              <Trans>Coming up</Trans>
            </h3>
            <ul>
              {later.map((p) => (
                <li key={p.Id}>
                  <time dateTime={p.StartDate ?? undefined}>
                    {p.StartDate && airTime(p.StartDate)}
                  </time>
                  <span className="truncate">{p.Name}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    ) : null;
  return (
    <section data-ui="channel-details" className="flex min-w-0 flex-col gap-4">
      <div className="tsugi-live-details-heading">
        <div className="min-w-0 space-y-1.5">
          <p data-name="channel">
            {number && t`Channel ${number}`}
            {current && current.Name !== channel.Name && (
              <>
                {number && ' · '}
                {channel.Name}
              </>
            )}
          </p>
          <h2
            data-name={current ? 'now' : undefined}
            className="tsugi-live-details-title line-clamp-2"
          >
            {current?.Name ?? channel.Name}
          </h2>
          {current ? (
            <p>
              {[code, timeRange(current), left && t`${left} left`]
                .filter(Boolean)
                .join(' · ')}
            </p>
          ) : (
            <p>
              <Trans>No current programme information.</Trans>
            </p>
          )}
        </div>
        <div className="tsugi-live-details-actions">
          <Button
            data-ui="live-watch"
            intent="white"
            className="rounded-full"
            leftIcon={playing ? <BiExpand /> : <BiPlay />}
            onClick={onWatch}
          >
            {playing ? <Trans>Full screen</Trans> : <Trans>Watch</Trans>}
          </Button>
          <FavouriteChannel channel={channel} />
        </div>
      </div>
      {current && <ProgrammeProgress programme={current} now={now} />}
      {programmeNotes &&
        (compact ? (
          <details className="tsugi-live-programme-more">
            <summary>
              <Trans>Programme details</Trans>
            </summary>
            {programmeNotes}
          </details>
        ) : (
          programmeNotes
        ))}
    </section>
  );
}

function ProgrammeProgress({
  programme,
  now,
}: {
  programme: BaseItemDto;
  now: number;
}) {
  const value = Math.round(airedShare(programme, now) * 100);
  return (
    <div
      role="progressbar"
      aria-label={t`Programme progress`}
      aria-valuenow={value}
      className="tsugi-live-details-progress"
    >
      <span style={{ width: `${value}%` }} />
    </div>
  );
}

function FavouriteChannel({ channel }: { channel: BaseItemDto }) {
  const setFavorite = useSetFavorite();
  const favorite = !!channel.UserData?.IsFavorite;
  return (
    <IconButton
      data-ui="live-favourite"
      data-active={favorite || undefined}
      intent={favorite ? 'alert-subtle' : 'gray-subtle'}
      className="rounded-full"
      icon={favorite ? <BiSolidHeart /> : <BiHeart />}
      aria-label={favorite ? t`Remove favourite` : t`Add favourite`}
      title={favorite ? t`Remove favourite` : t`Add favourite`}
      loading={setFavorite.isPending}
      onClick={() =>
        setFavorite.mutate({ itemId: channel.Id!, favorite: !favorite })
      }
    />
  );
}

const sameDay = (a: number, b: number) =>
  new Date(a).toDateString() === new Date(b).toDateString();

/** The programme the guide is on, which may air later. */
export function ProgrammeDetails({
  channel,
  programme,
  now,
  playing,
  onWatch,
  onFromStart,
  reminded,
  onRemind,
  className,
}: {
  channel: BaseItemDto;
  programme: BaseItemDto | undefined;
  now: number;
  playing: boolean;
  onWatch(): void;
  /** Plays the programme from its start, where the channel keeps it. */
  onFromStart(): void;
  reminded: boolean;
  onRemind(): void;
  className?: string;
}) {
  const number = channel.ChannelNumber;
  const airing =
    !programme || (startOf(programme) <= now && now < endOf(programme));
  const code = programme?.IsSeries
    ? episodeCode(programme.ParentIndexNumber, programme.IndexNumber)
    : '';
  const day =
    programme?.StartDate && !sameDay(startOf(programme), now)
      ? dayLabel(programme.StartDate)
      : '';
  const left = programme && airing ? duration(endOf(programme) - now) : '';
  return (
    <section
      data-ui="programme-details"
      data-airing={airing || undefined}
      className={cn('flex min-h-0 min-w-0 flex-col gap-2', className)}
    >
      <div data-name="channel" className="tsugi-live-details-meta truncate">
        {number && t`Channel ${number}`}
        {programme && programme.Name !== channel.Name && (
          <>
            {number && ' · '}
            {channel.Name}
          </>
        )}
      </div>
      <h2
        data-name="programme"
        className="tsugi-live-details-title line-clamp-2"
      >
        {programme?.Name ?? channel.Name}
      </h2>
      {programme && (
        <p className="text-sm text-gray-300">
          {[code, day, timeRange(programme), left && t`${left} left`]
            .filter(Boolean)
            .join(' · ')}
        </p>
      )}
      {programme && airing && (
        <ProgrammeProgress programme={programme} now={now} />
      )}
      {programme?.Overview && (
        <p className="line-clamp-3 max-w-2xl text-sm text-gray-300">
          {programme.Overview}
        </p>
      )}
      {programme && startOf(programme) > now && (
        <div className="mt-1">
          <Button
            data-ui="live-remind"
            data-active={reminded || undefined}
            intent={reminded ? 'white' : 'gray-subtle'}
            className="rounded-full"
            leftIcon={reminded ? <BiSolidBell /> : <BiBell />}
            onClick={onRemind}
          >
            {reminded ? <Trans>Reminder set</Trans> : <Trans>Remind me</Trans>}
          </Button>
        </div>
      )}
      {(airing || caughtUp(programme)) && (
        <div className="tsugi-live-details-actions mt-1">
          {airing && (
            <Button
              data-ui="live-watch"
              intent="white"
              className="rounded-full"
              leftIcon={playing ? <BiExpand /> : <BiPlay />}
              onClick={onWatch}
            >
              {playing ? <Trans>Full screen</Trans> : <Trans>Watch</Trans>}
            </Button>
          )}
          {caughtUp(programme) && (
            <Button
              data-ui="live-from-start"
              intent={airing ? 'gray-subtle' : 'white'}
              className="rounded-full"
              leftIcon={airing ? <BiReset /> : <BiPlay />}
              onClick={onFromStart}
            >
              {airing ? <Trans>From the start</Trans> : <Trans>Play</Trans>}
            </Button>
          )}
        </div>
      )}
    </section>
  );
}
