import fs from 'node:fs/promises';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppError } from '@/src/domain/errors';
import type { JobContext } from '@/src/application/job-context';

vi.mock('@/src/infra/yt-dlp', () => ({
  PLAYLIST_LIMIT: 500,
  downloadMp3: vi.fn(),
  listPlaylist: vi.fn(),
  searchCandidates: vi.fn(),
}));
vi.mock('@/src/infra/tags/write-tags', () => ({ writeSourceTags: vi.fn() }));
vi.mock('@/src/application/enrich-file', () => ({ enrichDownloadedFile: vi.fn() }));
vi.mock('@/src/infra/zip', () => ({ zipDirectory: vi.fn() }));
vi.mock('@/src/infra/spotify-metadata', () => ({
  buildYoutubeSearchQuery: vi.fn(() => 'query'),
  resolveSpotifyPlaylist: vi.fn(),
  resolveSpotifyTrack: vi.fn(),
}));

import { downloadSpotifyPlaylist } from '@/src/application/download-spotify-playlist';
import { downloadSpotifyTrack } from '@/src/application/download-spotify-track';
import { downloadYoutubePlaylist } from '@/src/application/download-youtube-playlist';
import { downloadYoutubeTrack } from '@/src/application/download-youtube-track';
import { enrichDownloadedFile } from '@/src/application/enrich-file';
import { resolveSpotifyPlaylist, resolveSpotifyTrack } from '@/src/infra/spotify-metadata';
import { writeSourceTags } from '@/src/infra/tags/write-tags';
import { downloadMp3, listPlaylist, searchCandidates } from '@/src/infra/yt-dlp';
import { zipDirectory } from '@/src/infra/zip';

const root = path.join(process.cwd(), 'temp', 'test-downloads');
const SPOTIFY_PLAYLIST = 'https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M';
const SPOTIFY_TRACK = 'https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT';
let counter = 0;

function context() {
  const failures: string[] = [];
  const ctx: JobContext = {
    createWorkDir: async (prefix) => {
      const dir = path.join(root, `${prefix}-${(counter += 1)}`);
      await fs.mkdir(dir, { recursive: true });
      return dir;
    },
    report: vi.fn(),
    addFailure: ({ item }) => failures.push(item),
    addWarning: vi.fn(),
  };
  return { ctx, failures };
}

const video = (id: string, title: string) => ({ id, title, channel: 'Artist A', durationSec: 200 });

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(downloadMp3).mockImplementation(async (url, outDir) => {
    await fs.mkdir(outDir, { recursive: true });
    const filePath = path.join(outDir, 'x.mp3');
    await fs.writeFile(filePath, url);
    return { filePath, meta: { id: 'x', title: 'Jazzy - Giving Me', uploader: 'Canal' } };
  });
});

afterEach(async () => {
  await fs.rm(root, { recursive: true, force: true });
});

