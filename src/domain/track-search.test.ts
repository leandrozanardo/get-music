import { describe, expect, it } from 'vitest';
import { pickReference, rankVersions, youtubeQuery, type TrackReference } from '@/src/domain/track-search';
import type { Candidate } from '@/src/domain/youtube-match';

const losingIt: TrackReference = { title: 'Losing It', artists: ['FISHER'], version: 'Extended', durationMs: 400509 };
const glue: TrackReference = { title: 'Glue', artists: ['Bicep'], version: 'Original Mix', durationMs: 269000 };
const glueRemix: TrackReference = { title: 'Glue', artists: ['Bicep'], version: 'Rialians On Earth Remix', durationMs: 361000 };

const live: Candidate = { id: 'live', title: 'FISHER - Losing It - Live at Coachella 2019', channel: 'Coachella', durationSec: 397, verified: true };
const official: Candidate = { id: 'official', title: 'FISHER - Losing It (Official Audio)', channel: 'FISHER', durationSec: 249, verified: true };
const radio: Candidate = { id: 'radio', title: 'Losing It (Radio Edit)', channel: 'FISHER', durationSec: 164, verified: true };
const reupload: Candidate = { id: 'reupload', title: 'FISHER - Losing It', channel: 'blanc', durationSec: 401 };
const remix: Candidate = { id: 'remix', title: 'BICEP - GLUE (Rialians On Earth Remix)', channel: 'Desert Rose', durationSec: 361 };
const original: Candidate = { id: 'original', title: 'Bicep - Glue (Original Mix)', channel: 'Fã', durationSec: 270 };

describe('pickReference', () => {
  it('prefere a original ao remix, mesmo se o remix vier antes', () => {
    expect(pickReference('bicep glue', [glueRemix, glue])).toBe(glue);
  });

  it('respeita o remix quando ele foi pedido', () => {
    expect(pickReference('bicep glue rialians on earth remix', [glue, glueRemix])).toBe(glueRemix);
  });

  it('prefere a versão completa ao Radio Edit', () => {
    expect(pickReference('fisher losing it', [{ ...losingIt, version: 'Radio Edit' }, losingIt])).toBe(losingIt);
  });

  it('tolera erro de digitação', () => {
    expect(pickReference('fischer losin it', [losingIt])).toBe(losingIt);
  });

  it('recusa outra música do mesmo artista', () => {
    expect(pickReference('fisher losing it', [{ title: 'Take It Off', artists: ['FISHER'] }])).toBeNull();
  });
});

describe('rankVersions', () => {
  it('põe a original no topo e mantém as outras com rótulo', () => {
    const versions = rankVersions('fisher losing it', losingIt, [live, radio, reupload, official]);
    expect(versions[0]).toMatchObject({ id: 'official', main: true, label: 'Original', tags: { artist: 'FISHER', title: 'Losing It' } });
    expect(versions.at(-1)).toMatchObject({ id: 'live', main: false, label: 'Ao vivo' });
    expect(versions).toHaveLength(4);
  });

  it('Radio Edit não passa na frente da completa, mesmo se for a única referência', () => {
    const ref = { ...losingIt, version: 'Radio Edit', durationMs: 163000 };
    expect(rankVersions('fisher losing it', ref, [radio, official]).map(({ id, label }) => [id, label])).toEqual([['official', 'Original'], ['radio', 'Radio Edit']]);
  });

  it('reenvios da original não escondem as outras versões', () => {
    const copies = [1, 2, 3, 4, 5].map((n) => ({ ...original, id: `copia${n}` }));
    const ids = rankVersions('bicep glue', glue, [...copies, remix]).map(({ id }) => id);
    expect(ids).toEqual(['copia1', 'copia2', 'copia3', 'copia4', 'remix']);
    expect(rankVersions('bicep glue', glue, copies)).toHaveLength(5);
  });

  it('não chama de original um set do próprio artista', () => {
    const set = { id: 'set', title: 'BICEP | Glue (CHROMA AV/DJ at Electric Castle 2025)', channel: 'BICEP', durationSec: 269 };
    const versions = rankVersions('bicep glue', glue, [set, original]);
    expect(versions.map(({ id, main }) => [id, main])).toEqual([['original', true], ['set', false]]);
  });

  it('não chama remix de original', () => {
    const versions = rankVersions('bicep glue', glue, [remix, original]);
    expect(versions.map(({ id, label }) => [id, label])).toEqual([['original', 'Original'], ['remix', 'Remix']]);
  });

  it('quando o pedido é o remix, ele vem primeiro e é rotulado como remix', () => {
    const versions = rankVersions('bicep glue rialians on earth remix', glueRemix, [original, remix]);
    expect(versions[0]).toMatchObject({ id: 'remix', main: true, label: 'Remix', tags: { title: 'Glue (Rialians On Earth Remix)' } });
    expect(versions[1].main).toBe(false);
  });

  it('sem catálogo, prioriza o oficial mas não afirma que é a original', () => {
    const versions = rankVersions('fisher losing it', null, [live, reupload, official]);
    expect(versions[0].id).toBe('official');
    expect(versions.at(-1)?.id).toBe('live');
    expect(versions.some(({ main, label }) => main || label === 'Original')).toBe(false);
  });

  it('não confunde título que contém "live" com versão ao vivo', () => {
    const ref = { title: 'Live Forever', artists: ['Oasis'], durationMs: 276000 };
    expect(rankVersions('oasis live forever', ref, [{ id: 'a', title: 'Oasis - Live Forever', channel: 'Oasis', durationSec: 276 }])[0].main).toBe(true);
  });

  it('descarta outra música, transmissão e vídeo longo', () => {
    expect(
      rankVersions('fisher losing it', losingIt, [
        { id: 'a', title: 'FISHER - You Little Beauty', channel: 'FISHER', durationSec: 372 },
        { ...official, id: 'b', liveStatus: 'is_live' },
        { ...official, id: 'c', durationSec: 3703 },
      ]),
    ).toEqual([]);
  });
});

it('youtubeQuery inclui o nome do remix, mas não "Extended"', () => {
  expect(youtubeQuery('x', losingIt)).toBe('FISHER Losing It');
  expect(youtubeQuery('x', glueRemix)).toBe('Bicep Glue Rialians On Earth Remix');
  expect(youtubeQuery('nome livre', null)).toBe('nome livre');
});
