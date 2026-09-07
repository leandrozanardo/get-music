/**
 * Audio tag field model and fill-gaps merge (never overwrite non-empty).
 */

export type AudioTagFields = {
  title?: string;
  artist?: string;
  album?: string;
  albumArtist?: string;
  genre?: string;
  year?: string;
  trackNumber?: string;
  bpm?: string;
  key?: string;
  label?: string;
  comment?: string;
  hasArtwork?: boolean;
  /** Internal: remote cover URL to fetch when writing (not a tag frame). */
  artworkUrl?: string;
};

type AudioStringField =
  | 'title'
  | 'artist'
  | 'album'
  | 'albumArtist'
  | 'genre'
  | 'year'
  | 'trackNumber'
  | 'bpm'
  | 'key'
  | 'label'
  | 'comment';

const STRING_KEYS: AudioStringField[] = [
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
];

export function isEmptyField(value: string | undefined): boolean {
  return value === undefined || value.trim().length === 0;
}

export function mergeFillGaps(
  existing: AudioTagFields,
  incoming: AudioTagFields,
): AudioTagFields {
  const merged: AudioTagFields = { ...existing };

  for (const key of STRING_KEYS) {
    const current = existing[key];
    if (typeof current === 'string' && !isEmptyField(current)) {
      continue;
    }
    const next = incoming[key];
    if (typeof next === 'string' && !isEmptyField(next)) {
      merged[key] = next.trim();
    }
  }

  if (existing.hasArtwork === true) {
    merged.hasArtwork = true;
  } else if (incoming.hasArtwork === true) {
    merged.hasArtwork = true;
  }

  if (isEmptyField(existing.artworkUrl) && !isEmptyField(incoming.artworkUrl)) {
    merged.artworkUrl = incoming.artworkUrl!.trim();
  }

  return merged;
}

export function remainingGaps(existing: AudioTagFields): Array<keyof AudioTagFields> {
  const gaps: Array<keyof AudioTagFields> = [];

  for (const key of STRING_KEYS) {
    const value = existing[key];
    if (typeof value !== 'string' || isEmptyField(value)) {
      gaps.push(key);
    }
  }

  if (existing.hasArtwork !== true) {
    gaps.push('hasArtwork');
  }

  return gaps;
}
