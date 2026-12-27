import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';

const originalEnv = { ...process.env };

describe('spotify-metadata', () => {
  beforeEach(() => {
    vi.resetModules();
    process.env = { ...originalEnv };
    delete process.env.SPOTIFY_CLIENT_ID;
    delete process.env.SPOTIFY_CLIENT_SECRET;
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.unstubAllGlobals();
  });

  it('buildYoutubeSearchQuery formats artist and title', async () => {
    const { buildYoutubeSearchQuery } = await import('@/src/infra/spotify-metadata');

    expect(
      buildYoutubeSearchQuery({ title: 'Song Title', artists: 'Artist Name' }),
    ).toBe('Artist Name - Song Title');
  });

  it('resolveSpotifyPlaylistTracks parses tracks from playlist HTML', async () => {
    const html = `
      <html>
        <script type="application/ld+json">
          {
            "@type": "MusicPlaylist",
            "track": [
              { "name": "Track One", "byArtist": { "name": "Artist A" } },
              { "name": "Track Two", "byArtist": { "name": "Artist B" } }
            ]
          }
        </script>
      </html>
    `;

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        text: async () => html,
      }),
    );

    const { resolveSpotifyPlaylistTracks } = await import('@/src/infra/spotify-metadata');
    const tracks = await resolveSpotifyPlaylistTracks(
      'https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M',
    );

    expect(tracks).toEqual([
      { title: 'Track One', artists: 'Artist A' },
      { title: 'Track Two', artists: 'Artist B' },
    ]);
  });

  it('resolveSpotifyPlaylistTracks parses embed trackList JSON', async () => {
    const html = `{"trackList":[{"uri":"spotify:track:abc","title":"Embed Song","subtitle":"Embed Artist"}]}`;

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        text: async () => html,
      }),
    );

    const { resolveSpotifyPlaylistTracks } = await import('@/src/infra/spotify-metadata');
    const tracks = await resolveSpotifyPlaylistTracks(
      'https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M',
    );

    expect(tracks).toEqual([{ title: 'Embed Song', artists: 'Embed Artist' }]);
  });

  it('resolveSpotifyPlaylistTracks throws SPOTIFY_METADATA when all strategies fail', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 404,
        text: async () => '',
      }),
    );

    const { resolveSpotifyPlaylistTracks } = await import('@/src/infra/spotify-metadata');

    await expect(
      resolveSpotifyPlaylistTracks('https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M'),
    ).rejects.toMatchObject({
      code: 'SPOTIFY_METADATA',
    });
  });

  it('resolveSpotifyPlaylistTracks uses Spotify API when credentials are configured', async () => {
    process.env.SPOTIFY_CLIENT_ID = 'client-id';
    process.env.SPOTIFY_CLIENT_SECRET = 'client-secret';

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 404,
        text: async () => '',
      })
      .mockResolvedValueOnce({
        ok: false,
        status: 404,
        text: async () => '',
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ access_token: 'token', token_type: 'Bearer', expires_in: 3600 }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ name: 'API Playlist' }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          items: [
            {
              track: {
                name: 'API Track',
                artists: [{ name: 'API Artist' }],
              },
            },
          ],
        }),
      });

    vi.stubGlobal('fetch', fetchMock);

    const { resolveSpotifyPlaylist } = await import('@/src/infra/spotify-metadata');
    const result = await resolveSpotifyPlaylist(
      'https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M',
    );

    expect(result).toEqual({
      name: 'API Playlist',
      tracks: [{ title: 'API Track', artists: 'API Artist' }],
      warnings: [],
    });
  });
});

const PLAYLIST = 'https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M';
const TRACK = 'https://open.spotify.com/intl-pt/track/4cOdK2wGLETKBW3PvgPWqT';
const page = (body: string) => ({ ok: true, status: 200, text: async () => body });
const nextData = (entity: unknown) =>
  `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps: { state: { data: { entity } } } } })}</script>`;

describe('spotify-metadata: faixa e limites', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('resolve a faixa pelo embed, com duração', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(page(nextData({ name: 'Song', artists: [{ name: 'A' }, { name: 'B' }], duration: 213560 }))));
    const { resolveSpotifyTrack } = await import('@/src/infra/spotify-metadata');

    await expect(resolveSpotifyTrack(TRACK)).resolves.toEqual({ title: 'Song', artists: 'A, B', durationMs: 213560 });
  });

  it('cai para as metatags quando o embed falha', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn()
        .mockResolvedValueOnce({ ok: false, status: 404 })
        .mockResolvedValueOnce(page('<meta property="og:title" content="Don&#x27;t Stop"/><meta name="music:musician_description" content="Artist"/><meta name="music:duration" content="214"/>')),
    );
    const { resolveSpotifyTrack } = await import('@/src/infra/spotify-metadata');

    await expect(resolveSpotifyTrack(TRACK)).resolves.toEqual({ title: "Don't Stop", artists: 'Artist', durationMs: 214000 });
  });

  it('lê títulos com colchetes e avisa quando há corte em 100 faixas', async () => {
    delete process.env.SPOTIFY_CLIENT_ID;
    const trackList = Array.from({ length: 100 }, (_, i) => ({ title: `Song ] ${i}`, subtitle: 'A', duration: 1000 }));
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(page(nextData({ name: 'Grande', trackList }))));
    const { resolveSpotifyPlaylist } = await import('@/src/infra/spotify-metadata');

    const result = await resolveSpotifyPlaylist(PLAYLIST);

    expect(result.name).toBe('Grande');
    expect(result.tracks).toHaveLength(100);
    expect(result.warnings[0]).toContain('100');
  });
});
