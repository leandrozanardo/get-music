import { describe, expect, it } from 'vitest';
import { AppError } from '@/src/domain/errors';
import {
  detectLink,
  parseSpotifyPlaylistUrl,
  parseSpotifyTrackUrl,
  parseYouTubePlaylistUrl,
  parseYouTubeTrackUrl,
} from '@/src/domain/urls';

describe('parseYouTubeTrackUrl', () => {
  it('parses youtube.com/watch?v= URLs', () => {
    const result = parseYouTubeTrackUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ');

    expect(result).toEqual({
      videoId: 'dQw4w9WgXcQ',
      canonicalUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    });
  });

  it('parses youtu.be/ URLs', () => {
    const result = parseYouTubeTrackUrl('https://youtu.be/dQw4w9WgXcQ');

    expect(result).toEqual({
      videoId: 'dQw4w9WgXcQ',
      canonicalUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    });
  });

  it('rejects non-YouTube hosts', () => {
    expect(() => parseYouTubeTrackUrl('https://open.spotify.com/track/abc')).toThrow(AppError);
    expect(() => parseYouTubeTrackUrl('https://open.spotify.com/track/abc')).toThrow(
      expect.objectContaining({ code: 'INVALID_URL' }),
    );
  });

  it('rejects watch URLs without video id', () => {
    expect(() => parseYouTubeTrackUrl('https://www.youtube.com/watch')).toThrow(AppError);
  });
});

describe('parseYouTubePlaylistUrl', () => {
  it('parses playlist list= parameter', () => {
    const result = parseYouTubePlaylistUrl(
      'https://www.youtube.com/playlist?list=PLrAXtmRdnEQy6nuLMH8k9H8k9H8k9H8k9',
    );

    expect(result.playlistId).toBe('PLrAXtmRdnEQy6nuLMH8k9H8k9H8k9H8k9');
    expect(result.canonicalUrl).toContain('list=PLrAXtmRdnEQy6nuLMH8k9H8k9H8k9H8k9');
  });

  it('parses watch URL with list parameter', () => {
    const result = parseYouTubePlaylistUrl(
      'https://www.youtube.com/watch?v=abcdefghijk&list=PLtest123',
    );

    expect(result.playlistId).toBe('PLtest123');
  });

  it('rejects non-YouTube hosts', () => {
    expect(() => parseYouTubePlaylistUrl('https://example.com/playlist?list=abc')).toThrow(
      AppError,
    );
  });
});

describe('parseSpotifyPlaylistUrl', () => {
  it('parses open.spotify.com/playlist/ URLs', () => {
    const result = parseSpotifyPlaylistUrl(
      'https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M',
    );

    expect(result).toEqual({
      playlistId: '37i9dQZF1DXcBWIGoYBM5M',
      canonicalUrl: 'https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M',
    });
  });

  it('rejects non-Spotify hosts', () => {
    expect(() =>
      parseSpotifyPlaylistUrl('https://www.youtube.com/playlist?list=abc'),
    ).toThrow(AppError);
  });

  it('rejects Spotify URLs without playlist id', () => {
    expect(() => parseSpotifyPlaylistUrl('https://open.spotify.com/user/me')).toThrow(AppError);
  });
});

describe('links de compartilhamento', () => {
  const id = '4cOdK2wGLETKBW3PvgPWqT';

  it.each([
    `https://open.spotify.com/intl-pt/track/${id}?si=abc`,
    `https://open.spotify.com/embed/track/${id}`,
    `open.spotify.com/track/${id}`,
    `spotify:track:${id}`,
  ])('aceita faixa Spotify %s', (url) => {
    expect(parseSpotifyTrackUrl(url).trackId).toBe(id);
  });

  it('aceita playlist com prefixo de idioma', () => {
    expect(
      parseSpotifyPlaylistUrl('https://open.spotify.com/intl-pt/playlist/37i9dQZF1DXcBWIGoYBM5M')
        .playlistId,
    ).toBe('37i9dQZF1DXcBWIGoYBM5M');
  });

  it.each([
    'https://open.spotify.com/album/4cOdK2wGLETKBW3PvgPWqT',
    'https://spotify.link/abc123',
    'https://open.spotify.com/track/short',
  ])('rejeita %s', (url) => {
    expect(() => parseSpotifyTrackUrl(url)).toThrow(AppError);
  });

  it.each([
    'https://music.youtube.com/watch?v=dQw4w9WgXcQ',
    'https://www.youtube.com/shorts/dQw4w9WgXcQ',
    'https://www.youtube.com/live/dQw4w9WgXcQ?feature=share',
    'https://www.youtube.com/embed/dQw4w9WgXcQ',
    'https://youtu.be/dQw4w9WgXcQ?si=x',
  ])('aceita vídeo %s', (url) => {
    expect(parseYouTubeTrackUrl(url).videoId).toBe('dQw4w9WgXcQ');
  });

  it('rejeita ID inválido e listas privadas', () => {
    expect(() => parseYouTubeTrackUrl('https://youtube.com/watch?v=--exec')).toThrow(AppError);
    expect(() => parseYouTubePlaylistUrl('https://youtube.com/playlist?list=WL')).toThrow(AppError);
  });

  it('mantém o vídeo semente em mixes (RD)', () => {
    expect(
      parseYouTubePlaylistUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=RDdQw4w9WgXcQ')
        .canonicalUrl,
    ).toBe('https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=RDdQw4w9WgXcQ');
  });

  it('detectLink identifica origem e tipo', () => {
    expect(detectLink(`https://open.spotify.com/track/${id}`)).toEqual({ source: 'spotify', kind: 'track' });
    expect(detectLink('https://youtube.com/playlist?list=PLtest123')).toEqual({ source: 'youtube', kind: 'playlist' });
    expect(detectLink('https://youtu.be/dQw4w9WgXcQ')).toEqual({ source: 'youtube', kind: 'track' });
    expect(detectLink('qualquer coisa')).toBeNull();
  });
});
