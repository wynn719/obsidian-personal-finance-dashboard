# Copilot instructions

This repository keeps one canonical guide for AI agents: **[AGENTS.md](../AGENTS.md)**. Read it
before suggesting or generating changes — it covers the build/test commands, the one-way layer
dependency rule, Markdown round-trip requirements, i18n, Preact constraints, CSS token rules and the
pitfalls that have cost real time here.

Short version:

- Type check: `npx tsc -noEmit -skipLibCheck` · tests: `npm test` · build: `npm run build`.
- Never edit or commit `main.js`, `dist/`, `data.json` — they are build artefacts.
- User-facing strings live in `src/locales/en.ts` and `src/locales/zh.ts`, typed by
  `TranslationStrings`; no hardcoded UI text.
- `domain/`, `shared/` and `storage/*-markdown.ts` are pure — do not import `obsidian` there.
- Do not add a UI framework, a state library, or a test framework.
- Project skills live in `.agents/skills/` (see AGENTS.md §8).
- Deep architecture: [`docs/ARCHITECTURE.md`](../docs/ARCHITECTURE.md).
