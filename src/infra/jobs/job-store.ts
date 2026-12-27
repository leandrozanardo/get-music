import { randomUUID } from 'node:crypto';
import { AppError } from '@/src/domain/errors';
import type { ItemFailure, JobContext } from '@/src/application/job-context';
import { createJobDir, removeJobDir, sweepStaleJobDirs } from '@/src/infra/temp-dir';

export const MAX_RUNNING = 2;
export const JOB_TTL_MS = 30 * 60_000;

export type JobOutput = {
  file?: { filePath: string; fileName: string; contentType: string };
  data?: unknown;
};

export type JobStatus = 'running' | 'done' | 'error' | 'cancelled';

type Job = {
  id: string;
  status: JobStatus;
  total: number;
  completed: number;
  current: string;
  failures: ItemFailure[];
  warnings: string[];
  output?: JobOutput;
  error?: { message: string; code: string };
  dirs: string[];
  abort: AbortController;
};

export type JobView = Pick<Job, 'id' | 'status' | 'total' | 'completed' | 'current' | 'failures' | 'warnings' | 'error'> & {
  fileName?: string;
  data?: unknown;
};

// globalThis: o Map sobrevive ao hot reload do `next dev`.
const store = ((globalThis as { __getMusicJobs?: Map<string, Job> }).__getMusicJobs ??= new Map<string, Job>());

async function discard(job: Job): Promise<void> {
  await Promise.all(job.dirs.map(removeJobDir));
}

export function startJob(run: (ctx: JobContext) => Promise<JobOutput>): string {
  const running = [...store.values()].filter((job) => job.status === 'running');
  if (running.length >= MAX_RUNNING) {
    throw new AppError('Já há downloads demais em andamento. Espere um terminar.', 'BUSY', 429);
  }
  void sweepStaleJobDirs(new Set([...store.values()].flatMap((job) => job.dirs)));

  const job: Job = {
    id: randomUUID(),
    status: 'running',
    total: 0,
    completed: 0,
    current: '',
    failures: [],
    warnings: [],
    dirs: [],
    abort: new AbortController(),
  };
  store.set(job.id, job);

  const ctx: JobContext = {
    signal: job.abort.signal,
    createWorkDir: async (prefix) => {
      const dir = await createJobDir(prefix);
      job.dirs.push(dir);
      return dir;
    },
    report: (progress) => Object.assign(job, progress),
    addFailure: (failure) => job.failures.push(failure),
    addWarning: (message) => job.warnings.push(message),
  };

  void (async () => {
    try {
      const output = await run(ctx);
      job.abort.signal.throwIfAborted();
      job.output = output;
      job.status = 'done';
    } catch (error) {
      if (job.abort.signal.aborted) {
        job.status = 'cancelled';
      } else {
        job.status = 'error';
        if (error instanceof AppError) {
          job.error = { message: error.message, code: error.code };
        } else {
          console.error('[job] erro inesperado', error);
          job.error = { message: 'Erro interno ao processar o pedido.', code: 'INTERNAL' };
        }
      }
      await discard(job);
    } finally {
      job.current = '';
      setTimeout(() => {
        store.delete(job.id);
        void discard(job);
      }, JOB_TTL_MS).unref?.();
    }
  })();

  return job.id;
}

function find(id: string): Job {
  const job = store.get(id);
  if (!job) {
    throw new AppError('Download não encontrado ou expirado. Envie o link de novo.', 'NOT_FOUND', 404);
  }
  return job;
}

export function getJob(id: string): JobView {
  const { status, total, completed, current, failures, warnings, error, output } = find(id);
  return {
    id,
    status,
    total,
    completed,
    current,
    failures,
    warnings,
    error,
    fileName: output?.file?.fileName,
    data: output?.data,
  };
}

export function getJobFile(id: string): NonNullable<JobOutput['file']> {
  const file = find(id).output?.file;
  if (!file) {
    throw new AppError('O arquivo ainda não está pronto.', 'NOT_FOUND', 404);
  }
  return file;
}

/** Cancela se estiver rodando; se já terminou, descarta os arquivos. */
export async function cancelJob(id: string): Promise<void> {
  const job = find(id);
  if (job.status === 'running') {
    job.abort.abort();
    job.status = 'cancelled';
    return;
  }
  store.delete(id);
  await discard(job);
}
