import type { AudioTagFields } from '@/src/domain/audio-tags';
import type { MetadataProvider } from '@/src/infra/providers/types';
import { providerFetch } from '@/src/infra/providers/http';
import { searchTerm, verified } from '@/src/infra/providers/match';

export const discogsProvider: MetadataProvider = {
  id: 'discogs',
  order: 4,
  async lookup(query) {
    const q = searchTerm(query);
    if (!q) return {};

    const token = process.env.DISCOGS_TOKEN;
    const url = new URL('https://api.discogs.com/database/search');
    url.searchParams.set('q', q);
    url.searchParams.set('type', 'release');
    url.searchParams.set('per_page', '1');

    const headers: Record<string, string> = {
      Accept: 'application/json',
    };
    if (token) {
      headers.Authorization = `Discogs token=${token}`;
    }

    const res = await providerFetch(url.toString(), { headers });
    if (!res.ok) return {};

    const data = (await res.json()) as {
      results?: Array<{
        title?: string;
        year?: string | number;
        genre?: string[];
        label?: string[];
        style?: string[];
      }>;
    };

    const hit = data.results?.[0];
    if (!hit) return {};

    const titleParts = (hit.title ?? '').split(' - ');
    const artist = titleParts.length > 1 ? titleParts[0]?.trim() : undefined;
    const title = titleParts.length > 1 ? titleParts.slice(1).join(' - ').trim() : hit.title;

    const out: AudioTagFields = {
      artist,
      title,
      year: hit.year !== undefined ? String(hit.year) : undefined,
      genre: hit.style?.[0] ?? hit.genre?.[0],
      label: hit.label?.[0],
    };
    return verified(query, out);
  },
};
