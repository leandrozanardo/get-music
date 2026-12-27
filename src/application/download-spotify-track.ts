import path from 'node:path';
import { parseSpotifyTrackUrl } from '@/src/domain/urls';
import { downloadSpotifyItem } from '@/src/application/download-item';
import { standaloneContext, type JobContext } from '@/src/application/job-context';
import { resolveSpotifyTrack } from '@/src/infra/spotify-metadata';

export async function downloadSpotifyTrack(
  url: string,
  ctx: JobContext = standaloneContext(),
): Promise<{ filePath: string; fileName: string }> {
  parseSpotifyTrackUrl(url);
  const jobDir = await ctx.createWorkDir('spotify-track');
  ctx.report({ total: 1, completed: 0, current: 'Lendo a faixa no Spotify' });
  const track = await resolveSpotifyTrack(url, ctx.signal);
  ctx.report({ current: `${track.artists} - ${track.title}` });
  const result = await downloadSpotifyItem(track, {
    workDir: path.join(jobDir, 'work'),
    outDir: jobDir,
    usedNames: new Set(),
    signal: ctx.signal,
  });
  ctx.report({ completed: 1 });
  return result;
}
