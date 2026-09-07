import type { AudioTagFields } from '@/src/domain/audio-tags';
import type { MetadataLookupQuery, MetadataProvider } from '@/src/infra/providers/types';
import { providerFetch } from '@/src/infra/providers/http';

function q(query: MetadataLookupQuery): string {
  return [query.hints.artist, query.hints.title, query.filenameHint].filter(Boolean).join(' ').trim();
}

/** Best-effort Beatport HTML search — soft-fails when blocked. */
export const beatportProvider: MetadataProvider = {
  id: 'beatport',
  order: 2,
  async lookup(query) {
    const term = q(query);
    if (!term) return {};

    const url = `https://www.beatport.com/search?q=${encodeURIComponent(term)}`;
    const res = await providerFetch(url);
    if (!res.ok) return {};
    const html = await res.text();

    const out: AudioTagFields = {};
    const titleMatch = html.match(/"track_name"\s*:\s*"([^"]+)"/i) ?? html.match(/"name"\s*:\s*"([^"]+)"/);
    const artistMatch = html.match(/"artist_name"\s*:\s*"([^"]+)"/i);
    const genreMatch = html.match(/"genre_name"\s*:\s*"([^"]+)"/i);
    const bpmMatch = html.match(/"bpm"\s*:\s*(\d+)/i);
    const keyMatch = html.match(/"key_name"\s*:\s*"([^"]+)"/i);

    if (titleMatch?.[1]) out.title = titleMatch[1];
    if (artistMatch?.[1]) out.artist = artistMatch[1];
    if (genreMatch?.[1]) out.genre = genreMatch[1];
    if (bpmMatch?.[1]) out.bpm = bpmMatch[1];
    if (keyMatch?.[1]) out.key = keyMatch[1];
    return out;
  },
};
