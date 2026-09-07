import type { AudioTagFields } from '@/src/domain/audio-tags';
import type { MetadataLookupQuery, MetadataProvider } from '@/src/infra/providers/types';
import { providerFetch } from '@/src/infra/providers/http';

function q(query: MetadataLookupQuery): string {
  return [query.hints.artist, query.hints.title, query.filenameHint].filter(Boolean).join(' ').trim();
}

export const bandcampProvider: MetadataProvider = {
  id: 'bandcamp',
  order: 6,
  async lookup(query) {
    const term = q(query);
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
    return out;
  },
};
