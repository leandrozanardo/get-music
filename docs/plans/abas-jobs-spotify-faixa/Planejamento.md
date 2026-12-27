# Plano: abas aninhadas, Spotify faixa, jobs com progresso e auditoria de robustez

## Context

Hoje a tela tem 4 abas planas (YouTube, Playlist YouTube, Spotify, Metadados). O pedido:

1. Unir as duas abas do YouTube em uma categoria **YouTube** com sub-abas **Faixa | Playlist**.
2. Fazer o mesmo em **Spotify**: manter Playlist e criar **Faixa** (link de faixa do Spotify → baixa a versão oficial no YouTube, mesma lógica da playlist para 1 item).
3. Auditoria forte do fluxo e da qualidade para prever e evitar erros.

Decisões do usuário nesta sessão:
- Fluxo de download vira **job com progresso** (contador, falhas por faixa, cancelar, download nativo do navegador).
- MP3 sai com **título + artista + capa** embutidos. A aba Metadados continua completando a capa quando ela não veio (comportamento fill-gaps já existente em `src/infra/tags/write-tags.ts` — só validar).

Resultado esperado: 3 categorias (YouTube, Spotify, Metadados), 4 fluxos de download sobre uma única infraestrutura de job, e os defeitos abaixo corrigidos.

## Achados da auditoria (o que quebra hoje)

**Críticos**
- `temp/` nunca é limpo: cada download deixa a pasta do job para sempre (`src/infra/temp-dir.ts`).
- Playlist YouTube falha inteira se 1 vídeo for privado/removido: yt-dlp sai com código ≠ 0 e `downloadPlaylistMp3s` lança erro (`src/infra/yt-dlp.ts`).
- Links Spotify com prefixo de idioma (`open.spotify.com/intl-pt/playlist/...`, padrão ao compartilhar no Brasil) são rejeitados pela regex de `parseSpotifyPlaylistUrl` (`src/domain/urls.ts`).
- Playlist Spotify é truncada em 100 faixas em silêncio: a página embed só traz 100 e a API só é usada quando o embed retorna zero (`src/infra/spotify-metadata.ts`).
- `ytsearch1` pega o primeiro resultado sem validar: pode vir ao vivo, cover, remix ou clipe com introdução.
- Faixas que falham na playlist Spotify somem sem aviso (só `console.warn`).
- `runYtDlp` não tem timeout nem cancelamento; se o cliente desiste, o processo continua. yt-dlp ausente no PATH vira "Internal server error".
- Segurança local: `request.json()` aceita qualquer `Content-Type`, então uma página web qualquer pode fazer POST "simples" para `localhost:3000/api/metadata/enrich` e gravar tags em qualquer pasta. `next dev` também escuta em toda a rede local.

**Importantes**
- `resolveDownloadedMp3` devolve `mp3Files[0]` quando não acha o nome esperado → pode devolver o arquivo de outra faixa. `--windows-filenames` altera o nome e causa esse desencontro.
- `sanitizeFilename` não trata nomes reservados do Windows (CON, NUL…), tamanho máximo nem `%` (que é sintaxe de template do yt-dlp).
- Faixa YouTube faz 2 chamadas ao yt-dlp (probe + download) → dobra o tempo.
- Downloads da playlist Spotify são sequenciais.
- ZIP usa compressão nível 9 em MP3 (CPU desperdiçada, ganho ~0).
- Cliente carrega o arquivo inteiro em memória (`response.blob()`) e revoga a URL logo após o clique (`lib/download.ts`).
- `parseEmbedTrackList` conta colchetes sem considerar strings; título com `[` ou `]` solto quebra o parse. O `__NEXT_DATA__` (JSON real) existe na página mas é a última estratégia.
- URLs YouTube não aceitas: `music.youtube.com`, `/shorts/`, `/embed/`, `/live/`. IDs não são validados.
- `fetchText` do Spotify sem timeout.
- JSON inválido no corpo vira 500 em vez de 400.
- Input `type="url"` bloqueia links sem `https://` que o servidor aceitaria.
- Erros chegam em inglês numa interface em português.

