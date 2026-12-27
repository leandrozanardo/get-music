import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import NodeID3 from 'node-id3';
import { afterEach, describe, expect, it } from 'vitest';
import { readAudioTags } from '@/src/infra/tags/read-tags';
import { writeAudioTagsFillGaps, writeSourceTags } from '@/src/infra/tags/write-tags';

const dir = path.join(process.cwd(), 'temp', 'test-cover');
const ffmpegOk = spawnSync('ffmpeg', ['-version']).status === 0;
const cover = (fill: number) => Buffer.from([0xff, 0xd8, 0xff, 0xe0, fill, fill, 0xff, 0xd9]);

function silentMp3(): string {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'a.mp3');
  spawnSync('ffmpeg', ['-y', '-f', 'lavfi', '-i', 'anullsrc', '-t', '0.2', file]);
  return file;
}

afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

describe.skipIf(!ffmpegOk)('capa: aba Metadados', () => {
  it('adiciona capa em MP3 baixado sem capa', async () => {
    const file = silentMp3();
    writeSourceTags(file, { title: 'T', artist: 'A' });

    await writeAudioTagsFillGaps(file, {}, { artwork: cover(1) });

    expect((await readAudioTags(file)).hasArtwork).toBe(true);
  });

  it('não troca capa existente, mesmo após regravar título e artista', async () => {
    const file = silentMp3();
    await writeAudioTagsFillGaps(file, {}, { artwork: cover(1) });
    writeSourceTags(file, { title: 'T', artist: 'A' });

    await writeAudioTagsFillGaps(file, {}, { artwork: cover(2) });

    const image = NodeID3.read(file).image as { imageBuffer: Buffer };
    expect(image.imageBuffer.equals(cover(1))).toBe(true);
  });
});
