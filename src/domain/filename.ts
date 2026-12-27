/**
 * Windows-safe filename helpers for downloaded audio.
 */

const INVALID_FS_CHARS = /[<>:"/\\|?*\u0000-\u001f]/g;
const RESERVED_NAMES = /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i;
const MAX_LENGTH = 150;

function trimToLength(input: string): string {
  return Array.from(input).slice(0, MAX_LENGTH).join('').replace(/[. ]+$/g, '').trim();
}

export function sanitizeFilename(input: string): string {
  const cleaned = trimToLength(
    input
      .normalize('NFC')
      .replace(INVALID_FS_CHARS, '')
      .replace(/\s+/g, ' ')
      .trim(),
  );

  if (!cleaned) {
    return 'untitled';
  }
  return RESERVED_NAMES.test(cleaned) ? `_${cleaned}` : cleaned;
}

export function buildArtistTitleBase(
  artist: string | undefined | null,
  title: string | undefined | null,
): string {
  const safeArtist = sanitizeFilename((artist ?? '').trim() || 'Unknown Artist');
  const safeTitle = sanitizeFilename((title ?? '').trim() || 'Unknown Title');
  return trimToLength(`${safeArtist} - ${safeTitle}`);
}

/**
 * Prefer a YouTube title that already embeds "Artist - Song".
 * Otherwise compose Artist - Title from metadata fields.
 */
export function resolveDownloadFileBase(
  artist: string | undefined | null,
  title: string | undefined | null,
): string {
  const rawTitle = (title ?? '').trim();
  if (rawTitle.includes(' - ')) {
    return sanitizeFilename(rawTitle);
  }

  return buildArtistTitleBase(artist, title);
}

/** Reserva um nome ainda não usado (comparação sem diferenciar maiúsculas). */
export function uniqueFileName(base: string, used: Set<string>): string {
  let candidate = base;
  for (let n = 2; used.has(candidate.toLowerCase()); n += 1) {
    candidate = `${base} (${n})`;
  }
  used.add(candidate.toLowerCase());
  return candidate;
}

/**
 * ZIP base name = exact playlist title from the source (YouTube/Spotify).
 * Only sanitize filesystem-illegal characters; do not rewrite SEO titles.
 */
export function formatPlaylistZipBase(playlistTitle: string): string {
  const cleaned = sanitizeFilename(playlistTitle);
  return cleaned === 'untitled' ? 'playlist' : cleaned;
}
