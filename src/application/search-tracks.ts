import { AppError } from '@/src/domain/errors';
import { rankVersions, youtubeQuery, type TrackVersion } from '@/src/domain/track-search';
import { findReference, type ReferenceSource } from '@/src/infra/track-reference';
import { searchCandidates } from '@/src/infra/yt-dlp';

const MAX_QUERY = 200;

export type TrackSearchResult = {
  reference: { artist: string; title: string; source: ReferenceSource } | null;
  beatportDown: boolean;
  versions: TrackVersion[];
};

/** Acha a faixa pelo nome: catálogo diz qual é a original, YouTube fornece o áudio. */
export async function searchTracks(input: string, signal?: AbortSignal): Promise<TrackSearchResult> {
  const query = input.replace(/\s+/g, ' ').trim();
  if (query.length < 2) throw new AppError('Digite o nome da música.', 'INVALID_URL', 400);
  if (query.length > MAX_QUERY) throw new AppError('Nome longo demais. Use só artista e título.', 'INVALID_URL', 400);

  const { reference, source, beatportDown } = await findReference(query);
  const candidates = await searchCandidates(youtubeQuery(query, reference), { limit: 15, signal });

  const versions = rankVersions(query, reference, candidates);
  if (reference && source && versions.length > 0) {
    return {
      reference: { artist: reference.artists.join(', '), title: reference.title, source },
      beatportDown,
      versions,
    };
  }
  // A referência não rendeu nada no YouTube: vale o texto como foi digitado.
  return {
    reference: null,
    beatportDown,
    versions: reference
      ? rankVersions(query, null, await searchCandidates(query, { limit: 15, signal }))
      : versions,
  };
}
