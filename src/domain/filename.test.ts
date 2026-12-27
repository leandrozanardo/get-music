import { describe, expect, it } from 'vitest';
import { buildArtistTitleBase, resolveDownloadFileBase, sanitizeFilename, formatPlaylistZipBase, uniqueFileName } from '@/src/domain/filename';

describe('sanitizeFilename', () => {
  it('strips Windows-illegal characters and collapses whitespace', () => {
    expect(sanitizeFilename('  Foo<>:"/\\|?*Bar  ')).toBe('FooBar');
    expect(sanitizeFilename('A   B')).toBe('A B');
  });

  it('returns untitled for empty input', () => {
    expect(sanitizeFilename('')).toBe('untitled');
    expect(sanitizeFilename('   ')).toBe('untitled');
  });
});

describe('buildArtistTitleBase', () => {
  it('formats Artist - Title', () => {
    expect(buildArtistTitleBase('Jazzy', 'Giving Me')).toBe('Jazzy - Giving Me');
  });

  it('uses Unknown Artist / Unknown Title when missing', () => {
    expect(buildArtistTitleBase(null, 'Only Title')).toBe('Unknown Artist - Only Title');
    expect(buildArtistTitleBase('Only Artist', undefined)).toBe('Only Artist - Unknown Title');
  });

  it('sanitizes both sides', () => {
    expect(buildArtistTitleBase('A/B', 'C:D')).toBe('AB - CD');
  });
});

describe('resolveDownloadFileBase', () => {
  it('uses title as-is when it already contains Artist - Song', () => {
    expect(
      resolveDownloadFileBase('Uploader', 'Zezé Di Camargo & Luciano - Sem Medo De Ser Feliz'),
    ).toBe('Zezé Di Camargo & Luciano - Sem Medo De Ser Feliz');
  });

  it('composes Artist - Title when title has no separator', () => {
    expect(resolveDownloadFileBase('Dom Dolla', 'Take It')).toBe('Dom Dolla - Take It');
  });
});

describe('formatPlaylistZipBase', () => {
  it('uses the exact playlist title as zip base', () => {
    expect(formatPlaylistZipBase('HOUSE MUSIC 2025 (Top 100)')).toBe(
      'HOUSE MUSIC 2025 (Top 100)',
    );
  });

  it('sanitizes illegal characters without rewriting the title', () => {
    expect(
      formatPlaylistZipBase(
        'House Music 2025 - House Music Playlist - New House Music - House 2025',
      ),
    ).toBe('House Music 2025 - House Music Playlist - New House Music - House 2025');
    expect(formatPlaylistZipBase('A/B:C')).toBe('ABC');
  });
});

describe('nomes seguros no Windows', () => {
  it('escapa nomes reservados', () => {
    expect(sanitizeFilename('CON')).toBe('_CON');
    expect(sanitizeFilename('nul.txt')).toBe('_nul.txt');
    expect(sanitizeFilename('Console')).toBe('Console');
  });

  it('limita o tamanho e não termina em ponto ou espaço', () => {
    const name = buildArtistTitleBase('a'.repeat(200), `${'b'.repeat(200)}...`);
    expect(name.length).toBeLessThanOrEqual(150);
    expect(name).not.toMatch(/[. ]$/);
  });

  it('normaliza para NFC', () => {
    expect(sanitizeFilename('Zeze\u0301')).toBe('Zezé');
  });

  it('uniqueFileName numera homônimos sem diferenciar maiúsculas', () => {
    const used = new Set<string>();
    expect(uniqueFileName('A - B', used)).toBe('A - B');
    expect(uniqueFileName('a - b', used)).toBe('a - b (2)');
    expect(uniqueFileName('A - B', used)).toBe('A - B (3)');
  });
});
