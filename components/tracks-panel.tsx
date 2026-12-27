"use client"

import { useState } from "react"
import { Download, Loader2 } from "lucide-react"
import { toast } from "sonner"
import { JobProgress } from "@/components/job-progress"
import { Button } from "@/components/ui/button"
import { searchTracks } from "@/lib/jobs"
import { useJob } from "@/lib/use-job"
import { cn } from "@/lib/utils"
import type { TrackSearchResult } from "@/src/application/search-tracks"
import type { TrackVersion } from "@/src/domain/track-search"

const SOURCE_LABEL = { beatport: "Beatport", deezer: "Deezer" } as const

function formatDuration(seconds?: number): string | null {
  if (!seconds) return null
  const total = Math.round(seconds)
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`
}

function referenceNote({ reference, beatportDown }: TrackSearchResult): string {
  const blocked = beatportDown ? " O Beatport não respondeu." : ""
  return reference
    ? `${reference.artist} - ${reference.title}, conferida no ${SOURCE_LABEL[reference.source]}.${blocked}`
    : `Nenhum catálogo confirmou a original; a ordem vem só do YouTube.${blocked}`
}

/** `onLink`: devolve true se o texto era um link e foi levado para a aba dele. */
export function TracksPanel({ onLink }: { onLink: (text: string) => boolean }) {
  const { job, running, start, cancel } = useJob("tracks")
  const [query, setQuery] = useState("")
  const [searching, setSearching] = useState(false)
  const [result, setResult] = useState<TrackSearchResult | null>(null)

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const name = query.trim()
    if (!name) {
      toast.error("Digite o nome da música.")
      return
    }
    if (onLink(name)) return

    setSearching(true)
    setResult(null)
    try {
      setResult(await searchTracks(name))
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível buscar.")
    } finally {
      setSearching(false)
    }
  }

  function download(version: TrackVersion) {
    void start({
      kind: "track-version",
      url: `https://www.youtube.com/watch?v=${version.id}`,
      ...version.tags,
    })
  }

  return (
    <>
      <form onSubmit={handleSubmit} noValidate>
        <label htmlFor="track-name" className="sr-only">
          Nome da música
        </label>
        <div className="slot flex flex-col gap-2 rounded-2xl p-2 transition-shadow focus-within:ring-2 focus-within:ring-ring sm:flex-row sm:items-center">
          <input
            id="track-name"
            type="text"
            autoComplete="off"
            spellCheck={false}
            maxLength={200}
            placeholder="Artista - Título"
            aria-describedby="track-name-help"
            value={query}
            disabled={searching}
            onChange={(event) => setQuery(event.target.value)}
            className="h-12 w-full min-w-0 shrink-0 bg-transparent px-3 text-base sm:w-auto sm:shrink sm:grow sm:basis-0 text-foreground outline-none placeholder:text-muted-foreground/60 disabled:opacity-60"
          />
          <Button type="submit" size="lg" disabled={searching}>
            {searching ? (
              <>
                <Loader2 className="size-4 animate-spin" />
                Buscando
              </>
            ) : (
              "Buscar"
            )}
          </Button>
        </div>
        <p id="track-name-help" className="mt-3 text-sm leading-relaxed text-muted-foreground">
          Digite o nome da música. A original aparece primeiro; remixes e ao vivo vêm depois.
        </p>
      </form>

      <div aria-live="polite">
        {result && result.versions.length === 0 ? (
          <p className="mt-6 text-sm text-foreground">
            Nada encontrado. Confira a grafia ou inclua o artista.
          </p>
        ) : null}

        {result && result.versions.length > 0 ? (
          <div className="mt-6">
            <p className="text-sm text-muted-foreground">{referenceNote(result)}</p>
            <ul className="mt-3 divide-y divide-border border-y border-border">
              {result.versions.map((version) => (
                <li key={version.id} className="flex items-center gap-4 py-3">
                  <div className="min-w-0 flex-1">
                    <a
                      href={`https://www.youtube.com/watch?v=${version.id}`}
                      target="_blank"
                      rel="noreferrer"
                      title={version.title}
                      className="block truncate rounded-sm text-[15px] font-medium text-foreground underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {version.title}
                    </a>
                    <p className="mt-0.5 truncate text-sm text-muted-foreground tabular-nums">
                      {version.label ? (
                        <span className={cn("font-medium", version.main && "text-primary")}>
                          {version.label}
                          {" · "}
                        </span>
                      ) : null}
                      {[formatDuration(version.durationSec), version.channel].filter(Boolean).join(" · ")}
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant={version.main ? "default" : "secondary"}
                    disabled={running}
                    aria-label={`Baixar ${version.title}`}
                    onClick={() => download(version)}
                  >
                    <Download />
                    Baixar
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>

      <JobProgress job={job} onCancel={() => void cancel()} idleHint="Aguardando uma escolha." />
    </>
  )
}
