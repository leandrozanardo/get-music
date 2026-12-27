import { NextRequest, NextResponse } from 'next/server';
import { assertLocalRequest, errorResponse, readJsonBody } from '@/app/api/_lib/http';
import { searchTracks } from '@/src/application/search-tracks';

export const runtime = 'nodejs';

export async function POST(request: NextRequest) {
  try {
    assertLocalRequest(request);
    const { query } = await readJsonBody(request);
    return NextResponse.json(await searchTracks(typeof query === 'string' ? query : '', request.signal));
  } catch (error) {
    return errorResponse(error);
  }
}
