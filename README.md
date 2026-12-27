# get-music

Interface local para baixar MP3 do YouTube e do Spotify e completar metadados de uma pasta.

## Requisitos

- Node.js 20 ou superior
- [yt-dlp](https://github.com/yt-dlp/yt-dlp) no `PATH` (mantenha atualizado: `yt-dlp -U`)
- [ffmpeg](https://ffmpeg.org/) no `PATH`

## Como rodar

```bash
npm install
npm run dev
```

Abra <http://127.0.0.1:3000>. O servidor escuta só na sua máquina e recusa pedidos de outros sites.

## O que faz

| Aba | Faixa | Playlist |
|---|---|---|
| YouTube | vídeo ou YouTube Music → MP3 | ZIP com até 500 faixas |
| Spotify | busca a versão oficial no YouTube → MP3 | ZIP |
| Tracks | nome da música → até 5 versões, a original primeiro → MP3 | |
| Metadados | preenche só as tags vazias dos MP3/M4A/FLAC de uma pasta | |

Os MP3 saem com título, artista e capa. Depois de baixar, cada faixa passa pelo mesmo preenchimento
da aba Metadados: álbum, gênero e ano entram quando o iTunes, o Deezer ou o MusicBrainz reconhecem a
faixa (um resultado só é aceito se título e artista conferem). Faixas que falharem aparecem na tela e em
`_faixas-nao-baixadas.txt` dentro do ZIP. Arquivos temporários ficam em `temp/` e são apagados
30 minutos após o término.

## Tracks

O catálogo só identifica a música (artista, título e duração): Beatport primeiro, Deezer se o Beatport
falhar ou não conhecer a faixa. O áudio vem sempre do YouTube, na melhor qualidade. O rótulo "Original"
só aparece quando um catálogo confirmou a faixa. O Beatport costuma recusar pedidos automáticos (403);
nesse caso a tela avisa e a conferência fica com o Deezer.

## Spotify (opcional)

Sem credenciais, só dá para ler as primeiras 100 faixas de uma playlist. Para ler tudo, crie um app
em <https://developer.spotify.com/dashboard> e adicione em `.env.local`:

```bash
SPOTIFY_CLIENT_ID=...
SPOTIFY_CLIENT_SECRET=...
```

## Verificação

```bash
npm run test:run
npm run lint
npm run build
node scripts/check-ui-tabs.mjs
npm run evidence:youtube-track   # baixam de verdade (precisam de internet)
npm run evidence:youtube-playlist
npm run evidence:spotify-track
npm run evidence:spotify-playlist
```
