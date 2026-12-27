import type { AudioTagFields } from '@/src/domain/audio-tags';
import type { MetadataProvider } from '@/src/infra/providers/types';
import { providerFetch } from '@/src/infra/providers/http';
import { searchTerm, verified } from '@/src/infra/providers/match';

export const traxsourceProvider: MetadataProvider = {
  id: 'traxsource',
  order: 6,
  async lookup(query) {
    const term = searchTerm(query);
    if (!term) return {};
    const url = `https://www.traxsource.com/search?term=${encodeURIComponent(term)}`;
    const res = await providerFetch(url);
    if (!res.ok) return {};
    const html = await res.text();
    const out: AudioTagFields = {};
    const title = html.match(/class="title"[^>]*>\s*<a[^>]*>([^<]+)/i);
    const artist = html.match(/class="artist"[^>]*>\s*<a[^>]*>([^<]+)/i);
    if (title?.[1]) out.title = title[1].trim();
    if (artist?.[1]) out.artist = artist[1].trim();
    return verified(query, out);
  },
};
