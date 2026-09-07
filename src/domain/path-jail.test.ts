import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { assertInsideRoot } from '@/src/domain/path-jail';
import { AppError } from '@/src/domain/errors';

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function makeTempRoot(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'path-jail-'));
  tempDirs.push(dir);
  return dir;
}

describe('assertInsideRoot', () => {
  it('allows files under root and nested subfolders', () => {
    const root = makeTempRoot();
    const nested = path.join(root, 'a', 'b');
    fs.mkdirSync(nested, { recursive: true });
    const file = path.join(nested, 'track.mp3');
    fs.writeFileSync(file, 'x');

    expect(assertInsideRoot(root, file)).toBe(fs.realpathSync(file));
  });

  it('rejects paths that escape the root via ..', () => {
    const root = makeTempRoot();
    const outside = path.join(root, '..', 'escape.mp3');

    expect(() => assertInsideRoot(root, outside)).toThrow(AppError);
    try {
      assertInsideRoot(root, outside);
    } catch (error) {
      expect(error).toBeInstanceOf(AppError);
      expect((error as AppError).code).toBe('PATH_JAIL');
    }
  });
});
