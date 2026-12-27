import type { AudioTagFields } from '@/src/domain/audio-tags';
import { searchableTitle } from '@/src/domain/track-match';
import type { MetadataProvider } from '@/src/infra/providers/types';
import { providerFetch } from '@/src/infra/providers/http';
import { isSameTrack, searchTerm } from '@/src/infra/providers/match';

type Release = { title?: string; date?: string; 'release-group'?: { id?: string } };
type Recording = {
  title?: string;
  'artist-credit'?: Array<{ name?: string; artist?: { name?: string } }>;
  releases?: Release[];
};

const quoted = (value: string) => `"${value.replace(/"/g, ' ')}"`;
const creditName = (recording: Recording) =>
  recording['artist-credit']?.map((credit) => credit.name ?? credit.artist?.name).filter(Boolean).join(', ');

export const musicbrainzProvider: MetadataProvider = {
  id: 'musicbrainz',
  order: 3,
  async lookup(query) {
    const { title, artist } = query.hints;
    const term =
      title && artist
        ? `recording:${quoted(searchableTitle(title))} AND artist:${quoted(artist)}`
        : searchTerm(query);
    if (!term) return {};

    const url = new URL('https://musicbrainz.org/ws/2/recording');
    url.searchParams.set('query', term);
    url.searchParams.set('fmt', 'json');
    url.searchParams.set('limit', '5');

    const res = await providerFetch(url.toString(), {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return {};

    const data = (await res.json()) as { recordings?: Recording[] };
    const rec = data.recordings?.find((item) =>
      isSameTrack(query, { title: item.title, artist: creditName(item) }),
    );
    if (!rec) return {};

    // O lançamento mais antigo com data é o original; os demais são relançamentos.
    const release =
      [...(rec.releases ?? [])].filter((item) => item.date).sort((a, b) => a.date!.localeCompare(b.date!))[0] ??
      rec.releases?.[0];
    const out: AudioTagFields = {
      title: rec.title,
      artist: creditName(rec),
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
