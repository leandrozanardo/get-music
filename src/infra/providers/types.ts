import type { AudioTagFields } from '@/src/domain/audio-tags';

export type MetadataLookupQuery = {
  hints: AudioTagFields;
  filenameHint?: string;
  gaps: Array<keyof AudioTagFields>;
};

export interface MetadataProvider {
  readonly id: string;
  readonly order: number;
  lookup(query: MetadataLookupQuery): Promise<AudioTagFields>;
}

export const PROVIDER_HOST_ALLOWLIST = [
  'itunes.apple.com',
  'api.deezer.com',
  'cdn-images.dzcdn.net',
  'e-cdns-images.dzcdn.net',
  'api.discogs.com',
  'musicbrainz.org',
  'coverartarchive.org',
  'api.spotify.com',
  'accounts.spotify.com',
  'www.beatport.com',
  'api.beatport.com',
  'www.traxsource.com',
  'www.junodownload.com',
  'bandcamp.com',
  'ra.co',
  'www.residentadvisor.net',
] as const;
