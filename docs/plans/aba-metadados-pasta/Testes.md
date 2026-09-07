# aba-metadados-pasta — Testes

**Sem secrets.** Colar saídas reais desta sessão.

## Matriz

| ID | Cenário | Comando | Resultado | ✅/❌ |
|----|---------|---------|-----------|------|
| AC-03 | fill-gaps | `npm run test:run -- src/domain/audio-tags.test.ts` | 5 passed | ✅ |
| AC-02 | path jail | `npm run test:run -- src/domain/path-jail.test.ts` | 2 passed | ✅ |
| AC-05 | tag R/W | `npm run test:run -- src/infra/tags` | 4 passed | ✅ |
| AC-07 | list formats | `npm run test:run -- src/infra/fs` | 2 passed | ✅ |
| AC-04 | cascade 8 | `npm run test:run -- src/infra/providers/cascade.test.ts` | 3 passed | ✅ |
| AC-06 | enrichFolder | `npm run test:run -- src/application/enrich-folder.test.ts` | 1 passed | ✅ |
| AC-01 | UI Metadados | `node scripts/check-ui-tabs.mjs` | ui-tabs-ok | ✅ |
| DoD | suite | `npm run test:run` | 60 passed | ✅ |
| DoD | lint | `npm run lint` | exit 0 | ✅ |
| DoD | build | `npm run build` | Compiled successfully + `/api/metadata/*` | ✅ |
| AC-08 | hybrid | G11 oracle | hybrid-ui-ok | ✅ |
| Gates | all | gate-check --timeout 180 GATES.md | ALL MET (11) | ✅ |

## Transcripts

### npm run test:run

```text
Test Files  15 passed (15)
Tests  60 passed (60)
```

### npm run build

```text
✓ Compiled successfully
ƒ /api/metadata/enrich
ƒ /api/metadata/lookup
```

### gate-check

```text
ALL MET (11 met)
```

## Graft pós

- Símbolo: `enrichFolder`
- path:line: `src/application/enrich-folder.ts:62`
