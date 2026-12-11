# Domain Docs

How the engineering skills should consume this repo's domain documentation when exploring the codebase.

## Before exploring, read these

- **`docs/STATUS.md`** first, once it exists: current state of the project and next step.
- **`GLOSSARY.md`** at the repo root.
- **The term table in `AGENTS.md`**: the English name each domain term takes in code.
- **`docs/adr/`**: read ADRs that touch the area you're about to work in.

`GLOSSARY.md` and `docs/adr/` exist and are in use. If the term or decision you need isn't documented yet, **proceed silently**. Don't flag the gap or suggest creating files upfront; the `/domain-modeling` skill extends them when terms or decisions actually get resolved.

## File structure

Single-context repo:

```
/
├── AGENTS.md
├── GLOSSARY.md
└── docs/adr/
    ├── 0001-sin-partida-doble-en-v1.md
    ├── 0002-el-corte-es-la-reunion.md
    ├── 0003-un-solo-fondo-general.md
    └── 0004-salidas-fuera-del-libro.md
```

## Use the glossary's vocabulary

When your output names a domain concept (in an issue title, a refactor proposal, a hypothesis, a test name), use the term as defined in `GLOSSARY.md` in Spanish text, and its equivalent from the `AGENTS.md` table in code. Don't drift to synonyms the glossary explicitly avoids.

If the concept you need isn't in the glossary yet, that's a signal: either you're inventing language the project doesn't use (reconsider) or there's a real gap (note it for `/domain-modeling`).

## Flag ADR conflicts

If your output contradicts an existing ADR, surface it explicitly rather than silently overriding:

> _Contradicts ADR-0002 (el corte es la reunión), but worth reopening because…_
