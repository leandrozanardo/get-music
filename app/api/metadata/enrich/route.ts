import { NextRequest, NextResponse } from 'next/server';
import { enrichFolder } from '@/src/application/enrich-folder';
import { errorResponse } from '@/app/api/_lib/http';

export const runtime = 'nodejs';

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as { rootDir?: unknown };
    if (typeof body.rootDir !== 'string' || body.rootDir.trim().length === 0) {
      return NextResponse.json(
        { error: 'Missing or invalid rootDir', code: 'PATH_JAIL' },
        { status: 400 },
      );
    }

    const result = await enrichFolder(body.rootDir.trim());
    return NextResponse.json(result);
  } catch (error) {
    return errorResponse(error);
  }
}
