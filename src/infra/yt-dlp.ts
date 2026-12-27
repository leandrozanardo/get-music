import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { AppError } from '@/src/domain/errors';
import type { Candidate } from '@/src/domain/youtube-match';

export const PLAYLIST_LIMIT = 500;

const STDERR_LIMIT = 16_000;
const PROBE_TIMEOUT_MS = 3 * 60_000;
const DOWNLOAD_TIMEOUT_MS = 20 * 60_000;
const BASE_ARGS = [
  '--ignore-config',
  '--no-warnings',
  '--retries', '3',
  '--fragment-retries', '3',
  '--socket-timeout', '30',
];

type RunOptions = { signal?: AbortSignal; timeoutMs?: number };

export type MediaMeta = {
  id?: string;
  artist?: string | null;
  creator?: string | null;
  uploader?: string | null;
  channel?: string | null;
  track?: string | null;
  title?: string | null;
  fulltitle?: string | null;
  album?: string | null;
  /** Só existe quando o YouTube conhece a música (não é a data do upload). */
  release_year?: number | null;
};

export type PlaylistEntry = { id: string; title: string };

function cancelled(): AppError {
  return new AppError('Download cancelado.', 'CANCELLED', 499);
}

/** Encerra o yt-dlp e os filhos (ffmpeg). */
function killTree(child: ChildProcess): void {
  if (child.pid === undefined) {
    return;
  }
  if (process.platform === 'win32') {
    spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true }).on('error', () =>
      child.kill(),
    );
    return;
  }
  try {
    process.kill(-child.pid, 'SIGKILL');
  } catch {
    child.kill('SIGKILL');
  }
}

function mapYtDlpFailure(stderr: string, stdout: string): AppError {
  const combined = `${stderr}\n${stdout}`.toLowerCase();
  const has = (...terms: string[]) => terms.some((term) => combined.includes(term));

  if (has('http error 429', 'too many requests', 'not a bot')) {
    return new AppError('O YouTube bloqueou temporariamente os pedidos. Espere alguns minutos.', 'RATE_LIMITED', 429);
  }
  if (has('ffmpeg not found', 'ffprobe not found', 'ffprobe and ffmpeg not found')) {
    return new AppError('ffmpeg não encontrado. Instale o ffmpeg e coloque-o no PATH.', 'TOOL_MISSING', 500);
  }
  if (has('private video', 'video unavailable', 'has been removed', 'confirm your age', 'not available in your country', 'members-only', "channel's members", 'this video is not available')) {
    return new AppError('Vídeo indisponível (privado, removido ou restrito).', 'UNAVAILABLE', 404);
  }
  if (has('playlist does not exist', 'this playlist type is unviewable')) {
    return new AppError('Playlist não encontrada ou privada.', 'NOT_FOUND', 404);
  }
  if (has('no audio', 'no video', 'requested format is not available', 'no formats found', 'only images are available')) {
    return new AppError('O YouTube não entregou áudio para esse item.', 'NO_AUDIO', 404);
  }

  const lines = (stderr.trim() || stdout.trim()).split('\n');
  const detail = lines.findLast((line) => line.startsWith('ERROR')) ?? lines.at(-1) ?? '';
  return new AppError(
    detail ? `Falha no download: ${detail.slice(0, 300)}` : 'Falha no download.',
    'DOWNLOAD_FAILED',
    500,
  );
}

function runYtDlp(args: string[], { signal, timeoutMs = PROBE_TIMEOUT_MS }: RunOptions = {}): Promise<string> {
  if (signal?.aborted) {
    return Promise.reject(cancelled());
  }

  return new Promise((resolve, reject) => {
    const child = spawn('yt-dlp', [...BASE_ARGS, ...args], {
      windowsHide: true,
      shell: false,
      detached: process.platform !== 'win32',
      // Force UTF-8 so accented titles (é, ã, etc.) are not mangled on Windows.
      env: { ...process.env, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8' },
    });

    const stdout: Buffer[] = [];
    let stderr = '';
    let failure: AppError | null = null;

    const stop = (reason: AppError) => {
      failure = reason;
      killTree(child);
    };
    const onAbort = () => stop(cancelled());
    const timer = setTimeout(
      () => stop(new AppError('O download demorou demais e foi interrompido.', 'TIMEOUT', 504)),
      timeoutMs,
    );
    signal?.addEventListener('abort', onAbort, { once: true });

    const finish = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    };

    child.stdout?.on('data', (chunk: Buffer) => stdout.push(chunk));
    child.stderr?.on('data', (chunk: Buffer) => {
      stderr = (stderr + chunk.toString('utf8')).slice(-STDERR_LIMIT);
    });

    child.on('error', (error: NodeJS.ErrnoException) => {
      finish();
      reject(
        error.code === 'ENOENT'
          ? new AppError('yt-dlp não encontrado. Instale o yt-dlp e coloque-o no PATH.', 'TOOL_MISSING', 500)
          : error,
      );
    });

    child.on('close', (code) => {
      finish();
      const out = Buffer.concat(stdout).toString('utf8');
      if (failure) reject(failure);
      else if (code !== 0) reject(mapYtDlpFailure(stderr, out));
      else resolve(out);
    });
  });
}

