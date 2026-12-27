/**
 * Busca por nome: escolhe a faixa de referência num catálogo e ordena os vídeos
 * do YouTube com a original primeiro. Outras versões ficam, mas abaixo e com rótulo.
 */
import { coreTitle, hasTerm, normalize, type Candidate } from '@/src/domain/youtube-match';

export type TrackReference = {
  title: string;
  artists: string[];
  /** "Extended Mix", "ARTBAT Remix"... */
  version?: string;
  durationMs?: number;
};

export type TrackVersion = {
  id: string;
  title: string;
  channel?: string;
  durationSec?: number;
  /** É a gravação procurada (a original, ou o remix quando o pedido é um remix). */
  main: boolean;
  label?: string;
  /** Nome limpo do catálogo, só quando a gravação foi confirmada. */
  tags?: { artist: string; title: string };
};

export const MAX_VERSIONS = 5;
/** Reenvios da mesma gravação não podem tomar o lugar das outras versões. */
const MAX_MAIN = 3;
const MAX_DURATION_SEC = 20 * 60;

/** A ordem importa: "Remix (Live)" é ao vivo. */
const VARIANTS: Array<{ label: string; terms: string[] }> = [
  { label: 'Ao vivo', terms: ['live', 'ao vivo', 'en vivo', 'orchestral', 'orchestra', 'symphony', 'tomorrowland', 'coachella', 'glastonbury', 'boiler room', 'performance', 'performed'] },
  { label: 'Karaokê', terms: ['karaoke'] },
  { label: 'Cover', terms: ['cover', 'tribute'] },
  { label: 'Velocidade alterada', terms: ['sped up', 'slowed', 'nightcore', 'speed up'] },
  { label: 'Efeito', terms: ['8d', 'reverb', 'bass boosted'] },
  { label: 'Instrumental', terms: ['instrumental'] },
  { label: 'Acústico', terms: ['acoustic', 'acustico', 'unplugged', 'piano', 'pianoforte'] },
  { label: 'Mashup', terms: ['mashup', 'vs'] },
  { label: 'Remix', terms: ['remix', 'rmx', 'rework', 'bootleg', 'flip', 'edit', 'vip', 'dub'] },
  { label: 'Outro conteúdo', terms: ['reaction', 'tutorial', 'how to', 'hour', 'hours', 'hora', 'horas', 'playlist', 'best songs'] },
];

/** Cortes da própria original: não contam como outra versão. */
const OWN_EDITS = /\b(radio|extended|original|single|album|club)( (mix|edit|version))?\b/g;

/** Notas entre parênteses que não mudam a gravação. */
const HARMLESS_NOTE =
  /^(official|oficial|video|videoclipe|clipe|clip|music|audio|lyrics?|letra|legendado|visuali[sz]er|remaster(ed|izado)?|explicit|clean|mono|stereo|hd|hq|uhd|4k|radio|extended|original|single|album|club|mix|edit|version|versao|full|\d{4})$/;

/** "(at Electric Castle 2025)": nota desconhecida, provavelmente outra gravação. */
function hasUnknownNote(title: string, wanted: string): boolean {
  const asked = normalize(wanted);
  return [...title.matchAll(/[([]([^)\]]*)[)\]]/g)]
    .map((match) => normalize(match[1]).trim())
    .filter((note) => !/^(feat|ft|featuring|with|prod)\b/.test(note))
    .some((note) => note.split(' ').some((word) => word && !HARMLESS_NOTE.test(word) && !hasTerm(asked, word)));
}

const tokensOf = (value: string) =>
  normalize(value)
    .split(' ')
    .filter((token) => token && !['feat', 'ft', 'featuring'].includes(token));

/** Distância de edição limitada a `max`. */
function within(a: string, b: string, max: number): boolean {
  if (Math.abs(a.length - b.length) > max) return false;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const next = [i];
    for (let j = 1; j <= b.length; j += 1) {
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    row = next;
  }
  return row[b.length] <= max;
}

/** Como `coverage`, mas aceita erro de digitação em palavras de 4 letras ou mais. */
function typedCoverage(tokens: string[], text: string): number {
  const words = text.trim().split(' ');
  const found = tokens.filter(
    (token) =>
      hasTerm(text, token) ||
      (token.length >= 4 && words.some((word) => word.length >= 4 && within(token, word, token.length >= 8 ? 2 : 1))),
  );
  return tokens.length === 0 ? 0 : found.length / tokens.length;
}

const isRadioEdit = (text: string) => hasTerm(normalize(text), 'radio');

function coverage(tokens: string[], text: string): number {
  return tokens.length === 0 ? 0 : tokens.filter((token) => hasTerm(text, token)).length / tokens.length;
}

/** Rótulo da versão, ignorando termos que já fazem parte do que foi pedido. */
function variantLabel(text: string, wanted = ''): string | undefined {
  const clean = normalize(normalize(text).replace(OWN_EDITS, ' '));
  const asked = normalize(wanted);
  return VARIANTS.find(({ terms }) => terms.some((term) => hasTerm(clean, term) && !hasTerm(asked, term)))?.label;
}

const referenceText = (ref: TrackReference) => `${ref.title} ${ref.version ?? ''}`;

