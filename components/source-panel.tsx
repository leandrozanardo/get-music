"use client"

import { Loader2 } from "lucide-react"
import { toast } from "sonner"
import { JobProgress } from "@/components/job-progress"
import { Button } from "@/components/ui/button"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useJob } from "@/lib/use-job"
import { fitsLink, type LinkKind, type LinkSource } from "@/src/domain/urls"

type Form = { placeholder: string; description: string; buttonLabel: string }

const FORMS: Record<LinkSource, Record<LinkKind, Form>> = {
  youtube: {
    track: {
      placeholder: "youtube.com/watch?v=…",
      description: "Vídeo do YouTube ou do YouTube Music. Sai um MP3 com título, artista e capa.",
      buttonLabel: "Baixar MP3",
    },
    playlist: {
      placeholder: "youtube.com/playlist?list=…",
      description: "Playlist do YouTube. Sai um ZIP com um MP3 por vídeo.",
      buttonLabel: "Baixar playlist",
    },
  },
  spotify: {
    track: {
      placeholder: "open.spotify.com/track/…",
      description: "Faixa do Spotify. O áudio vem da versão oficial no YouTube.",
      buttonLabel: "Baixar MP3",
    },
    playlist: {
      placeholder: "open.spotify.com/playlist/…",
      description:
        "Playlist do Spotify. Sai um ZIP; o áudio de cada faixa vem da versão oficial no YouTube.",
      buttonLabel: "Baixar playlist",
    },
  },
}

const KINDS: Array<{ id: LinkKind; label: string }> = [
  { id: "track", label: "Faixa" },
  { id: "playlist", label: "Playlist" },
]

type DownloadFormProps = {
  source: LinkSource
  kind: LinkKind
  url: string
  onUrlChange: (url: string) => void
  /** Devolve true se o link é de outra aba e foi levado para lá. */
  onForeignLink: (url: string) => boolean
}

function DownloadForm({ source, kind, url, onUrlChange, onForeignLink }: DownloadFormProps) {
  const { job, running, start, cancel } = useJob(`${source}-${kind}`)
  const form = FORMS[source][kind]
  const inputId = `url-${source}-${kind}`

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const trimmed = url.trim()
    if (!trimmed) {
      toast.error("Cole um link primeiro.")
      return
    }
    if (!fitsLink(trimmed, source, kind) && onForeignLink(trimmed)) return
    // Se o link for inválido, o servidor explica o motivo.
    void start({ kind: `${source}-${kind}`, url: trimmed })
  }

  return (
    <>
      <form onSubmit={handleSubmit} noValidate>
        <label htmlFor={inputId} className="sr-only">
          Link
        </label>
        <div className="slot flex flex-col gap-2 rounded-2xl p-2 transition-shadow focus-within:ring-2 focus-within:ring-ring sm:flex-row sm:items-center">
          <input
            id={inputId}
            type="text"
            inputMode="url"
            autoComplete="off"
            spellCheck={false}
            placeholder={form.placeholder}
            aria-describedby={`${inputId}-help`}
            value={url}
            disabled={running}
            onChange={(event) => onUrlChange(event.target.value)}
            onPaste={(event) => {
              const pasted = event.clipboardData.getData("text").trim()
              if (pasted && !fitsLink(pasted, source, kind) && onForeignLink(pasted)) {
                event.preventDefault()
              }
            }}
            className="h-12 min-w-0 flex-1 bg-transparent px-3 text-base text-foreground outline-none placeholder:text-muted-foreground/60 disabled:opacity-60"
          />
          <Button type="submit" size="lg" disabled={running}>
            {running ? (
              <>
                <Loader2 className="size-4 animate-spin" />
                Baixando
              </>
            ) : (
              form.buttonLabel
            )}
          </Button>
        </div>
        <p id={`${inputId}-help`} className="mt-3 text-sm leading-relaxed text-muted-foreground">
          {form.description}
        </p>
      </form>

      <JobProgress job={job} onCancel={() => void cancel()} idleHint="Aguardando um link." />
    </>
  )
}

export function SourcePanel({
  source,
  kind,
  onKindChange,
  urls,
  onUrlChange,
  onForeignLink,
}: {
  source: LinkSource
  kind: LinkKind
  onKindChange: (kind: LinkKind) => void
  urls: Record<LinkKind, string>
  onUrlChange: (kind: LinkKind, url: string) => void
  onForeignLink: (url: string) => boolean
}) {
  return (
    <Tabs value={kind} onValueChange={(value) => onKindChange(value as LinkKind)}>
      <TabsList aria-label="O que baixar">
        {KINDS.map((item) => (
          <TabsTrigger key={item.id} value={item.id}>
            {item.label}
          </TabsTrigger>
        ))}
      </TabsList>

      {KINDS.map((item) => (
        <TabsContent key={item.id} value={item.id} keepMounted className="mt-5">
          <DownloadForm
            source={source}
            kind={item.id}
            url={urls[item.id]}
            onUrlChange={(url) => onUrlChange(item.id, url)}
            onForeignLink={onForeignLink}
          />
        </TabsContent>
      ))}
    </Tabs>
  )
}
