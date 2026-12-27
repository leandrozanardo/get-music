import type { AudioTagFields } from '@/src/domain/audio-tags';
import { mergeFillGaps, remainingGaps } from '@/src/domain/audio-tags';
import type { MetadataProvider } from '@/src/infra/providers/types';
import { itunesProvider } from '@/src/infra/providers/itunes';
import { deezerProvider } from '@/src/infra/providers/deezer';
import { discogsProvider } from '@/src/infra/providers/discogs';
import { beatportProvider } from '@/src/infra/providers/beatport';
import { traxsourceProvider } from '@/src/infra/providers/traxsource';
import { junoProvider } from '@/src/infra/providers/juno';
import { musicbrainzProvider } from '@/src/infra/providers/musicbrainz';
import { bandcampProvider } from '@/src/infra/providers/bandcamp';
import { spotifyProvider } from '@/src/infra/providers/spotify';
import { residentAdvisorProvider } from '@/src/infra/providers/resident-advisor';

export type { MetadataProvider, MetadataLookupQuery } from '@/src/infra/providers/types';

/**
 * Ordem das fontes: primeiro os catálogos abertos, que respondem sem cadastro
 * (iTunes, Deezer, MusicBrainz); depois as que dependem de token ou de raspar página.
 */
export function providerCascade(): MetadataProvider[] {
  return [
    itunesProvider,
    deezerProvider,
    musicbrainzProvider,
    discogsProvider,
    beatportProvider,
    traxsourceProvider,
    junoProvider,
    bandcampProvider,
    spotifyProvider,
    residentAdvisorProvider,
  ];
}

export async function enrichTagsWithCascade(
  existing: AudioTagFields,
  filenameHint: string | undefined,
  providers: MetadataProvider[],
): Promise<{ merged: AudioTagFields; sourcesUsed: string[] }> {
  let merged: AudioTagFields = { ...existing };

  if (filenameHint?.includes(' - ')) {
    const [artistPart, ...titleParts] = filenameHint.split(' - ');
    const titlePart = titleParts.join(' - ').trim();
    merged = mergeFillGaps(merged, {
      artist: artistPart?.trim() || undefined,
      title: titlePart || undefined,
    });
  }

  const sourcesUsed: string[] = [];
  const ordered = [...providers].sort((a, b) => a.order - b.order);

  for (const provider of ordered) {
    const gaps = remainingGaps(merged);
    if (gaps.length === 0) {
      break;
    }

    try {
      const incoming = await provider.lookup({
        hints: merged,
        filenameHint,
        gaps,
      });
      const before = { ...merged };
      merged = mergeFillGaps(merged, incoming);
      const changed = gaps.some((key) => {
        if (key === 'hasArtwork') {
          return before.hasArtwork !== true && merged.hasArtwork === true;
        }
        return (before[key] as string | undefined) !== (merged[key] as string | undefined);
      });
      if (changed) {
        sourcesUsed.push(provider.id);
      }
    } catch {
      continue;
    }
  }

  return { merged, sourcesUsed };
}
