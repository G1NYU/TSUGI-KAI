/** An explicit route is never an implicit system-default route. */
export type NativeMusicOutput =
  | { mode: 'default' }
  | { mode: 'wasapi-shared' | 'wasapi-exclusive'; device: string };

export const DEFAULT_NATIVE_OUTPUT: NativeMusicOutput = { mode: 'default' };
