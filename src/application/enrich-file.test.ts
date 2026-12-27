import { describe, expect, it, vi } from 'vitest';
import type { AudioTagFields } from '@/src/domain/audio-tags';
import { enrichDownloadedFile, enrichFile } from '@/src/application/enrich-file';
import type { MetadataProvider } from '@/src/infra/providers/types';

const provider = (id: string, order: number, lookup: MetadataProvider['lookup']): MetadataProvider => ({
  id,
  order,
  lookup,
});

function deps(existing: AudioTagFields, providers: MetadataProvider[]) {
  const writeTags = vi.fn(async (_path: string, tags: AudioTagFields) => tags);
  return {
    writeTags,
    deps: { providers, readTags: vi.fn(async () => existing), writeTags, fetchArtwork: vi.fn() },
  };
}

describe('enrichFile', () => {
  it('fills empty fields and keeps the existing ones', async () => {
    const { deps: d, writeTags } = deps({ title: 'Song', artist: 'Artist', hasArtwork: true }, [
      provider('a', 1, async () => ({ title: 'Other', genre: 'House', year: '2020' })),
    ]);

    const { written, sourcesUsed } = await enrichFile('x.mp3', 'Artist - Song', d);

    expect(written).toMatchObject({ title: 'Song', artist: 'Artist', genre: 'House', year: '2020' });
    expect(sourcesUsed).toEqual(['a']);
    expect(writeTags).toHaveBeenCalledOnce();
  });
});

describe('enrichDownloadedFile', () => {
  it('never throws when reading or writing tags fails', async () => {
    const { deps: d } = deps({}, []);
    d.readTags.mockRejectedValue(new Error('arquivo travado'));

    await expect(enrichDownloadedFile('x.mp3', 'Artist - Song', { deps: d })).resolves.toBeUndefined();
  });

  it('stops asking sources once the time budget is spent', async () => {
    const slow = vi.fn(async () => {
      await new Promise((resolve) => setTimeout(resolve, 30));
      return {};
    });
    const late = vi.fn(async () => ({ genre: 'House' }));
    const { deps: d, writeTags } = deps({ title: 'Song', artist: 'Artist' }, [
      provider('slow', 1, slow),
      provider('late', 2, late),
    ]);

    await enrichDownloadedFile('x.mp3', 'Artist - Song', { deps: d, budgetMs: 5 });

    expect(slow).toHaveBeenCalledOnce();
    expect(late).not.toHaveBeenCalled();
    expect(writeTags.mock.calls[0][1].genre).toBeUndefined();
  });

  it('asks no source after the job is cancelled', async () => {
    const lookup = vi.fn(async () => ({ genre: 'House' }));
    const { deps: d } = deps({ title: 'Song', artist: 'Artist' }, [provider('a', 1, lookup)]);
    const controller = new AbortController();
    controller.abort();

    await enrichDownloadedFile('x.mp3', 'Artist - Song', { deps: d, signal: controller.signal });

    expect(lookup).not.toHaveBeenCalled();
  });

  it('stops once album, genre and year are filled', async () => {
    const extra = vi.fn(async () => ({ bpm: '124' }));
    const { deps: d } = deps({ title: 'Song', artist: 'Artist' }, [
      provider('a', 1, async () => ({ album: 'LP', genre: 'House', year: '2020' })),
      provider('b', 2, extra),
    ]);

    await enrichDownloadedFile('x.mp3', 'Artist - Song', { deps: d });

    expect(extra).not.toHaveBeenCalled();
  });
});
