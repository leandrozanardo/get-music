import fs from 'node:fs/promises';
import { parseFile } from 'music-metadata';
import { downloadSpotifyTrack } from '../src/application/download-spotify-track';

const URL = 'https://open.spotify.com/intl-pt/track/4cOdK2wGLETKBW3PvgPWqT';

async function main(): Promise<void> {
  console.log('[evidence] spotify-track start', URL);
  const { filePath, fileName } = await downloadSpotifyTrack(URL);
  const stats = await fs.stat(filePath);
  const { common, format } = await parseFile(filePath);

  console.log('[evidence] fileName', fileName);
  console.log('[evidence] size', stats.size);
  console.log('[evidence] title', common.title, '| artist', common.artist);
  console.log('[evidence] cover', common.picture?.length ?? 0, '| duration', format.duration);

  if (fileName !== 'Rick Astley - Never Gonna Give You Up.mp3') {
    throw new Error(`Unexpected name: ${fileName}`);
  }
  if (common.title !== 'Never Gonna Give You Up' || common.artist !== 'Rick Astley') {
    throw new Error('Tags do not match Spotify');
  }
  if (!common.picture?.length) {
    throw new Error('Missing cover art');
  }
  if (Math.abs((format.duration ?? 0) - 213.56) > 15) {
    throw new Error(`Duration far from Spotify: ${format.duration}`);
  }
  console.log('[evidence] album', common.album, '| genre', common.genre, '| year', common.year, '| label', common.label);
  console.log('EVIDENCE_OK');
}

main().catch((error: unknown) => {
  console.error('[evidence] FAILED', error);
  process.exit(1);
});
