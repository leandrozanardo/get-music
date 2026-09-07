# aba-metadados-pasta — Contexto

## Estado

- Fase atual: **fecho — gates 11/11 MET**
- Próximo passo: auth git (commit?) + smoke UI humano opcional
- Bloqueios: nenhum técnico

```yaml
lote_aprovado: true
lote_aprovado_em: "2026-09-06T11:34:00-03:00"
lote_aprovado_por: human
porte: gateavel
sdd: true
sdd_runtime: inline_fallback_usage_limit
gates: ALL_MET_11_11
graft_fresco: true
```

## Decisões travadas

- Q1 C híbrido; Q2 8 providers; Q3 capa sim; Q4 sem AcoustID; Q5 mp3/m4a/flac; Q6 sdd true (inline fallback)

## Notas de sessão

- Env opcional: `DISCOGS_TOKEN`, `SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET` — sem eles providers soft-fail.
- Path mode grava tags; picker faz lookup + CTA para path absoluto.

## Correções

-
