import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import NodeID3 from 'node-id3';
import { AppError } from '@/src/domain/errors';
import { isEmptyField, type AudioTagFields } from '@/src/domain/audio-tags';
import { readAudioTags } from '@/src/infra/tags/read-tags';

export type WriteTagsOptions = {
  /** Optional cover image bytes — only written when existing hasArtwork is false */
  artwork?: Buffer;
};

function pickGaps(
  existing: AudioTagFields,
  patch: AudioTagFields,
): AudioTagFields {
  const out: AudioTagFields = {};
  const keys = [
    'title',
    'artist',
    'album',
    'albumArtist',
    'genre',
    'year',
    'trackNumber',
    'bpm',
    'key',
    'label',
    'comment',
  ] as const;

  for (const key of keys) {
    const current = existing[key];
    if (typeof current === 'string' && !isEmptyField(current)) {
      continue;
    }
    const next = patch[key];
    if (typeof next === 'string' && !isEmptyField(next)) {
      out[key] = next.trim();
    }
  }

  return out;
}

async function writeMp3(filePath: string, gaps: AudioTagFields, artwork?: Buffer): Promise<void> {
  const tags: Record<string, string | { imageBuffer: Buffer }> = {};
  if (gaps.title) tags.title = gaps.title;
  if (gaps.artist) tags.artist = gaps.artist;
  if (gaps.album) tags.album = gaps.album;
  if (gaps.albumArtist) tags.performerInfo = gaps.albumArtist;
  if (gaps.genre) tags.genre = gaps.genre;
  if (gaps.year) tags.year = gaps.year;
  if (gaps.trackNumber) tags.trackNumber = gaps.trackNumber;
  if (gaps.bpm) tags.bpm = gaps.bpm;
  if (gaps.key) tags.initialKey = gaps.key;
  if (gaps.label) tags.publisher = gaps.label;
  if (gaps.comment) tags.comment = gaps.comment;
  if (artwork) {
    tags.image = { imageBuffer: artwork } as unknown as string;
  }

  const ok = NodeID3.update(tags as never, filePath);
  if (ok !== true) {
    throw new AppError('Failed to update MP3 tags', 'INTERNAL', 500);
  }
}

async function writeFlacFile(
  filePath: string,
  gaps: AudioTagFields,
  artwork?: Buffer,
): Promise<void> {
  const tagMap: Record<string, string> = {};
  if (gaps.title) tagMap.title = gaps.title;
  if (gaps.artist) tagMap.artist = gaps.artist;
  if (gaps.album) tagMap.album = gaps.album;
  if (gaps.albumArtist) tagMap.albumartist = gaps.albumArtist;
  if (gaps.genre) tagMap.genre = gaps.genre;
  if (gaps.year) tagMap.date = gaps.year;
  if (gaps.trackNumber) tagMap.tracknumber = gaps.trackNumber;
  if (gaps.bpm) tagMap.bpm = gaps.bpm;
  if (gaps.key) tagMap.initialkey = gaps.key;
  if (gaps.label) tagMap.label = gaps.label;
  if (gaps.comment) tagMap.comment = gaps.comment;

  const { writeFlacTags } = await import('flac-tagger');
  await writeFlacTags(
    {
      tagMap,
      ...(artwork ? { picture: { buffer: artwork } } : {}),
    },
    filePath,
  );
}

function runFfmpeg(args: string[]): Promise<{ status: number | null; stderr: string }> {
  return new Promise((resolve) => {
    const child = spawn('ffmpeg', args, { windowsHide: true });
    let stderr = '';
    child.stderr.on('data', (chunk: Buffer) => {
      stderr = (stderr + chunk.toString('utf8')).slice(-4000);
    });
    child.on('error', (error) => resolve({ status: null, stderr: error.message }));
    child.on('close', (status) => resolve({ status, stderr }));
  });
}

/**
 * Write M4A tags via ffmpeg stream copy (no audio re-encode).
 */
