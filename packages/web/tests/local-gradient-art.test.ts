import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.doUnmock('../src/lib/edition');
  vi.resetModules();
});

describe('Kai local decorative artwork', () => {
  it('maps only exact known local paths and deduplicates the mapped rotation', async () => {
    vi.doMock('../src/lib/edition', () => ({ kaiEdition: true }));
    const { localGradientArtwork, localGradientBackdrop } = await import('../src/components/local-gradient-art');
    const { localLandscapes } = await import('../src/components/landscape-artwork');
    expect(localGradientArtwork('/design/kura/hero-kura.webp')).toBe('/design/gradients/vault.webp');
    expect(localGradientArtwork('/design/launch/vault-archive.webp')).toBe('/design/gradients/vault.webp');
    expect(localGradientArtwork('/design/kura/hero-kura-soft.webp')).toBe('/design/gradients/vault-soft.webp');
    expect(localGradientArtwork('/design/anime/art-neon.webp')).toBe('/design/gradients/anime-neon.webp');
    for (const unchanged of [
      'constructor','__proto__','https://example.test/design/kura/hero-kura.webp',
      'blob:local-title-cover','/design/launch/home-ocean.jpg','/design/oto/categories/jazz.webp',
      '/design/gradients/library.webp','/design/kura/hero-kura.webp?custom=true',
    ]) expect(localGradientArtwork(unchanged)).toBe(unchanged);
    const entries=localLandscapes('/design/gradients/library.webp');
    expect(entries).toHaveLength(3);
    expect(new Set(entries.map(entry=>entry.url)).size).toBe(3);
    expect(localGradientBackdrop('/design/shared/hero-train.webp')?.backgroundImage).toBe("url('/design/gradients/library.webp')");
    expect(localGradientBackdrop('https://example.test/cover.webp')).toBeUndefined();
  });

  it('leaves legacy TSUGI local images and fallback behavior intact', async () => {
    vi.doMock('../src/lib/edition', () => ({ kaiEdition: false }));
    const { localGradientArtwork, localGradientBackdrop } = await import('../src/components/local-gradient-art');
    expect(localGradientArtwork('/design/kura/hero-kura.webp')).toBe('/design/kura/hero-kura.webp');
    expect(localGradientBackdrop('/design/shared/hero-train.webp')).toBeUndefined();
  });
});
