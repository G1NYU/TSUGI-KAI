import { describe, expect, it } from 'vitest';
import { matchesNativeGaplessTransition } from '../src/lib/music/youtube-music';

describe('native gapless event ownership', () => {
  const request = 'native:3';
  const url = 'https://www.youtube.com/watch?v=abcdefghijk';
  const intent = {request,url,seconds:0,epoch:0,gaplessEpoch:9} as const;
  it('accepts only the current request, epoch and exact next target', () => {
    expect(matchesNativeGaplessTransition(intent, {request,epoch:9},url)).toBe(true);
    expect(matchesNativeGaplessTransition(intent, {request,epoch:8},url)).toBe(false);
    expect(matchesNativeGaplessTransition(intent, {request:'native:2',epoch:9},url)).toBe(false);
    expect(matchesNativeGaplessTransition(intent, {request,epoch:9},null)).toBe(false);
    expect(matchesNativeGaplessTransition(intent, {request,epoch:9},url+'2')).toBe(false);
  });
  it('cannot revive a revoked, disabled, or unarmed reservation', () => {
    expect(matchesNativeGaplessTransition({...intent,gaplessEpoch:0},{request,epoch:0},url)).toBe(false);
    expect(matchesNativeGaplessTransition(null,{request,epoch:9},url)).toBe(false);
  });
});
