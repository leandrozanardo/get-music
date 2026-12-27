import path from 'node:path';
import { AppError } from '@/src/domain/errors';
import { remainingGaps } from '@/src/domain/audio-tags';
import { listAudioFiles } from '@/src/infra/fs/server-folder-source';
import type { readAudioTags } from '@/src/infra/tags/read-tags';
import type { writeAudioTagsFillGaps } from '@/src/infra/tags/write-tags';
import { providerCascade } from '@/src/infra/providers/cascade';
import type { MetadataProvider } from '@/src/infra/providers/types';
import { enrichFile } from '@/src/application/enrich-file';
import type { JobContext } from '@/src/application/job-context';

export type EnrichFileResult = {
  relativePath: string;
  status: 'unchanged' | 'updated' | 'unmatched' | 'error';
  filledFields: string[];
  sourcesUsed: string[];
  errorMessage?: string;
};

export type EnrichFolderDeps = {
  providers?: MetadataProvider[];
  fetchArtwork?: (url: string) => Promise<Buffer | undefined>;
  readTags?: typeof readAudioTags;
  writeTags?: typeof writeAudioTagsFillGaps;
  listFiles?: typeof listAudioFiles;
  /** Progresso e cancelamento quando roda como job. */
  ctx?: JobContext;
};

function diffFilled(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
): string[] {
  const keys = [
    'title',
    'artist',
    'album',
    'albumArtist',
    'genre',
    'year',
    'trackNumber',
    'bpm',
    'key',
    'label',
    'comment',
    'hasArtwork',
  ];
  return keys.filter((k) => before[k] !== after[k] && after[k] !== undefined && after[k] !== '');
}

/**
 * Enrich all audio files under rootDir (fill-gaps only). Per-file errors do not abort the batch.
 */
export async function enrichFolder(
  rootDir: string,
  deps: EnrichFolderDeps = {},
): Promise<{ results: EnrichFileResult[] }> {
  if (!rootDir?.trim()) {
    throw new AppError('Informe o caminho da pasta.', 'PATH_JAIL', 400);
  }

  const providers = deps.providers ?? providerCascade();
  const listFiles = deps.listFiles ?? listAudioFiles;
  const results: EnrichFileResult[] = [];

  const files = await listFiles(rootDir);
  if (files.length === 0) {
    throw new AppError('Nenhum MP3, M4A ou FLAC nessa pasta.', 'EMPTY_FOLDER', 404);
  }

  deps.ctx?.report({ total: files.length, completed: 0 });

  for (const file of files) {
    deps.ctx?.signal?.throwIfAborted();
    deps.ctx?.report({ completed: results.length, current: file.relativePath });
    try {
      const { existing, written, sourcesUsed } = await enrichFile(
        file.absolutePath,
        path.parse(file.relativePath).name,
        { providers, fetchArtwork: deps.fetchArtwork, readTags: deps.readTags, writeTags: deps.writeTags },
      );
      const beforeGaps = remainingGaps(existing);
      const filledFields = diffFilled(
        existing as unknown as Record<string, unknown>,
        written as unknown as Record<string, unknown>,
      );

      if (filledFields.length === 0 && beforeGaps.length === remainingGaps(written).length) {
        const stillEmpty = remainingGaps(written).filter((g) => g !== 'hasArtwork' || !written.hasArtwork);
        results.push({
          relativePath: file.relativePath,
          status: stillEmpty.length === beforeGaps.length ? 'unmatched' : 'unchanged',
          filledFields: [],
          sourcesUsed,
        });
      } else if (filledFields.length === 0) {
        results.push({
          relativePath: file.relativePath,
          status: 'unchanged',
          filledFields: [],
          sourcesUsed,
        });
      } else {
        results.push({
          relativePath: file.relativePath,
          status: 'updated',
          filledFields,
          sourcesUsed,
        });
      }
    } catch (error) {
      results.push({
        relativePath: file.relativePath,
        status: 'error',
        filledFields: [],
        sourcesUsed: [],
        errorMessage: error instanceof Error ? error.message : 'Unknown error',
      });
    }
  }

  deps.ctx?.report({ completed: results.length });
  return { results };
}