/** A faixa do catálogo que corresponde ao texto digitado, preferindo a original. */
export function pickReference(query: string, references: TrackReference[]): TrackReference | null {
  const wanted = normalize(query);
  const queryTokens = tokensOf(query);

  const matches = references
    .map((ref, index) => ({
      ref,
      index,
      found: typedCoverage(queryTokens, normalize(`${referenceText(ref)} ${ref.artists.join(' ')}`)),
      named: typedCoverage(tokensOf(coreTitle(ref.title)), wanted),
      radio: isRadioEdit(referenceText(ref)) && !isRadioEdit(query) ? 1 : 0,
      variant: variantLabel(`${referenceText(ref)} ${ref.artists.join(' ')}`, query) ? 1 : 0,
    }))
    .filter(({ found, named }) => found >= 0.8 && named >= 0.6)
    .sort((a, b) => a.variant - b.variant || b.found - a.found || b.named - a.named || a.radio - b.radio || a.index - b.index);

  return matches[0]?.ref ?? null;
}

/** Texto para procurar no YouTube. */
export function youtubeQuery(query: string, reference: TrackReference | null): string {
  if (!reference) return query;
  const version = variantLabel(referenceText(reference)) ? reference.version : undefined;
  return [reference.artists.slice(0, 2).join(' '), reference.title, version].filter(Boolean).join(' ');
}

export function rankVersions(
  query: string,
  reference: TrackReference | null,
  candidates: Candidate[],
): TrackVersion[] {
  const wanted = reference ? `${query} ${referenceText(reference)} ${reference.artists.join(' ')}` : query;
  const artists = (reference?.artists ?? []).map((name) => normalize(name).trim()).filter(Boolean);
  const titleTokens = tokensOf(reference ? coreTitle(reference.title) : query);
  const referenceVariant = reference ? variantLabel(referenceText(reference)) : undefined;
  const versionTokens = referenceVariant ? tokensOf(reference?.version ?? '') : [];
  // A duração de um Radio Edit não serve para reconhecer a versão completa.
  const trustDuration = !reference || !isRadioEdit(referenceText(reference)) || isRadioEdit(query);

  const ranked = candidates.flatMap((candidate, index) => {
    if (candidate.liveStatus === 'is_live' || candidate.liveStatus === 'is_upcoming') return [];
    if ((candidate.durationSec ?? 0) > MAX_DURATION_SEC) return [];

    const title = normalize(candidate.title);
    const channel = normalize(candidate.channel ?? '');
    const everything = normalize(`${candidate.title} ${candidate.channel ?? ''}`);
    const named = reference ? coverage(titleTokens, title) : typedCoverage(titleTokens, everything);
    if (named < 0.6) return [];

    const channelName = channel.replace(/ (topic|official|oficial|vevo) $/, ' ').trim();
    const artistChannel = artists.some(
      (name) => channelName === name || channelName.replace(/ /g, '') === `${name.replace(/ /g, '')}vevo`,
    );
    if (reference && !artistChannel && !artists.some((name) => hasTerm(everything, name))) return [];

    const variant = variantLabel(candidate.title, wanted);
    const drift =
      trustDuration && reference?.durationMs && candidate.durationSec
        ? Math.abs(candidate.durationSec - reference.durationMs / 1000)
        : Infinity;
    const main =
      reference !== null &&
      !variant &&
      !hasUnknownNote(candidate.title, wanted) &&
      named === 1 &&
      (versionTokens.length === 0 || coverage(versionTokens, title) >= 0.6) &&
      (artistChannel || drift <= 8);

    let score = named * 30 + typedCoverage(tokensOf(query), everything) * 20;
    if (artistChannel) score += hasTerm(channel, 'topic') ? 35 : 25;
    if (drift <= 3) score += 30;
    else if (drift <= 8) score += 20;
    else if (drift <= 15) score += 8;
    if (candidate.verified) score += 5;
    if (hasTerm(title, 'official audio')) score += 10;
    // Sem catálogo, "oficial" é o melhor sinal de que é a original.
    if (!reference && / (official|oficial|topic|vevo) /.test(everything)) score += 15;
    if (isRadioEdit(candidate.title) && !isRadioEdit(query)) score -= 40;

    const version: TrackVersion = {
      id: candidate.id,
      title: candidate.title,
      channel: candidate.channel,
      durationSec: candidate.durationSec,
      main,
      label: main ? (referenceVariant ?? (isRadioEdit(candidate.title) ? 'Radio Edit' : 'Original')) : (variant ?? variantLabel(candidate.title)),
      ...(main && reference
        ? {
            tags: {
              artist: reference.artists.join(', '),
              title:
                referenceVariant && reference.version && !hasTerm(normalize(reference.title), normalize(reference.version).trim())
                  ? `${reference.title} (${reference.version})`
                  : reference.title,
            },
          }
        : {}),
    };
    return [{ version, score, index, tier: main ? 0 : variant ? 2 : 1 }];
  });

  ranked.sort((a, b) => a.tier - b.tier || b.score - a.score || a.index - b.index);
  const mains = ranked.filter(({ tier }) => tier === 0);
  const others = ranked.filter(({ tier }) => tier !== 0);
  const keep = Math.max(MAX_MAIN, MAX_VERSIONS - others.length);

  return [...mains.slice(0, keep), ...others]
    .slice(0, MAX_VERSIONS)
    .map(({ version }) => version);
}
