/* eslint-disable lingui/no-unlocalized-strings -- Fixed SVG path data and provider identifiers are not user-facing copy. */
import { useState } from 'react';
import { ImdbIcon, LetterboxdIcon, MalIcon, MetacriticIcon, TmdbIcon, TraktIcon, TvdbIcon } from './brand-icons';
import { TsugiIcon, type TsugiIconName } from './tsugi-icons';

/** Locally rendered provider marks, not navigation glyphs or downloaded artwork.
 * Simple Icons CC0 paths pinned to b272c440b09ea0d2518bc5f3f27bfd028382dcde.
 * Trademarks remain with their owners; see desktop/THIRD-PARTY.md.
 */
const marks = {
  "youtube-music": {"d":"M12 0C5.376 0 0 5.376 0 12s5.376 12 12 12 12-5.376 12-12S18.624 0 12 0zm0 19.104c-3.924 0-7.104-3.18-7.104-7.104S8.076 4.896 12 4.896s7.104 3.18 7.104 7.104-3.18 7.104-7.104 7.104zm0-13.332c-3.432 0-6.228 2.796-6.228 6.228S8.568 18.228 12 18.228s6.228-2.796 6.228-6.228S15.432 5.772 12 5.772zM9.684 15.54V8.46L15.816 12l-6.132 3.54z","color":"#FF0000"},
  "soundcloud": {"d":"M23.999 14.165c-.052 1.796-1.612 3.169-3.4 3.169h-8.18a.68.68 0 0 1-.675-.683V7.862a.747.747 0 0 1 .452-.724s.75-.513 2.333-.513a5.364 5.364 0 0 1 2.763.755 5.433 5.433 0 0 1 2.57 3.54c.282-.08.574-.121.868-.12.884 0 1.73.358 2.347.992s.948 1.49.922 2.373ZM10.721 8.421c.247 2.98.427 5.697 0 8.672a.264.264 0 0 1-.53 0c-.395-2.946-.22-5.718 0-8.672a.264.264 0 0 1 .53 0ZM9.072 9.448c.285 2.659.37 4.986-.006 7.655a.277.277 0 0 1-.55 0c-.331-2.63-.256-5.02 0-7.655a.277.277 0 0 1 .556 0Zm-1.663-.257c.27 2.726.39 5.171 0 7.904a.266.266 0 0 1-.532 0c-.38-2.69-.257-5.21 0-7.904a.266.266 0 0 1 .532 0Zm-1.647.77a26.108 26.108 0 0 1-.008 7.147.272.272 0 0 1-.542 0 27.955 27.955 0 0 1 0-7.147.275.275 0 0 1 .55 0Zm-1.67 1.769c.421 1.865.228 3.5-.029 5.388a.257.257 0 0 1-.514 0c-.21-1.858-.398-3.549 0-5.389a.272.272 0 0 1 .543 0Zm-1.655-.273c.388 1.897.26 3.508-.01 5.412-.026.28-.514.283-.54 0-.244-1.878-.347-3.54-.01-5.412a.283.283 0 0 1 .56 0Zm-1.668.911c.4 1.268.257 2.292-.026 3.572a.257.257 0 0 1-.514 0c-.241-1.262-.354-2.312-.023-3.572a.283.283 0 0 1 .563 0Z","color":"#FF5500"},
  "spotify": {"d":"M12 0C5.4 0 0 5.4 0 12s5.4 12 12 12 12-5.4 12-12S18.66 0 12 0zm5.521 17.34c-.24.359-.66.48-1.021.24-2.82-1.74-6.36-2.101-10.561-1.141-.418.122-.779-.179-.899-.539-.12-.421.18-.78.54-.9 4.56-1.021 8.52-.6 11.64 1.32.42.18.479.659.301 1.02zm1.44-3.3c-.301.42-.841.6-1.262.3-3.239-1.98-8.159-2.58-11.939-1.38-.479.12-1.02-.12-1.14-.6-.12-.48.12-1.021.6-1.141C9.6 9.9 15 10.561 18.72 12.84c.361.181.54.78.241 1.2zm.12-3.36C15.24 8.4 8.82 8.16 5.16 9.301c-.6.179-1.2-.181-1.38-.721-.18-.601.18-1.2.72-1.381 4.26-1.26 11.28-1.02 15.721 1.621.539.3.719 1.02.419 1.56-.299.421-1.02.599-1.559.3z","color":"#1ED760"},
  "stremio": {
    "d": "M12 0a1.2 1.2 0 0 0-.85.354L.353 11.15c-.47.47-.47 1.227 0 1.697L11.15 23.647a1.2 1.2 0 0 0 1.7 0l10.797-10.8c.47-.47.47-1.226 0-1.696L12.85.354A1.2 1.2 0 0 0 12 0zm-1.674 7.586a.2.2 0 0 1 .002 0 .2.2 0 0 1 .129.04l5.729 4.214a.2.2 0 0 1 0 .323l-5.73 4.213a.2.2 0 0 1-.317-.16v-8.43a.2.2 0 0 1 .187-.2z",
    "color": "#685CEE"
  },
  "simkl": {
    "d": "M3.84 0A3.832 3.832 0 0 0 0 3.84v16.32A3.832 3.832 0 0 0 3.84 24h16.32A3.832 3.832 0 0 0 24 20.16V3.84A3.832 3.832 0 0 0 20.16 0zm8.567 4.11c2.074 0 3.538.061 4.393.186 1.127.168 1.94.46 2.438.877.672.578 1.009 1.613 1.009 3.104 0 .161-.004.417-.01.768h-4.234c-.014-.358-.039-.607-.074-.746-.098-.41-.42-.64-.966-.692-.484-.043-1.66-.066-3.53-.066-1.85 0-2.946.056-3.289.165-.385.133-.578.474-.578 1.024 0 .528.203.851.61.969.343.095 1.887.187 4.633.275 2.487.073 4.073.165 4.76.275.693.11 1.244.275 1.654.495.41.22.737.532.983.936.37.595.557 1.552.557 2.873 0 1.475-.182 2.557-.546 3.247-.364.683-.96 1.149-1.785 1.398-.812.25-3.05.374-6.71.374-2.226 0-3.832-.062-4.82-.187-1.204-.147-2.068-.434-2.593-.86-.567-.456-.903-1.1-1.008-1.93a10.522 10.522 0 0 1-.085-1.434v-.789H7.44c-.007.74.136 1.216.43 1.428.154.102.33.167.525.203.196.037.54.063 1.03.077a166.2 166.2 0 0 0 2.405.022c1.862-.007 2.94-.018 3.234-.033.553-.044.917-.12 1.092-.23.245-.161.368-.52.368-1.077 0-.38-.078-.648-.231-.802-.211-.212-.712-.325-1.503-.34-.547 0-1.688-.044-3.425-.132-1.794-.088-2.956-.14-3.488-.154-1.387-.044-2.364-.212-2.932-.505-.728-.373-1.205-1.01-1.429-1.91-.126-.498-.189-1.15-.189-1.956 0-1.698.309-2.895.925-3.59.462-.527 1.163-.875 2.102-1.044.848-.146 2.865-.22 6.053-.22z",
    "color": "#000000"
  },
  "mdblist": {
    "d": "M1.928.029A2.47 2.47 0 0 0 .093 1.673c-.085.248-.09.629-.09 10.33s.005 10.08.09 10.33a2.51 2.51 0 0 0 1.512 1.558l.276.108h20.237l.277-.108a2.51 2.51 0 0 0 1.512-1.559c.085-.25.09-.63.09-10.33s-.005-10.08-.09-10.33A2.51 2.51 0 0 0 22.395.115l-.277-.109L12.117 0C6.615-.004 2.032.011 1.929.029m7.48 8.067 2.123 2.004v1.54c0 .897-.02 1.536-.043 1.527s-.92-.845-1.995-1.86c-1.071-1.01-1.962-1.84-1.977-1.84s-.024 1.91-.024 4.248v4.25H4.911V6.085h1.188l1.183.006zm9.729 3.93v5.94h-2.63l-.01-4.25-.013-4.25-1.907 1.795a367 367 0 0 1-1.98 1.864c-.076.056-.08-.047-.08-1.489v-1.555l2.127-1.995 2.122-1.995 1.187-.005h1.184z",
    "color": "#4284CA"
  },
  "anilist": {
    "d": "M24 17.53v2.421c0 .71-.391 1.101-1.1 1.101h-5l-.057-.165L11.84 3.736c.106-.502.46-.788 1.053-.788h2.422c.71 0 1.1.391 1.1 1.1v12.38H22.9c.71 0 1.1.392 1.1 1.101zM11.034 2.947l6.337 18.104h-4.918l-1.052-3.131H6.019l-1.077 3.131H0L6.361 2.948h4.673zm-.66 10.96-1.69-5.014-1.541 5.015h3.23z",
    "color": "#02A9FF"
  },
  "kitsu": {
    "d": "M1.429 5.441a12.478 12.478 0 0 0 1.916 2.056c.011.011.022.011.022.022.452.387 1.313.947 1.937 1.173 0 0 3.886 1.496 4.091 1.582a1.4 1.4 0 0 0 .237.075.694.694 0 0 0 .808-.549c.011-.065.022-.172.022-.248V5.161c.011-.667-.205-1.679-.398-2.239 0-.011-.011-.022-.011-.032A11.979 11.979 0 0 0 8.824.36L8.781.285a.697.697 0 0 0-.958-.162c-.054.032-.086.075-.129.119L7.608.36a4.743 4.743 0 0 0-.786 3.412 8.212 8.212 0 0 0-.775.463c-.043.032-.42.291-.71.56A4.803 4.803 0 0 0 1.87 4.3c-.043.011-.097.021-.14.032-.054.022-.107.043-.151.076a.702.702 0 0 0-.193.958l.043.075zM8.222 1.07c.366.614.678 1.249.925 1.917-.495.086-.98.215-1.453.388a3.918 3.918 0 0 1 .528-2.305zM4.658 5.463a7.467 7.467 0 0 0-.893 1.216 11.68 11.68 0 0 1-1.453-1.55 3.825 3.825 0 0 1 2.346.334zm13.048-.302a7.673 7.673 0 0 0-2.347-.474 7.583 7.583 0 0 0-3.811.818l-.215.108v3.918c0 .054 0 .258-.032.431a1.535 1.535 0 0 1-.646.98 1.545 1.545 0 0 1-1.152.247 2.618 2.618 0 0 1-.409-.118 747.6 747.6 0 0 1-3.402-1.313 8.9 8.9 0 0 0-.323-.129 30.597 30.597 0 0 0-3.822 3.832l-.075.086a.698.698 0 0 0 .538 1.098.676.676 0 0 0 .42-.118c.011-.011.022-.022.043-.032 1.313-.947 2.756-1.712 4.284-2.325a.7.7 0 0 1 .818.13.704.704 0 0 1 .054.915l-.237.388a20.277 20.277 0 0 0-1.97 4.306l-.032.129a.646.646 0 0 0 .108.538.713.713 0 0 0 .549.301.657.657 0 0 0 .42-.118c.054-.043.108-.086.151-.14l.043-.065a18.95 18.95 0 0 1 1.765-2.153 20.156 20.156 0 0 1 10.797-6.018c.032-.011.065-.011.097-.011.237.011.42.215.409.452a.424.424 0 0 1-.344.398c-3.908.829-10.948 5.469-8.483 12.208.043.108.075.172.129.269a.71.71 0 0 0 .538.301.742.742 0 0 0 .657-.398c.398-.754 1.152-1.593 3.326-2.497 6.061-2.508 7.062-6.093 7.17-8.364v-.129a7.716 7.716 0 0 0-5.016-7.451zm-6.083 17.762c-.56-1.669-.506-3.283.151-4.823 1.26 2.035 3.456 2.207 3.456 2.207-2.25.937-3.133 1.863-3.607 2.616z",
    "color": "#FD755C"
  }
} as const;
type MarkId = keyof typeof marks | 'imdb' | 'mal' | 'tmdb' | 'nuvio' | 'refract' | 'tvmaze';
export function providerMarkId(provider: string): MarkId | undefined {
  const name = provider.toLowerCase();
  if (name === 'myanimelist' || name === 'mal' || name === 'anime-import') return 'mal';
  if (name === 'imdb' || name === 'tmdb' || name === 'nuvio' || name === 'refract' || name === 'tvmaze') return name;
  return Object.prototype.hasOwnProperty.call(marks, name) ? name as keyof typeof marks : undefined;
}
/** Keep the same icon box when a known provider image is absent or fails.
 * A new source remounts the image state; no extra remote lookup or referrer. */
