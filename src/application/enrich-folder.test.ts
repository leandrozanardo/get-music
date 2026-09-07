import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { afterEach, describe, expect, it } from 'vitest';
import { enrichFolder } from '@/src/application/enrich-folder';
import type { MetadataProvider } from '@/src/infra/providers/types';
import { readAudioTags } from '@/src/infra/tags/read-tags';
import { AppError } from '@/src/domain/errors';

const tempDirs: string[] = [];
const ffmpegOk = spawnSync('ffmpeg', ['-version'], { encoding: 'utf8' }).status === 0;

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function makeSilentMp3(file: string): void {
  const result = spawnSync(
    'ffmpeg',
    ['-y', '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=mono', '-t', '0.15', file],
    { encoding: 'utf8' },
  );
  if (result.status !== 0) throw new Error(result.stderr);
}

describe.skipIf(!ffmpegOk)('enrichFolder', () => {
  it('fills empty genre from cascade without overwriting artist; continues on sibling error', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'enrich-'));
    tempDirs.push(root);

    const good = path.join(root, 'Amelie Lens - Track.mp3');
    makeSilentMp3(good);

    const { writeAudioTagsFillGaps } = await import('@/src/infra/tags/write-tags');
    await writeAudioTagsFillGaps(good, { artist: 'Amelie Lens' });

    const bad = path.join(root, 'broken.mp3');
    fs.writeFileSync(bad, 'not-an-mp3');

    const provider: MetadataProvider = {
      id: 'mock',
      order: 1,
      async lookup() {
        return { genre: 'Techno', title: 'Hypnotized', album: 'Exhale' };
      },
    };

    let readCount = 0;
    const { results } = await enrichFolder(root, {
      providers: [provider],
      readTags: async (filePath) => {
        readCount += 1;
        if (filePath.endsWith('broken.mp3')) {
          throw new AppError('boom', 'UNSUPPORTED_AUDIO', 400);
        }
        return readAudioTags(filePath);
      },
    });

    const goodResult = results.find((r) => r.relativePath.includes('Amelie'));
    const badResult = results.find((r) => r.relativePath.includes('broken'));

    expect(goodResult?.status).toBe('updated');
    expect(goodResult?.filledFields).toEqual(expect.arrayContaining(['genre', 'album']));
    expect(badResult?.status).toBe('error');
    expect(readCount).toBeGreaterThanOrEqual(2);

    const tags = await readAudioTags(good);
    expect(tags.artist).toBe('Amelie Lens');
    expect(tags.genre).toBe('Techno');
    // Filename hint already filled title as "Track" — must not be overwritten
    expect(tags.title).toBe('Track');
    expect(tags.album).toBe('Exhale');
  });
});
