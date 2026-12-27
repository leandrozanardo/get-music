"use client"

import { useState, useSyncExternalStore } from "react"
import { Loader2 } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { JobProgress } from "@/components/job-progress"
import { useJob } from "@/lib/use-job"

type EnrichFileResult = {
  relativePath: string
  status: "unchanged" | "updated" | "unmatched" | "error"
  filledFields: string[]
  sourcesUsed: string[]
  errorMessage?: string
}

type DirectoryPickerWindow = Window &
  typeof globalThis & {
    showDirectoryPicker?: () => Promise<FileSystemDirectoryHandle>
  }

async function collectAudioFromHandle(
  root: FileSystemDirectoryHandle,
  prefix = "",
): Promise<Array<{ relativePath: string; filename: string; file: File }>> {
  const out: Array<{ relativePath: string; filename: string; file: File }> = []
  const directory = root as FileSystemDirectoryHandle & {
    entries: () => AsyncIterableIterator<[string, FileSystemHandle]>
  }

  for await (const [name, handle] of directory.entries()) {
    const relativePath = prefix ? `${prefix}/${name}` : name
    if (handle.kind === "directory") {
      const nested = await collectAudioFromHandle(
        handle as FileSystemDirectoryHandle,
        relativePath,
      )
      out.push(...nested)
      continue
    }
    if (!/\.(mp3|m4a|flac)$/i.test(name)) continue
    const file = await (handle as FileSystemFileHandle).getFile()
    out.push({ relativePath, filename: name, file })
  }

  return out
}

const STATUS_LABEL: Record<EnrichFileResult["status"], string> = {
  updated: "Atualizado",
  unchanged: "Sem mudanças",
  unmatched: "Não encontrado",
  error: "Erro",
}

const FIELD_LABEL: Record<string, string> = {
  title: "título",
  artist: "artista",
  album: "álbum",
  albumArtist: "artista do álbum",
  genre: "gênero",
  year: "ano",
  trackNumber: "nº da faixa",
  bpm: "BPM",
  key: "tom",
  label: "gravadora",
  comment: "comentário",
  hasArtwork: "capa",
}

const STATUS_TONE: Record<EnrichFileResult["status"], string> = {
  updated: "text-primary",
  unchanged: "text-muted-foreground",
  unmatched: "text-muted-foreground",
  error: "text-destructive",
}

const noSubscribe = () => () => {}

export function MetadataPanel() {
  const [rootDir, setRootDir] = useState("")
  const [picking, setPicking] = useState(false)
  const { job, running, start, cancel } = useJob("metadata-enrich")
  const loading = picking || running
  const results = (job?.data as { results?: EnrichFileResult[] } | undefined)?.results ?? []
  const [lookupPreview, setLookupPreview] = useState<string>("")

  // No servidor não há seletor: evita divergência de hidratação.
  const supportsPicker = useSyncExternalStore(
    noSubscribe,
    () => typeof (window as DirectoryPickerWindow).showDirectoryPicker === "function",
    () => false,
  )

  function enrichByPath() {
    const trimmed = rootDir.trim()
    if (!trimmed) {
      toast.error("Informe o caminho absoluto da pasta.")
      return
    }

    setLookupPreview("")
    void start({ kind: "metadata-enrich", rootDir: trimmed })
  }

  async function pickDirectory() {
    const picker = (window as DirectoryPickerWindow).showDirectoryPicker
    if (!picker) {
      toast.error("Seu navegador não suporta o seletor de pasta. Use o caminho absoluto.")
      return
    }

    setPicking(true)
    try {
      const handle = await picker()
      // Chromium may expose path on some builds; prefer writing via server path when known
      const maybePath = (handle as FileSystemDirectoryHandle & { path?: string }).path
      if (typeof maybePath === "string" && maybePath.trim()) {
        setRootDir(maybePath)
        toast.message("Pasta selecionada — confirme o path e clique em Preencher.")
        return
      }

      const files = await collectAudioFromHandle(handle)
      if (files.length === 0) {
        toast.error("Nenhum MP3/M4A/FLAC encontrado na pasta.")
        return
      }

      const response = await fetch("/api/metadata/lookup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          files: files.map((f) => ({
            relativePath: f.relativePath,
            filename: f.filename,
            tags: {},
          })),
        }),
      })
      const data = (await response.json()) as {
        results?: Array<{ relativePath: string; suggested?: unknown; sourcesUsed?: string[] }>
        error?: string
      }
      if (!response.ok) {
        throw new Error(data.error ?? "Falha no lookup.")
      }

      setLookupPreview(
        `Prévia de ${data.results?.length ?? 0} arquivo(s). Cole o path absoluto abaixo para gravar as tags no disco.`,
      )
      toast.message("Lookup concluído — informe o path absoluto para gravar.")
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        return
      }
      toast.error(error instanceof Error ? error.message : "Não foi possível abrir a pasta.")
    } finally {
      setPicking(false)
    }
  }

  return (
    <div>
      <h2 className="text-base font-medium text-foreground">Completar as tags de uma pasta</h2>
      <p className="mt-1.5 max-w-[52ch] text-sm leading-relaxed text-muted-foreground">
        Preenche só o que está vazio: gênero, artista, álbum, data e capa. O que já existe não é
        trocado.
      </p>

      <label htmlFor="metadata-root" className="sr-only">
        Caminho da pasta
      </label>
      <div className="slot mt-5 flex flex-col gap-2 rounded-2xl p-2 transition-shadow focus-within:ring-2 focus-within:ring-ring sm:flex-row sm:items-center">
        <input
          id="metadata-root"
          type="text"
          autoComplete="off"
          spellCheck={false}
          placeholder="D:\Musicas\Eletronica"
          aria-describedby="metadata-root-help"
          value={rootDir}
          disabled={loading}
          onChange={(event) => setRootDir(event.target.value)}
          className="h-12 min-w-0 flex-1 bg-transparent px-3 text-base text-foreground outline-none placeholder:text-muted-foreground/60 disabled:opacity-60"
        />
        <Button type="button" size="lg" disabled={loading} onClick={enrichByPath}>
          {loading ? (
            <>
              <Loader2 className="size-4 animate-spin" />
              Processando
            </>
          ) : (
            "Preencher metadados"
          )}
        </Button>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-sm">
        <p id="metadata-root-help" className="text-muted-foreground">
          Caminho completo da pasta. As subpastas entram junto.
        </p>
        {supportsPicker ? (
          <button
            type="button"
            disabled={loading}
            onClick={() => void pickDirectory()}
            className="rounded-sm font-medium text-primary underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
          >
            Escolher pasta
          </button>
        ) : null}
      </div>

      <JobProgress job={job} onCancel={() => void cancel()} idleHint="Aguardando uma pasta." />

      {lookupPreview ? (
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{lookupPreview}</p>
      ) : null}

      {results.length > 0 ? (
        <ul className="mt-4 max-h-64 divide-y divide-border overflow-y-auto border-t border-border pr-2 text-sm">
          {results.map((item) => (
            <li key={item.relativePath} className="flex items-baseline justify-between gap-4 py-2.5">
              <div className="min-w-0">
                <p className="truncate text-foreground">{item.relativePath}</p>
                {item.filledFields.length > 0 ? (
                  <p className="text-muted-foreground">Preenchido: {item.filledFields.map((field) => FIELD_LABEL[field] ?? field).join(", ")}</p>
                ) : null}
                {item.errorMessage ? <p className="text-destructive">{item.errorMessage}</p> : null}
              </div>
              <span className={`shrink-0 ${STATUS_TONE[item.status]}`}>{STATUS_LABEL[item.status]}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}
