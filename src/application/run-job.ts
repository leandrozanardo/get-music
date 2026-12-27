import { AppError } from '@/src/domain/errors';
import { LINK_PARSERS } from '@/src/domain/urls';
import { downloadSpotifyPlaylist } from '@/src/application/download-spotify-playlist';
import { downloadSpotifyTrack } from '@/src/application/download-spotify-track';
import { downloadYoutubePlaylist } from '@/src/application/download-youtube-playlist';
import { downloadYoutubeTrack } from '@/src/application/download-youtube-track';
import { enrichFolder } from '@/src/application/enrich-folder';
import { startJob, type JobOutput } from '@/src/infra/jobs/job-store';
import type { JobContext } from '@/src/application/job-context';

const DOWNLOADS = {
  'youtube-track': ['youtube', 'track'],
  'youtube-playlist': ['youtube', 'playlist'],
  'spotify-track': ['spotify', 'track'],
  'spotify-playlist': ['spotify', 'playlist'],
} as const;

const mp3 = ({ filePath, fileName }: { filePath: string; fileName: string }): JobOutput => ({
  file: { filePath, fileName, contentType: 'audio/mpeg' },
});
const zip = ({ zipPath, fileName }: { zipPath: string; fileName: string }): JobOutput => ({
  file: { filePath: zipPath, fileName, contentType: 'application/zip' },
});

const RUNNERS: Record<keyof typeof DOWNLOADS, (url: string, ctx: JobContext) => Promise<JobOutput>> = {
  'youtube-track': (url, ctx) => downloadYoutubeTrack(url, ctx).then(mp3),
  'youtube-playlist': (url, ctx) => downloadYoutubePlaylist(url, ctx).then(zip),
  'spotify-track': (url, ctx) => downloadSpotifyTrack(url, ctx).then(mp3),
  'spotify-playlist': (url, ctx) => downloadSpotifyPlaylist(url, ctx).then(zip),
};

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

/** Valida o pedido na hora (400) e agenda o job. */
export function startRequestedJob(body: Record<string, unknown>): string {
  const kind = text(body.kind);

  if (kind === 'metadata-enrich') {
    const rootDir = text(body.rootDir);
    if (!rootDir) {
      throw new AppError('Informe o caminho da pasta.', 'PATH_JAIL', 400);
    }
    return startJob(async (ctx) => ({ data: await enrichFolder(rootDir, { ctx }) }));
  }

  if (kind === 'track-version') {
    const url = text(body.url);
    LINK_PARSERS.youtube.track(url);
    const artist = text(body.artist);
    const title = text(body.title);
    return startJob((ctx) => downloadYoutubeTrack(url, ctx, artist && title ? { artist, title } : undefined).then(mp3));
  }

  if (!Object.hasOwn(DOWNLOADS, kind)) {
    throw new AppError('Tipo de download desconhecido.', 'INVALID_URL', 400);
  }
  const key = kind as keyof typeof DOWNLOADS;
  const [source, linkKind] = DOWNLOADS[key];
  const url = text(body.url);
  LINK_PARSERS[source][linkKind](url);

  return startJob((ctx) => RUNNERS[key](url, ctx));
}
