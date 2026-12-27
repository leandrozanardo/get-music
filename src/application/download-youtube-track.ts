import path from 'node:path';
import { parseYouTubeTrackUrl } from '@/src/domain/urls';
import { downloadYoutubeItem, type KnownTrack } from '@/src/application/download-item';
import { standaloneContext, type JobContext } from '@/src/application/job-context';

export async function downloadYoutubeTrack(
  url: string,
  ctx: JobContext = standaloneContext(),
  known?: KnownTrack,
): Promise<{ filePath: string; fileName: string }> {
  const { canonicalUrl } = parseYouTubeTrackUrl(url);
  const jobDir = await ctx.createWorkDir('yt-track');
  ctx.report({ total: 1, completed: 0, current: 'Baixando do YouTube' });
  const result = await downloadYoutubeItem(canonicalUrl, {
    workDir: path.join(jobDir, 'work'),
    outDir: jobDir,
    usedNames: new Set(),
    signal: ctx.signal,
  }, known);
  ctx.report({ completed: 1 });
  return result;
}
