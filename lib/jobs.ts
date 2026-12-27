/** Cliente da API de jobs. */
import type { TrackSearchResult } from "@/src/application/search-tracks"

export type JobView = {
  id: string;
  status: "running" | "done" | "error" | "cancelled"
  total: number
  completed: number
  current: string
  failures: Array<{ item: string; reason: string }>
  warnings: string[]
  error?: { message: string; code: string }
  fileName?: string
  data?: unknown
}

export type JobRequest =
  | { kind: "youtube-track" | "youtube-playlist" | "spotify-track" | "spotify-playlist"; url: string }
  | { kind: "track-version"; url: string; artist?: string; title?: string }
  | { kind: "metadata-enrich"; rootDir: string }

export class JobRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message)
  }
}

async function call(input: string, init?: RequestInit): Promise<Response> {
  let response: Response
  try {
    response = await fetch(input, init)
  } catch {
    throw new JobRequestError("Sem conexão com o servidor local. Ele está rodando?", 0)
  }

  if (!response.ok) {
    const payload = (await response.json().catch(() => ({}))) as { error?: string }
    throw new JobRequestError(payload.error ?? `Falha no pedido (${response.status}).`, response.status)
  }
  return response
}

export async function startJob(request: JobRequest): Promise<string> {
  const response = await call("/api/jobs", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(request),
  })
  return ((await response.json()) as { jobId: string }).jobId
}

export async function searchTracks(query: string): Promise<TrackSearchResult> {
  const response = await call("/api/tracks/search", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query }),
  })
  return response.json() as Promise<TrackSearchResult>
}

export async function getJob(id: string): Promise<JobView> {
  return (await call(`/api/jobs/${id}`, { cache: "no-store" })).json() as Promise<JobView>
}

export async function cancelJob(id: string): Promise<void> {
  await call(`/api/jobs/${id}`, { method: "DELETE" })
}

export const jobFileUrl = (id: string) => `/api/jobs/${id}/file`

/** O navegador baixa direto do servidor, sem carregar o arquivo na memória. */
export function triggerFileDownload(id: string): void {
  const anchor = document.createElement("a")
  anchor.href = jobFileUrl(id)
  anchor.download = ""
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
}
