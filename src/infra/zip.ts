import { ZipArchive } from 'archiver';
import fs from 'node:fs';
import path from 'node:path';

type ZipOptions = {
  signal?: AbortSignal;
  extraFiles?: Array<{ name: string; content: string }>;
};

export async function zipDirectory(
  sourceDir: string,
  outZipPath: string,
  { signal, extraFiles = [] }: ZipOptions = {},
): Promise<void> {
  // Only pack audio files so the output zip itself is never re-included.
  const entries = await fs.promises.readdir(sourceDir, { withFileTypes: true });
  signal?.throwIfAborted();

  await new Promise<void>((resolve, reject) => {
    const output = fs.createWriteStream(outZipPath);
    // MP3 já é comprimido: apenas armazenar.
    const archive = new ZipArchive({ store: true });
    const onAbort = () => {
      archive.abort();
      output.destroy();
      reject(signal?.reason);
    };
    signal?.addEventListener('abort', onAbort, { once: true });

    output.on('close', () => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    });
    output.on('error', reject);
    archive.on('error', reject);
    archive.pipe(output);

    for (const entry of entries) {
      if (entry.isFile() && /\.(mp3|m4a|opus)$/i.test(entry.name)) {
        archive.file(path.join(sourceDir, entry.name), { name: entry.name });
      }
    }
    for (const file of extraFiles) {
      archive.append(file.content, { name: file.name });
    }

    void archive.finalize();
  });
}
