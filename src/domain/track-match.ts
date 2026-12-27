/**
 * Confere se um resultado de busca é mesmo a faixa procurada.
 * Sem isso, a primeira resposta de uma fonte vira tag, certa ou errada.
 */

export type TrackIdentity = { title?: string; artist?: string };

const REMIX_WORDS = /\b(remix|rework|bootleg|dub|vip|edit|mix|version|versao)\b/;
const NOISE_WORDS =
  /\b(original|radio|extended|club|single|album|official|video|audio|lyrics?|lyric video|visualizer|remaster(ed)?|explicit|clean|mono|stereo|hd|hq|4k|mix|edit|version|versao|\d{4})\b/g;

function normalize(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/** Trechos entre parênteses/colchetes e o sufixo depois de " - ". */
function sideNotes(title: string): string[] {
  const bracketed = [...title.matchAll(/[([]([^)\]]*)[)\]]/g)].map((match) => match[1]);
  const [, ...suffixes] = title.replace(/[([][^)\]]*[)\]]/g, ' ').split(' - ');
  return [...bracketed, ...suffixes];
}

/** Título sem notas laterais nem "feat. Fulano". */
function coreTitle(title: string): string {
  const core = title
    .replace(/[([][^)\]]*[)\]]/g, ' ')
    .split(' - ')[0]
    .replace(/\b(feat|ft|featuring)\b\.?.*$/i, ' ');
  return normalize(core);
}

/**
 * O que distingue uma versão de outra: "Purple Disco Machine Remix" sim,
 * "Official Video", "Remastered 2011" ou "Original Mix" não.
 */
function versionTag(title: string): string {
  return sideNotes(title)
    .map(normalize)
    .filter((note) => REMIX_WORDS.test(note))
    .map((note) => note.replace(NOISE_WORDS, ' ').replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .sort()
    .join(' | ');
}

const ARTIST_SEPARATOR = /[,;&]|\s+(?:feat|ft|featuring|x|vs)\.?\s+/i;

function artistNames(artist: string): string[] {
  return artist.split(ARTIST_SEPARATOR).map(normalize).filter(Boolean);
}

/** Primeiro nome de "A, B & C": buscas com todos os nomes costumam não achar nada. */
export function primaryArtist(artist: string): string {
  return artist.split(ARTIST_SEPARATOR)[0].trim() || artist;
}

const containsPhrase = (haystack: string, phrase: string) => ` ${haystack} `.includes(` ${phrase} `);

function sameArtist(wanted: string, found: string): boolean {
  const wantedAll = normalize(wanted);
  const foundAll = normalize(found);
  return (
    artistNames(wanted).some((name) => containsPhrase(foundAll, name)) ||
    artistNames(found).some((name) => containsPhrase(wantedAll, name))
  );
}

/** Verdadeiro só quando título, versão e artista batem. Na dúvida, falso. */
export function sameTrack(wanted: TrackIdentity, found: TrackIdentity): boolean {
  if (!wanted.title || !wanted.artist || !found.title || !found.artist) {
    return false;
  }
  const wantedCore = coreTitle(wanted.title);
  if (!wantedCore || wantedCore !== coreTitle(found.title)) {
    return false;
  }
  if (versionTag(wanted.title) !== versionTag(found.title)) {
    return false;
  }
  return sameArtist(wanted.artist, found.artist);
}

/** Título para busca: sem "(Official Video)" e afins, mas com o nome do remix. */
export function searchableTitle(title: string): string {
  const core = title
    .replace(/[([][^)\]]*[)\]]/g, ' ')
    .split(' - ')[0]
    .replace(/\s+/g, ' ')
    .trim();
  const version = sideNotes(title).filter((note) => versionTag(`x (${note})`) !== '');
  return [core || title, ...version].join(' ').trim();
}
