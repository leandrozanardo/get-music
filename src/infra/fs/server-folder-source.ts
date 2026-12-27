import fs from 'node:fs';
import path from 'node:path';
import { assertInsideRoot } from '@/src/domain/path-jail';
import { AppError } from '@/src/domain/errors';

export type AudioExt = 'mp3' | 'm4a' | 'flac';

export type AudioFileRef = {
  absolutePath: string;
  relativePath: string;
  ext: AudioExt;
};

function toExt(name: string): AudioExt | null {
  const lower = name.toLowerCase();
  if (lower.endsWith('.mp3')) return 'mp3';
  if (lower.endsWith('.m4a')) return 'm4a';
  if (lower.endsWith('.flac')) return 'flac';
  return null;
}

/**
 * Recursively list audio files under rootDir. Path jail enforced on every entry.
 */
export async function listAudioFiles(rootDir: string): Promise<AudioFileRef[]> {
  const resolvedRoot = assertInsideRoot(rootDir, rootDir);
  if (!fs.statSync(resolvedRoot).isDirectory()) {
    throw new AppError('O caminho informado não é uma pasta.', 'PATH_JAIL', 400);
  }

  const results: AudioFileRef[] = [];

  async function walk(dir: string): Promise<void> {
    const entries = await fs.promises.readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      const absolutePath = path.join(dir, entry.name);
      assertInsideRoot(resolvedRoot, absolutePath);

      if (entry.isDirectory()) {
        await walk(absolutePath);
        continue;
      }
      if (!entry.isFile()) continue;

      const ext = toExt(entry.name);
      if (!ext) continue;

      results.push({
        absolutePath,
        relativePath: path.relative(resolvedRoot, absolutePath),
        ext,
      });
    }
  }

  await walk(resolvedRoot);
  return results.sort((a, b) => a.relativePath.localeCompare(b.relativePath));
}
