/* eslint-disable lingui/no-unlocalized-strings -- Preset voice names are proper names. */
export const POCKET_VOICES = [
  { id: 'eve', name: 'Eve', language: 'en-US', pack: 'base' },
  { id: 'jane', name: 'Jane', language: 'en-US', pack: 'extra' },
  { id: 'mary', name: 'Mary', language: 'en-US', pack: 'extra' },
  { id: 'michael', name: 'Michael', language: 'en-US', pack: 'base' },
  { id: 'george', name: 'George', language: 'en-US', pack: 'extra' },
  { id: 'bill-boerst', name: 'Bill', language: 'en-US', pack: 'expanded' },
  { id: 'anna', name: 'Anna', language: 'en-GB', pack: 'extra' },
  { id: 'charles', name: 'Charles', language: 'en-GB', pack: 'extra' },
  { id: 'paul', name: 'Paul', language: 'en-GB', pack: 'extra' },
  { id: 'javert', name: 'Javert', language: 'en', pack: 'expanded' },
  { id: 'marius', name: 'Marius', language: 'en', pack: 'expanded' },
] as const;
/* eslint-enable lingui/no-unlocalized-strings */

export type PocketVoice = typeof POCKET_VOICES[number]['id'];
export const DEFAULT_POCKET_VOICE = 'pocket:eve';
export const pocketVoice = (id: string): PocketVoice | undefined =>
  POCKET_VOICES.find(voice => id === `pocket:${voice.id}`)?.id;
export function pocketVoiceAvailable(id: PocketVoice, status: { installed: boolean; extra: boolean; expanded: boolean }) {
  const voice = POCKET_VOICES.find(item => item.id === id);
  if (!voice || !status.installed) return false;
  return voice.pack === 'base' || (voice.pack === 'extra' ? status.extra : status.expanded);
}
