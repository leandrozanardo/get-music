import fs from 'node:fs/promises';
import path from 'node:path';
import { AppError } from '@/src/domain/errors';
import { buildArtistTitleBase, resolveDownloadFileBase, uniqueFileName } from '@/src/domain/filename';
import { rankCandidates } from '@/src/domain/youtube-match';
import { enrichDownloadedFile } from '@/src/application/enrich-file';
import { writeSourceTags } from '@/src/infra/tags/write-tags';
import { buildYoutubeSearchQuery, type SpotifyTrack } from '@/src/infra/spotify-metadata';
import { downloadMp3, searchCandidates, type MediaMeta } from '@/src/infra/yt-dlp';

type ItemTarget = {
  /** Pasta exclusiva deste item: evita colisão entre downloads paralelos. */
  workDir: string;
  outDir: string;
  usedNames: Set<string>;
  signal?: AbortSignal;
};

export type KnownTrack = { artist: string; title: string };

export type DownloadedItem = { filePath: string; fileName: string };

const pick = (...values: Array<string | null | undefined>) =>
  values.find((value) => value && !/^(na|n\/a|null|none|unknown)?$/i.test(value.trim()))?.trim();

function describeVideo(meta: MediaMeta) {
  const channel = pick(meta.artist, meta.creator, meta.uploader, meta.channel)?.replace(/ - Topic$/, '');
  const title = pick(meta.track, meta.title, meta.fulltitle) ?? 'Unknown Title';
  const artist = channel ?? 'Unknown Artist';
  const [head, ...rest] = title.split(' - ');
  const album = pick(meta.album);
  const tags = {
    ...(rest.length > 0 ? { artist: head, title: rest.join(' - ') } : { artist, title }),
    ...(album ? { album } : {}),
    ...(meta.release_year ? { year: String(meta.release_year) } : {}),
  };

  return { fileBase: resolveDownloadFileBase(artist, title), tags };
}

async function moveTo(filePath: string, fileBase: string, target: ItemTarget): Promise<DownloadedItem> {
  await fs.mkdir(target.outDir, { recursive: true });
  const fileName = `${uniqueFileName(fileBase, target.usedNames)}.mp3`;
  const finalPath = path.join(target.outDir, fileName);
  await fs.rename(filePath, finalPath);
  return { filePath: finalPath, fileName };
}

/** `known`: nome já confirmado num catálogo; vale mais que o título do vídeo. */
export async function downloadYoutubeItem(
  url: string,
  target: ItemTarget,
  known?: KnownTrack,
): Promise<DownloadedItem> {
  const { filePath, meta } = await downloadMp3(url, target.workDir, { signal: target.signal });
  const { fileBase, tags } = known
    ? { fileBase: buildArtistTitleBase(known.artist, known.title), tags: known }
    : describeVideo(meta);
  writeSourceTags(filePath, tags);
  await enrichDownloadedFile(filePath, fileBase, { signal: target.signal });
  return moveTo(filePath, fileBase, target);
}

/** Busca no YouTube a versão oficial da faixa do Spotify e baixa. */
export async function downloadSpotifyItem(track: SpotifyTrack, target: ItemTarget): Promise<DownloadedItem> {
  const candidates = await searchCandidates(buildYoutubeSearchQuery(track), { signal: target.signal });
  const ranked = rankCandidates(track, candidates).slice(0, 2);
  let lastError: unknown = new AppError(
    'Nenhum resultado do YouTube corresponde a essa faixa.',
    'NOT_FOUND',
    404,
  );

  for (const candidate of ranked) {
    try {
      const { filePath } = await downloadMp3(`https://www.youtube.com/watch?v=${candidate.id}`, target.workDir, {
        signal: target.signal,
      });
      const fileBase = buildArtistTitleBase(track.artists, track.title);
      writeSourceTags(filePath, { title: track.title, artist: track.artists });
      await enrichDownloadedFile(filePath, fileBase, { signal: target.signal });
      return await moveTo(filePath, fileBase, target);
    } catch (error) {
      // Só vale tentar o próximo quando o problema é deste vídeo.
      if (!(error instanceof AppError && ['UNAVAILABLE', 'NO_AUDIO'].includes(error.code))) throw error;
      lastError = error;
    }
  }

  throw lastError;
}
