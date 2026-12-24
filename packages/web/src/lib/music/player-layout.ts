import { storage } from '../storage';
import { isReactiveMatrix, type ReactiveMatrixMode } from './pixel-patterns';
import { isArtVisualMode, type ArtVisualMode } from './art-visuals';
import { parsePlayerTemplate, type EclipsePlayerTemplate } from './player-template';

/** Save validated Studio JSON; never execute imported markup or remote scripts. */
const KEY = 'tsugi-desktop-player-stage-v1';
export type PlayerStageId = 'default' | 'junction' | 'nocturne' | 'offcut' | 'tape' | 'imported';
type StoredStage = { id: PlayerStageId; imported: unknown };
export type PlayerStageState = StoredStage & { template: EclipsePlayerTemplate | null };
const DEFAULT_STAGE: PlayerStageId = 'default'; // Gallery
const valid: readonly string[] = ['default', 'junction', 'nocturne', 'offcut', 'tape', 'imported'];

export function readPlayerStage(): PlayerStageState {
  const value = storage.get<unknown>(KEY);
  if (!value || typeof value !== 'object' || Array.isArray(value))
    return { id: DEFAULT_STAGE, imported: null, template: null };
  const entry = value as Partial<StoredStage>;
  let template: EclipsePlayerTemplate | null = null;
  try {
    if (entry.imported) template = parsePlayerTemplate(entry.imported);
  } catch {
    // Invalid imports revert to the built-in player instead of crashing startup.
  }
  const id = typeof entry.id === 'string' && valid.includes(entry.id)
    ? entry.id as PlayerStageId : DEFAULT_STAGE;
  return { id: id === 'imported' && !template ? DEFAULT_STAGE : id,
    imported: template ? entry.imported : null, template };
}

export function savePlayerStage(id: PlayerStageId, imported: unknown): void {
  if (!valid.includes(id)) return;
  storage.set(KEY, { id, imported: imported ?? null } satisfies StoredStage);
}

export type MatrixMode = 'off' | 'minimal' | 'immersive' | 'wave' | ReactiveMatrixMode | ArtVisualMode;
const MATRIX_KEY = 'tsugi-matrix-mode-v1';
/** Preserve the old preference and backups by migrating the retired waveform. */
export function normalizeMatrixMode(value: unknown): MatrixMode | undefined {
  if (value === 'waveform') return 'ribbon';
  return value === 'off' || value === 'minimal' || value === 'immersive' || value === 'wave' || isReactiveMatrix(value) || isArtVisualMode(value) ? value : undefined;
}
export function readMatrixMode(): MatrixMode {
  return normalizeMatrixMode(storage.get<unknown>(MATRIX_KEY)) ?? 'ribbon';
}
export function saveMatrixMode(value: MatrixMode): void { storage.set(MATRIX_KEY, value); }
