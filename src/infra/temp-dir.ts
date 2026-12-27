import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

export const ROOT = path.join(process.cwd(), 'temp');

/** Prefixos de pastas criadas por downloads; só elas podem ser varridas. */
const JOB_PREFIXES = ['yt-track-', 'yt-playlist-', 'spotify-track-', 'spotify-playlist-'];
const STALE_AFTER_MS = 6 * 60 * 60_000;

export function ensureTempRoot(): void {
  if (!fs.existsSync(ROOT)) {
    fs.mkdirSync(ROOT, { recursive: true });
  }
}

export async function createJobDir(prefix: string): Promise<string> {
  ensureTempRoot();
  const jobDir = path.join(ROOT, `${prefix}-${randomUUID()}`);
  await fs.promises.mkdir(jobDir, { recursive: true });
  return jobDir;
}

export async function removeJobDir(dir: string): Promise<void> {
  if (path.dirname(path.resolve(dir)) !== ROOT) {
    return;
  }
  // No Windows um arquivo ainda aberto bloqueia a remoção; a varredura tenta depois.
  await fs.promises.rm(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 300 }).catch(() => undefined);
}

export async function sweepStaleJobDirs(keep: Set<string> = new Set()): Promise<void> {
  const entries = await fs.promises.readdir(ROOT, { withFileTypes: true }).catch(() => []);
  for (const entry of entries) {
    const dir = path.join(ROOT, entry.name);
    if (!entry.isDirectory() || keep.has(dir) || !JOB_PREFIXES.some((p) => entry.name.startsWith(p))) {
      continue;
    }
    const stat = await fs.promises.stat(dir).catch(() => null);
    if (stat && Date.now() - stat.mtimeMs > STALE_AFTER_MS) {
      await removeJobDir(dir);
    }
  }
}
