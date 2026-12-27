"use client"

import { Loader2 } from "lucide-react"
import { toast } from "sonner"
import { JobProgress } from "@/components/job-progress"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useJob } from "@/lib/use-job"
import { fitsLink, type LinkKind, type LinkSource } from "@/src/domain/urls"

type Form = { placeholder: string; description: string; buttonLabel: string }

const FORMS: Record<LinkSource, Record<LinkKind, Form>> = {
  youtube: {
    track: {
      placeholder: "https://www.youtube.com/watch?v=...",
      description: "Cole o link de um vídeo do YouTube ou YouTube Music.",
      buttonLabel: "Baixar MP3",
    },
    playlist: {
      placeholder: "https://www.youtube.com/playlist?list=...",
      description: "Cole o link de uma playlist do YouTube.",
      buttonLabel: "Baixar playlist",
    },
  },
  spotify: {
    track: {
      placeholder: "https://open.spotify.com/track/...",
      description: "Cole o link de uma faixa do Spotify — baixamos a versão oficial no YouTube.",
      buttonLabel: "Baixar MP3",
    },
    playlist: {
      placeholder: "https://open.spotify.com/playlist/...",
      description: "Cole o link de uma playlist do Spotify.",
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
    <div className="space-y-4">
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor={inputId}>Link</Label>
          <Input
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
          />
          <p id={`${inputId}-help`} className="text-sm text-muted-foreground">
            {form.description}
          </p>
        </div>

        <Button type="submit" size="lg" className="w-full" disabled={running}>
          {running ? (
            <>
              <Loader2 className="size-4 animate-spin" />
              Baixando...
            </>
          ) : (
            form.buttonLabel
          )}
        </Button>
      </form>

      <JobProgress job={job} onCancel={() => void cancel()} />
    </div>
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
    <Tabs value={kind} onValueChange={(value) => onKindChange(value as LinkKind)} className="pt-2">
      <TabsList className="mx-auto w-auto">
        {KINDS.map((item) => (
          <TabsTrigger key={item.id} value={item.id} className="min-w-28 flex-none py-1.5">
            {item.label}
          </TabsTrigger>
        ))}
      </TabsList>

      {KINDS.map((item) => (
        <TabsContent key={item.id} value={item.id} keepMounted>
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
