/** Build-time edition. Undefined in the unit-test environment means regular TSUGI. */
export const kaiEdition = typeof __TSUGI_KAI__ !== 'undefined' && __TSUGI_KAI__;
export type KaiEditorialPane = 'anime' | 'discover' | 'drama';
