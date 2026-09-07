import type { AudioTagFields } from '@/src/domain/audio-tags';
import type { MetadataLookupQuery, MetadataProvider } from '@/src/infra/providers/types';
import { providerFetch } from '@/src/infra/providers/http';

function q(query: MetadataLookupQuery): string {
  return [query.hints.artist, query.hints.title, query.filenameHint].filter(Boolean).join(' ').trim();
}

async function spotifyToken(): Promise<string | null> {
  const id = process.env.SPOTIFY_CLIENT_ID;
  const secret = process.env.SPOTIFY_CLIENT_SECRET;
  if (!id || !secret) return null;

  const basic = Buffer.from(`${id}:${secret}`).toString('base64');
  const res = await providerFetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${basic}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: 'grant_type=client_credentials',
  });
  if (!res.ok) return null;
  const data = (await res.json()) as { access_token?: string };
  return data.access_token ?? null;
}

export const spotifyProvider: MetadataProvider = {
  id: 'spotify',
  order: 7,
  async lookup(query) {
    const term = q(query);
    if (!term) return {};

    const token = await spotifyToken();
    if (!token) return {};

    const url = new URL('https://api.spotify.com/v1/search');
    url.searchParams.set('q', term);
    url.searchParams.set('type', 'track');
    url.searchParams.set('limit', '1');

    const res = await providerFetch(url.toString(), {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return {};

    const data = (await res.json()) as {
      tracks?: {
        items?: Array<{
          name?: string;
          artists?: Array<{ name?: string }>;
          album?: { name?: string; release_date?: string; images?: Array<{ url?: string }> };
        }>;
      };
    };

    const track = data.tracks?.items?.[0];
    if (!track) return {};

    const out: AudioTagFields = {
      title: track.name,
      artist: track.artists?.map((a) => a.name).filter(Boolean).join(', '),
      album: track.album?.name,
      year: track.album?.release_date?.slice(0, 4),
      hasArtwork: Boolean(track.album?.images?.length),
    };
    return out;
  },
};
