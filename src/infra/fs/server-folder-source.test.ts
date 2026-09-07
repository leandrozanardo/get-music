import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { listAudioFiles } from '@/src/infra/fs/server-folder-source';

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function makeRoot(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'folder-src-'));
  tempDirs.push(dir);
  return dir;
}

describe('listAudioFiles', () => {
  it('lists nested mp3/m4a/flac and skips other files', async () => {
    const root = makeRoot();
    fs.mkdirSync(path.join(root, 'sub'), { recursive: true });
    fs.writeFileSync(path.join(root, 'a.mp3'), 'x');
    fs.writeFileSync(path.join(root, 'sub', 'b.flac'), 'x');
    fs.writeFileSync(path.join(root, 'sub', 'c.m4a'), 'x');
    fs.writeFileSync(path.join(root, 'readme.txt'), 'nope');

    const files = await listAudioFiles(root);
    expect(files.map((f) => f.relativePath.replace(/\\/g, '/')).sort()).toEqual([
      'a.mp3',
      'sub/b.flac',
      'sub/c.m4a',
    ]);
  });

  it('rejects when root does not exist', async () => {
    await expect(listAudioFiles(path.join(os.tmpdir(), 'missing-root-xyz'))).rejects.toMatchObject({
      code: 'PATH_JAIL',
    });
  });
});
