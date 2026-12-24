import { storage } from '../storage';

export const ART_VISUAL_PALETTE_KEY='tsugi-art-visual-palette-v1';
export type ArtVisualPalette={mode:'default'|'artwork'|'custom';primary:string;secondary:string;gradient:boolean};
export const DEFAULT_ART_VISUAL_PALETTE:ArtVisualPalette={mode:'artwork',primary:'#F17960',secondary:'#E4BA87',gradient:false};
export const DEFAULT_ART_VISUAL_COLORS=['#9b69f5','#d84ab0','#f17e83','#edbc63','#7ad1a7','#44baca','#6496eb','#9b69f5'] as const;
const hex=(value:unknown):value is string=>typeof value==='string'&&/^#[a-f0-9]{6}$/i.test(value);
export function normalizeArtVisualPalette(value:unknown):ArtVisualPalette{
  if(!value||typeof value!=='object'||Array.isArray(value))return {...DEFAULT_ART_VISUAL_PALETTE};
  const row=value as Partial<ArtVisualPalette>;
  if((row.mode!=='default'&&row.mode!=='artwork'&&row.mode!=='custom')||!hex(row.primary)||!hex(row.secondary)||typeof row.gradient!=='boolean')return {...DEFAULT_ART_VISUAL_PALETTE};
  return {mode:row.mode,primary:row.primary.toUpperCase(),secondary:row.secondary.toUpperCase(),gradient:row.gradient};
}
export function readArtVisualPalette():ArtVisualPalette{return normalizeArtVisualPalette(storage.get<unknown>(ART_VISUAL_PALETTE_KEY));}
export function saveArtVisualPalette(value:ArtVisualPalette):void{storage.set(ART_VISUAL_PALETTE_KEY,normalizeArtVisualPalette(value));}
/** Only the painted color changes; the audio envelope and motion are unchanged.
 * The artwork accent comes from the existing contrast-checked palette resolver. */
export function resolveArtVisualColors(prefs:ArtVisualPalette,artworkAccent:string):readonly string[]{
  const value=normalizeArtVisualPalette(prefs);
  return value.mode==='default'?DEFAULT_ART_VISUAL_COLORS:value.mode==='artwork'?[artworkAccent]:value.gradient?[value.primary,value.secondary]:[value.primary];
}
