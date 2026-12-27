import type { AudioTagFields } from '@/src/domain/audio-tags';
import { readAudioTags } from '@/src/infra/tags/read-tags';
import { writeAudioTagsFillGaps } from '@/src/infra/tags/write-tags';
import { enrichTagsWithCascade, providerCascade } from '@/src/infra/providers/cascade';
import type { MetadataProvider } from '@/src/infra/providers/types';
import { providerFetch } from '@/src/infra/providers/http';

export type EnrichFileDeps = {
  providers?: MetadataProvider[];
  fetchArtwork?: (url: string) => Promise<Buffer | undefined>;
  readTags?: typeof readAudioTags;
  writeTags?: typeof writeAudioTagsFillGaps;
};

async function defaultFetchArtwork(url: string): Promise<Buffer | undefined> {
  try {
    const res = await providerFetch(url);
    if (!res.ok) return undefined;
    return Buffer.from(await res.arrayBuffer());
  } catch {
    return undefined;
  }
}

/** Preenche só as tags vazias de um arquivo. Nunca troca o que já existe. */
export async function enrichFile(
  absolutePath: string,
  filenameHint: string,
  deps: EnrichFileDeps = {},
): Promise<{ existing: AudioTagFields; written: AudioTagFields; sourcesUsed: string[] }> {
  const readTags = deps.readTags ?? readAudioTags;
  const writeTags = deps.writeTags ?? writeAudioTagsFillGaps;
  const fetchArtwork = deps.fetchArtwork ?? defaultFetchArtwork;

  const existing = await readTags(absolutePath);
  const { merged, sourcesUsed } = await enrichTagsWithCascade(
    existing,
    filenameHint,
    deps.providers ?? providerCascade(),
  );

  let artwork: Buffer | undefined;
  if (existing.hasArtwork !== true && merged.artworkUrl) {
    artwork = await fetchArtwork(merged.artworkUrl);
  }

  const written = await writeTags(absolutePath, merged, { artwork });
  return { existing, written, sourcesUsed };
}

/** Tempo máximo gasto por faixa consultando as fontes, antes de entregar como está. */
const DOWNLOAD_BUDGET_MS = 20_000;

/**
 * Completa gênero, álbum, ano etc. de uma faixa recém-baixada.
 * É um extra: se as fontes falharem, demorarem ou o job for cancelado,
 * o arquivo segue com as tags que já tem e o download não falha.
 */
export async function enrichDownloadedFile(
  filePath: string,
  filenameHint: string,
  options: { signal?: AbortSignal; budgetMs?: number; deps?: EnrichFileDeps } = {},
): Promise<void> {
  const deadline = Date.now() + (options.budgetMs ?? DOWNLOAD_BUDGET_MS);
  const spent = () => options.signal?.aborted === true || Date.now() > deadline;
  // Álbum, gênero e ano bastam: não vale consultar mais fontes por BPM ou gravadora.
  const enough = (tags: AudioTagFields) => Boolean(tags.album && tags.genre && tags.year);

  const providers = (options.deps?.providers ?? providerCascade()).map(
    (provider): MetadataProvider => ({
      id: provider.id,
      order: provider.order,
      lookup: (query) => (spent() || enough(query.hints) ? Promise.resolve({}) : provider.lookup(query)),
    }),
  );

  try {
    await enrichFile(filePath, filenameHint, { ...options.deps, providers });
  } catch {
    // O download vale mais que as tags extras.
  }
}