**Menores**
- `writeM4a` usa `spawnSync` (trava o event loop).
- Enriquecimento de metadados de pasta grande é uma requisição longa sem progresso.
- `README.md` ainda é o do create-next-app (não documenta yt-dlp/ffmpeg/variáveis Spotify).
- `scripts/check-ui-tabs.mjs` exige o rótulo "Playlist YouTube", que deixa de existir.

## Abordagem

Verificado nesta sessão: yt-dlp 2026.12.12 e ffmpeg 8.1 no PATH; `embed/track/{id}` do Spotify traz `entity.name`, `entity.artists[].name`, `entity.duration`; o `trackList` do embed de playlist traz `duration` por faixa; `ytsearch3 --flat-playlist -J` devolve `id`, `title`, `channel`, `duration`, `channel_is_verified`.

### Fase 0 — Preparação
- Ler antes de codar (exigência do `AGENTS.md`): `node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/route.md`, `.../02-route-segment-config/maxDuration.md`, `01-app/02-guides/streaming.md`, `01-app/02-guides/upgrading/version-16.md` (params assíncronos em rotas dinâmicas).
- Registrar a demanda em `docs/plans/abas-jobs-spotify-faixa/` e no índice `docs/plans/README.md`, seguindo a convenção das demandas anteriores.
- TDD por módulo (teste antes). Sem commits sem autorização explícita (regra já registrada em `.superpowers/sdd/Planejamento/progress.md`).

### Fase 1 — Domínio (puro, testável)
- `src/domain/urls.ts`
  - YouTube: aceitar `music.youtube.com`, caminhos `/shorts/ID`, `/embed/ID`, `/live/ID`; validar `videoId` (`^[A-Za-z0-9_-]{11}$`) e `playlistId`; mensagem clara para listas privadas (`WL`, `LL`).
  - Spotify: remover prefixo `/intl-xx/` e `/embed/`; aceitar URI `spotify:track:ID` / `spotify:playlist:ID`; validar ID com 22 caracteres; novo `parseSpotifyTrackUrl`; `spotify.link` e álbum/artista/episódio → erro claro pedindo link `open.spotify.com` de faixa ou playlist.
  - Novo `detectLink(input)` → `{ source, kind } | null`, usado pela UI para trocar de aba sozinha.
- `src/domain/filename.ts`: nomes reservados do Windows, limite de 150 caracteres, normalização NFC, helper `uniqueFileName(base, usados)` com sufixo ` (2)`.
- `src/domain/youtube-match.ts` (novo): `pickBestCandidate(track, candidatos)`. Pontuação: diferença de duração (≤3 s forte, >15 s penaliza muito), canal `"<Artista> - Topic"` ou canal igual ao artista/verificado, "official audio" no título; penaliza `live`, `ao vivo`, `cover`, `karaoke`, `remix`, `sped up`, `slowed`, `8d`, `instrumental` quando o termo não está no título do Spotify. Sem candidato aceitável → faixa entra na lista de falhas.
- `src/domain/errors.ts`: novos códigos `UNAVAILABLE`, `RATE_LIMITED`, `TOOL_MISSING`, `CANCELLED`, `TIMEOUT`, `NOT_FOUND`, `BUSY`, `FORBIDDEN`.

### Fase 2 — Infra
- `src/infra/yt-dlp.ts`
  - `runYtDlp(args, { signal, timeoutMs })`: mata a árvore de processos no abort/timeout (`taskkill /T /F` no Windows, pois o ffmpeg é filho), `ENOENT` → `TOOL_MISSING`, limita o stderr guardado.
  - Sempre `--ignore-config`, `--no-playlist` onde couber, `--retries 3 --fragment-retries 3 --socket-timeout 30`, `--` antes da URL.
  - Novo `downloadMp3ById(urlOuId, dir, { signal })`: uma chamada só (`-j --no-simulate`), saída `%(id)s.%(ext)s`, com `--embed-metadata --embed-thumbnail --convert-thumbnails jpg`; devolve `{ filePath, meta }`. O nome final é dado por rename no Node — elimina `--windows-filenames`, o problema do `%` e o fallback `mp3Files[0]`.
  - Novo `searchCandidates(query, n=5, { signal })` via `ytsearchN --flat-playlist -J`.
  - Novo `listPlaylist(url)` via `--flat-playlist -J` (título + entradas em 1 chamada; substitui `probePlaylistTitle`). Limite de 500 itens com aviso.
  - `mapYtDlpFailure`: vídeo privado/removido/restrito por idade ou região, 429/"confirm you're not a bot", ffmpeg ausente.
  - Remover `downloadPlaylistMp3s`, `stripLegacyPlaylistIndexPrefixes`, `fileBaseFromProbe`, `probeMediaArtistTitle` após migração.
