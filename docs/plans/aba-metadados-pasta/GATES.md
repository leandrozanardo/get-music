# aba-metadados-pasta — Gates

Criar após Planejamento PRONTO. Um gate por outcome testável.

- [x] G1: merge fill-gaps never overwrites
  AC-ID: AC-03
  EVIDENCE: Start at  11:57:06 | Duration  264ms (transform 20ms, setup 0ms, collect 30ms, tests 2ms, environment 0ms, prepare 79ms)
  CHECK: npm run test:run -- src/domain/audio-tags.test.ts
  EXPECT: passed

- [x] G2: path jail rejects escape
  AC-ID: AC-02
  EVIDENCE: Start at  11:57:07 | Duration  257ms (transform 21ms, setup 0ms, collect 37ms, tests 6ms, environment 0ms, prepare 80ms)
  CHECK: npm run test:run -- src/domain/path-jail.test.ts
  EXPECT: passed

- [x] G3: tag write non-destructive round-trip
  AC-ID: AC-05
  EVIDENCE: Start at  11:57:08 | Duration  560ms (transform 35ms, setup 0ms, collect 163ms, tests 185ms, environment 0ms, prepare 83ms)
  CHECK: npm run test:run -- src/infra/tags
  EXPECT: passed

- [x] G4: list audio recurse mp3/m4a/flac under jail
  AC-ID: AC-07
  EVIDENCE: Start at  11:57:09 | Duration  273ms (transform 26ms, setup 0ms, collect 44ms, tests 12ms, environment 0ms, prepare 83ms)
  CHECK: npm run test:run -- src/infra/fs/server-folder-source.test.ts
  EXPECT: passed

- [x] G5: cascade gap-shrinking + soft-fail (8 providers order)
  AC-ID: AC-04
  EVIDENCE: Start at  11:57:10 | Duration  327ms (transform 50ms, setup 0ms, collect 110ms, tests 3ms, environment 0ms, prepare 79ms)
  CHECK: npm run test:run -- src/infra/providers/cascade.test.ts
  EXPECT: passed

- [x] G6: enrichFolder per-file report + no sibling abort
  AC-ID: AC-06
  EVIDENCE: Start at  11:57:11 | Duration  545ms (transform 70ms, setup 0ms, collect 252ms, tests 73ms, environment 0ms, prepare 81ms)
  CHECK: npm run test:run -- src/application/enrich-folder.test.ts
  EXPECT: passed

- [x] G7: UI tab Metadados present
  AC-ID: AC-01
  EVIDENCE: ui-tabs-ok
  CHECK: node scripts/check-ui-tabs.mjs
  EXPECT: ui-tabs-ok

- [x] G8: full unit suite green
  DoD-ID: DoD-unitarios
  EVIDENCE: stderr | src/application/download-spotify-playlist.test.ts > downloadSpotifyPlaylist > throws EMPTY_PLAYLIST when every track download fails | Skipping track "Song A" by "Artist A": download failed
  CHECK: npm run test:run
  EXPECT: passed

- [x] G9: lint clean
  DoD-ID: DoD-lint-typecheck
  EVIDENCE: > get-music@0.1.0 lint | > eslint
  CHECK: npm run lint
  EXPECT:

- [x] G10: production build
  DoD-ID: DoD-lint-typecheck
  EVIDENCE: ○  (Static)   prerendered as static content | ƒ  (Dynamic)  server-rendered on demand
  CHECK: npm run build
  EXPECT: Compiled successfully

- [x] G11: hybrid UI path mode + picker branch exist
  AC-ID: AC-08
  EVIDENCE: hybrid-ui-ok
  ORACLE: metadata-panel exposes path submit and showDirectoryPicker branch (or documented fallback CTA)
  CHECK: node -e "const fs=require('fs');const p='components/metadata-panel.tsx';if(!fs.existsSync(p)){console.error('missing panel');process.exit(1);}const t=fs.readFileSync(p,'utf8');if(!/showDirectoryPicker|directoryPicker/i.test(t)){console.error('missing picker branch');process.exit(2);}if(!/rootDir|absolutePath|path/i.test(t)){console.error('missing path mode');process.exit(3);}console.log('hybrid-ui-ok')"
  EXPECT: hybrid-ui-ok
