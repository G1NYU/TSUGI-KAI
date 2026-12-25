import { GlassFolderDeck, type GlassFolderGroup } from '@/components/shell/glass-folder';
import { kaiEdition } from '@/lib/edition';
import { TaskProgress } from '@/components/shell/staged-progress';
import { plural, t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import React from 'react';
import {
  BiDotsVerticalRounded,
  BiFolderOpen,
  BiPause,
  BiPlay,
  BiRefresh,
  BiListUl,
  BiTrash,
  BiX,
} from 'react-icons/bi';
import { Button, IconButton } from '@aiostreams/ui/button';
import { DropdownMenu, DropdownMenuItem } from '@aiostreams/ui/dropdown-menu';
import { Tooltip } from '@aiostreams/ui/tooltip';
import { cn } from '@aiostreams/ui/core/styling';
import { formatBytes, formatSpeed } from '@aiostreams/ui/core/format';
import { useSession } from '@/lib/jellyfin/session';
import { duration, fullTitle, itemSubtitle, itemTitle } from '@/lib/format';
import { landscapeUrl, posterUrl } from '@/lib/artwork/urls';
import { itemPath, navigate } from '@/lib/paths';
import {
  downloadsHost,
  pauseDownload,
  removeDownloads,
  resumeDownload,
  retryDownload,
  useDownloadFolder,
  useDownloadList,
  useDownloadSpeeds,
  type Download,
} from '@/lib/downloads';
import { PageBody } from '@/components/shell/page';
import { CachedImage } from '@/components/cached-image';
import { ProgressRing, percentOf } from '@/features/downloads/download-button';
import { useVersionPicker } from '@/features/versions/version-picker';

const RUNNING = new Set(['finding', 'queued', 'downloading', 'paused']);

function sizeOf(downloads: Download[]): number {
  return downloads.reduce((sum, d) => sum + (d.total ?? d.bytes), 0);
}

function status(download: Download, speed: number | undefined): string {
  const { bytes, total } = download;
  const got = formatBytes(bytes);
  const size = total ? formatBytes(total) : '';
  const of = total ? t`${got} of ${size}` : got;
  switch (download.state) {
    case 'finding':
      return t`Finding a version…`;
    case 'needs-version':
      return t`No version was found to match. Pick one.`;
    case 'queued':
      return bytes ? t`Waiting · ${of}` : t`Waiting`;
    case 'paused':
      return t`Paused · ${of}`;
    case 'failed':
      return download.error ?? t`Failed`;
    case 'done':
      return formatBytes(total ?? bytes);
    case 'sent':
      return t`In the app's downloads`;
    case 'downloading':
      return speed ? `${of} · ${formatSpeed(speed)}` : of;
  }
}

function timeLeft(download: Download, speed: number | undefined): string {
  const { bytes, total } = download;
  if (!speed || !total) return '';
  const left = duration(((total - bytes) / speed) * 1000);
  return t`${left} left`;
}

function DownloadRow({
  download,
  speed,
  episodeOnly,
}: {
  download: Download;
  speed?: number;
  /** In a show's group, which already names the show. */
  episodeOnly?: boolean;
}) {
  const { client } = useSession();
  const picker = useVersionPicker();
  const host = downloadsHost();
  const { item, state } = download;
  const title = fullTitle(item);
  const art =
    landscapeUrl(client, item, { maxWidth: 320 }) ??
    posterUrl(client, item, { maxWidth: 320 });
  const percent = percentOf(download);
  const pick = () => picker.download([item], { replace: download });
  const actions: {
    name: string;
    label: string;
    icon: React.ReactNode;
    run: () => void;
  }[] = [];
  if (state === 'downloading' || state === 'queued')
    actions.push({
      name: 'pause',
      label: t`Pause`,
      icon: <BiPause />,
      run: () => pauseDownload(download),
    });
  if (state === 'paused')
    actions.push({
      name: 'resume',
      label: t`Resume`,
      icon: <BiPlay />,
      run: () => resumeDownload(download),
    });
  if (state === 'failed')
    actions.push({
      name: 'retry',
      label: t`Try again`,
      icon: <BiRefresh />,
      run: () => retryDownload(download),
    });
  if (state === 'failed' || state === 'needs-version')
    actions.push({
      name: 'pick',
      label: t`Pick a version`,
      icon: <BiListUl />,
      run: pick,
    });
  if (state === 'done' && host?.folder?.open)
    actions.push({
      name: 'folder',
      label: t`Show in folder`,
      icon: <BiFolderOpen />,
      run: () => host.folder?.open?.(download.id),
    });

  return (
    <div
      data-ui="download"
      data-download-id={download.id}
      data-state={state}
      className="flex items-start gap-3 rounded-xl border border-white/5 bg-white/[0.03] p-2 sm:items-center sm:pe-3"
    >
      <button
        type="button"
        data-ui="download-image"
        aria-label={t`Open ${title}`}
        onClick={() => navigate(itemPath(item))}
        className="relative aspect-video w-28 flex-none overflow-hidden rounded-lg bg-gray-900 sm:w-36"
      >
        {art && (
          <CachedImage
            src={art}
            alt=""
            loading="lazy"
            className="h-full w-full object-cover"
          />
        )}
      </button>
      <div className="min-w-0 flex-1 space-y-1">
        <p
          data-ui="download-title"
          className="line-clamp-2 text-sm font-semibold [overflow-wrap:anywhere] sm:text-base"
        >
          {episodeOnly ? itemSubtitle(item) : fullTitle(item)}
        </p>
        {download.version && (
          <p
            data-ui="download-version"
            className="truncate text-xs text-[--muted]"
          >
            {download.version.label.split('\n')[0]}
          </p>
        )}
        <p
          data-ui="download-status"
          className={cn(
            'line-clamp-3 text-xs [overflow-wrap:anywhere] sm:text-sm',
            state === 'failed' || state === 'needs-version'
              ? 'text-red-300'
              : 'text-gray-300'
          )}
        >
          {status(download, speed)}
        </p>
        {(state === 'downloading' ||
          state === 'paused' ||
          (state === 'queued' && download.bytes > 0)) && (
          <div className="flex items-center gap-2">
            <TaskProgress label={t`Download progress`} stage={state==='paused'?t`Paused`:state==='queued'?t`Queued`:t`Downloading`} value={percent??undefined} max={100} state={state==='downloading'?'running':state}/>
            {state === 'downloading' && (
              <span className="flex-none text-xs text-gray-300">
                {timeLeft(download, speed)}
              </span>
            )}
          </div>
        )}
      </div>
      <div className="flex flex-none flex-col items-center gap-1 sm:flex-row">
        {state === 'finding' && (
          <span className="px-2 text-lg text-[--muted]">
            <ProgressRing percent={null} />
          </span>
        )}
        {actions.map((a, i) => (
          <Tooltip
            key={a.name}
            trigger={
              <IconButton
                data-ui="download-action"
                data-name={a.name}
                size="sm"
                intent="gray-subtle"
                // A phone keeps one beside the menu, which holds the rest.
                className={cn('rounded-full', i > 0 && 'max-sm:hidden')}
                icon={a.icon}
                aria-label={a.label}
                onClick={a.run}
              />
            }
          >
            {a.label}
          </Tooltip>
        ))}
        <DropdownMenu
          align="end"
          trigger={
            <IconButton
              data-ui="download-action"
              data-name="more"
              size="sm"
              intent="gray-basic"
              className="rounded-full"
              icon={<BiDotsVerticalRounded />}
              aria-label={t`More`}
            />
          }
        >
          {actions.slice(1).map((a) => (
            <DropdownMenuItem
              key={a.name}
              data-name={a.name}
              className="sm:hidden"
              onClick={a.run}
            >
              {a.icon} {a.label}
            </DropdownMenuItem>
          ))}
          {state === 'sent' ? null : state === 'done' ? (
            <DropdownMenuItem
              data-name="delete"
              onClick={() => removeDownloads([download], true)}
            >
              <BiTrash /> <Trans>Delete</Trans>
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem
              data-name="cancel"
              onClick={() => removeDownloads([download], true)}
            >
              <BiX /> <Trans>Cancel</Trans>
            </DropdownMenuItem>
          )}
          {(state === 'done' || state === 'sent') && (
            <DropdownMenuItem
              data-name="forget"
              onClick={() => removeDownloads([download], false)}
            >
              <BiX /> <Trans>Remove from the list, keep the file</Trans>
            </DropdownMenuItem>
          )}
        </DropdownMenu>
      </div>
    </div>
  );
}

function Section({
  name,
  title,
  actions,
  children,
}: {
  name: string;
  title: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section tabIndex={-1} data-ui="downloads-section" data-name={name} className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="me-auto text-xl font-semibold">{title}</h2>
        {actions}
      </div>
      <div className="space-y-2">{children}</div>
    </section>
  );
}

/** Finished downloads: movies, then each show with its seasons in order. */
function Downloaded({ downloads }: { downloads: Download[] }) {
  const movies = downloads.filter((d) => d.item.Type !== 'Episode');
  const shows = new Map<string, Download[]>();
  for (const d of downloads.filter((d) => d.item.Type === 'Episode')) {
    const key = d.item.SeriesId ?? itemTitle(d.item);
    shows.set(key, [...(shows.get(key) ?? []), d]);
  }
  const order = (a: Download, b: Download) =>
    (a.item.ParentIndexNumber ?? 0) - (b.item.ParentIndexNumber ?? 0) ||
    (a.item.IndexNumber ?? 0) - (b.item.IndexNumber ?? 0);
  return (
    <div className="space-y-6">
      {movies.map((d) => (
        <DownloadRow key={d.id} download={d} />
      ))}
      {[...shows.values()].map((episodes) => {
        const sorted = [...episodes].sort(order);
        const first = sorted[0].item;
        const episodeCount = sorted.length;
        return (
          <div
            key={first.SeriesId ?? first.Id}
            data-ui="downloads-show"
            className="space-y-2"
          >
            <div className="flex items-center gap-2">
              <div className="me-auto min-w-0">
                <p className="truncate font-semibold">{itemTitle(first)}</p>
                <p className="text-sm text-[--muted]">
                  {plural(episodeCount, {
                    one: '# episode',
                    other: '# episodes',
                  })}{' '}
                  · {formatBytes(sizeOf(sorted))}
                </p>
              </div>
              <Button
                data-ui="downloads-action"
                data-name="delete-all"
                size="sm"
                intent="gray-subtle"
                className="rounded-full"
                leftIcon={<BiTrash />}
                onClick={() => removeDownloads(sorted, true)}
              >
                <Trans>Delete all</Trans>
              </Button>
            </div>
            {sorted.map((d) => (
              <DownloadRow key={d.id} download={d} episodeOnly />
            ))}
          </div>
        );
      })}
    </div>
  );
}

export function DownloadsPage() {
  const { client, user } = useSession();
  const all = useDownloadList();
  const speeds = useDownloadSpeeds();
  const folder = useDownloadFolder();
  const host = downloadsHost();
  const mine = all.filter(
    (d) => d.base === client.base && d.userId === user.Id
  );
  const running = mine.filter((d) => RUNNING.has(d.state));
  const attention = mine.filter(
    (d) => d.state === 'failed' || d.state === 'needs-version'
  );
  const done = mine.filter((d) => d.state === 'done');
  const sent = mine.filter((d) => d.state === 'sent');
  const pausable = running.filter(
    (d) => d.state === 'downloading' || d.state === 'queued'
  );
  const paused = running.filter((d) => d.state === 'paused');
  const downloaded = formatBytes(sizeOf(done));
  const page = React.useRef<HTMLDivElement>(null);
  const [openFolder, setOpenFolder] = React.useState<string|null>(null);
  const focusSection = (name: string) => {
    const node = Array.from(page.current?.querySelectorAll<HTMLElement>('[data-ui="downloads-section"]') ?? []).find(section=>section.dataset.name===name);
    node?.scrollIntoView({block:'start'}); node?.focus({preventScroll:true});
  };
  const focusDownload = (id: string) => {
    const node = Array.from(page.current?.querySelectorAll<HTMLElement>('[data-download-id]') ?? []).find(row=>row.dataset.downloadId===id);
    node?.scrollIntoView({block:'center'});
    node?.querySelector<HTMLButtonElement>('[data-ui="download-image"]')?.focus({preventScroll:true});
  };
  const groups: GlassFolderGroup[] = [
    {id:'running',title:t`Downloading`,items:running},
    {id:'attention',title:t`Needs attention`,items:attention},
    {id:'done',title:t`Downloaded`,items:done},
    {id:'sent',title:t`In the app's downloads`,items:sent},
  ].filter(group=>group.items.length).map(({id,title,items})=>{const count=items.length;return {
    id,title,count,summary:plural(count,{one:'# file',other:'# files'}),
    entries:items.slice(0,4).map(d=>({id:d.id,title:fullTitle(d.item),meta:status(d,speeds[d.id]),
      art:landscapeUrl(client,d.item,{maxWidth:320})??posterUrl(client,d.item,{maxWidth:320})??undefined,icon:<BiFolderOpen/>})),
    action:{label:t`View all ${title}`,icon:<BiListUl/>,run:()=>focusSection(id)}
  };});
  if (!groups.length) groups.push({id:'empty',title:t`Downloads`,summary:t`No downloads yet`,count:0,entries:[],
    action:host?.folder?.open?{label:t`Open download folder`,icon:<BiFolderOpen/>,run:()=>host.folder?.open?.()}:undefined});


  return (
    <PageBody>
      <div ref={page} className="space-y-8">
        <div className="space-y-2">
          <h1 data-ui="page-title" className="text-3xl font-bold">
            <Trans>Downloads</Trans>
          </h1>
          <div className="flex flex-wrap items-center gap-2">
            <div
              data-ui="downloads-summary"
              className="me-auto min-w-0 text-sm text-[--muted]"
            >
              {done.length > 0 && (
                <p>
                  <Trans>{downloaded} downloaded</Trans>
                </p>
              )}
              {folder && (
                <p className="truncate" title={folder}>
                  <Trans>Saved to {folder}</Trans>
                </p>
              )}
            </div>
            {host?.handsOff && (
              <Button
                data-ui="downloads-action"
                data-name="open-app"
                size="sm"
                intent="gray-outline"
                className="rounded-full"
                leftIcon={<BiFolderOpen />}
                onClick={() => host.handsOff?.open()}
              >
                <Trans>Open the app's downloads</Trans>
              </Button>
            )}
            {host?.folder && (
              <>
                {host.folder.open && (
                  <Button
                    data-ui="downloads-action"
                    data-name="open-folder"
                    size="sm"
                    intent="gray-outline"
                    className="rounded-full"
                    leftIcon={<BiFolderOpen />}
                    onClick={() => host.folder?.open?.()}
                  >
                    <Trans>Open folder</Trans>
                  </Button>
                )}
                <Button
                  data-ui="downloads-action"
                  data-name="change-folder"
                  size="sm"
                  intent="gray-outline"
                  className="rounded-full"
                  onClick={() => host.folder?.choose()}
                >
                  <Trans>Change folder</Trans>
                </Button>
              </>
            )}
          </div>
        </div>

        {kaiEdition&&<GlassFolderDeck groups={groups} open={openFolder} onOpen={setOpenFolder} onEntry={focusDownload}/>}

        {!mine.length && (
          <p className={cn("text-[--muted]",kaiEdition&&"gf-empty-guidance")}>
            <Trans>
              Nothing downloaded yet. Download a movie or episode from its page,
              or a whole season from the show's.
            </Trans>
          </p>
        )}

        {running.length > 0 && (
          <Section
            name="running"
            title={t`Downloading`}
            actions={
              pausable.length > 0 ? (
                <Button
                  data-ui="downloads-action"
                  data-name="pause-all"
                  size="sm"
                  intent="gray-subtle"
                  className="rounded-full"
                  leftIcon={<BiPause />}
                  onClick={() => pausable.forEach(pauseDownload)}
                >
                  <Trans>Pause all</Trans>
                </Button>
              ) : paused.length > 0 ? (
                <Button
                  data-ui="downloads-action"
                  data-name="resume-all"
                  size="sm"
                  intent="gray-subtle"
                  className="rounded-full"
                  leftIcon={<BiPlay />}
                  onClick={() => paused.forEach(resumeDownload)}
                >
                  <Trans>Resume all</Trans>
                </Button>
              ) : null
            }
          >
            {running.map((d) => (
              <DownloadRow key={d.id} download={d} speed={speeds[d.id]} />
            ))}
          </Section>
        )}

        {attention.length > 0 && (
          <Section name="attention" title={t`Needs attention`}>
            {attention.map((d) => (
              <DownloadRow key={d.id} download={d} />
            ))}
          </Section>
        )}

        {sent.length > 0 && (
          <Section name="sent" title={t`In the app's downloads`}>
            {sent.map((d) => (
              <DownloadRow key={d.id} download={d} />
            ))}
          </Section>
        )}

        {done.length > 0 && (
          <Section name="done" title={t`Downloaded`}>
            <Downloaded downloads={done} />
          </Section>
        )}
      </div>
    </PageBody>
  );
}