export function ProviderArtwork({ src, className = '', fallback = 'plug', eager = false }: { src?: string; className?: string; fallback?: TsugiIconName; eager?: boolean }) {
  return <ProviderArtworkImage key={src ?? ''} src={src} className={className} fallback={fallback} eager={eager}/>;
}
function ProviderArtworkImage({ src, className, fallback, eager }: { src?: string; className: string; fallback: TsugiIconName; eager: boolean }) {
  const [failed, setFailed] = useState(false);
  return <span aria-hidden="true" data-ui="provider-artwork" data-icon-state={src && !failed ? 'image' : 'fallback'} className={'inline-flex shrink-0 items-center justify-center overflow-hidden ' + className}>
    {src && !failed ? <img src={src} alt="" loading={eager?'eager':'lazy'} width={eager?20:undefined} height={eager?20:undefined} referrerPolicy={eager?undefined:'no-referrer'} className="h-full w-full object-contain" onError={()=>setFailed(true)}/> :
      <TsugiIcon name={fallback} className="h-3/4 w-3/4 text-[--tsugi-muted]"/>}
  </span>;
}
export function ProviderMark({ provider, compact = false }: { provider: string; compact?: boolean }) {
  const id = providerMarkId(provider);
  if (!id) return null;
  return <span aria-hidden="true" data-provider-mark={id} className={compact ? "inline-flex h-[1em] w-[1em] shrink-0 items-center justify-center" : "inline-flex h-5 w-5 shrink-0 items-center justify-center"}>
    {id === 'imdb' ? <ImdbIcon className="max-h-full max-w-full"/> : id === 'mal' ? <MalIcon className="max-h-full max-w-full"/> : id === 'tmdb' ? <TmdbIcon className="max-h-full max-w-full"/> : id === 'nuvio' || id === 'refract' || id === 'tvmaze' ?
      <ProviderArtwork src={`/design/providers/${id}.${id==='tvmaze'?'webp':'png'}`} className="h-full w-full" eager/> :
      <svg viewBox="0 0 24 24" width="18" height="18" className={compact ? "h-full w-full" : undefined} aria-hidden="true" focusable="false">
        {id === 'simkl' && <rect width="24" height="24" rx="3.84" fill="#ffffff"/>}
        <path d={marks[id].d} fill={marks[id].color}/>
      </svg>}
  </span>;
}

// Keep the original mark proportions and inherit the enclosing score's
// text size, palette and padding. Unknown providers retain readable text.
const ratingMarks = {imdb:ImdbIcon,tmdb:TmdbIcon,mal:MalIcon,myanimelist:MalIcon,trakt:TraktIcon,tvdb:TvdbIcon,letterboxd:LetterboxdIcon,metacritic:MetacriticIcon} as const;
export function ProviderRating({provider,label,value}:{provider:string;label:string;value?:string|number}) {
  const source=provider.toLowerCase();
  const Icon=Object.hasOwn(ratingMarks,source)?ratingMarks[source as keyof typeof ratingMarks]:undefined;
  const known=providerMarkId(source);
  return <span data-ui="provider-rating" data-rating-provider={source} title={label} className="inline-flex shrink-0 items-center gap-[.35em] whitespace-nowrap align-middle tabular-nums">
    {Icon||known?<><span className="sr-only">{label}</span>{Icon?<Icon className="h-[.95em] w-auto shrink-0"/>:<ProviderMark provider={source} compact/>}</>:<span>{label}</span>}{value!==undefined&&<> {value}</>}
  </span>;
}
