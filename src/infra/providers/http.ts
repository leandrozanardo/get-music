import { PROVIDER_HOST_ALLOWLIST } from '@/src/infra/providers/types';
import { AppError } from '@/src/domain/errors';

export async function providerFetch(
  url: string,
  init?: RequestInit,
): Promise<Response> {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new AppError('Invalid provider URL', 'METADATA_PROVIDER', 500);
  }

  if (!PROVIDER_HOST_ALLOWLIST.includes(parsed.hostname as (typeof PROVIDER_HOST_ALLOWLIST)[number])) {
    throw new AppError(`Host not allowlisted: ${parsed.hostname}`, 'METADATA_PROVIDER', 500);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);

  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
      headers: {
        'User-Agent': 'get-music/0.1 (local metadata enricher)',
        ...(init?.headers ?? {}),
      },
    });
  } finally {
    clearTimeout(timer);
  }
}
