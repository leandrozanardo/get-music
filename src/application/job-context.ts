import { createJobDir } from '@/src/infra/temp-dir';

export type ItemFailure = { item: string; reason: string };

export type JobProgress = { total?: number; completed?: number; current?: string };

/** O que um caso de uso enxerga do job que o executa. */
export type JobContext = {
  signal?: AbortSignal;
  createWorkDir(prefix: string): Promise<string>;
  report(progress: JobProgress): void;
  addFailure(failure: ItemFailure): void;
  addWarning(message: string): void;
};

/** Contexto para uso fora de um job (scripts de evidência, testes). */
export function standaloneContext(): JobContext {
  return {
    createWorkDir: createJobDir,
    report: () => undefined,
    addFailure: ({ item, reason }) => console.warn(`[falha] ${item}: ${reason}`),
    addWarning: (message) => console.warn(`[aviso] ${message}`),
  };
}
