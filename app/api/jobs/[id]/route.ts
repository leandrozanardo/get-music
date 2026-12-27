import { NextRequest, NextResponse } from 'next/server';
import { assertLocalRequest, errorResponse } from '@/app/api/_lib/http';
import { cancelJob, getJob } from '@/src/infra/jobs/job-store';

export const runtime = 'nodejs';

type Context = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, { params }: Context) {
  try {
    assertLocalRequest(request);
    return NextResponse.json(getJob((await params).id), { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(request: NextRequest, { params }: Context) {
  try {
    assertLocalRequest(request);
    await cancelJob((await params).id);
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    return errorResponse(error);
  }
}
