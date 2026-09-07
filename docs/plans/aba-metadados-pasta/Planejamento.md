# aba-metadados-pasta — Planejamento

> **For agentic workers:** REQUIRED SUB-SKILL: `subagent-driven-development` (`sdd: true`). Steps use checkbox (`- [ ]`). **Sem commits** sem auth humana explícita.

**Goal:** Aba Metadados enriquece tags de áudio numa pasta local (fill-gaps only) via cascade de 8 providers, com path jail e escrita não destrutiva.

**Architecture:** Ports & adapters — `FolderSource` (path server **ou** File System Access handles), `TagStore` (read/write por formato), `MetadataProvider[]` em ordem fixa com merge fill-gaps (cada provider só recebe/consulta campos ainda vazios). Application `enrichFolder` orquestra scan → merge → write → relatório. UI híbrida: picker Chromium quando disponível + fallback path absoluto.

**Tech Stack:** Next.js 16 (API routes), Vitest, `music-metadata` (read), writers in-place por formato (MP3/M4A/FLAC), `fetch` allowlisted para providers, Zod.

**Spec:** `docs/plans/aba-metadados-pasta/Brainstorming.md`

**Status:** PRONTO

## Global Constraints

- Fill-gaps only: `final[k] = existing[k] ?? firstNonEmpty(providers…[k])` — never overwrite non-empty.
- Path jail: resolved realpath must stay under root; reject `..` / symlink escape.
- Non-destructive: **no** ffmpeg/`-x`/re-encode; only tag atoms/frames.
- Formats: `.mp3`, `.m4a`, `.flac` (case-insensitive).
- Providers (order): Discogs → Beatport → Traxsource → Juno Download → MusicBrainz → Bandcamp → Spotify → Resident Advisor. After first provider that fills anything, subsequent calls pass **only remaining gaps** (skip provider if no gaps left for its capability set).
- Cover art: fill only if artwork missing (Q3).
- No AcoustID (Q4).
- Secrets: env only (`DISCOGS_TOKEN`, Spotify already-pattern, etc.); never log tokens.
- Host allowlist per provider; soft-fail + continue cascade on provider error.
- `sdd: true`; git write only with human auth at end.
- Comments in code: English. UI copy: PT-BR.

## Decisões travadas (lote)

| Q | Escolha |
|---|---------|
| Q1 Runtime | **C** híbrido (picker + fallback path) |
| Q2 Providers | **8 fontes** na ordem acima |
| Q3 Capa | **Sim** se vazia |
| Q4 AcoustID | **Não** |
| Q5 Formatos | **mp3 + m4a + flac** |
| Q6 SDD | **A** `sdd: true` |

## Mapa de arquivos

| Path | Responsabilidade |
|------|------------------|
| `src/domain/audio-tags.ts` | `AudioTagFields`, `isEmptyField`, `mergeFillGaps` |
| `src/domain/path-jail.ts` | `assertInsideRoot(root, candidate)` |
| `src/domain/filename.ts` | reuse parse hint if exported; else `parseArtistTitleHint` |
| `src/application/enrich-folder.ts` | use case + report types |
| `src/infra/tags/read-tags.ts` | music-metadata → `AudioTagFields` |
| `src/infra/tags/write-tags.ts` | in-place writers per ext |
| `src/infra/fs/server-folder-source.ts` | recursive list under jail |
| `src/infra/providers/*.ts` | one adapter each + shared HTTP client |
| `src/infra/providers/cascade.ts` | ordered fill-gaps loop |
| `app/api/metadata/enrich/route.ts` | path-mode API |
| `app/api/metadata/lookup/route.ts` | picker-mode: tags+hints → gap fills (no FS write on server) |
| `components/metadata-panel.tsx` | aba UI híbrida |
| `components/download-panel.tsx` or `app/page.tsx` | integrar 4ª aba / painel |
| `scripts/check-ui-tabs.mjs` | assert label `Metadados` |
| `src/domain/errors.ts` | novos códigos tipados |

---

### T1 — Domain: fill-gaps merge + tag model

**Files:**
- Create: `src/domain/audio-tags.ts`, `src/domain/audio-tags.test.ts`

**Produces:**
```ts
export type AudioTagFields = {
  title?: string;
  artist?: string;
  album?: string;
  albumArtist?: string;
  genre?: string;
  year?: string; // release year or ISO date string when available
  trackNumber?: string;
  bpm?: string;
  key?: string;
  label?: string;
  comment?: string;
  hasArtwork?: boolean;
};

export function isEmptyField(value: string | undefined): boolean;
export function mergeFillGaps(existing: AudioTagFields, incoming: AudioTagFields): AudioTagFields;
export function remainingGaps(existing: AudioTagFields): (keyof AudioTagFields)[];
```

