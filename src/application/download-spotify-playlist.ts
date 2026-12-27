import { parseSpotifyPlaylistUrl } from '@/src/domain/urls';
import { downloadCollection } from '@/src/application/download-collection';
import { downloadSpotifyItem } from '@/src/application/download-item';
import { standaloneContext, type JobContext } from '@/src/application/job-context';
import { resolveSpotifyPlaylist } from '@/src/infra/spotify-metadata';

export async function downloadSpotifyPlaylist(
  url: string,
  ctx: JobContext = standaloneContext(),
): Promise<{ zipPath: string; fileName: string }> {
  parseSpotifyPlaylistUrl(url);
  const jobDir = await ctx.createWorkDir('spotify-playlist');
  ctx.report({ current: 'Lendo a playlist no Spotify' });
  const { name, tracks, warnings } = await resolveSpotifyPlaylist(url, ctx.signal);
  warnings.forEach((warning) => ctx.addWarning(warning));

  return downloadCollection({
    ctx,
    jobDir,
    name,
    items: tracks,
    label: (track) => `${track.artists} - ${track.title}`,
    download: (track, workDir, outDir, usedNames) =>
      downloadSpotifyItem(track, { workDir, outDir, usedNames, signal: ctx.signal }),
  });
}
