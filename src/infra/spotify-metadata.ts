import { AppError } from '@/src/domain/errors';
import { parseSpotifyPlaylistUrl, parseSpotifyTrackUrl } from '@/src/domain/urls';

export type SpotifyTrack = {
  title: string;
  artists: string;
  durationMs?: number;
};

export type SpotifyPlaylist = {
  name: string;
  tracks: SpotifyTrack[];
  warnings: string[];
};

/** A página embed entrega no máximo esta quantidade de faixas. */
const EMBED_LIMIT = 100;
const UNKNOWN_ARTIST = 'Unknown Artist';
const FETCH_TIMEOUT_MS = 15_000;

type EmbedTrack = {
  title?: string;
  subtitle?: string;
  duration?: number;
};

type EmbedEntity = {
  name?: string;
  title?: string;
  duration?: number;
  artists?: Array<{ name?: string }>;
  trackList?: EmbedTrack[] | { items?: EmbedTrack[] };
};

type ApiTrack = {
  name?: string;
  duration_ms?: number;
  artists?: Array<{ name?: string }>;
};

export function buildYoutubeSearchQuery(track: SpotifyTrack): string {
  return track.artists === UNKNOWN_ARTIST ? track.title : `${track.artists} - ${track.title}`;
}

function toTrack(title?: string, artists?: string, durationMs?: number): SpotifyTrack | null {
  const cleanTitle = title?.trim();
  if (!cleanTitle) {
    return null;
  }
  return {
    title: cleanTitle,
    artists: artists?.replace(/\u00a0/g, ' ').trim() || UNKNOWN_ARTIST,
    ...(durationMs ? { durationMs } : {}),
  };
}

const compact = (tracks: Array<SpotifyTrack | null>) =>
  tracks.filter((track): track is SpotifyTrack => track !== null);

const joinArtists = (artists?: Array<{ name?: string }>) =>
  (artists ?? []).map((artist) => artist.name?.trim()).filter(Boolean).join(', ');

function uniqueTracks(tracks: SpotifyTrack[]): SpotifyTrack[] {
  const seen = new Map<string, SpotifyTrack>();
  for (const track of tracks) {
    const key = `${track.artists.toLowerCase()}::${track.title.toLowerCase()}`;
    if (!seen.has(key)) {
      seen.set(key, track);
    }
  }
  return [...seen.values()];
}

function decodeHtmlEntities(value: string): string {
  return value
    .replace(/&#x27;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function parseEntity(html: string): EmbedEntity | null {
  const match = html.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/);
  if (!match?.[1]) {
    return null;
  }
  try {
    const data = JSON.parse(match[1]) as {
      props?: { pageProps?: { state?: { data?: { entity?: EmbedEntity } } } };
    };
    return data.props?.pageProps?.state?.data?.entity ?? null;
  } catch {
    return null;
  }
}

function parseNextDataTracks(html: string): SpotifyTrack[] {
  const list = parseEntity(html)?.trackList;
  const items = Array.isArray(list) ? list : (list?.items ?? []);
  return compact(items.map((item) => toTrack(item.title, item.subtitle, item.duration)));
}

/** Fallback: recorta o array "trackList" respeitando colchetes dentro de strings. */
function parseEmbedTrackList(html: string): SpotifyTrack[] {
  const marker = '"trackList":';
  const markerAt = html.indexOf(`${marker}[`);
  if (markerAt < 0) {
    return [];
  }

  const arrayStart = markerAt + marker.length;
  let depth = 0;
  let inString = false;

  for (let i = arrayStart; i < html.length; i += 1) {
    const char = html[i];
    if (inString) {
      if (char === '\\') i += 1;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') inString = true;
    else if (char === '[') depth += 1;
    else if (char === ']') {
      depth -= 1;
      if (depth === 0) {
        try {
          const list = JSON.parse(html.slice(arrayStart, i + 1)) as EmbedTrack[];
          return compact(list.map((item) => toTrack(item.title, item.subtitle, item.duration)));
        } catch {
          return [];
        }
      }
    }
  }

  return [];
}

function parseAriaLabelTracks(html: string): SpotifyTrack[] {
  const matches = html.matchAll(/aria-label="([^"]+)"[^>]*data-testid="track-row"/gi);
  return compact(
    [...matches].map((match) => {
      const label = decodeHtmlEntities(match[1] ?? '').trim();
      // aria-label é "Título - Artista" ou só o título.
      const separator = label.lastIndexOf(' - ');
      return separator > 0
        ? toTrack(label.slice(0, separator), label.slice(separator + 3))
        : toTrack(label);
    }),
  );
}

