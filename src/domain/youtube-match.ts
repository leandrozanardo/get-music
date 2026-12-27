/**
 * Escolhe, entre os resultados da busca do YouTube, o que corresponde à faixa oficial.
 */

export type Candidate = {
  id: string;
  title: string;
  channel?: string;
  durationSec?: number;
  verified?: boolean;
  liveStatus?: string | null;
};

export type TargetTrack = {
  title: string;
  artists: string;
  durationMs?: number;
};

/** Termos que indicam outra versão — só valem se a própria faixa também os tiver. */
const VARIANT_TERMS = [
  'live', 'ao vivo', 'cover', 'karaoke', 'remix', 'sped up', 'slowed', '8d',
  'instrumental', 'nightcore', 'reverb', 'reaction', 'tutorial',
];

const MIN_SCORE = 40;

export function normalize(value: string): string {
  return ` ${value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()} `;
}

export const hasTerm = (haystack: string, term: string) => haystack.includes(` ${term} `);

/** Título sem "(feat. ...)", "[...]" e sufixos como " - Remastered 2011". */
export function coreTitle(title: string): string {
  return title.replace(/[([][^)\]]*[)\]]/g, ' ').split(' - ')[0].trim() || title;
}

function score(track: TargetTrack, candidate: Candidate): number | null {
  if (candidate.liveStatus === 'is_live' || candidate.liveStatus === 'is_upcoming') {
    return null;
  }

  const wanted = normalize(`${track.title} ${track.artists}`);
  const title = normalize(candidate.title);
  const channel = normalize(candidate.channel ?? '');

  if (VARIANT_TERMS.some((term) => hasTerm(title, term) && !hasTerm(wanted, term))) {
    return null;
  }

  const tokens = normalize(coreTitle(track.title)).trim().split(' ').filter(Boolean);
  const coverage = tokens.filter((token) => hasTerm(title, token)).length / (tokens.length || 1);
  if (coverage < 0.6) {
    return null;
  }

  const artists = track.artists
    .split(/,|&/)
    .map((name) => normalize(name).trim())
    .filter((name) => name && name !== 'unknown artist');
  const channelName = channel.replace(/ (topic|official|vevo) $/, ' ').trim();
  const artistChannel = artists.includes(channelName);
  const artistMentioned = artists.some((name) => hasTerm(title, name) || hasTerm(channel, name));

  let total = coverage * 30;
  if (artistMentioned || artistChannel) total += 20;
  if (artistChannel) total += hasTerm(channel, 'topic') ? 30 : 20;
  if (candidate.verified) total += 5;
  if (hasTerm(title, 'official audio')) total += 10;
  if (hasTerm(wanted, 'remix') && !hasTerm(title, 'remix')) total -= 40;

  if (track.durationMs && candidate.durationSec) {
    const diff = Math.abs(candidate.durationSec - track.durationMs / 1000);
    if (diff > 45) return null;
    if (diff <= 3) total += 40;
    else if (diff <= 8) total += 25;
    else if (diff <= 15) total += 10;
    else total -= 20;
  } else if (!artistMentioned && !artistChannel) {
    return null;
  }

  return total;
}

/** Candidatos aceitáveis, do melhor para o pior. */
export function rankCandidates(track: TargetTrack, candidates: Candidate[]): Candidate[] {
  return candidates
    .map((candidate, index) => ({ candidate, value: score(track, candidate), index }))
    .filter((entry): entry is typeof entry & { value: number } => entry.value !== null)
    .filter((entry) => entry.value >= MIN_SCORE)
    .sort((a, b) => b.value - a.value || a.index - b.index)
    .map((entry) => entry.candidate);
}

export function pickBestCandidate(track: TargetTrack, candidates: Candidate[]): Candidate | null {
  return rankCandidates(track, candidates)[0] ?? null;
}
