import { describe, expect, it } from 'vitest';
import { decoderAudioBadges, providerAudioBadges } from '../src/lib/music/audio-format';
import { BUNDLED_AUDIO_BADGE_PACKS, stockAudioBadgeAccent } from '../src/lib/music/audio-badge-pack';

describe('Stock audio badge colors', () => {
  it('distinguishes coexisting format and detail labels', () => {
    const rows = [
      decoderAudioBadges({ codec: 'pcm_s24le', sampleRate: 96000, bitrate: 4608000, channels: 2 }),
      decoderAudioBadges({ codec: 'flac', sampleRate: 88200, bitrate: 1440000, channels: 6 }),
      providerAudioBadges('Dolby TrueHD', 'Dolby Atmos 24-bit 96 kHz 2460 kbps'),
      providerAudioBadges('AAC', '256 kbps'),
    ];
    for (const row of rows) {
      expect(row.length).toBeGreaterThan(1);
      for (const pack of BUNDLED_AUDIO_BADGE_PACKS) {
        expect(new Set(row.map(badge=>stockAudioBadgeAccent(pack,badge.label))).size).toBe(row.length);
      }
    }
  });

  it('ties color to the displayed value, not decoder or provider order', () => {
    const real = decoderAudioBadges({ codec: 'flac', sampleRate: 96000, channels: 2 });
    const reported = providerAudioBadges('FLAC', '96 kHz');
    for (const pack of BUNDLED_AUDIO_BADGE_PACKS) {
      const byLabel=real.map(({label})=>[label,stockAudioBadgeAccent(pack,label)]);
      const colors=new Map(byLabel);
      for (const badge of reported) expect(stockAudioBadgeAccent(pack,badge.label)).toBe(colors.get(badge.label));
      expect(stockAudioBadgeAccent(pack,'48 kHz')).not.toBe(stockAudioBadgeAccent(pack,'96 kHz'));
      expect(stockAudioBadgeAccent(pack,'123.7 kHz')).toBe(stockAudioBadgeAccent(pack,'123.7 kHz'));
    }
  });
});
