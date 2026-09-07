import type { AudioTagFields } from '@/src/domain/audio-tags';
import type { MetadataLookupQuery, MetadataProvider } from '@/src/infra/providers/types';
import { providerFetch } from '@/src/infra/providers/http';

function q(query: MetadataLookupQuery): string {
  return [query.hints.artist, query.hints.title, query.filenameHint].filter(Boolean).join(' ').trim();
}

export const junoProvider: MetadataProvider = {
  id: 'juno',
  order: 4,
  async lookup(query) {
    const term = q(query);
    if (!term) return {};
    const url = `https://www.junodownload.com/search/?q[all][0]=${encodeURIComponent(term)}`;
    const res = await providerFetch(url);
    if (!res.ok) return {};
    const html = await res.text();
    const out: AudioTagFields = {};
    const title = html.match(/class="juno-title"[^>]*>([^<]+)/i);
    const artist = html.match(/class="juno-artist"[^>]*>([^<]+)/i);
    if (title?.[1]) out.title = title[1].trim();
    if (artist?.[1]) out.artist = artist[1].trim();
    return out;
  },
};
