import { parseYouTubePlaylistUrl } from '@/src/domain/urls';
import { downloadCollection } from '@/src/application/download-collection';
import { downloadYoutubeItem } from '@/src/application/download-item';
import { standaloneContext, type JobContext } from '@/src/application/job-context';
import { listPlaylist, PLAYLIST_LIMIT } from '@/src/infra/yt-dlp';

export async function downloadYoutubePlaylist(
  url: string,
  ctx: JobContext = standaloneContext(),
): Promise<{ zipPath: string; fileName: string }> {
  const { canonicalUrl } = parseYouTubePlaylistUrl(url);
  const jobDir = await ctx.createWorkDir('yt-playlist');
  ctx.report({ current: 'Lendo a playlist' });
  const playlist = await listPlaylist(canonicalUrl, { signal: ctx.signal });
  if (playlist.truncated) {
    ctx.addWarning(`Playlist muito grande: baixando apenas os primeiros ${PLAYLIST_LIMIT} vídeos.`);
  }
  if (playlist.unavailable > 0) {
    ctx.addWarning(`${playlist.unavailable} vídeo(s) privado(s) ou removido(s) ficaram de fora.`);
  }

  return downloadCollection({
    ctx,
    jobDir,
    name: playlist.title,
    items: playlist.entries,
    label: (entry) => entry.title,
    download: (entry, workDir, outDir, usedNames) =>
      downloadYoutubeItem(`https://www.youtube.com/watch?v=${entry.id}`, {
        workDir,
        outDir,
        usedNames,
        signal: ctx.signal,
      }),
  });
}
