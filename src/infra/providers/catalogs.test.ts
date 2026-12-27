import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/src/infra/providers/http', () => ({ providerFetch: vi.fn() }));

import { deezerProvider } from '@/src/infra/providers/deezer';
import { providerFetch } from '@/src/infra/providers/http';
import { itunesProvider } from '@/src/infra/providers/itunes';
import { musicbrainzProvider } from '@/src/infra/providers/musicbrainz';
import { residentAdvisorProvider } from '@/src/infra/providers/resident-advisor';

const json = (body: unknown) => ({ ok: true, json: async () => body, text: async () => JSON.stringify(body) }) as Response;
const query = {
  hints: { title: 'Never Gonna Give You Up (Official Video)', artist: 'Rick Astley' },
  filenameHint: 'Rick Astley - Never Gonna Give You Up',
  gaps: ['album', 'genre', 'year'] as Array<'album' | 'genre' | 'year'>,
};

beforeEach(() => vi.mocked(providerFetch).mockReset());

describe('itunes', () => {
  it('skips results for other tracks and maps album, genre and original year', async () => {
    vi.mocked(providerFetch).mockResolvedValue(
      json({
        results: [
          { trackName: 'Never Gonna Give You Up', artistName: 'Karaoke Kings', collectionName: 'Hits', primaryGenreName: 'Karaoke' },
          {
            trackName: 'Never Gonna Give You Up',
            artistName: 'Rick Astley',
            collectionName: 'Whenever You Need Somebody - Single',
            primaryGenreName: 'Pop',
            releaseDate: '1987-07-27T07:00:00Z',
            trackNumber: 1,
          },
        ],
      }),
    );

    const found = await itunesProvider.lookup(query);

    expect(found).toMatchObject({ album: 'Whenever You Need Somebody', genre: 'Pop', year: '1987', trackNumber: '1' });
    expect(vi.mocked(providerFetch).mock.calls[0][0]).toContain('term=Rick+Astley+Never+Gonna+Give+You+Up&');
  });

  it('returns nothing when no result is the wanted track', async () => {
    vi.mocked(providerFetch).mockResolvedValue(json({ results: [{ trackName: 'Together Forever', artistName: 'Rick Astley' }] }));
    expect(await itunesProvider.lookup(query)).toEqual({});
  });
});

describe('deezer', () => {
  it('reads genre, year and label from the album of the matching track', async () => {
    vi.mocked(providerFetch)
      .mockResolvedValueOnce(
        json({ data: [{ title: 'Never Gonna Give You Up', artist: { name: 'Rick Astley' }, album: { id: 7, title: 'Whenever You Need Somebody' } }] }),
      )
      .mockResolvedValueOnce(
        json({ release_date: '1987-11-16', label: 'RCA', artist: { name: 'Rick Astley' }, genres: { data: [{ name: 'Pop' }] }, cover_xl: 'https://cdn-images.dzcdn.net/c.jpg' }),
      );

    const found = await deezerProvider.lookup(query);

    expect(found).toMatchObject({ album: 'Whenever You Need Somebody', genre: 'Pop', year: '1987', label: 'RCA' });
    expect(found.artworkUrl).toBeUndefined();
    expect(vi.mocked(providerFetch).mock.calls[1][0]).toBe('https://api.deezer.com/album/7');
  });

  it('returns nothing when the service answers with an error body', async () => {
    vi.mocked(providerFetch).mockResolvedValue(json({ error: { code: 4, message: 'Quota limit exceeded' } }));
    expect(await deezerProvider.lookup(query)).toEqual({});
  });
});

describe('musicbrainz', () => {
  it('takes album and year from the oldest dated release', async () => {
    vi.mocked(providerFetch).mockResolvedValue(
      json({
        recordings: [
          {
            title: 'Never Gonna Give You Up',
            'artist-credit': [{ name: 'Rick Astley' }],
            releases: [
              { title: 'Greatest Hits', date: '2002-09-30' },
              { title: 'Whenever You Need Somebody', date: '1987-11-16' },
              { title: 'Sem data' },
            ],
          },
        ],
      }),
    );

    expect(await musicbrainzProvider.lookup(query)).toMatchObject({ album: 'Whenever You Need Somebody', year: '1987' });
  });
});

describe('scrapers', () => {
  it('discards text scraped from the page that is not the wanted track', async () => {
    vi.mocked(providerFetch).mockResolvedValue({ ok: true, text: async () => '{"name":"testFeature"}' } as Response);
    expect(await residentAdvisorProvider.lookup(query)).toEqual({});
  });
});
