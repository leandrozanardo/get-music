import fs from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppError } from '@/src/domain/errors';
import { cancelJob, getJob, getJobFile, JOB_TTL_MS, startJob } from '@/src/infra/jobs/job-store';

const settled = (id: string) => vi.waitFor(() => expect(getJob(id).status).not.toBe('running'));
const hang = (signal?: AbortSignal) =>
  new Promise<never>((_, reject) => signal?.addEventListener('abort', () => reject(signal.reason)));

vi.mock('@/src/infra/temp-dir', async (original) => ({
  ...(await original<typeof import('@/src/infra/temp-dir')>()),
  sweepStaleJobDirs: vi.fn(),
}));

afterEach(() => vi.useRealTimers());

describe('job-store', () => {
  it('limita a 2 jobs e cancela apagando a pasta', async () => {
    let dir = '';
    const first = startJob(async (ctx) => {
      dir = await ctx.createWorkDir('yt-track');
      return hang(ctx.signal);
    });
    const second = startJob((ctx) => hang(ctx.signal));

    expect(() => startJob(async () => ({}))).toThrow(expect.objectContaining({ code: 'BUSY' }));
    await vi.waitFor(() => expect(fs.existsSync(dir)).toBe(true));

    await cancelJob(first);
    await cancelJob(second);
    expect(getJob(first).status).toBe('cancelled');
    await vi.waitFor(() => expect(fs.existsSync(dir)).toBe(false));
  });

  it('expõe o erro do job sem vazar detalhes inesperados', async () => {
    const known = startJob(async () => {
      throw new AppError('Sem áudio', 'NO_AUDIO', 404);
    });
    await settled(known);
    expect(getJob(known).error).toEqual({ message: 'Sem áudio', code: 'NO_AUDIO' });

    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const unknown = startJob(async () => {
      throw new Error('C:/segredo');
    });
    await settled(unknown);
    expect(getJob(unknown).error?.code).toBe('INTERNAL');
    expect(getJob(unknown).error?.message).not.toContain('segredo');
  });

  it('expira o job concluído e apaga os arquivos', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    let dir = '';
    const id = startJob(async (ctx) => {
      dir = await ctx.createWorkDir('yt-track');
      return { file: { filePath: `${dir}/a.mp3`, fileName: 'a.mp3', contentType: 'audio/mpeg' } };
    });
    await settled(id);
    expect(getJobFile(id).fileName).toBe('a.mp3');

    await vi.advanceTimersByTimeAsync(JOB_TTL_MS + 1);
    expect(() => getJob(id)).toThrow(expect.objectContaining({ code: 'NOT_FOUND' }));
    vi.useRealTimers();
    await vi.waitFor(() => expect(fs.existsSync(dir)).toBe(false));
  });
});
