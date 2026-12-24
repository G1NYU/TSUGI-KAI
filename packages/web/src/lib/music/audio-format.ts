/* eslint-disable lingui/no-unlocalized-strings -- Stable technical audio-format labels. */
export type AudioBadge = { label: string; kind: 'codec' | 'quality' | 'detail'; origin: 'decoder' | 'provider' };

function codecLabel(value: string): string | undefined {
  const key = value.trim().toLowerCase();
  if (/^pcm_[a-z0-9]+$/.test(key) || key === 'pcm') return 'PCM';
  const labels: Record<string, string> = {
    aac:'AAC', aac_latm:'AAC', 'audio/aac':'AAC', 'mp4a.40.2':'AAC',
    opus:'Opus', vorbis:'Vorbis', flac:'FLAC', 'audio/flac':'FLAC', 'audio/x-flac':'FLAC',
    alac:'ALAC', mp3:'MP3', mp3float:'MP3', 'audio/mpeg':'MP3',
    ac3:'Dolby Digital', 'ac-3':'Dolby Digital', eac3:'Dolby Digital Plus', 'ec-3':'Dolby Digital Plus',
    truehd:'Dolby TrueHD', dts:'DTS', wav:'WAV', 'audio/wav':'WAV',
    'audio/x-wav':'WAV', aiff:'AIFF', dsd:'DSD', dsd_lsbf:'DSD', dsd_msbf:'DSD',
  };
  return Object.prototype.hasOwnProperty.call(labels, key) ? labels[key] : undefined;
}

function boundedNumber(value: unknown, min: number, max: number): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max ? value : undefined;
}

/** Container/decoder facts for the current native request, not the output device. */
export function decoderAudioBadges(info: { codec?: unknown; sampleRate?: unknown; bitrate?: unknown; channels?: unknown }): AudioBadge[] {
  const out: AudioBadge[] = [];
  const add = (label: string, kind: AudioBadge['kind']) => out.push({ label, kind, origin:'decoder' });
  const codec = typeof info.codec === 'string' && info.codec.length <= 64 ? info.codec.trim().toLowerCase() : '';
  const name = codecLabel(codec);
  const rate = boundedNumber(info.sampleRate, 8000, 768000);
  const bitrate = boundedNumber(info.bitrate, 1000, 50000000);
  const channels = boundedNumber(info.channels, 1, 32);
  if (name) add(name, 'codec');
  // The actual PCM codec encodes its source bit depth. A decoder's float
  // output format alone cannot establish the bit depth of a FLAC/AAC source.
  const pcmBits = /^pcm_[su](16|24|32)(?:le|be)(?:_planar)?$/.exec(codec);
  if (pcmBits && Number(pcmBits[1]) >= 24 && rate && rate >= 88200) add('Hi-Res', 'quality');
  else if (name === 'FLAC' || name === 'ALAC' || name === 'PCM' || name === 'Dolby TrueHD') add('Lossless', 'quality');
  if (pcmBits) add(pcmBits[1] + '-bit', 'detail');
  if (rate) add((rate / 1000).toString() + ' kHz', 'detail');
  if (bitrate) add(Math.round(bitrate / 1000) + ' kbps', 'detail');
  if (channels && Number.isInteger(channels)) add(channels === 1 ? 'Mono' : channels === 2 ? 'Stereo' : channels + ' ch', 'detail');
  return out;
}

/** Browser media does not reliably expose the decoded codec. Only use explicit
 * provider format/quality labels, and keep their origin visible to the user. */
export function providerAudioBadges(format?: string, quality?: string): AudioBadge[] {
  const out: AudioBadge[] = [];
  const add = (label: string, kind: AudioBadge['kind']) => {
    if (!out.some(item => item.label === label)) out.push({ label, kind, origin:'provider' });
  };
  const hint = typeof format === 'string' ? format.slice(0, 128).trim() : '';
  const text = typeof quality === 'string' ? quality.slice(0, 160).trim() : '';
  const exact = codecLabel(hint);
  const combined = hint + ' ' + text;
  const names: [RegExp, string][] = [
    [/\b(?:dolby digital plus|e-?ac-?3|ec-3|ddp)\b/i,'Dolby Digital Plus'],
    [/\b(?:dolby truehd|truehd)\b/i,'Dolby TrueHD'],
    [/\b(?:dolby digital|ac-?3)\b/i,'Dolby Digital'],
    [/\bflac\b/i,'FLAC'],[/\balac\b/i,'ALAC'],[/\baac\b/i,'AAC'],[/\bopus\b/i,'Opus'],
    [/\bvorbis\b/i,'Vorbis'],[/\bmp3\b/i,'MP3'],[/\bpcm\b/i,'PCM'],[/\bwav\b/i,'WAV'],
    [/\baiff\b/i,'AIFF'],[/\bdsd\b/i,'DSD'],[/\bdts\b/i,'DTS'],
  ];
  const name = exact ?? names.find(([pattern]) => pattern.test(combined))?.[1];
  if (name) add(name,'codec');
  const lossy = name !== undefined && ['AAC','Opus','Vorbis','MP3','Dolby Digital','Dolby Digital Plus','DTS'].includes(name);
  const lossless = name !== undefined && ['FLAC','ALAC','PCM','Dolby TrueHD','DSD'].includes(name);
  const bits = /\b(16|24|32)\s*[- ]?\s*bit\b/i.exec(combined);
  const sr = /\b(\d{2,3}(?:\.\d{1,2})?)\s*kHz\b/i.exec(combined);
  const rate = sr ? boundedNumber(Number(sr[1]),8,768) : undefined;
  const kbps = /\b(\d{2,5})\s*kbps\b/i.exec(combined);
  const bitrate = kbps ? boundedNumber(Number(kbps[1]),1,50000) : undefined;
  if (!lossy && (/\bhi[- ]?res(?:olution)?\b/i.test(combined) || (lossless && bits && Number(bits[1]) >= 24 && rate && rate >= 88.2))) add('Hi-Res','quality');
  else if (!lossy && (lossless || /\blossless\b/i.test(combined))) add('Lossless','quality');
  if (/\bdolby atmos\b/i.test(combined)) add('Dolby Atmos','quality');
  if (bits) add(bits[1] + '-bit','detail');
  if (rate) add(rate + ' kHz','detail');
  if (bitrate) add(bitrate + ' kbps','detail');
  return out;
}
