import { pickReference, type TrackReference } from '@/src/domain/track-search';
import { providerFetch } from '@/src/infra/providers/http';

export type ReferenceSource = 'beatport' | 'deezer';
export type FoundReference = { reference: TrackReference | null; source?: ReferenceSource; beatportDown: boolean };

type BeatportTrack = {
  track_name?: string;
  mix_name?: string;
  length?: number;
  artists?: Array<{ artist_name?: string; artist_type_name?: string }>;
};

type DeezerTrack = {
  title?: string;
  title_short?: string;
  title_version?: string;
  duration?: number;
  artist?: { name?: string };
};

/** O Beatport distingue homônimos com o país: "FISHER (OZ)". */
const withoutCountry = (name: string) => name.replace(/\s*\([A-Z]{2,3}\)$/, '').trim();

export function parseBeatportSearch(html: string): TrackReference[] {
  const json = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/)?.[1];
  if (!json) throw new Error('Página do Beatport sem dados.');

  const page = JSON.parse(json) as {
    props?: { pageProps?: { dehydratedState?: { queries?: Array<{ state?: { data?: { data?: unknown } } }> } } };
  };
  const tracks = page.props?.pageProps?.dehydratedState?.queries
    ?.map((query) => query.state?.data?.data)
    .find(Array.isArray) as BeatportTrack[] | undefined;
  if (!tracks) throw new Error('Página do Beatport em formato desconhecido.');

  return tracks.flatMap((track) => {
    const credited = track.artists ?? [];
    const main = credited.filter((artist) => artist.artist_type_name !== 'Remixer');
    const artists = [
      ...new Set((main.length > 0 ? main : credited).map((artist) => withoutCountry(artist.artist_name ?? '')).filter(Boolean)),
    ];
    if (!track.track_name || artists.length === 0) return [];
    return [{ title: track.track_name.trim(), artists, version: track.mix_name || undefined, durationMs: track.length || undefined }];
  });
}

async function searchBeatport(query: string): Promise<TrackReference[]> {
  const res = await providerFetch(`https://www.beatport.com/search/tracks?q=${encodeURIComponent(query)}`);
  if (!res.ok) throw new Error(`Beatport respondeu ${res.status}.`);
  return parseBeatportSearch(await res.text());
}

async function searchDeezer(query: string): Promise<TrackReference[]> {
  const url = new URL('https://api.deezer.com/search');
  url.searchParams.set('q', query);
  url.searchParams.set('limit', '25');
  const res = await providerFetch(url.toString(), { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`Deezer respondeu ${res.status}.`);

  const { data = [] } = (await res.json()) as { data?: DeezerTrack[] };
  return data.flatMap((track) => {
    const title = track.title_short || track.title;
    if (!title || !track.artist?.name) return [];
    return [
      {
        title,
        artists: [track.artist.name],
        version: track.title_version?.replace(/^[([]|[)\]]$/g, '') || undefined,
        durationMs: track.duration ? track.duration * 1000 : undefined,
      },
    ];
  });
}

/** Beatport manda; o Deezer só entra se o Beatport falhar ou não conhecer a faixa. */
export async function findReference(query: string): Promise<FoundReference> {
  let beatportDown = false;
  try {
    const reference = pickReference(query, await searchBeatport(query));
    if (reference) return { reference, source: 'beatport', beatportDown };
  } catch {
    beatportDown = true;
  }

  try {
    const reference = pickReference(query, await searchDeezer(query));
    if (reference) return { reference, source: 'deezer', beatportDown };
  } catch {
    // Sem catálogo ainda dá para ordenar só com o YouTube.
  }
  return { reference: null, beatportDown };
}
