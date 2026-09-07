import { describe, expect, it } from 'vitest';
import {
  isEmptyField,
  mergeFillGaps,
  remainingGaps,
  type AudioTagFields,
} from '@/src/domain/audio-tags';

describe('isEmptyField', () => {
  it('treats undefined and whitespace as empty', () => {
    expect(isEmptyField(undefined)).toBe(true);
    expect(isEmptyField('')).toBe(true);
    expect(isEmptyField('   ')).toBe(true);
  });

  it('treats non-empty strings as present', () => {
    expect(isEmptyField('Techno')).toBe(false);
  });
});

describe('mergeFillGaps', () => {
  it('fills empty fields from incoming without overwriting existing', () => {
    const existing: AudioTagFields = { artist: 'Amelie Lens', title: '' };
    const incoming: AudioTagFields = {
      artist: 'Wrong Artist',
      title: 'Hypnotized',
      genre: 'Techno',
    };

    expect(mergeFillGaps(existing, incoming)).toEqual({
      artist: 'Amelie Lens',
      title: 'Hypnotized',
      genre: 'Techno',
    });
  });

  it('preserves hasArtwork true and fills when missing', () => {
    expect(
      mergeFillGaps({ hasArtwork: true }, { hasArtwork: false, title: 'X' }),
    ).toEqual({ hasArtwork: true, title: 'X' });

    expect(mergeFillGaps({}, { hasArtwork: true })).toEqual({ hasArtwork: true });
  });
});

describe('remainingGaps', () => {
  it('lists only empty string fields and missing artwork', () => {
    const tags: AudioTagFields = {
      artist: 'A',
      title: '',
      genre: 'Techno',
      hasArtwork: false,
    };

    const gaps = remainingGaps(tags);
    expect(gaps).toContain('title');
    expect(gaps).toContain('album');
    expect(gaps).toContain('hasArtwork');
    expect(gaps).not.toContain('artist');
    expect(gaps).not.toContain('genre');
  });
});
