import { DownloadPanel } from "@/components/download-panel"

export default function Home() {
  return (
    <div className="room min-h-screen">
      <div className="mx-auto w-full max-w-[680px] px-5 pt-8 pb-20 sm:px-8 sm:pt-10">
        <p className="font-wide text-sm font-semibold text-foreground/90">get-music</p>

        <main className="mt-[10vh]">
          <h1 className="font-wide text-[2.5rem] leading-[0.95] font-extrabold tracking-[-0.02em] text-balance sm:text-[3.25rem]">
            Do link ao MP3.
          </h1>
          <p className="mt-5 max-w-[44ch] text-lg leading-relaxed text-muted-foreground">
            Faixas e playlists do YouTube e do Spotify, com título, artista e capa.
          </p>

          <div className="mt-10">
            <DownloadPanel />
          </div>
        </main>
      </div>
    </div>
  )
}
