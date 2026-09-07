import type { AudioTagFields } from '@/src/domain/audio-tags';
import type { MetadataLookupQuery, MetadataProvider } from '@/src/infra/providers/types';
import { providerFetch } from '@/src/infra/providers/http';

function q(query: MetadataLookupQuery): string {
  return [query.hints.artist, query.hints.title, query.filenameHint].filter(Boolean).join(' ').trim();
}

export const musicbrainzProvider: MetadataProvider = {
  id: 'musicbrainz',
  order: 5,
  async lookup(query) {
    const term = q(query);
    if (!term) return {};

    const url = new URL('https://musicbrainz.org/ws/2/recording');
    url.searchParams.set('query', term);
    url.searchParams.set('fmt', 'json');
    url.searchParams.set('limit', '1');

    const res = await providerFetch(url.toString(), {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return {};

    const data = (await res.json()) as {
      recordings?: Array<{
        title?: string;
        'artist-credit'?: Array<{ name?: string; artist?: { name?: string } }>;
        releases?: Array<{
          title?: string;
          date?: string;
          'release-group'?: { id?: string };
        }>;
      }>;
    };

    const rec = data.recordings?.[0];
    if (!rec) return {};

    const artist =
      rec['artist-credit']?.[0]?.name ?? rec['artist-credit']?.[0]?.artist?.name;
    const release = rec.releases?.[0];
    const out: AudioTagFields = {
      title: rec.title,
      artist,
      album: release?.title,
      year: release?.date?.slice(0, 4),
    };

    if (query.gaps.includes('hasArtwork') && release?.['release-group']?.id) {
      const coverUrl = `https://coverartarchive.org/release-group/${release['release-group'].id}/front-250`;
      const coverRes = await providerFetch(coverUrl, { method: 'HEAD' });
      if (coverRes.ok) {
        out.hasArtwork = true;
        out.artworkUrl = coverUrl.replace('front-250', 'front');
      }
    }

    return out;
  },
};
