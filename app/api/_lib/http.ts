import { createReadStream } from 'node:fs';
import { Readable } from 'node:stream';
import { NextResponse } from 'next/server';
import { AppError } from '@/src/domain/errors';

export function fileDownloadResponse(
  filePath: string,
  fileName: string,
  contentType: string,
  size: number,
): NextResponse {
  const nodeStream = createReadStream(filePath);
  const webStream = Readable.toWeb(nodeStream) as unknown as ReadableStream;

  // RFC 5987: filename* preserves spaces/UTF-8; ascii filename= is a safe fallback.
  const asciiFallback = fileName
    .replace(/[^\x20-\x7E]/g, '_')
    .replace(/"/g, '');
  const contentDisposition = `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;

  return new NextResponse(webStream, {
    status: 200,
    headers: {
      'Content-Type': contentType,
      'Content-Disposition': contentDisposition,
      'Content-Length': String(size),
    },
  });
}

export function errorResponse(error: unknown): NextResponse {
  if (error instanceof AppError) {
    return NextResponse.json(
      { error: error.message, code: error.code },
      { status: error.status },
    );
  }

  console.error('[api] unexpected error', error);
  return NextResponse.json(
    { error: 'Erro interno no servidor.', code: 'INTERNAL' },
    { status: 500 },
  );
}

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];

function forbidden(): AppError {
  return new AppError('Pedido recusado: só são aceitos pedidos da própria interface local.', 'FORBIDDEN', 403);
}

/**
 * O app grava no disco: recusa outros sites (CSRF), outros nomes de host
 * (DNS rebinding) e corpos que não sejam JSON.
 */
export function assertLocalRequest(request: Request): void {
  const host = request.headers.get('host') ?? new URL(request.url).host;
  if (!LOCAL_HOSTS.includes(host.replace(/:\d+$/, ''))) {
    throw forbidden();
  }

  const site = request.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin' && site !== 'none') {
    throw forbidden();
  }

  const origin = request.headers.get('origin');
  if (origin && origin.replace(/^https?:\/\//, '') !== host) {
    throw forbidden();
  }

  if (request.method === 'POST' && !request.headers.get('content-type')?.startsWith('application/json')) {
    throw new AppError('Envie o corpo como application/json.', 'FORBIDDEN', 415);
  }
}

export async function readJsonBody(request: Request): Promise<Record<string, unknown>> {
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== 'object') {
    throw new AppError('Corpo da requisição inválido.', 'INVALID_URL', 400);
  }
  return body as Record<string, unknown>;
}
