import { describe, expect, it } from 'vitest';
import { sameTrack, searchableTitle } from '@/src/domain/track-match';

const wanted = { title: 'Never Gonna Give You Up', artist: 'Rick Astley' };

describe('sameTrack', () => {
  it('accepts the same track despite video notes, remaster tags and accents', () => {
    expect(sameTrack(wanted, { title: 'Never Gonna Give You Up (2022 Remaster)', artist: 'Rick Astley' })).toBe(true);
    expect(
      sameTrack(
        { title: 'Never Gonna Give You Up (Official Video) (4K Remaster)', artist: 'Rick Astley' },
        { title: 'Never Gonna Give You Up', artist: 'Rick Astley' },
      ),
    ).toBe(true);
    expect(
      sameTrack(
        { title: 'Sem Medo De Ser Feliz', artist: 'Zezé Di Camargo & Luciano' },
        { title: 'Sem Medo de Ser Feliz', artist: 'Zeze Di Camargo e Luciano' },
      ),
    ).toBe(true);
  });

  it('accepts when one side lists more artists', () => {
    expect(
      sameTrack({ title: 'Go Don\'t Stop - Edit', artist: 'Husky, Ido' }, { title: 'Go Don\'t Stop (Edit)', artist: 'Husky' }),
    ).toBe(true);
  });

  it('rejects another song, another artist or an unverifiable result', () => {
    expect(sameTrack(wanted, { title: 'Together Forever', artist: 'Rick Astley' })).toBe(false);
    expect(sameTrack(wanted, { title: 'Never Gonna Give You Up', artist: 'Barry White' })).toBe(false);
    expect(sameTrack(wanted, { title: 'testFeature' })).toBe(false);
    expect(sameTrack({ title: 'Never Gonna Give You Up' }, wanted)).toBe(false);
  });

  it('does not mix the original with a remix, nor two different remixes', () => {
    const remix = { title: 'Povoada - Remix', artist: 'Sued Nunes' };
    expect(sameTrack({ title: 'Povoada', artist: 'Sued Nunes' }, remix)).toBe(false);
    expect(sameTrack(remix, { title: 'Povoada (Remix)', artist: 'Sued Nunes' })).toBe(true);
    expect(
      sameTrack(
        { title: 'Song (Purple Disco Machine Remix)', artist: 'A' },
        { title: 'Song (Claptone Remix)', artist: 'A' },
      ),
    ).toBe(false);
    expect(sameTrack({ title: 'Song (Original Mix)', artist: 'A' }, { title: 'Song', artist: 'A' })).toBe(true);
  });
});

describe('searchableTitle', () => {
  it('drops video notes and keeps the remix name', () => {
    expect(searchableTitle('Never Gonna Give You Up (Official Video) (4K Remaster)')).toBe('Never Gonna Give You Up');
    expect(searchableTitle('Song (Claptone Remix) [Official Audio]')).toBe('Song Claptone Remix');
  });
});