- `src/infra/spotify-metadata.ts`
  - `SpotifyTrack` ganha `durationMs?`.
  - Ordem de parse: `__NEXT_DATA__` primeiro; demais estratégias ficam como fallback.
  - Novo `resolveSpotifyTrack(id)`: embed `track/{id}` → metatags `og:` da página → API `/v1/tracks/{id}` se houver credenciais.
  - Playlist: se o embed devolver exatamente 100 faixas e houver credenciais, usar a API paginada; sem credenciais, seguir com 100 e registrar aviso no job.
  - `fetchText` com timeout de 15 s, 1 nova tentativa e `signal` do job.
- `src/infra/tags/write-tags.ts`: para faixas vindas do Spotify, novo `writeCanonicalTitleArtist(filePath, { title, artist })` (node-id3) sobrescrevendo o que veio do vídeo. Trocar `spawnSync` por `spawn` assíncrono em `writeM4a`.
- `src/infra/zip.ts`: modo `store` (sem compressão), `readdir` assíncrono, suporte a `signal`, inclusão opcional de `_faixas-nao-baixadas.txt`.
- `src/infra/temp-dir.ts`: `removeJobDir(dir)` e `sweepStaleJobDirs()` — apaga só pastas com os prefixos de job conhecidos e mais de 6 h (não toca em outros arquivos de `temp/`, usados pelos scripts de probe).
- `src/infra/jobs/job-store.ts` (novo): `Map` em `globalThis` (sobrevive ao HMR). Job = `{ id, kind, status, total, completed, current, failures[], warnings[], result?, error?, jobDir, abort }`. Máximo de 2 jobs rodando (excedente → `BUSY` 429). Job concluído expira em 30 min e apaga a pasta. `runPool(itens, 3, fn)` para concorrência limitada.

### Fase 3 — Casos de uso e API
- `src/application/` — cada caso de uso recebe `ctx: { signal, report(), addFailure(), addWarning() }`:
  - `download-youtube-track.ts`: 1 chamada, rename com `resolveDownloadFileBase` (reuso).
  - `download-youtube-playlist.ts`: `listPlaylist` → download por item com concorrência 3 → falha de item vira entrada em `failures` → zip. Nome de arquivo passa a seguir a mesma regra da faixa (`resolveDownloadFileBase`), com `uniqueFileName` em vez de sobrescrever homônimos.
  - `download-spotify-track.ts` (novo): `resolveSpotifyTrack` → `searchCandidates` → `pickBestCandidate` → `downloadMp3ById` → tags canônicas → `buildArtistTitleBase` (reuso).
  - `download-spotify-playlist.ts`: mesma função por faixa do item acima, concorrência 3, zip com lista de falhas.
- Rotas novas (substituem `app/api/youtube/*` e `app/api/spotify/playlist`, que são removidas):
  - `POST /api/jobs` `{ kind, url }` → valida URL na hora (400) → `202 { jobId }`.
  - `GET /api/jobs/[id]` → estado para polling.
  - `GET /api/jobs/[id]/file` → stream com `Content-Disposition` (reuso de `fileDownloadResponse`).
  - `DELETE /api/jobs/[id]` → cancela e limpa.
- `app/api/_lib/http.ts`: `readJsonBody` (JSON inválido → 400) e `assertLocalRequest` (exige `Content-Type: application/json` nos POST e `Origin`/`Sec-Fetch-Site` de mesma origem; aplicado a todas as rotas, incluindo `metadata/*`).
- `package.json`: `dev` e `start` com `-H 127.0.0.1`.

