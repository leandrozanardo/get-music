import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { afterEach, describe, expect, it } from 'vitest';
import { readAudioTags } from '@/src/infra/tags/read-tags';
import { writeAudioTagsFillGaps } from '@/src/infra/tags/write-tags';

const tempDirs: string[] = [];
const ffmpegProbe = spawnSync('ffmpeg', ['-version'], { encoding: 'utf8' });
const ffmpegOk = ffmpegProbe.status === 0;

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function tempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tags-'));
  tempDirs.push(dir);
  return dir;
}

function makeSilent(outPath: string, format: 'mp3' | 'flac' | 'm4a'): void {
  const args =
    format === 'm4a'
      ? ['-y', '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=mono', '-t', '0.2', '-c:a', 'aac', outPath]
      : [
          '-y',
          '-f',
          'lavfi',
          '-i',
          'anullsrc=r=44100:cl=mono',
          '-t',
          '0.2',
          outPath,
        ];

  const result = spawnSync('ffmpeg', args, { encoding: 'utf8' });
  if (result.status !== 0) {
    throw new Error(`ffmpeg fixture failed: ${result.stderr}`);
  }
}

describe.skipIf(!ffmpegOk)('readAudioTags / writeAudioTagsFillGaps', () => {
  it('fills empty title on mp3 without changing existing artist', async () => {
    const dir = tempDir();
    const file = path.join(dir, 'track.mp3');
    makeSilent(file, 'mp3');

    await writeAudioTagsFillGaps(file, { artist: 'Amelie Lens' });
    const before = await readAudioTags(file);
    expect(before.artist).toBe('Amelie Lens');

    const sizeBefore = fs.statSync(file).size;
    await writeAudioTagsFillGaps(file, {
      artist: 'Wrong',
      title: 'Hypnotized',
      genre: 'Techno',
    });

    const after = await readAudioTags(file);
    expect(after.artist).toBe('Amelie Lens');
    expect(after.title).toBe('Hypnotized');
    expect(after.genre).toBe('Techno');

    const sizeAfter = fs.statSync(file).size;
    // Tag growth only — file should not shrink (no re-encode wipe)
    expect(sizeAfter).toBeGreaterThanOrEqual(sizeBefore - 64);
  });

  it('reads and fill-gaps flac', async () => {
    const dir = tempDir();
    const file = path.join(dir, 'track.flac');
    makeSilent(file, 'flac');

    await writeAudioTagsFillGaps(file, { title: 'Flac Title', genre: 'House' });
    const tags = await readAudioTags(file);
    expect(tags.title).toBe('Flac Title');
    expect(tags.genre).toBe('House');
  });

  it('reads and fill-gaps m4a via stream copy', async () => {
    const dir = tempDir();
    const file = path.join(dir, 'track.m4a');
    makeSilent(file, 'm4a');

    await writeAudioTagsFillGaps(file, { artist: 'DJ Koze', title: 'Pick Up' });
    const tags = await readAudioTags(file);
    expect(tags.artist).toBe('DJ Koze');
    expect(tags.title).toBe('Pick Up');
  });

  it('rejects unsupported extensions', async () => {
    await expect(readAudioTags('x.wav')).rejects.toMatchObject({ code: 'UNSUPPORTED_AUDIO' });
  });
});
