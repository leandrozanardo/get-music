import type { CSSProperties } from "react"
import type { Metadata, Viewport } from "next"
import { Archivo } from "next/font/google"
import { Toaster } from "sonner"
import "./globals.css"

// Uma família só: o eixo de largura dá o corte largo dos títulos.
const archivo = Archivo({
  variable: "--font-archivo",
  subsets: ["latin"],
  axes: ["wdth"],
})

export const metadata: Metadata = {
  title: "get-music",
  description: "Baixe faixas e playlists do YouTube e Spotify em MP3.",
}

export const viewport: Viewport = {
  themeColor: "#131718",
}

const toastColors = {
  "--normal-bg": "var(--popover)",
  "--normal-text": "var(--foreground)",
  "--normal-border": "var(--input)",
} as CSSProperties

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="pt-BR" className={`${archivo.variable} dark h-full antialiased`}>
      <body className="min-h-full">
        {children}
        <Toaster
          theme="dark"
          position="bottom-center"
          closeButton
          style={toastColors}
          toastOptions={{ style: { fontFamily: "inherit" } }}
        />
      </body>
    </html>
  )
}