- [ ] **Step 1:** Red — tests: empty filled; non-empty preserved; `hasArtwork: true` blocks artwork fill flag; partial merge.
- [ ] **Step 2:** `npm run test:run -- src/domain/audio-tags.test.ts` → FAIL
- [ ] **Step 3:** Green — implement merge/gaps
- [ ] **Step 4:** same command → PASS

---

### T2 — Domain: path jail

**Files:**
- Create: `src/domain/path-jail.ts`, `src/domain/path-jail.test.ts`

**Produces:**
```ts
export function assertInsideRoot(rootDir: string, candidatePath: string): string; // returns resolved path or throws AppError
```

- [ ] **Step 1:** Red — allow file under root/subfolder; reject `../escape`, different drive, symlink-out (mock with temp dirs).
- [ ] **Step 2:** FAIL then Green with `fs.realpathSync` + prefix check (`rootWithSep`).
- [ ] **Step 3:** PASS

---

### T3 — Tag read/write (non-destructive)

**Files:**
- Create: `src/infra/tags/read-tags.ts`, `src/infra/tags/write-tags.ts`, tests with fixture bytes under `src/infra/tags/__fixtures__/` (tiny valid mp3/m4a/flac or generate in test setup)
- Modify: `package.json` deps (`music-metadata` + minimal writers)

**Rules:** Writers update only tag chunks; assert audio payload length unchanged when possible (mp3: compare MPEG frame region or file size delta ≈ tag delta only).

- [ ] **Step 1:** Red — read round-trip fields; write only missing title leaves existing artist; reject unknown extension.
- [ ] **Step 2:** Implement read via `music-metadata`; write via format-specific libs (prefer pure-JS; document if CLI `metaflac` required — must be optional soft path).
- [ ] **Step 3:** PASS + assert no ffmpeg in this module

---

### T4 — Server folder source (list)

**Files:**
- Create: `src/infra/fs/server-folder-source.ts`, `*.test.ts`

**Produces:**
```ts
export type AudioFileRef = { absolutePath: string; relativePath: string; ext: 'mp3' | 'm4a' | 'flac' };
export async function listAudioFiles(rootDir: string): Promise<AudioFileRef[]>;
```

- [ ] **Step 1:** Red — nested folders included; parent of root not readable via jail; non-audio skipped.
- [ ] **Step 2:** Green recursive `fs` + `assertInsideRoot` on every entry
- [ ] **Step 3:** PASS

---

### T5 — Provider cascade (8 adapters + gap-shrinking)

**Files:**
- Create: `src/infra/providers/types.ts`, `http.ts` (allowlist), `cascade.ts`, `discogs.ts`, `beatport.ts`, `traxsource.ts`, `juno.ts`, `musicbrainz.ts`, `bandcamp.ts`, `spotify.ts`, `resident-advisor.ts`, `cascade.test.ts`
- Prefer official/public APIs; if HTML needed, parse minimally, rate-limit, soft-fail. Never throw away whole job on one provider.

**Produces:**
```ts
export interface MetadataProvider {
  readonly id: string;
  readonly order: number;
  lookup(query: { hints: AudioTagFields; filenameHint?: string; gaps: (keyof AudioTagFields)[] }): Promise<AudioTagFields>;
}
export function providerCascade(): MetadataProvider[]; // fixed order
export async function enrichTagsWithCascade(existing: AudioTagFields, filenameHint: string | undefined, providers: MetadataProvider[]): Promise<{ merged: AudioTagFields; sourcesUsed: string[] }>;
```

**Order (locked):** discogs(1) → beatport(2) → traxsource(3) → juno(4) → musicbrainz(5) → bandcamp(6) → spotify(7) → resident-advisor(8).

- [ ] **Step 1:** Red — mock providers: P1 fills artist; P2 called only with remaining gaps (not artist); P3 skipped if no gaps; existing title never overwritten; provider throw → continue.
- [ ] **Step 2:** Implement cascade + stub adapters (real HTTP behind feature flags/env; unit tests mock `fetch`).
- [ ] **Step 3:** PASS

**Adapter notes (implementation):**
- Discogs: `/database/search` + release lookup (token).
- MusicBrainz: recording/release-group + Cover Art Archive if `!hasArtwork`.
- Spotify: reuse patterns from `src/infra/spotify-metadata.ts` where possible (search track).
- Beatport/Traxsource/Juno/Bandcamp/RA: ACL adapters; if blocked/no key → empty result + log warn (no crash).

---

### T6 — Application `enrichFolder` (path mode)

**Files:**
- Create: `src/application/enrich-folder.ts`, `enrich-folder.test.ts`
- Modify: `src/domain/errors.ts` — codes e.g. `PATH_JAIL`, `METADATA_PROVIDER`, `UNSUPPORTED_AUDIO`, `EMPTY_FOLDER`

