import { parseFile } from 'music-metadata';
import path from 'node:path';
import { AppError } from '@/src/domain/errors';
import type { AudioTagFields } from '@/src/domain/audio-tags';

function firstString(value: unknown): string | undefined {
  if (typeof value === 'string' && value.trim()) {
    return value.trim();
  }
  if (Array.isArray(value)) {
    const joined = value.filter((v) => typeof v === 'string' && v.trim()).join(', ');
    return joined || undefined;
  }
  return undefined;
}

/**
 * Read embedded tags from an audio file (mp3 / m4a / flac).
 */
export async function readAudioTags(filePath: string): Promise<AudioTagFields> {
  const ext = path.extname(filePath).toLowerCase();
  if (ext !== '.mp3' && ext !== '.m4a' && ext !== '.flac') {
    throw new AppError(`Unsupported audio extension: ${ext}`, 'UNSUPPORTED_AUDIO', 400);
  }

  const metadata = await parseFile(filePath);
  const common = metadata.common;

  return {
    title: firstString(common.title),
    artist: firstString(common.artist),
    album: firstString(common.album),
    albumArtist: firstString(common.albumartist),
    genre: firstString(common.genre),
    year: common.year !== undefined ? String(common.year) : firstString(common.date),
    trackNumber: common.track?.no !== undefined ? String(common.track.no) : undefined,
    bpm: common.bpm !== undefined ? String(common.bpm) : undefined,
    key: firstString((common as { key?: string }).key),
    label: firstString(common.label),
    comment: firstString(common.comment?.map((c) => (typeof c === 'string' ? c : c.text))),
    hasArtwork: Array.isArray(common.picture) && common.picture.length > 0,
  };
}
