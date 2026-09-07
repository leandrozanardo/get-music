# aba-metadados-pasta — Brainstorming

## Metadados (fail-closed)

```yaml
porte: gateavel
sdd: true
status_demanda: OPEN
continua_de: ["download-musica-spa", "filenames-titulo-mp3"]
```
## Prompt (literal)

Certo, vamos criar uma nova feature.

Deve haver uma nova aba chamada Metadados.

Como ela funciona, eu vou indicar uma pasta do meu pc e ela deve olhar cada track dessa pasta, procurar nessas plataformas qual é a música e preencher todos os metadados que não existem.
Se o metadado já existir não mexe no que já tem.
Deve tentar preencher genero, data de lançamento, artista, algum e tudo mais que existir na track já e não estiver preenchido.
Deve consultar primeiro os sites que tem mais chances de conseguir esses dados mas se não achar tudo vai fazendo fallback nos outros puxando o que ainda não encontrou. Não deve substituir o que já foi preenchido.
Não pode ter ações destrutivas para o mp3 em si, ele deve funcionar perfeitamente após receber esses dados.
O software só tem permissão de atuar na pasta informada, ele não pode saber daquele nível pra cima, mas nas pastas internas pode e deve.

/harness

## Classificação

**Architectural** — novo subsistema (scan FS + providers externos + escrita ID3 fill-gaps + nova aba UI). Não há fluxo de metadados locais no repo hoje.

## Contexto verificado no código

- Caminhos reais (Graft):
  - `components/download-panel.tsx` — `DOWNLOAD_TABS` (YouTube / Playlist YouTube / Spotify); gate UI `scripts/check-ui-tabs.mjs`
  - `app/page.tsx` — Home renderiza `DownloadPanel`
  - `src/infra/spotify-metadata.ts` — metadados só no fluxo Spotify→YT (não tags locais)
  - `src/domain/filename.ts` — `buildArtistTitleBase` / `sanitizeFilename` (útil como hint de busca)
  - `src/domain/errors.ts` — `AppError` com códigos tipados
  - Sem leitor/escritor ID3 indexado no grafo
- `docs/plans_old/` consultado: pasta ausente; planos CLOSED em `docs/plans/` (download + filenames)
- CLIs: node@24.13.0, npm@11.6.2, graft@0.16.0
- Graft fresco: sim (`npm run graft:refresh` OK)
- unlazy presente: sim (`.agents/skills/unlazy`)

## Requisitos traváveis (do prompt)

1. Nova aba **Metadados**
2. Usuário indica pasta local
3. Recursivo **dentro** da pasta; **proibido** acessar ancestral da raiz informada
4. Por track: enriquecer só campos **vazios** (fill-gaps); nunca sobrescrever preenchidos
5. Cascata de fontes (melhor hit rate primeiro → fallbacks só para gaps restantes)
6. Escrita **não destrutiva** do áudio (sem re-encode; arquivo continua tocável)
7. Campos alvo: gênero, data de lançamento, artista, álbum e demais tags já suportáveis na track

## Abordagens

### A — API server-side (path absoluto) + cascade de providers + tag write in-place
- O que é: aba envia path da pasta para `POST /api/metadata/enrich`; servidor (Next local) lista áudio sob a raiz sandboxed, lê tags, consulta Discogs → MusicBrainz → … só para gaps, grava frames ID3/outros **sem** re-encodar stream.
- Prós: alinha com o padrão atual (server faz I/O pesado); path sandbox testável; funciona com pastas grandes; mesma máquina do `yt-dlp`.
- Contras: exige app rodando localmente; path digitado/colado (ou seletor que devolva path no OS); APIs externas + chaves; Beatport oficial é restrito.
- Quando faz sentido: tool local de biblioteca (caso deste repo).
- Trade-off: UX de path vs controle total de FS e segurança.

### B — File System Access API no browser (handles)
- O que é: `showDirectoryPicker()`; leitura/escrita via handles no Chromium; lookups via API routes só com query de busca (sem path server).
- Prós: sandbox nativo do browser; sem path string no servidor.
- Contras: Chromium-only; handles não dão path clássico; write de tags em stream é mais frágil; diverge do padrão server do app.
- Quando faz sentido: deploy web remoto sem FS local no server.
- Trade-off: portabilidade de UX vs aderência ao stack atual.

