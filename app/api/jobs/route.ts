import { NextRequest, NextResponse } from 'next/server';
import { assertLocalRequest, errorResponse, readJsonBody } from '@/app/api/_lib/http';
import { startRequestedJob } from '@/src/application/run-job';

export const runtime = 'nodejs';

export async function POST(request: NextRequest) {
  try {
    assertLocalRequest(request);
    const jobId = startRequestedJob(await readJsonBody(request));
    return NextResponse.json({ jobId }, { status: 202 });
  } catch (error) {
    return errorResponse(error);
  }
}
