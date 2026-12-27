import type { AudioTagFields } from '@/src/domain/audio-tags';
import type { MetadataProvider } from '@/src/infra/providers/types';
import { providerFetch } from '@/src/infra/providers/http';
import { searchTerm, verified } from '@/src/infra/providers/match';

export const bandcampProvider: MetadataProvider = {
  id: 'bandcamp',
  order: 8,
  async lookup(query) {
    const term = searchTerm(query);
    if (!term) return {};
    // Bandcamp search hub — soft-fail friendly
    const url = `https://bandcamp.com/search?q=${encodeURIComponent(term)}`;
    const res = await providerFetch(url);
    if (!res.ok) return {};
    const html = await res.text();
    const out: AudioTagFields = {};
    const heading = html.match(/class="heading"\s*>\s*<a[^>]*>([^<]+)/i);
    const sub = html.match(/class="subhead"\s*>\s*([^<]+)/i);
    if (heading?.[1]) out.title = heading[1].trim();
    if (sub?.[1]) out.artist = sub[1].replace(/^by\s+/i, '').trim();
    return verified(query, out);
  },
};