### C — CLI/`beets`/Picard externo orquestrado pela UI
- O que é: UI dispara processo externo com plugins Discogs/MusicBrainz.
- Prós: matching maduro; menos código de providers.
- Contras: dependência pesada/opaca; difícil garantir fill-gaps estrito e sandbox; frágil no Windows; fora do estilo Clean Architecture do repo.
- Quando faz sentido: spike pessoal, não produto integrado.
- Trade-off: velocidade inicial vs controle/testabilidade.

### Recomendação

**A** — mantém arquitetura do `get-music`, permite sandbox explícito, testes unitários de merge fill-gaps + path jail, e escrita controlada (só tags).

## Cascade de fontes (travada no lote)

Ordem de consulta para **gaps restantes** (nunca sobrescreve; após o 1º hit útil só pede o que faltou):

0. Tags já no arquivo + hint do filename (`Artista - Título` se parseável)
1. Discogs
2. Beatport
3. Traxsource
4. Juno Download
5. MusicBrainz (+ Cover Art Archive se capa vazia)
6. Bandcamp
7. Spotify
8. Resident Advisor

Merge: `final[field] = existing[field] ?? firstNonEmpty(providerResults[field])`.  
Sem AcoustID. Soft-fail por provider.
## Aceite (testável)

- AC-01: Existe aba com label **Metadados** (gate UI atualizado).
- AC-02: Dado path raiz válido, o job lista áudio na raiz e em **subpastas**; recusa path fora/ancestral (path jail).
- AC-03: Campo já preenchido na tag **não** muda após enrich (assert byte-a-byte do frame ou valor lido).
- AC-04: Campo vazio é preenchido quando alguma fonte da cascade retorna valor (fixture mock de providers).
- AC-05: Após escrita, o arquivo continua decodificável como áudio (smoke: tamanho/stream não re-encodado; tag round-trip).
- AC-06: Relatório por arquivo: matched / parcialmente preenchido / sem match / erro — sem crash do lote inteiro.
- AC-07: Formatos `.mp3`, `.m4a`, `.flac` listados e graváveis (fill-gaps).
- AC-08: UI híbrida — branch `showDirectoryPicker` + fallback path absoluto.
## DoD (inclui barras C)

- DoD-01: Aceite 1:1 com evidência em `Testes.md`
- DoD-unitarios: `npm run test:run` verde cobrindo merge, sandbox, adapters
- DoD-lint-typecheck: `npm run lint` + `npm run build` verdes
- DoD-secrets: chaves API só em env local; nunca commitadas/logadas
- DoD-security: path jail; sem path traversal (`..`); sem SSRF arbitrário além dos hosts allowlisted dos providers
- DoD-graft: refresh pós + citar símbolo `path:line`
- DoD-non-destructive: escrita só de tags; proibido `-x`/`ffmpeg` re-encode no fluxo Metadados

## Fora de escopo

- Renomear arquivos / reorganizar pastas
- Sobrescrever tags existentes
- Deploy remoto com FS do usuário (só uso local)
- UI de edição manual campo-a-campo
- Fingerprint AcoustID
- Garantia de hit rate 100% em providers sem API pública (soft-fail OK)
## Ambiente de evidência

- Local (`next dev` / vitest) — **proibido PROD**
- Fixtures MP3 sintéticos com tags parciais (sem PII)

## Comando de teste previsto

```bash
npm run test:run
npm run lint
npm run build
node scripts/check-ui-tabs.mjs
```

## Q&A / lote — respostas humanas (2026-09-06)

| Q | Resposta | Travamento |
|---|----------|------------|
| Q1 | **C** híbrido + fallback path/picker | Path mode grava com confiabilidade; picker Chromium + fallback path |
| Q2 | **Todos os 8** na melhor ordem; pós-1º fallback só gaps | Discogs→Beatport→Traxsource→Juno→MusicBrainz→Bandcamp→Spotify→RA |
| Q3 | **Sim** capa se vazia | Cover Art / provider artwork só se `!hasArtwork` |
| Q4 | **Não** AcoustID | Fora de escopo |
| Q5 | **Todos** | `.mp3` `.m4a` `.flac` |
| Q6 | **A** | `sdd: true` |

## PILOT / aprovação

```yaml
lote_aprovado: true
lote_aprovado_em: "2026-09-06T11:34:00-03:00"
lote_aprovado_por: human
ask_git_at_end: true
```