describe('YouTube', () => {
  it('faixa: nomeia como o título "Artista - Música" e grava tags', async () => {
    const result = await downloadYoutubeTrack('https://youtu.be/dQw4w9WgXcQ', context().ctx);

    expect(result.fileName).toBe('Jazzy - Giving Me.mp3');
    expect(writeSourceTags).toHaveBeenCalledWith(expect.any(String), { artist: 'Jazzy', title: 'Giving Me' });
    expect(enrichDownloadedFile).toHaveBeenCalledWith(expect.any(String), 'Jazzy - Giving Me', expect.anything());
  });

  it('playlist: um item com erro não derruba o resto e homônimos não se sobrescrevem', async () => {
    vi.mocked(listPlaylist).mockResolvedValue({
      title: 'HOUSE 2025',
      entries: [
        { id: 'a', title: 'um' },
        { id: 'b', title: 'dois' },
        { id: 'c', title: 'três' },
      ],
      unavailable: 0,
      truncated: false,
    });
    const download = vi.mocked(downloadMp3).getMockImplementation()!;
    vi.mocked(downloadMp3).mockImplementation(async (url, outDir, options) => {
      if (url.endsWith('=b')) throw new AppError('privado', 'UNAVAILABLE', 404);
      return download(url, outDir, options);
    });
    const { ctx, failures } = context();

    const result = await downloadYoutubePlaylist('https://youtube.com/playlist?list=PLabc', ctx);

    const [mediaDir, , options] = vi.mocked(zipDirectory).mock.calls[0];
    expect((await fs.readdir(mediaDir)).sort()).toEqual(['Jazzy - Giving Me (2).mp3', 'Jazzy - Giving Me.mp3']);
    expect(failures).toEqual(['dois']);
    expect(options?.extraFiles?.[0].content).toContain('dois');
    expect(result.fileName).toBe('HOUSE 2025.zip');
  });

  it('playlist: erro fatal interrompe o lote', async () => {
    vi.mocked(listPlaylist).mockResolvedValue({
      title: 'x',
      entries: [{ id: 'a', title: 'um' }],
      unavailable: 0,
      truncated: false,
    });
    vi.mocked(downloadMp3).mockRejectedValue(new AppError('429', 'RATE_LIMITED', 429));

    await expect(
      downloadYoutubePlaylist('https://youtube.com/playlist?list=PLabc', context().ctx),
    ).rejects.toMatchObject({ code: 'RATE_LIMITED' });
    expect(zipDirectory).not.toHaveBeenCalled();
  });
});

describe('Spotify', () => {
  const track = { title: 'Song A', artists: 'Artist A', durationMs: 200_000 };

  it('faixa: baixa o candidato oficial e usa nome e tags do Spotify', async () => {
    vi.mocked(resolveSpotifyTrack).mockResolvedValue(track);
    vi.mocked(searchCandidates).mockResolvedValue([
      video('live0000000', 'Artist A - Song A (Live)'),
      video('good0000000', 'Artist A - Song A'),
    ]);

    const result = await downloadSpotifyTrack(SPOTIFY_TRACK, context().ctx);

    expect(vi.mocked(downloadMp3).mock.calls[0][0]).toContain('good0000000');
    expect(result.fileName).toBe('Artist A - Song A.mp3');
    expect(writeSourceTags).toHaveBeenCalledWith(expect.any(String), { title: 'Song A', artist: 'Artist A' });
    expect(enrichDownloadedFile).toHaveBeenCalledWith(expect.any(String), 'Artist A - Song A', expect.anything());
  });

  it('faixa: sem correspondência falha com NOT_FOUND', async () => {
    vi.mocked(resolveSpotifyTrack).mockResolvedValue(track);
    vi.mocked(searchCandidates).mockResolvedValue([video('live0000000', 'Outra coisa')]);

    await expect(downloadSpotifyTrack(SPOTIFY_TRACK, context().ctx)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(downloadMp3).not.toHaveBeenCalled();
  });

  it('playlist: registra a faixa não encontrada e gera o ZIP', async () => {
    vi.mocked(resolveSpotifyPlaylist).mockResolvedValue({
      name: 'House',
      tracks: [track, { title: 'Sumida', artists: 'Artist B' }],
      warnings: [],
    });
    vi.mocked(searchCandidates).mockResolvedValue([video('good0000000', 'Artist A - Song A')]);
    const { ctx, failures } = context();

    const result = await downloadSpotifyPlaylist(SPOTIFY_PLAYLIST, ctx);

    expect(failures).toEqual(['Artist B - Sumida']);
    expect(result.fileName).toBe('House.zip');
  });

  it('playlist: tudo falhando vira EMPTY_PLAYLIST', async () => {
    vi.mocked(resolveSpotifyPlaylist).mockResolvedValue({ name: 'House', tracks: [track], warnings: [] });
    vi.mocked(searchCandidates).mockResolvedValue([]);

    await expect(downloadSpotifyPlaylist(SPOTIFY_PLAYLIST, context().ctx)).rejects.toMatchObject({
      code: 'EMPTY_PLAYLIST',
    });
  });
});
