import type { AudioTagFields } from '@/src/domain/audio-tags';
import { primaryArtist, searchableTitle } from '@/src/domain/track-match';
import type { MetadataProvider } from '@/src/infra/providers/types';
import { providerFetch } from '@/src/infra/providers/http';
import { isSameTrack, searchTerm } from '@/src/infra/providers/match';

type DeezerTrack = {
  title?: string;
  artist?: { name?: string };
  album?: { id?: number; title?: string };
};

type DeezerAlbum = {
  title?: string;
  release_date?: string;
  label?: string;
  cover_xl?: string;
  artist?: { name?: string };
  genres?: { data?: Array<{ name?: string }> };
};

const quoted = (value: string) => `"${value.replace(/"/g, ' ')}"`;

async function getJson<T>(url: string): Promise<T | undefined> {
  const res = await providerFetch(url, { headers: { Accept: 'application/json' } });
  return res.ok ? ((await res.json()) as T) : undefined;
}

/** Catálogo do Deezer: sem cadastro e com limite de uso folgado. */
export const deezerProvider: MetadataProvider = {
  id: 'deezer',
  order: 2,
  async lookup(query) {
    const { title, artist } = query.hints;
    const plain = searchTerm(query);
    if (!plain) return {};

    // Busca por campos primeiro (mais precisa); a busca livre acha o que ela perde.
    const terms =
      title && artist
        ? [`artist:${quoted(primaryArtist(artist))} track:${quoted(searchableTitle(title))}`, plain]
        : [plain];

    let track: DeezerTrack | undefined;
    for (const term of terms) {
      const search = new URL('https://api.deezer.com/search');
      search.searchParams.set('q', term);
      search.searchParams.set('limit', '10');

      const found = await getJson<{ data?: DeezerTrack[] }>(search.toString());
      track = found?.data?.find((item) => isSameTrack(query, { title: item.title, artist: item.artist?.name }));
      if (track) break;
    }
    if (!track) return {};

    const out: AudioTagFields = {
      title: track.title,
      artist: track.artist?.name,
      album: track.album?.title,
    };
    if (!track.album?.id) return out;

    // Gênero, data e gravadora ficam no álbum.
    const album = await getJson<DeezerAlbum>(`https://api.deezer.com/album/${track.album.id}`).catch(
      () => undefined,
    );
    if (!album) return out;

    out.albumArtist = album.artist?.name;
    out.genre = album.genres?.data?.[0]?.name;
    out.year = album.release_date?.slice(0, 4);
    out.label = album.label;
    if (query.gaps.includes('hasArtwork') && album.cover_xl) {
      out.hasArtwork = true;
      out.artworkUrl = album.cover_xl;
    }
    return out;
  },
};
