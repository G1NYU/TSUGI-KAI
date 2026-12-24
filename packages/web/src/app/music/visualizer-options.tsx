import { t } from '@lingui/core/macro';
import type { MatrixMode } from '@/lib/music/player-layout';
import { SPECTRUM_SHAPES } from '@/lib/music/spectrum-shapes';
import { REACTIVE_MATRIX_MODES } from '@/lib/music/pixel-patterns';

export const WAVE_PREVIEWS = SPECTRUM_SHAPES.slice(0,8);
export const RADIAL_PREVIEWS = SPECTRUM_SHAPES.slice(8);
export const CLASSIC_PREVIEWS = ['ribbon','spectrum-blocks','flow','pulse-field','wave',...REACTIVE_MATRIX_MODES] as const satisfies readonly MatrixMode[];

export function visualizerLabel(mode: MatrixMode): string {
  switch(mode){
    case 'immersive': return t`Immersive`;
    case 'minimal': return t`Minimal`;
    case 'wave': return t`Dot wave`;
    case 'columns': return t`Signal columns`;
    case 'rings': return t`Pulse rings`;
    case 'terrain': return t`Contour field`;
    case 'frequency': return t`Frequency bars`;
    case 'halo': return t`Pulsing halo`;
    case 'ribbon': return t`Ribbon`;
    case 'spectrum-blocks': return t`Spectrum blocks`;
    case 'flow': return t`Flow`;
    case 'pulse-field': return t`Pulse field`;
    case 'spectrum-smooth': return t`Smooth spectrum`;
    case 'spectrum-steps': return t`Stepped spectrum`;
    case 'spectrum-angular': return t`Angular spectrum`;
    case 'wave-steps': return t`Stepped waveform`;
    case 'wave-smooth': return t`Smooth waveform`;
    case 'wave-staircase': return t`Staircase line`;
    case 'wave-pixels': return t`Pixel waveform`;
    case 'spectrum-pixels': return t`Pixel spectrum`;
    case 'radial-bars': return t`Radial bars`;
    case 'radial-steps': return t`Stepped ring`;
    case 'radial-pixels': return t`Pixel ring`;
    case 'radial-fluid': return t`Fluid ring`;
    case 'off': return t`Off`;
  }
}

export function visualizerOptionGroups() {
  const options = (modes: readonly MatrixMode[]) => modes.map(mode=><option key={mode} value={mode}>{visualizerLabel(mode)}</option>);
  return <>
    <optgroup label={t`Waveforms and spectra`}>{options(WAVE_PREVIEWS)}</optgroup>
    <optgroup label={t`Radial`}>{options(RADIAL_PREVIEWS)}</optgroup>
    <optgroup label={t`Classic`}>{options(CLASSIC_PREVIEWS)}</optgroup>
    <optgroup label={t`Ambient`}>{options(['immersive','minimal'])}</optgroup>
    {options(['off'])}
  </>;
}

export function VisualizerOptions() { return visualizerOptionGroups(); }
