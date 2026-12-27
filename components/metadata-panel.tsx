"use client"

import { useState, useSyncExternalStore } from "react"
import { Loader2 } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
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
    <div className="w-full max-w-xl space-y-4 pt-2">
      <div className="space-y-2">
        <Label htmlFor="metadata-root">Pasta (caminho absoluto)</Label>
        <Input
          id="metadata-root"
          type="text"
          autoComplete="off"
          spellCheck={false}
          placeholder="D:\\Musicas\\Eletronica"
          value={rootDir}
          disabled={loading}
          onChange={(event) => setRootDir(event.target.value)}
        />
        <p className="text-sm text-muted-foreground">
          Preenche só tags vazias (gênero, artista, álbum, data, capa…). Não sobrescreve o que já
          existe. Atua só dentro desta pasta e subpastas.
        </p>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row">
        {supportsPicker ? (
          <Button
            type="button"
            variant="secondary"
            className="flex-1"
            disabled={loading}
            onClick={() => void pickDirectory()}
          >
            Escolher pasta
          </Button>
        ) : null}
        <Button
          type="button"
          size="lg"
          className="flex-1"
          disabled={loading}
          onClick={enrichByPath}
        >
          {loading ? (
            <>
              <Loader2 className="size-4 animate-spin" />
              Processando...
            </>
          ) : (
            "Preencher metadados"
          )}
        </Button>
      </div>

      <JobProgress job={job} onCancel={() => void cancel()} />

      {lookupPreview ? (
        <p className="text-sm text-muted-foreground">{lookupPreview}</p>
      ) : null}

      {results.length > 0 ? (
        <ul className="max-h-64 space-y-2 overflow-y-auto text-sm">
          {results.map((item) => (
            <li key={item.relativePath} className="border-b border-border/40 pb-2">
              <span className="font-medium text-foreground">{item.relativePath}</span>
              <span className="text-muted-foreground"> — {item.status}</span>
              {item.filledFields.length > 0 ? (
                <span className="text-muted-foreground">
                  {" "}
                  (+{item.filledFields.join(", ")})
                </span>
              ) : null}
              {item.errorMessage ? (
                <span className="text-destructive"> {item.errorMessage}</span>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}
