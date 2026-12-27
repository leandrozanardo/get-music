"use client"

import { useState } from "react"
import { toast } from "sonner"
import { MetadataPanel } from "@/components/metadata-panel"
import { SourcePanel } from "@/components/source-panel"
import { TracksPanel } from "@/components/tracks-panel"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { detectLink, type LinkKind, type LinkSource } from "@/src/domain/urls"

const SOURCES: Array<{ id: LinkSource; label: string }> = [
  { id: "youtube", label: "YouTube" },
  { id: "spotify", label: "Spotify" },
]

const TRACKS_TAB_ID = "tracks"
const METADATA_TAB_ID = "metadados"
const KIND_LABEL: Record<LinkKind, string> = { track: "Faixa", playlist: "Playlist" }

type BySource<T> = Record<LinkSource, T>

export function DownloadPanel() {
  const [activeTab, setActiveTab] = useState<string>("youtube")
  const [kinds, setKinds] = useState<BySource<LinkKind>>({ youtube: "track", spotify: "track" })
  const [urls, setUrls] = useState<BySource<Record<LinkKind, string>>>({
    youtube: { track: "", playlist: "" },
    spotify: { track: "", playlist: "" },
  })

  function setUrl(source: LinkSource, kind: LinkKind, url: string) {
    setUrls((previous) => ({ ...previous, [source]: { ...previous[source], [kind]: url } }))
  }

  function moveToMatchingTab(url: string): boolean {
    const match = detectLink(url)
    if (!match) return false

    setActiveTab(match.source)
    setKinds((previous) => ({ ...previous, [match.source]: match.kind }))
    setUrl(match.source, match.kind, url)
    const sourceLabel = SOURCES.find((s) => s.id === match.source)?.label
    toast.message(`Link levado para ${sourceLabel} › ${KIND_LABEL[match.kind]}.`)
    return true
  }

  return (
    <Tabs variant="underline" value={activeTab} onValueChange={setActiveTab}>
      {/* Origens à esquerda; Metadados é outra ferramenta, por isso fica à direita. */}
      <TabsList aria-label="Origem">
        {SOURCES.map((source) => (
          <TabsTrigger key={source.id} value={source.id}>
            {source.label}
          </TabsTrigger>
        ))}
        <TabsTrigger value={TRACKS_TAB_ID}>Tracks</TabsTrigger>
        <TabsTrigger value={METADATA_TAB_ID} className="ml-auto">
          Metadados
        </TabsTrigger>
      </TabsList>

      <div className="faceplate mt-6 rounded-[22px] p-5 sm:p-7">
        {/* keepMounted: trocar de aba não perde o progresso em andamento. */}
        {SOURCES.map((source) => (
          <TabsContent key={source.id} value={source.id} keepMounted>
            <SourcePanel
              source={source.id}
              kind={kinds[source.id]}
              onKindChange={(kind) => setKinds((previous) => ({ ...previous, [source.id]: kind }))}
              urls={urls[source.id]}
              onUrlChange={(kind, url) => setUrl(source.id, kind, url)}
              onForeignLink={moveToMatchingTab}
            />
          </TabsContent>
        ))}

        <TabsContent value={TRACKS_TAB_ID} keepMounted>
          <TracksPanel onLink={moveToMatchingTab} />
        </TabsContent>

        <TabsContent value={METADATA_TAB_ID} keepMounted>
          <MetadataPanel />
        </TabsContent>
      </div>
    </Tabs>
  )
}
