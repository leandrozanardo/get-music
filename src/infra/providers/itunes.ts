import type { MetadataProvider } from '@/src/infra/providers/types';
import { providerFetch } from '@/src/infra/providers/http';
import { isSameTrack, searchTerm } from '@/src/infra/providers/match';

type ItunesSong = {
  trackName?: string;
  artistName?: string;
  collectionName?: string;
  collectionArtistName?: string;
  primaryGenreName?: string;
  releaseDate?: string;
  trackNumber?: number;
};

/** Catálogo da Apple: sem cadastro, traz álbum, gênero e a data original. */
export const itunesProvider: MetadataProvider = {
  id: 'itunes',
  order: 1,
  async lookup(query) {
    const term = searchTerm(query);
    if (!term) return {};

    const url = new URL('https://itunes.apple.com/search');
    url.searchParams.set('term', term);
    url.searchParams.set('entity', 'song');
    url.searchParams.set('limit', '10');
    url.searchParams.set('country', 'BR');
    url.searchParams.set('lang', 'en_us');

    const res = await providerFetch(url.toString(), { headers: { Accept: 'application/json' } });
    if (!res.ok) return {};

    const data = (await res.json()) as { results?: ItunesSong[] };
    const song = data.results?.find((item) =>
      isSameTrack(query, { title: item.trackName, artist: item.artistName }),
    );
    if (!song) return {};

    return {
      title: song.trackName,
      artist: song.artistName,
      album: song.collectionName?.replace(/ - (Single|EP)$/i, ''),
      albumArtist: song.collectionArtistName ?? song.artistName,
      genre: song.primaryGenreName,
      year: song.releaseDate?.slice(0, 4),
      trackNumber: song.trackNumber ? String(song.trackNumber) : undefined,
    };
  },
};