### Fase 4 — Interface
- `components/download-panel.tsx`: abas de topo **YouTube | Spotify | Metadados** (3 colunas).
- `components/source-panel.tsx` (novo): sub-abas **Faixa | Playlist** (estilo segmentado menor, reuso de `components/ui/tabs.tsx`), um campo de URL por sub-aba, texto de ajuda. Sub-aba Faixa do Spotify: "Cole o link de uma faixa do Spotify — baixamos a versão oficial no YouTube."
- `components/job-progress.tsx` (novo): barra `completed/total`, item atual, botão **Cancelar**, lista de falhas/avisos ao final, link "Baixar novamente".
- `lib/jobs.ts` (substitui `lib/download.ts`): `startJob`, `pollJob` (1 s), `cancelJob`, `triggerFileDownload` (âncora para `/api/jobs/{id}/file`, sem blob). `jobId` ativo em `sessionStorage` para retomar após F5.
- `lib/error-messages.ts` (novo): mapa código → mensagem em PT-BR.
- Colar um link de outro tipo troca de aba/sub-aba sozinho via `detectLink` e avisa por toast. Input passa a `type="text"` + `inputMode="url"` com validação pelo `detectLink`.
- Acessibilidade das abas: `aria-controls`/`id` e navegação por setas em `components/ui/tabs.tsx`.
- Atualizar `scripts/check-ui-tabs.mjs` para a nova estrutura.

### Fase 5 — Metadados e documentação
- Aba Metadados usa a mesma infra: `kind: 'metadata-enrich'`, `enrichFolder` reporta progresso por arquivo e o resultado vai no estado do job. Remove a rota `metadata/enrich` síncrona.
- Teste que comprova: MP3 baixado sem capa → enrich adiciona; MP3 com capa → enrich não troca.
- `README.md`: requisitos (yt-dlp, ffmpeg), `.env.local` (`SPOTIFY_CLIENT_ID`/`SECRET` e por que importam acima de 100 faixas), como rodar.
- Scripts `evidence:*` atualizados + novo `evidence:spotify-track`.

## Arquivos críticos
`components/download-panel.tsx`, `components/source-panel.tsx`*, `components/job-progress.tsx`*, `components/ui/tabs.tsx`, `lib/jobs.ts`*, `app/api/jobs/**`*, `app/api/_lib/http.ts`, `src/domain/urls.ts`, `src/domain/filename.ts`, `src/domain/youtube-match.ts`*, `src/domain/errors.ts`, `src/infra/yt-dlp.ts`, `src/infra/spotify-metadata.ts`, `src/infra/jobs/job-store.ts`*, `src/infra/temp-dir.ts`, `src/infra/zip.ts`, `src/application/download-*.ts`, `src/application/enrich-folder.ts`, `package.json`. (* = novo)

## Fora de escopo
- Resolver `spotify.link` seguindo redirecionamento (só mensagem clara).
- Passar de 100 faixas sem credenciais Spotify (só aviso).
- Recorte quadrado da thumbnail usada como capa.

## Verificação
1. `npm run test:run` — suíte existente adaptada + novos testes: `urls` (intl, shorts, URI, IDs inválidos), `filename` (reservados, tamanho, colisão), `youtube-match` (ao vivo vs. oficial, duração), `job-store` (limite, expiração, cancelamento), `yt-dlp` (abort, ENOENT, mapeamento de erros), `spotify-metadata` (faixa, `__NEXT_DATA__`, corte em 100), casos de uso (falha parcial, cancelamento).
2. `npm run lint`, `npx tsc --noEmit`, `npm run build`, `node scripts/check-ui-tabs.mjs`.
3. `npm run evidence:youtube-track`, `evidence:youtube-playlist`, `evidence:spotify-playlist`, `evidence:spotify-track` — conferir nome do arquivo, tags (título/artista/capa) e duração próxima à do Spotify.
4. Manual em `npm run dev` (http://127.0.0.1:3000):
   - 4 fluxos de ponta a ponta; playlist com 1 vídeo privado termina com aviso, não com erro.
   - Link `open.spotify.com/intl-pt/track/...` funciona; link de álbum mostra mensagem clara.
   - Colar link de playlist na sub-aba Faixa troca de sub-aba.
   - Cancelar no meio: processo yt-dlp/ffmpeg some do Gerenciador de Tarefas e a pasta do job é apagada.
   - F5 no meio retoma o progresso.
   - `temp/` vazio de pastas de job 30 min após concluir.
   - POST com `Content-Type: text/plain` para `/api/jobs` retorna 403/415.
   - Aba Metadados em pasta com MP3 recém-baixado sem capa adiciona a capa.