function parseJson<T>(stdout: string): T {
  try {
    return JSON.parse(stdout) as T;
  } catch {
    throw new AppError('Resposta inválida do yt-dlp.', 'DOWNLOAD_FAILED', 500);
  }
}

/** Baixa um único vídeo como MP3 (melhor qualidade) em `<outDir>/<id>.mp3`. */
export async function downloadMp3(
  url: string,
  outDir: string,
  { signal }: { signal?: AbortSignal } = {},
): Promise<{ filePath: string; meta: MediaMeta }> {
  await fs.mkdir(outDir, { recursive: true });

  const run = (withThumbnail: boolean) =>
    runYtDlp(
      [
        '-f', 'bestaudio/best',
        '-x',
        '--audio-format', 'mp3',
        '--audio-quality', '0',
        '--no-playlist',
        '--embed-metadata',
        ...(withThumbnail ? ['--embed-thumbnail', '--convert-thumbnails', 'jpg'] : []),
        '-j',
        '--no-simulate',
        '--no-progress',
        // `%` no caminho seria lido como campo do template.
        '-o', path.join(outDir.replace(/%/g, '%%'), '%(id)s.%(ext)s'),
        '--',
        url,
      ],
      { signal, timeoutMs: DOWNLOAD_TIMEOUT_MS },
    );

  let stdout: string;
  try {
    stdout = await run(true);
  } catch (error) {
    // Capa com problema não deve derrubar o áudio.
    if (!(error instanceof AppError && /thumbnail/i.test(error.message))) throw error;
    stdout = await run(false);
  }

  const meta = parseJson<MediaMeta>(stdout.trim().split('\n').at(-1) ?? '');
  const filePath = path.join(outDir, `${meta.id}.mp3`);
  await fs.access(filePath).catch(() => {
    throw new AppError('O download terminou mas o MP3 não foi gerado.', 'DOWNLOAD_FAILED', 500);
  });

  return { filePath, meta };
}

type FlatEntry = {
  id?: string;
  title?: string | null;
  channel?: string | null;
  uploader?: string | null;
  duration?: number | null;
  channel_is_verified?: boolean | null;
  live_status?: string | null;
};

export async function searchCandidates(
  query: string,
  { limit = 8, signal }: { limit?: number; signal?: AbortSignal } = {},
): Promise<Candidate[]> {
  const stdout = await runYtDlp(['--flat-playlist', '-J', '--', `ytsearch${limit}:${query}`], { signal });
  const { entries = [] } = parseJson<{ entries?: FlatEntry[] }>(stdout);

  return entries
    .filter((entry): entry is FlatEntry & { id: string } => Boolean(entry.id))
    .map((entry) => ({
      id: entry.id,
      title: entry.title ?? '',
      channel: entry.channel ?? entry.uploader ?? undefined,
      durationSec: entry.duration ?? undefined,
      verified: entry.channel_is_verified ?? false,
      liveStatus: entry.live_status,
    }));
}

/** Título e itens da playlist numa única chamada. */
export async function listPlaylist(
  url: string,
  { signal }: { signal?: AbortSignal } = {},
): Promise<{ title: string; entries: PlaylistEntry[]; unavailable: number; truncated: boolean }> {
  const stdout = await runYtDlp(
    ['--flat-playlist', '--yes-playlist', '--playlist-end', String(PLAYLIST_LIMIT + 1), '-J', '--', url],
    { signal },
  );
  const data = parseJson<{ title?: string | null; entries?: Array<FlatEntry | null> }>(stdout);
  const all = data.entries ?? [];
  const listed = all.slice(0, PLAYLIST_LIMIT);

  const entries = listed
    .filter((entry): entry is FlatEntry & { id: string } =>
      Boolean(entry?.id) && !/^\[(private|deleted) video\]$/i.test(entry?.title ?? ''),
    )
    .map((entry) => ({ id: entry.id, title: entry.title?.trim() || entry.id }));

  return {
    title: data.title?.trim() || 'playlist',
    entries,
    unavailable: listed.length - entries.length,
    truncated: all.length > PLAYLIST_LIMIT,
  };
}
