import { EventEmitter } from 'node:events';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('node:child_process', () => ({ spawn: vi.fn() }));

import { downloadMp3, listPlaylist, searchCandidates } from '@/src/infra/yt-dlp';

const mockedSpawn = vi.mocked(spawn);
const outDir = path.join(process.cwd(), 'temp', 'test-ytdlp');

type FakeProc = EventEmitter & { stdout: EventEmitter; stderr: EventEmitter; pid: number; kill: () => void };

function fakeProc(): FakeProc {
  return Object.assign(new EventEmitter(), {
    stdout: new EventEmitter(),
    stderr: new EventEmitter(),
    pid: 4321,
    kill: vi.fn(),
  });
}

function mockRun({ stdout = '', stderr = '', code = 0, error }: { stdout?: string; stderr?: string; code?: number; error?: Error }) {
  mockedSpawn.mockImplementation(() => {
    const proc = fakeProc();
    queueMicrotask(() => {
      if (error) return proc.emit('error', error);
      if (stdout) proc.stdout.emit('data', Buffer.from(stdout));
      if (stderr) proc.stderr.emit('data', Buffer.from(stderr));
      proc.emit('close', code);
    });
    return proc as unknown as ReturnType<typeof spawn>;
  });
}

beforeEach(async () => {
  vi.clearAllMocks();
  await fs.mkdir(outDir, { recursive: true });
});
afterEach(async () => {
  await fs.rm(outDir, { recursive: true, force: true });
});

describe('downloadMp3', () => {
  it('usa uma única chamada, ignora config global e separa a URL com --', async () => {
    mockRun({ stdout: JSON.stringify({ id: 'abc', title: 'Zezé' }) });
    await fs.writeFile(path.join(outDir, 'abc.mp3'), 'audio');

    const result = await downloadMp3('https://youtu.be/abc', outDir);

    expect(result).toEqual({ filePath: path.join(outDir, 'abc.mp3'), meta: { id: 'abc', title: 'Zezé' } });
    expect(mockedSpawn).toHaveBeenCalledTimes(1);
    const args = mockedSpawn.mock.calls[0][1] as string[];
    expect(args).toEqual(expect.arrayContaining(['--ignore-config', '--embed-thumbnail', '--no-playlist']));
    expect(args.slice(-2)).toEqual(['--', 'https://youtu.be/abc']);
  });

  it('falha em vez de devolver o MP3 de outra faixa', async () => {
    mockRun({ stdout: JSON.stringify({ id: 'abc' }) });
    await fs.writeFile(path.join(outDir, 'outra.mp3'), 'audio');

    await expect(downloadMp3('u', outDir)).rejects.toMatchObject({ code: 'DOWNLOAD_FAILED' });
  });

  it.each([
    ['ERROR: [youtube] x: Private video', 'UNAVAILABLE'],
    ['ERROR: HTTP Error 429: Too Many Requests', 'RATE_LIMITED'],
    ['ERROR: Sign in to confirm you’re not a bot', 'RATE_LIMITED'],
    ['ERROR: ffmpeg not found', 'TOOL_MISSING'],
    ['ERROR: No audio formats found', 'NO_AUDIO'],
  ])('mapeia "%s" para %s', async (stderr, code) => {
    mockRun({ stderr, code: 1 });
    await expect(downloadMp3('u', outDir)).rejects.toMatchObject({ code });
  });

  it('avisa quando o yt-dlp não está instalado', async () => {
    mockRun({ error: Object.assign(new Error('spawn yt-dlp ENOENT'), { code: 'ENOENT' }) });
    await expect(downloadMp3('u', outDir)).rejects.toMatchObject({ code: 'TOOL_MISSING' });
  });

  it('mata o processo ao cancelar', async () => {
    const controller = new AbortController();
    const main = fakeProc();
    mockedSpawn.mockImplementation((command) => {
      if (command === 'yt-dlp') return main as unknown as ReturnType<typeof spawn>;
      // taskkill (Windows)
      queueMicrotask(() => main.emit('close', 1));
      return fakeProc() as unknown as ReturnType<typeof spawn>;
    });
    main.kill = vi.fn(() => main.emit('close', 1));
    const processKill = vi.spyOn(process, 'kill').mockImplementation(() => {
      queueMicrotask(() => main.emit('close', 1));
      return true;
    });

    const pending = downloadMp3('u', outDir, { signal: controller.signal });
    const assertion = expect(pending).rejects.toMatchObject({ code: 'CANCELLED' });
    await vi.waitFor(() => expect(mockedSpawn).toHaveBeenCalled());
    controller.abort();

    await assertion;
    processKill.mockRestore();
  });
});

describe('listas', () => {
  it('listPlaylist devolve título e conta vídeos indisponíveis', async () => {
    mockRun({
      stdout: JSON.stringify({
        title: 'House',
        entries: [{ id: 'a', title: 'Um' }, { id: 'b', title: '[Private video]' }, null],
      }),
    });

    await expect(listPlaylist('u')).resolves.toEqual({
      title: 'House',
      entries: [{ id: 'a', title: 'Um' }],
      unavailable: 2,
      truncated: false,
    });
  });

  it('searchCandidates busca vários resultados com duração', async () => {
    mockRun({ stdout: JSON.stringify({ entries: [{ id: 'a', title: 'T', channel: 'C', duration: 214 }] }) });

    const [first] = await searchCandidates('A - B');

    expect(first).toMatchObject({ id: 'a', channel: 'C', durationSec: 214 });
    expect(mockedSpawn.mock.calls[0][1]).toContain('ytsearch8:A - B');
  });
});
