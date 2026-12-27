import { describe, expect, it, vi } from 'vitest';
import { enrichTagsWithCascade, providerCascade } from '@/src/infra/providers/cascade';
import type { MetadataProvider } from '@/src/infra/providers/types';

describe('enrichTagsWithCascade', () => {
  it('never overwrites existing fields and shrinks gaps across providers', async () => {
    const p1Calls: Array<Array<string>> = [];
    const p2Calls: Array<Array<string>> = [];

    const p1: MetadataProvider = {
      id: 'p1',
      order: 1,
      async lookup(query) {
        p1Calls.push([...query.gaps]);
        return { artist: 'From P1', genre: 'Techno' };
      },
    };

    const p2: MetadataProvider = {
      id: 'p2',
      order: 2,
      async lookup(query) {
        p2Calls.push([...query.gaps]);
        return { artist: 'Should Not Win', title: 'From P2', album: 'LP' };
      },
    };

    const { merged, sourcesUsed } = await enrichTagsWithCascade(
      { artist: 'Existing Artist' },
      undefined,
      [p1, p2],
    );

    expect(merged.artist).toBe('Existing Artist');
    expect(merged.genre).toBe('Techno');
    expect(merged.title).toBe('From P2');
    expect(merged.album).toBe('LP');
    expect(sourcesUsed).toEqual(['p1', 'p2']);
    expect(p2Calls[0]).not.toContain('genre');
  });

  it('skips later providers when no gaps remain and soft-fails throws', async () => {
    const p3 = vi.fn();
    const providers: MetadataProvider[] = [
      {
        id: 'fill-all',
        order: 1,
        async lookup() {
          return {
            title: 'T',
            artist: 'A',
            album: 'Al',
            albumArtist: 'AA',
            genre: 'G',
            year: '2020',
            trackNumber: '1',
            bpm: '128',
            key: 'Am',
            label: 'L',
            comment: 'C',
            hasArtwork: true,
          };
        },
      },
      {
        id: 'boom',
        order: 2,
        async lookup() {
          throw new Error('network');
        },
      },
      {
        id: 'never',
        order: 3,
        lookup: p3,
      },
    ];

    const { sourcesUsed } = await enrichTagsWithCascade({}, undefined, providers);
    expect(sourcesUsed).toEqual(['fill-all']);
    expect(p3).not.toHaveBeenCalled();
  });

  it('registers the providers with the open catalogs first', () => {
    const ids = providerCascade().map((p) => p.id);
    expect(ids).toEqual([
      'itunes',
      'deezer',
      'musicbrainz',
      'discogs',
      'beatport',
      'traxsource',
      'juno',
      'bandcamp',
      'spotify',
      'resident-advisor',
    ]);
  });
});
