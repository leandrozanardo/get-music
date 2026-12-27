import { AppError } from '@/src/domain/errors';

type ParsedUrl = {
  videoId: string;
  canonicalUrl: string;
};

type ParsedPlaylist = {
  playlistId: string;
  canonicalUrl: string;
};

export type LinkSource = 'youtube' | 'spotify';
export type LinkKind = 'track' | 'playlist';

const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const YT_PLAYLIST_ID = /^[A-Za-z0-9_-]{2,64}$/;
const SPOTIFY_ID = /^[A-Za-z0-9]{22}$/;
const YOUTUBE_HOSTS = ['youtube.com', 'youtu.be', 'm.youtube.com', 'music.youtube.com'];

function invalid(message: string): AppError {
  return new AppError(message, 'INVALID_URL');
}

function parseInputUrl(input: string): URL {
  const trimmed = input.trim();
  if (!trimmed) {
    throw invalid('Informe um link.');
  }

  try {
    return new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
  } catch {
    throw invalid('Link em formato inválido.');
  }
}

function normalizeHost(hostname: string): string {
  return hostname.replace(/^www\./, '').toLowerCase();
}

function parseYouTube(input: string): { url: URL; host: string } {
  const url = parseInputUrl(input);
  const host = normalizeHost(url.hostname);
  if (!YOUTUBE_HOSTS.includes(host)) {
    throw invalid('Esse link não é do YouTube.');
  }
  return { url, host };
}

function extractVideoId(url: URL, host: string): string | null {
  if (host === 'youtu.be') {
    return url.pathname.split('/')[1] || null;
  }
  const byPath = url.pathname.match(/^\/(?:shorts|embed|live)\/([^/]+)/);
  return byPath?.[1] ?? url.searchParams.get('v');
}

export function parseYouTubeTrackUrl(input: string): ParsedUrl {
  const { url, host } = parseYouTube(input);
  const videoId = extractVideoId(url, host);
  if (!videoId || !VIDEO_ID.test(videoId)) {
    throw invalid('Não encontrei o vídeo nesse link do YouTube.');
  }

  return { videoId, canonicalUrl: `https://www.youtube.com/watch?v=${videoId}` };
}

export function parseYouTubePlaylistUrl(input: string): ParsedPlaylist {
  const { url, host } = parseYouTube(input);
  const playlistId = url.searchParams.get('list');
  if (!playlistId || !YT_PLAYLIST_ID.test(playlistId)) {
    throw invalid('Não encontrei a playlist nesse link do YouTube.');
  }
  if (playlistId === 'WL' || playlistId === 'LL') {
    throw invalid('"Assistir mais tarde" e "Vídeos marcados com Gostei" são privadas. Use uma playlist pública ou não listada.');
  }

  // Mixes (RD...) só abrem a partir do vídeo semente.
  const videoId = extractVideoId(url, host);
  const canonicalUrl =
    playlistId.startsWith('RD') && videoId && VIDEO_ID.test(videoId)
      ? `https://www.youtube.com/watch?v=${videoId}&list=${playlistId}`
      : `https://www.youtube.com/playlist?list=${playlistId}`;

  return { playlistId, canonicalUrl };
}

function parseSpotifyId(input: string, kind: LinkKind): string {
  const label = kind === 'track' ? 'faixa' : 'playlist';
  const uri = input.trim().match(/^spotify:(track|playlist):([A-Za-z0-9]+)$/);
  let type: string | undefined = uri?.[1];
  let id: string | undefined = uri?.[2];

  if (!uri) {
    const url = parseInputUrl(input);
    const host = normalizeHost(url.hostname);
    if (host === 'spotify.link') {
      throw invalid(`Link curto não é suportado. Abra no Spotify e copie o link open.spotify.com da ${label}.`);
    }
    if (host !== 'open.spotify.com') {
      throw invalid('Esse link não é do Spotify.');
    }
    const segments = url.pathname.split('/').filter(Boolean);
    while (segments[0]?.startsWith('intl-') || segments[0] === 'embed') {
      segments.shift();
    }
    // Formato antigo: /user/{nome}/playlist/{id}
    if (segments[0] === 'user' && segments[2] === 'playlist') {
      segments.splice(0, 2);
    }
    [type, id] = segments;
  }

  if (type !== kind || !id || !SPOTIFY_ID.test(id)) {
    throw invalid(`Cole um link de ${label} do Spotify (open.spotify.com/${kind}/...).`);
  }

  return id;
}

export function parseSpotifyTrackUrl(input: string): { trackId: string; canonicalUrl: string } {
  const trackId = parseSpotifyId(input, 'track');
  return { trackId, canonicalUrl: `https://open.spotify.com/track/${trackId}` };
}

export function parseSpotifyPlaylistUrl(input: string): ParsedPlaylist {
  const playlistId = parseSpotifyId(input, 'playlist');
  return { playlistId, canonicalUrl: `https://open.spotify.com/playlist/${playlistId}` };
}

export const LINK_PARSERS: Record<LinkSource, Record<LinkKind, (input: string) => unknown>> = {
  youtube: { track: parseYouTubeTrackUrl, playlist: parseYouTubePlaylistUrl },
  spotify: { track: parseSpotifyTrackUrl, playlist: parseSpotifyPlaylistUrl },
};

export function fitsLink(input: string, source: LinkSource, kind: LinkKind): boolean {
  try {
    LINK_PARSERS[source][kind](input);
    return true;
  } catch {
    return false;
  }
}

/** Descobre origem e tipo do link. Link de vídeo com `list=` conta como faixa. */
export function detectLink(input: string): { source: LinkSource; kind: LinkKind } | null {
  for (const source of ['youtube', 'spotify'] as const) {
    for (const kind of ['track', 'playlist'] as const) {
      if (fitsLink(input, source, kind)) {
        return { source, kind };
      }
    }
  }
  return null;
}