**Produces:**
```ts
export type EnrichFileResult = {
  relativePath: string;
  status: 'unchanged' | 'updated' | 'unmatched' | 'error';
  filledFields: string[];
  sourcesUsed: string[];
  errorMessage?: string;
};
export async function enrichFolder(rootDir: string): Promise<{ results: EnrichFileResult[] }>;
```

- [ ] **Step 1:** Red — one file with empty genre gets genre from mock cascade; pre-filled artist untouched; per-file error doesn't abort siblings.
- [ ] **Step 2:** Wire list → read → cascade → write
- [ ] **Step 3:** PASS

---

### T7 — API routes

**Files:**
- Create: `app/api/metadata/enrich/route.ts` (body `{ rootDir: string }` → `enrichFolder`)
- Create: `app/api/metadata/lookup/route.ts` (body `{ files: { relativePath, tags, filename }[] }` → gap fills only; **no** server FS write — for picker mode)
- Modify: `app/api/_lib/http.ts` if shared helpers needed

- [ ] **Step 1:** Red — route tests or thin handler tests: missing rootDir → 400; jail escape → 400; happy path returns results array.
- [ ] **Step 2:** Green
- [ ] **Step 3:** PASS

---

### T8 — UI híbrida + aba Metadados

**Files:**
- Create: `components/metadata-panel.tsx`
- Modify: `app/page.tsx` and/or `components/download-panel.tsx` to expose 4th tab **Metadados** (prefer split panel to avoid overloading download-only types)
- Modify: `scripts/check-ui-tabs.mjs` — require label `Metadados`

**UX:**
1. Se `window.showDirectoryPicker` → botão “Escolher pasta”; enumera handles; POST `/api/metadata/lookup`; escreve tags no client via writable streams **ou** round-trip bytes só de tags se necessário (prefer write via handle + same tag writers compiled for edge — if too heavy, fallback: instruct path mode for write reliability and use picker only to *suggest* path when available).
2. Fallback sempre visível: input path + “Preencher metadados” → POST `/api/metadata/enrich`.
3. Progresso/relatório: lista relativePath + status + campos preenchidos.
4. Toast success/destructive via padrão do app (`sonner`).

**Pragmatic hybrid (locked for implementers):**  
- **Path mode** = source of truth for write reliability (server TagStore).  
- **Picker mode** = enumerate + build path suggestion when the browser exposes it; if absolute path unavailable, send file metadata to `/lookup` and, when write-from-handle is not viable in Node writers, show results preview + CTA “cole o path absoluto para gravar” **or** implement handle-based write with a browser-safe tag writer for mp3 first. Minimum bar: path mode fully writes; picker mode at least lists + lookup preview; if handle write lands in same PR, cover it with a gate.

- [ ] **Step 1:** Update `check-ui-tabs.mjs` red/green for `Metadados`
- [ ] **Step 2:** Implement panel + wire page
- [ ] **Step 3:** `node scripts/check-ui-tabs.mjs` → `ui-tabs-ok`

---

### T9 — Evidence + quality gates

- [ ] `npm run test:run` — all green
- [ ] `npm run lint`
- [ ] `npm run build`
- [ ] `node scripts/check-ui-tabs.mjs`
- [ ] `npm run graft:refresh` — cite new symbol `path:line`
- [ ] `node .agents/skills/unlazy/scripts/gate-check.mjs docs/plans/aba-metadados-pasta/GATES.md`
- [ ] Update `Testes.md` with transcripts (no secrets)

## Mapa aceite → tarefa → evidência

| AC/DoD | Tarefa | Evidência |
|--------|--------|-----------|
| AC-01 aba Metadados | T8 | check-ui-tabs |
| AC-02 path jail + recurse | T2 T4 T6 | unitários |
| AC-03 no overwrite | T1 T6 | unitários merge |
| AC-04 fill gaps cascade | T5 T6 | cascade.test mocks |
| AC-05 non-destructive write | T3 | fixture round-trip |
| AC-06 per-file report | T6 T7 | enrich results |
| AC-07 formats mp3/m4a/flac | T3 T4 | list + write tests |
| AC-08 hybrid UI | T8 | panel path + picker branch |
| DoD lint/build/test | T9 | commands |
| DoD secrets/allowlist | T5 T7 | code review + env |

## Comandos de verificação

```bash
npm run test:run
npm run lint
npm run build
node scripts/check-ui-tabs.mjs
npm run graft:refresh
node .agents/skills/unlazy/scripts/gate-check.mjs docs/plans/aba-metadados-pasta/GATES.md
```

## Self-review

- Spec coverage: hybrid, 8 providers gap-shrinking, cover, no AcoustID, 3 formats, sandbox, non-destructive → tasks T1–T8.
- No TBD in branch/commands.
- Types consistent: `AudioTagFields` / `EnrichFileResult` reused.
- Risk: store scrapers may soft-fail — aceite is cascade + soft-fail, not 100% live hit rate per provider.
