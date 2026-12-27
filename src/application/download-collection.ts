import fs from 'node:fs/promises';
import path from 'node:path';
import { AppError } from '@/src/domain/errors';
import { formatPlaylistZipBase } from '@/src/domain/filename';
import type { ItemFailure, JobContext } from '@/src/application/job-context';
import { zipDirectory } from '@/src/infra/zip';

const CONCURRENCY = 3;
/** Erros que condenam o lote inteiro. */
const FATAL = ['CANCELLED', 'TOOL_MISSING', 'RATE_LIMITED'];

export async function runPool<T>(
  items: T[],
  limit: number,
  worker: (item: T, index: number) => Promise<void>,
): Promise<void> {
  let next = 0;
  let failure: unknown;
  const lane = async () => {
    while (failure === undefined && next < items.length) {
      const index = next;
      next += 1;
      await worker(items[index], index).catch((error: unknown) => {
        failure ??= error;
      });
    }
  };
  // Espera todas as raias antes de propagar, para nada continuar rodando.
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, lane));
  if (failure !== undefined) throw failure;
}

export async function downloadCollection<T>(options: {
  ctx: JobContext;
  jobDir: string;
  name: string;
  items: T[];
  label: (item: T) => string;
  download: (item: T, workDir: string, outDir: string, usedNames: Set<string>) => Promise<unknown>;
  /** Itens que já se sabe que não serão baixados. */
  skipped?: ItemFailure[];
}): Promise<{ zipPath: string; fileName: string }> {
  const { ctx, jobDir, name, items, label, download, skipped = [] } = options;
  const mediaDir = path.join(jobDir, 'media');
  await fs.mkdir(mediaDir, { recursive: true });

  const failures: ItemFailure[] = [];
  const fail = (failure: ItemFailure) => {
    failures.push(failure);
    ctx.addFailure(failure);
  };
  skipped.forEach(fail);

  const usedNames = new Set<string>();
  let completed = 0;
  let succeeded = 0;
  ctx.report({ total: items.length, completed: 0 });

  await runPool(items, CONCURRENCY, async (item, index) => {
    ctx.signal?.throwIfAborted();
    ctx.report({ current: label(item) });
    try {
      await download(item, path.join(jobDir, 'work', String(index)), mediaDir, usedNames);
      succeeded += 1;
    } catch (error) {
      if (ctx.signal?.aborted || (error instanceof AppError && FATAL.includes(error.code))) throw error;
      fail({ item: label(item), reason: error instanceof Error ? error.message : 'Erro desconhecido' });
    }
    completed += 1;
    ctx.report({ completed });
  });

  if (succeeded === 0) {
    const reason = failures[0] ? ` Primeiro erro: ${failures[0].reason}` : '';
    throw new AppError(`Nenhuma faixa dessa playlist pôde ser baixada.${reason}`, 'EMPTY_PLAYLIST', 404);
  }

  ctx.report({ current: 'Gerando ZIP' });
  const fileName = `${formatPlaylistZipBase(name)}.zip`;
  const zipPath = path.join(jobDir, fileName);
  await zipDirectory(mediaDir, zipPath, {
    signal: ctx.signal,
    extraFiles:
      failures.length > 0
        ? [{ name: '_faixas-nao-baixadas.txt', content: failures.map((f) => `${f.item} - ${f.reason}`).join('\r\n') }]
        : [],
  });
  await fs.rm(path.join(jobDir, 'work'), { recursive: true, force: true }).catch(() => undefined);

  return { zipPath, fileName };
}
