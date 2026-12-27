import { stat } from 'node:fs/promises';
import { NextRequest } from 'next/server';
import { assertLocalRequest, errorResponse, fileDownloadResponse } from '@/app/api/_lib/http';
import { getJobFile } from '@/src/infra/jobs/job-store';

export const runtime = 'nodejs';

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    assertLocalRequest(request);
    const { filePath, fileName, contentType } = getJobFile((await params).id);
    const { size } = await stat(filePath);
    return fileDownloadResponse(filePath, fileName, contentType, size);
  } catch (error) {
    return errorResponse(error);
  }
}