function parseJsonLd(html: string): Array<{ name?: string; track?: Array<{ name?: string; byArtist?: { name?: string } }> }> {
  const blocks = html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi);
  return [...blocks].flatMap((match) => {
    try {
      const parsed = JSON.parse(match[1].trim());
      return Array.isArray(parsed) ? parsed : [parsed];
    } catch {
      return [];
    }
  });
}

function parseJsonLdTracks(html: string): SpotifyTrack[] {
  for (const block of parseJsonLd(html)) {
    const tracks = compact(
      (block.track ?? []).map((t) => (t.byArtist?.name ? toTrack(t.name, t.byArtist.name) : null)),
    );
    if (tracks.length > 0) {
      return tracks;
    }
  }
  return [];
}

function parseTracksFromHtml(html: string): SpotifyTrack[] {
  for (const parse of [parseNextDataTracks, parseEmbedTrackList, parseAriaLabelTracks, parseJsonLdTracks]) {
    const tracks = parse(html);
    if (tracks.length > 0) {
      return tracks;
    }
  }
  return [];
}

function parsePlaylistNameFromHtml(html: string): string | null {
  const entity = parseEntity(html);
  const fromData = (entity?.name ?? entity?.title)?.trim();
  if (fromData) {
    return fromData;
  }

  for (const block of parseJsonLd(html)) {
    if (block.name?.trim()) {
      return block.name.trim();
    }
  }

  const title = html.match(/<title>([^<]+)<\/title>/i)?.[1];
  const cleaned = title
    ?.replace(/\s*\|?\s*Spotify\s*$/i, '')
    .replace(/\s*-\s*playlist\s+by\s+.+$/i, '')
    .trim();
  return cleaned ? decodeHtmlEntities(cleaned) : null;
}

/** fetch com timeout e uma nova tentativa em falha de rede ou 5xx. */
async function request(url: string, init: RequestInit = {}, signal?: AbortSignal): Promise<Response | null> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    signal?.throwIfAborted();
    const timeout = AbortSignal.timeout(FETCH_TIMEOUT_MS);
    try {
      const response = await fetch(url, {
        ...init,
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      });
      if (response.ok || !(response.status >= 500)) {
        return response;
      }
    } catch {
      signal?.throwIfAborted();
    }
  }
  return null;
}

async function fetchText(url: string, signal?: AbortSignal): Promise<string | null> {
  const response = await request(
    url,
    {
      headers: {
        'User-Agent': 'get-music/0.1 (+https://localhost)',
        Accept: 'text/html,application/xhtml+xml',
      },
    },
    signal,
  );
  return response?.ok ? response.text() : null;
}

const hasCredentials = () =>
  Boolean(process.env.SPOTIFY_CLIENT_ID && process.env.SPOTIFY_CLIENT_SECRET);

