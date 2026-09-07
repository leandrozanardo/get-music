import { NextRequest, NextResponse } from 'next/server';
import type { AudioTagFields } from '@/src/domain/audio-tags';
import { enrichTagsWithCascade, providerCascade } from '@/src/infra/providers/cascade';
import { errorResponse } from '@/app/api/_lib/http';

export const runtime = 'nodejs';

type LookupFile = {
  relativePath?: unknown;
  filename?: unknown;
  tags?: AudioTagFields;
};

/**
 * Picker mode: resolve gap fills without server filesystem writes.
 */
export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as { files?: LookupFile[] };
    if (!Array.isArray(body.files) || body.files.length === 0) {
      return NextResponse.json(
        { error: 'Missing files array', code: 'EMPTY_FOLDER' },
        { status: 400 },
      );
    }

    const providers = providerCascade();
    const results = [];

    for (const file of body.files) {
      const relativePath =
        typeof file.relativePath === 'string' ? file.relativePath : 'unknown';
      const filename =
        typeof file.filename === 'string'
          ? file.filename
          : relativePath.replace(/^.*[\\/]/, '');
      const existing = file.tags ?? {};
      const filenameHint = filename.replace(/\.(mp3|m4a|flac)$/i, '');

      try {
        const { merged, sourcesUsed } = await enrichTagsWithCascade(
          existing,
          filenameHint,
          providers,
        );
        results.push({
          relativePath,
          status: 'ok' as const,
          suggested: merged,
          sourcesUsed,
        });
      } catch (error) {
        results.push({
          relativePath,
          status: 'error' as const,
          errorMessage: error instanceof Error ? error.message : 'Unknown error',
        });
      }
    }

    return NextResponse.json({ results });
  } catch (error) {
    return errorResponse(error);
  }
}
