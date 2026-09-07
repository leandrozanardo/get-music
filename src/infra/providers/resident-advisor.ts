import type { AudioTagFields } from '@/src/domain/audio-tags';
import type { MetadataLookupQuery, MetadataProvider } from '@/src/infra/providers/types';
import { providerFetch } from '@/src/infra/providers/http';

function q(query: MetadataLookupQuery): string {
  return [query.hints.artist, query.hints.title, query.filenameHint].filter(Boolean).join(' ').trim();
}

/** Last-resort editorial search — soft-fails often. */
export const residentAdvisorProvider: MetadataProvider = {
  id: 'resident-advisor',
  order: 8,
  async lookup(query) {
    const term = q(query);
    if (!term) return {};
    const url = `https://ra.co/search?term=${encodeURIComponent(term)}&type=track`;
    const res = await providerFetch(url);
    if (!res.ok) return {};
    const html = await res.text();
    const out: AudioTagFields = {};
    const title = html.match(/"name"\s*:\s*"([^"]+)"/);
    if (title?.[1]) out.title = title[1];
    return out;
  },
};
