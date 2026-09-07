import fs from 'node:fs';
import path from 'node:path';
import { AppError } from '@/src/domain/errors';

/**
 * Resolve candidate and ensure it stays inside rootDir (no traversal / symlink escape).
 * Returns the resolved absolute path on success.
 */
export function assertInsideRoot(rootDir: string, candidatePath: string): string {
  if (!rootDir?.trim() || !candidatePath?.trim()) {
    throw new AppError('rootDir and candidatePath are required', 'PATH_JAIL', 400);
  }

  let resolvedRoot: string;
  try {
    resolvedRoot = fs.realpathSync(path.resolve(rootDir));
  } catch {
    throw new AppError('Root directory does not exist', 'PATH_JAIL', 400);
  }

  const resolvedCandidate = path.resolve(resolvedRoot, candidatePath);

  let realCandidate = resolvedCandidate;
  try {
    realCandidate = fs.realpathSync(resolvedCandidate);
  } catch {
    // Path may not exist yet — still enforce prefix on the resolved (non-real) path.
    realCandidate = resolvedCandidate;
  }

  const rootWithSep = resolvedRoot.endsWith(path.sep)
    ? resolvedRoot
    : resolvedRoot + path.sep;

  const isSame = realCandidate === resolvedRoot;
  const isInside = realCandidate.startsWith(rootWithSep);

  if (!isSame && !isInside) {
    throw new AppError('Path escapes the allowed folder', 'PATH_JAIL', 400);
  }

  return realCandidate;
}
