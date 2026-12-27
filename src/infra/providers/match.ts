import type { AudioTagFields } from '@/src/domain/audio-tags';
import { primaryArtist, sameTrack, searchableTitle } from '@/src/domain/track-match';
import type { MetadataLookupQuery } from '@/src/infra/providers/types';

/** Texto de busca: artista e título quando conhecidos; senão, o nome do arquivo. */
export function searchTerm(query: MetadataLookupQuery): string {
  const { title, artist } = query.hints;
  if (title) {
    return [artist && primaryArtist(artist), searchableTitle(title)].filter(Boolean).join(' ').trim();
  }
  return query.filenameHint?.trim() ?? '';
}

export function isSameTrack(query: MetadataLookupQuery, found: { title?: string; artist?: string }): boolean {
  return sameTrack(query.hints, found);
}

/** Descarta o resultado inteiro quando ele não é a faixa procurada. */
export function verified(query: MetadataLookupQuery, found: AudioTagFields): AudioTagFields {
  return isSameTrack(query, found) ? found : {};
}