async function fetchSpotifyAccessToken(signal?: AbortSignal): Promise<string> {
  const credentials = Buffer.from(
    `${process.env.SPOTIFY_CLIENT_ID}:${process.env.SPOTIFY_CLIENT_SECRET}`,
  ).toString('base64');

  const response = await request(
    'https://accounts.spotify.com/api/token',
    {
      method: 'POST',
      headers: {
        Authorization: `Basic ${credentials}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({ grant_type: 'client_credentials' }),
    },
    signal,
  );

  const payload = response?.ok ? ((await response.json()) as { access_token?: string }) : null;
  if (!payload?.access_token) {
    throw new AppError('Falha ao autenticar na API do Spotify. Confira as credenciais.', 'SPOTIFY_METADATA', 502);
  }
  return payload.access_token;
}

async function apiGet<T>(url: string, token: string, signal?: AbortSignal): Promise<T | null> {
  const response = await request(url, { headers: { Authorization: `Bearer ${token}` } }, signal);
  return response?.ok ? ((await response.json()) as T) : null;
}

const apiTrackToTrack = (track?: ApiTrack | null) =>
  track && joinArtists(track.artists)
    ? toTrack(track.name, joinArtists(track.artists), track.duration_ms)
    : null;

async function resolvePlaylistFromApi(
  playlistId: string,
  signal?: AbortSignal,
): Promise<{ name: string | null; tracks: SpotifyTrack[] }> {
  const token = await fetchSpotifyAccessToken(signal);
  const base = `https://api.spotify.com/v1/playlists/${playlistId}`;
  const meta = await apiGet<{ name?: string }>(base, token, signal);

  const tracks: SpotifyTrack[] = [];
  let nextUrl: string | null = `${base}/tracks?limit=100`;

  while (nextUrl) {
    const page: { items?: Array<{ track?: ApiTrack | null }>; next?: string | null } | null =
      await apiGet(nextUrl, token, signal);
    if (!page) {
      throw new AppError('Falha ao listar as faixas pela API do Spotify.', 'SPOTIFY_METADATA', 502);
    }
    tracks.push(...compact((page.items ?? []).map((item) => apiTrackToTrack(item.track))));
    nextUrl = page.next ?? null;
  }

  return { name: meta?.name?.trim() || null, tracks: uniqueTracks(tracks) };
}

async function resolvePlaylistFromPages(
  playlistId: string,
  signal?: AbortSignal,
): Promise<{ name: string | null; tracks: SpotifyTrack[]; total: number }> {
  for (const url of [
    `https://open.spotify.com/embed/playlist/${playlistId}`,
    `https://open.spotify.com/playlist/${playlistId}`,
  ]) {
    const html = await fetchText(url, signal);
    if (!html) {
      continue;
    }
    const tracks = parseTracksFromHtml(html);
    if (tracks.length > 0) {
      return { name: parsePlaylistNameFromHtml(html), tracks: uniqueTracks(tracks), total: tracks.length };
    }
  }
  return { name: null, tracks: [], total: 0 };
}

export async function resolveSpotifyPlaylist(
  playlistUrl: string,
  signal?: AbortSignal,
): Promise<SpotifyPlaylist> {
  const { playlistId } = parseSpotifyPlaylistUrl(playlistUrl);
  const pages = await resolvePlaylistFromPages(playlistId, signal);
  const warnings: string[] = [];
  const mayBeTruncated = pages.total >= EMBED_LIMIT;

  if (hasCredentials() && (pages.tracks.length === 0 || mayBeTruncated)) {
    try {
      const api = await resolvePlaylistFromApi(playlistId, signal);
      if (api.tracks.length > 0) {
        return { name: api.name || pages.name || 'spotify-playlist', tracks: api.tracks, warnings };
      }
    } catch (error) {
      // Sem faixas da página não há o que aproveitar.
      if (pages.tracks.length === 0) throw error;
      signal?.throwIfAborted();
    }
  }

  if (pages.tracks.length === 0) {
    throw new AppError(
      'Não consegui ler as faixas dessa playlist. Confira se ela é pública ou configure SPOTIFY_CLIENT_ID e SPOTIFY_CLIENT_SECRET em .env.local.',
      'SPOTIFY_METADATA',
      502,
    );
  }

  if (mayBeTruncated) {
    warnings.push(
      `Só foi possível ler as primeiras ${EMBED_LIMIT} faixas. Se a playlist for maior, configure as credenciais do Spotify em .env.local.`,
    );
  }

  return { name: pages.name || 'spotify-playlist', tracks: pages.tracks, warnings };
}

function metaContent(html: string, key: string): string | undefined {
  const value = html.match(new RegExp(`<meta (?:property|name)="${key}" content="([^"]*)"`, 'i'))?.[1];
  return value ? decodeHtmlEntities(value) : undefined;
}

export async function resolveSpotifyTrack(trackUrl: string, signal?: AbortSignal): Promise<SpotifyTrack> {
  const { trackId, canonicalUrl } = parseSpotifyTrackUrl(trackUrl);

  const embed = await fetchText(`https://open.spotify.com/embed/track/${trackId}`, signal);
  const entity = embed ? parseEntity(embed) : null;
  const fromEmbed =
    entity && joinArtists(entity.artists)
      ? toTrack(entity.name ?? entity.title, joinArtists(entity.artists), entity.duration)
      : null;
  if (fromEmbed) {
    return fromEmbed;
  }

  const page = await fetchText(canonicalUrl, signal);
  if (page) {
    const artists =
      metaContent(page, 'music:musician_description') ?? metaContent(page, 'og:description')?.split(' · ')[0];
    const seconds = Number(metaContent(page, 'music:duration'));
    const fromMeta = artists
      ? toTrack(metaContent(page, 'og:title'), artists, seconds ? seconds * 1000 : undefined)
      : null;
    if (fromMeta) {
      return fromMeta;
    }
  }

  if (hasCredentials()) {
    const token = await fetchSpotifyAccessToken(signal);
    const fromApi = apiTrackToTrack(
      await apiGet<ApiTrack>(`https://api.spotify.com/v1/tracks/${trackId}`, token, signal),
    );
    if (fromApi) {
      return fromApi;
    }
  }

  throw new AppError('Não consegui ler os dados dessa faixa do Spotify.', 'SPOTIFY_METADATA', 502);
}

export async function resolveSpotifyPlaylistTracks(playlistUrl: string): Promise<SpotifyTrack[]> {
  return (await resolveSpotifyPlaylist(playlistUrl)).tracks;
}
