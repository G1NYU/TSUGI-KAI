import type { CSSProperties } from 'react';
import { kaiEdition } from '../lib/edition';

/** Only the app's decorative local defaults are remapped; never media artwork,
 * custom wallpapers, provider URLs, or external illustration selections. */
const KAI_GRADIENT_ART:Readonly<Record<string,string>> = {
  '/design/launch/vault-archive.webp':'vault',
  '/design/kura/hero-kura.webp':'vault',
  '/design/kura/hero-kura-soft.webp':'vault-soft',
  '/design/yomi/hero-torii.webp':'reader',
  '/design/yomi/hero-torii-soft.webp':'reader-soft',
  '/design/shared/hero-train.webp':'library',
  '/design/shared/hero-train-soft.webp':'library-soft',
  '/design/shared/hero-neon.webp':'browse',
  '/design/shared/hero-neon-soft.webp':'browse-soft',
  '/design/anime/hero-kagezora.webp':'anime',
  '/design/anime/art-neon.webp':'anime-neon',
  '/design/anime/art-torii.webp':'anime-torii',
  '/design/anime/art-train.webp':'anime-train',
  '/design/stories/night-train.webp':'stories',
  '/design/watch/watch-hero.webp':'appearance',
  '/design/watch/watch-taste-waterfront.webp':'appearance',
};

export function localGradientArtwork(source:string):string {
  const gradient=kaiEdition&&Object.hasOwn(KAI_GRADIENT_ART,source)?KAI_GRADIENT_ART[source]:undefined;
  return gradient?'/design/gradients/'+gradient+'.webp':source;
}

/** Neutral local art under an unresolved title; never replaces decoded covers. */
export function localGradientBackdrop(source:string):CSSProperties|undefined {
  const mapped=localGradientArtwork(source);
  if(mapped===source)return undefined;
  return {backgroundImage:`url('${mapped}')`,backgroundSize:'cover',backgroundPosition:'center'};
}
