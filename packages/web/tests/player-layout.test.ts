import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readArtVisualPalette,saveArtVisualPalette,resolveArtVisualColors,DEFAULT_ART_VISUAL_COLORS,DEFAULT_ART_VISUAL_PALETTE,ART_VISUAL_PALETTE_KEY } from '../src/lib/music/art-visual-palette';
import { SPECTRUM_SHAPES } from '../src/lib/music/spectrum-shapes';
import { readPlayerStage, savePlayerStage, readMatrixMode, saveMatrixMode } from '../src/lib/music/player-layout';

const values = new Map<string, string>();
beforeEach(() => {
  values.clear();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
    removeItem: (key: string) => { values.delete(key); },
  });
});
afterEach(() => vi.unstubAllGlobals());

const file = {
  schemaVersion: 4, formFactor: 'desktop', name: 'My joined player',
  background: { type: 'solidColor', color: {hue: 0.5,saturation: 0.2,brightness: 0.1,alpha: 1} },
  layers: [{ id: 'song', kind: 'songTitle', visible: true,
    transform: { x: 0.5, y: 0.5, width: 0.45, height: 0.1 } }],
};

describe('Tsugi visualizer preferences', () => {
  it('defaults to Ribbon and preserves every explicit mode', () => {
    expect(readMatrixMode()).toBe('ribbon');
    for (const mode of ['off','minimal','immersive','wave','columns','rings','terrain','frequency','ribbon','spectrum-blocks','flow','pulse-field','halo',...SPECTRUM_SHAPES] as const) {
      saveMatrixMode(mode);
      expect(readMatrixMode()).toBe(mode);
    }
    values.set('tsugi-matrix-mode-v1', JSON.stringify('waveform'));
    expect(readMatrixMode()).toBe('ribbon');
    values.set('tsugi-matrix-mode-v1', JSON.stringify('invalid'));
    expect(readMatrixMode()).toBe('ribbon');
  });
});

describe('Tsugi Studio player persistence', () => {
  it('defaults to Gallery and preserves all explicitly chosen native layouts', () => {
    expect(readPlayerStage()).toEqual({id:'default', imported:null, template:null});
    for (const id of ['default','junction','nocturne','offcut','tape'] as const) {
      savePlayerStage(id, null);
      expect(readPlayerStage().id).toBe(id);
    }
    values.set('tsugi-desktop-player-stage-v1', JSON.stringify({id:'invalid', imported:null}));
    expect(readPlayerStage().id).toBe('default');
  });
  it('restores a previously imported Studio player and its selection', () => {
    savePlayerStage('imported', file);
    const restored = readPlayerStage();
    expect(restored.id).toBe('imported');
    expect(restored.template?.name).toBe('My joined player');
    expect(restored.template?.layers[0].kind).toBe('songTitle');
  });
  it('keeps imported layouts when selecting a built-in stage', () => {
    savePlayerStage('imported', file);
    savePlayerStage('junction', file);
    expect(readPlayerStage().id).toBe('junction');
    expect(readPlayerStage().template?.name).toBe('My joined player');
  });
  it('rejects invalid saved imports without crashing', () => {
    savePlayerStage('imported', { ...file, layers: [{kind:'script',visible:true}] });
    expect(readPlayerStage().id).toBe('default');
    expect(readPlayerStage().template).toBeNull();
  });
  it('keeps imported selection independent from the display size setting', () => {
    savePlayerStage('imported', file);
    values.set('tsugi-studio-contained-v1', 'true');
    const saved = readPlayerStage();
    expect(saved.id).toBe('imported');
    expect(saved.template?.layers).toHaveLength(1);
  });

  it('handles blocked local storage', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => { throw Error('blocked'); },
      setItem: () => { throw Error('blocked'); },
    });
    expect(() => savePlayerStage('junction', file)).not.toThrow();
    expect(readPlayerStage().id).toBe('default');
  });
});

describe('visualizer color preferences',()=>{
  it('defaults to artwork colors and preserves explicit preset and custom choices',()=>{
    expect(readArtVisualPalette().mode).toBe('artwork');
    expect(resolveArtVisualColors(readArtVisualPalette(),'#abcdef')).toEqual(['#abcdef']);
    saveArtVisualPalette({...readArtVisualPalette(),mode:'default'});
    expect(readArtVisualPalette().mode).toBe('default');
    expect(resolveArtVisualColors(readArtVisualPalette(),'#abcdef')).toEqual(DEFAULT_ART_VISUAL_COLORS);
    saveArtVisualPalette({mode:'custom',primary:'#ab1234',secondary:'#0099ff',gradient:false});
    expect(resolveArtVisualColors(readArtVisualPalette(),'#ffffff')).toEqual(['#AB1234']);
    saveArtVisualPalette({...readArtVisualPalette(),gradient:true});
    expect(resolveArtVisualColors(readArtVisualPalette(),'#ffffff')).toEqual(['#AB1234','#0099FF']);
    saveArtVisualPalette({...readArtVisualPalette(),mode:'artwork'});
    expect(resolveArtVisualColors(readArtVisualPalette(),'#123456')).toEqual(['#123456']);
    values.set(ART_VISUAL_PALETTE_KEY,JSON.stringify({mode:'custom',primary:'url(javascript:bad)',secondary:'#112233',gradient:true}));
    expect(readArtVisualPalette()).toEqual(DEFAULT_ART_VISUAL_PALETTE);
  });
});