async function writeM4a(filePath: string, gaps: AudioTagFields): Promise<void> {
  const args = ['-y', '-i', filePath, '-c', 'copy', '-map_metadata', '0'];
  if (gaps.title) args.push('-metadata', `title=${gaps.title}`);
  if (gaps.artist) args.push('-metadata', `artist=${gaps.artist}`);
  if (gaps.album) args.push('-metadata', `album=${gaps.album}`);
  if (gaps.albumArtist) args.push('-metadata', `album_artist=${gaps.albumArtist}`);
  if (gaps.genre) args.push('-metadata', `genre=${gaps.genre}`);
  if (gaps.year) args.push('-metadata', `date=${gaps.year}`);
  if (gaps.trackNumber) args.push('-metadata', `track=${gaps.trackNumber}`);
  if (gaps.comment) args.push('-metadata', `comment=${gaps.comment}`);

  const tmp = `${filePath}.tagtmp.m4a`;
  args.push(tmp);

  const { status, stderr } = await runFfmpeg(args);
  if (status !== 0) {
    if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
    throw new AppError(
      `Falha do ffmpeg ao gravar tags M4A: ${stderr.slice(-200)}`,
      'INTERNAL',
      500,
    );
  }

  fs.renameSync(tmp, filePath);
}

/**
 * Apply only missing tag fields (fill-gaps). Never overwrites non-empty tags.
 * Does not re-encode audio bitstreams (MP3/FLAC tag editors; M4A uses -c copy).
 */
export async function writeAudioTagsFillGaps(
  filePath: string,
  patch: AudioTagFields,
  options: WriteTagsOptions = {},
): Promise<AudioTagFields> {
  const ext = path.extname(filePath).toLowerCase();
  if (ext !== '.mp3' && ext !== '.m4a' && ext !== '.flac') {
    throw new AppError(`Unsupported audio extension: ${ext}`, 'UNSUPPORTED_AUDIO', 400);
  }

  const existing = await readAudioTags(filePath);
  const gaps = pickGaps(existing, patch);
  const wantArt = existing.hasArtwork !== true && options.artwork && options.artwork.length > 0;

  const hasStringGaps = Object.keys(gaps).length > 0;
  if (!hasStringGaps && !wantArt) {
    return existing;
  }

  if (ext === '.mp3') {
    await writeMp3(filePath, gaps, wantArt ? options.artwork : undefined);
  } else if (ext === '.flac') {
    await writeFlacFile(filePath, gaps, wantArt ? options.artwork : undefined);
  } else {
    await writeM4a(filePath, gaps);
    // Artwork for m4a deferred when ffmpeg cover attach is complex — text tags only
  }

  return readAudioTags(filePath);
}

/** Remove a tag ID3v1 (últimos 128 bytes), onde o ffmpeg repete os dados do vídeo. */
function dropId3v1(filePath: string): void {
  const fd = fs.openSync(filePath, 'r+');
  try {
    const { size } = fs.fstatSync(fd);
    const marker = Buffer.alloc(3);
    if (size >= 128 && fs.readSync(fd, marker, 0, 3, size - 128) === 3 && marker.toString('latin1') === 'TAG') {
      fs.ftruncateSync(fd, size - 128);
    }
  } finally {
    fs.closeSync(fd);
  }
}

export type SourceTags = { title: string; artist: string; album?: string; year?: string };

/**
 * MP3 recém-baixado: regrava as tags só com o que veio da fonte, mais a capa embutida.
 * O resto que o yt-dlp grava é do vídeo, não da música (gênero "Music", ano do upload,
 * link no comentário) e, se ficasse, impediria o preenchimento com os dados certos.
 */
export function writeSourceTags(filePath: string, tags: SourceTags): void {
  dropId3v1(filePath);
  const { image } = NodeID3.read(filePath);
  const fresh = {
    title: tags.title,
    artist: tags.artist,
    ...(tags.album ? { album: tags.album } : {}),
    ...(tags.year ? { year: tags.year } : {}),
    ...(image ? { image } : {}),
  };
  if (NodeID3.write(fresh as never, filePath) !== true) {
    throw new AppError('Falha ao gravar as tags do MP3.', 'INTERNAL', 500);
  }
}
