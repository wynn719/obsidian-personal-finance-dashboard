# AGENTS.md

Canonical instructions for AI coding agents (DeepSeek Harness, Codex, Cursor, Copilot, CodeBuddy)
working in this repository.

- `CODEBUDDY.md` is a **symlink to this file**; `.github/copilot-instructions.md`
  points here. Edit `AGENTS.md` only — never put guidance in the shims.
- Read this whole file before changing code, then open the one document linked for the area you
  touch (section 9). Deep detail lives in `docs/`, this file stays a map plus the rules that must
  not be broken.
- When a convention here turns out to be wrong, fix this file in the same change as the code.

## 1. What this project is

An [Obsidian](https://obsidian.md) community plugin: a personal finance dashboard (assets,
income/expense, dividends, staged position building, workbench market signals, check-in heatmap).

- **Language/UI**: TypeScript + Preact 10 (React-style JSX, `react` → `preact/compat`) + Chart.js 4.
  `styles.css` is hand-written CSS with `--fd-*` custom properties; no CSS framework.
- **Storage**: Markdown in the user's vault is the source of truth — per-year files
  (`Finance/2025.md`), `Finance/Misc.md`, `Finance/Checkins.md`, and one file per accumulation plan.
- **Build**: esbuild bundles to a repo-root `main.js`; `obsidian` is an external module supplied by
  the Obsidian runtime. The plugin runs in Obsidian's Electron renderer (Chromium + Node 20).
- **Runtime deps stay small**: `chart.js`, `chartjs-chart-treemap`, `preact`. Do not add a UI
  framework, a state library, or a test framework.

## 2. Commands

| Command | What it does |
| --- | --- |
| `npm install` | Install deps (Volta pins Node `20.20.2`) |
| `npm run dev` | esbuild watch → repo-root `main.js` |
| `npm run build` | `tsc -noEmit -skipLibCheck` → minified bundle → copy `main.js`/`manifest.json`/`styles.css` to `dist/` |
| `npx tsc -noEmit -skipLibCheck` | Type check only |
| `npm test` | Unit tests: esbuild-bundles each `tests/*/entry.mjs`, then `node --test` |
| `npm run setup-fixture` | Re-point the fixture vault's plugin files at the repo-root build output |

Rules:

- `main.js`, `dist/` and `data.json` are build artefacts — never edit or commit them.
- `npm test` needs no framework and none may be added; `scripts/test.mjs` is the harness.
- A change is not done until **type check + `npm test` pass**, and for UI changes the fixture vault
  has been reloaded in Obsidian (`Cmd/Ctrl+R`) and the affected tab looked at.

## 3. Repository map

```
src/
├── main.ts                  plugin entry: settings → stores → calculator → view/commands/settings tab
├── settings.ts              Obsidian settings tab (SettingsHost, not the plugin class)
├── i18n.ts                  t() / setLocale() / getLocale()
├── domain/                  pure: models, period, recurring, calculator, valuation, finance-reader,
│                            market-code, holdings-tracker, checkins
├── storage/                 vault IO + Markdown formats
│   ├── finance-markdown.ts  year files: Markdown ⇄ FinanceData (pure)
│   ├── misc-markdown.ts     Misc.md ⇄ MiscData (pure)
│   ├── checkins-markdown.ts Checkins.md ⇄ CheckinData (pure)
│   ├── finance-repository.ts DataStore: year files + Misc.md IO, watching, observer
│   ├── checkins-store.ts    CheckinStore (vault.adapter, write queue, content hash)
│   └── (accumulation IO lives in src/accumulation/store.ts)
├── use-cases/               validated write commands + market refresh orchestration
├── services/                remote market data (quote / index signal / ETF premium / dividend yield)
├── net/http.ts              GBK decoding + retry for the market services
├── shared/                  dependency-free helpers (ids, money, dates, format, etf-premium)
├── locales/                 en.ts + zh.ts + types.ts (the key contract)
├── accumulation/            position tracker: types, parser, serializer, calc, store, stats…
├── react/
│   ├── dashboard-app.tsx    FinanceApp: tabs, page stack, view-model wiring
│   ├── command-feedback.ts  CommandResult → Notice (the only place)
│   ├── infra/               chart, holdings-chart, masonry, responsive, tab-a11y, icon
│   ├── hooks/               use-finance-data, use-accumulation-data, use-dashboard-period, use-quote-refresh
│   ├── components/          feature cards (+ common/ card-header, data-table; accumulation/ screens)
│   └── forms/               form specs + form-page shell + form-registry
└── views/dashboard-view.tsx ItemView shell: createRoot(FinanceApp)

tests/{accumulation,finance,checkins,market,misc}/  suite entry.mjs + *.test.mjs
tests/stubs/obsidian.mjs                           obsidian stub (Notice → globalThis.__FD_NOTICES__)
fixture/                                           sample vault (Finance/*.md + an accumulation plan)
scripts/{test.mjs,setup-fixture.sh}                harness + fixture symlink script
docs/                                              ARCHITECTURE.md, ACCUMULATION.md, REACT-MIGRATION-PLAN.md
.agents/skills/                                    project skills (see section 8)
```

## 4. Architecture in one page

**Runtime wiring** (`src/main.ts`): load settings (with `dataFilePath` → `dataFolderPath`
migration) → `DataStore.load()` + `startWatching()` → `AccumulationStore` and `CheckinStore` →
`FinanceCalculator(store)` → register the view, ribbon icon, commands, settings tab.

**Dependency direction is one-way**: `views` → `react` → `use-cases` → `domain`/`storage`. The
`obsidian` module is external and is imported by the shell and the edges that need it (stores,
`net/http.ts`, market services, `command-feedback.ts` for `Notice`, `infra/icon.tsx` for `setIcon`,
some cards). It must **not** appear in `domain/`, `shared/`, `storage/*-markdown.ts` or the pure
accumulation modules — those run in Node under `npm test`.

**Data layer — three stores**

- `DataStore` (`finance-repository.ts`): `dataByYear: Map<year, FinanceData>` + `Misc.md` data
  (holdings, recurring rules, market signal caches). All years are readable, not just `currentYear`;
  writes resolve the record's owning year and save every touched year. Watches the folder and
  notifies listeners (`isSaving` + 500 ms delay suppresses self-triggering).
- `AccumulationStore` (`accumulation/store.ts`): one Markdown file per plan, per-plan write queue,
  content-hash self-trigger suppression, archive instead of delete, parse failures are read-only.
- `CheckinStore` (`storage/checkins-store.ts`): single `{dataFolder}/Checkins.md`, same
  adapter-only IO semantics as the accumulation store. Legacy `Habits.md` is renamed on first load.
  Shortcut items are optional quick buttons; logs are the source of truth and survive item deletion.

**Write path**: forms describe input and call a use-case; the use-case validates, builds the record,
calls the store and returns `CommandResult<T>` with a translation key on failure. The **only** place
a result becomes a `Notice` is `runCommand` in `react/command-feedback.ts`; a form closes only when
it returns `true`. Never `new Notice` inside a form or domain module.

**Read path**: `FinanceCalculator` implements all derivation (period metrics, allocation rows,
monthly overview/cash-flow/series, dividend summary, holdings view, recurring view, home view) over
the `FinanceReader` port. Components receive plain props and only format values — do not derive
domain values in JSX.

**UI**: `FinanceDashboardView` is a thin `ItemView` that mounts `FinanceApp` once. `FinanceApp` owns
the tab state (`home` / `workbench` / `assets`) and a `pageStack` for every secondary page (forms and
the accumulation list/detail). Nav is container-driven: mobile sticky 56 px top tab bar, compact/full
72 px icon rail, both APG tabs widgets. Mobile actions live in the bottom-right action FAB. Number
masking (`maskNumbers` → `***`) applies to every financial value.

**Styling**: `styles.css` tokens (`--fd-*`) are the design system. Responsiveness is container-driven
(`LayoutProvider` writes `data-layout="full|compact|mobile"`) — **no width media queries inside the
dashboard**. Typography has one source of truth (`--fd-font-sans`), and `react/infra/chart.tsx` must
mirror the numeric font token for canvas text. Cards are `.finance-section` (one card layer per
module); card titles are uniform and carry an icon; no module writes its own card padding or title
size.

Full details, per-module behaviour and data-format rules: **`docs/ARCHITECTURE.md`**.

## 5. Testing

`npm test` runs five suites via `scripts/test.mjs` (esbuild bundle → `node --test`):

- `tests/accumulation/` — plan parsing/serialization, cents math, cost basis, triggers, stats
- `tests/finance/` — calculator & view models, period, recurring, valuation, Markdown formats,
  `DataStore` cross-year logic, every `use-cases/`, plus a **fixture integration test** that loads
  the real `fixture/Finance/*.md` and verifies save → reload symmetry
- `tests/checkins/` — check-in domain math, `Checkins.md` round-trip/migration, store IO, use-cases
- `tests/market/` — symbol/market mapping, ETF premium parsing, dividend TTM, index MA250 signal
- `tests/misc/` — `Misc.md` round-trips, holdings tracker math, tab a11y, `runCommand` feedback

Anything importing `obsidian` must resolve to `tests/stubs/obsidian.mjs`; the stub records notices on
`globalThis.__FD_NOTICES__`. Add cases to the matching suite entry; don't introduce a new harness.
UI (DOM) behaviour is not covered by unit tests — verify it in the fixture vault.

## 6. Conventions

- **Markdown is the API**: every format must round-trip and stay hand-editable. Parser/serializer
  pairs live together (year files, `Misc.md`, `Checkins.md`, accumulation plans) and keep unknown
  sections/keys intact. Document format changes in `README.md`, `README.zh-CN.md`, `docs/ACCUMULATION.md`.
- **Money as text**: parse numeric cells with `parseFloat` so cents survive; `roundAmount()` is the
  single rounding boundary in `shared/money.ts`. The accumulation module stores integer cents
  (`Cents`) and rounds only at `toCents`/write time. Never format ledger values with the accumulation
  formatter (it has no thousands separators).
- **IDs**: snapshots use `snap-{YYYY-MM}`; other records use `generateId()`; ids are never persisted
  for recurring rules or trades.
- **Cross-year**: never assume a record lives in `currentYear` — resolve the owning year and save
  both years when a record moves.
- **i18n**: every user-facing string is a key present in both `src/locales/en.ts` and `zh.ts` and
  typed by `TranslationStrings`; never hardcode UI text. Domain errors carry `TranslationKey`s.
- **Preact, not React**: `react`/`react-dom` resolve to `preact/compat` via the esbuild alias; keep
  imports as `react` style (`import { useState } from "react"`). Don't add `react-dom` APIs outside
  `createRoot`.
- **Obsidian API**: `obsidian` stays external; use `vault.adapter` for files the plugin owns,
  `ItemView` only for the shell, `Setting` only in `settings.ts`.
- **Comments**: match the file's language (the codebase uses both English and Chinese); explain why,
  not what. Keep comments short and factual.
- **Commits**: Conventional Commits with a scope — `feat(checkins): …`, `fix(ui): …`, `refactor(nav): …`
  — one logical change per commit, imperative mood. Do not reformat unrelated code.
- **Dependencies**: adding a runtime dependency needs a real justification in the change; never add a
  test framework.

## 7. Pitfalls (each one has cost time or data)

- **Stale JS illusion**: `npm run dev` writes `main.js`; `styles.css` is loaded live from the repo.
  If dev isn't running, style edits appear but JS changes don't — compare mtimes before debugging.
- **esbuild `charset=ASCII`** escapes Chinese as `\uXXXX`; grepping `main.js` for Chinese always fails.
  Verify via i18n keys or class names instead.
- **Fixture symlinks are file-level on purpose**. Symlinking the whole plugin folder has twice ended
  up pointing at `dist/`, silently loading a stale bundle. Re-run `npm run setup-fixture` instead.
- **Chart.js inside `display:none`** initialises at width 0 and does not recover. The workbench keeps
  panels mounted (CSS hidden) because cards keep state; the assets panel is conditionally rendered
  because of its charts. Don't swap the two strategies casually.
- **Masonry children must not have margins** (gutters are baked into the measured row span). New
  cards go inside `<Masonry maxCols={3}>`; width-0 guard skips hidden panels.
- **Tabs ids**: use the per-instance monotonic prefix (`tabDomId`/`tabPanelDomId`), not `useId`
  (numbering restarts across multiple Preact roots).
- **Market refresh is serial** (`refresh-market-data.ts`) because each step writes `Misc.md`; parallel
  refreshes overwrite each other. Quote endpoints are rate-limited per IP — no retry storms.
- **Release version drift**: `manifest.json` version and the pushed tag must match; the release
  workflow builds whatever is committed.
- **Theme tokens**: `--fd-*` names are referenced both from CSS and from JS (`getComputedStyle` in
  `chart.tsx`); rename in both places.

## 8. Skills

Canonical location: **`.agents/skills/<kebab-name>/SKILL.md`** (Agent Skills format, YAML frontmatter
with `name` + `description`). Tool-specific folders are symlinks to it:

| Tool | Path |
| --- | --- |
| DeepSeek Harness (native `.agents` convention) | `.agents/skills` |
| CodeBuddy | `.codebuddy/skills` → `../.agents/skills` |
| WorkBuddy | `.workbuddy/skills` → `../.agents/skills` |
| GitHub Copilot | `.github/skills` → `../.agents/skills` |

Available skills:

- `design-taste-frontend` — art direction for public-facing pages (landing/marketing) with a
  browser inspector and look-and-fix loop. Use for pages, not for in-app screens.
- `frontend-design` — aesthetic direction for new or reshaped UI; use for app screens and cards.
- `release` — cut a release: version bump, build, tag, verify the GitHub Actions release.

Adding a skill: create `.agents/skills/<kebab-name>/SKILL.md`, keep `name` identical to the folder,
make `description` say **when** to use it, and reference supporting files with relative paths. No
symlink changes are needed — every tool path already points at `.agents/skills`. Project-specific
conventions stay in this file; skills are opt-in task procedures.

## 9. Docs

| Document | Use it for |
| --- | --- |
| `docs/ARCHITECTURE.md` | layers, per-module behaviour, data formats, styling system |
| `docs/ACCUMULATION.md` | position-tracker file format and hand-editing rules |
| `docs/REACT-MIGRATION-PLAN.md` | historical record of the Preact migration |
| `README.md` / `README.zh-CN.md` | user-facing features, data format, build/release docs |
| `manifest.json` | plugin id/version/minimum Obsidian version |

## 10. Definition of done

- [ ] `npx tsc -noEmit -skipLibCheck` clean (or `npm run build` succeeds)
- [ ] `npm test` green; new pure logic has a test in the right suite
- [ ] UI change verified in the fixture vault at desktop width **and** mobile (`data-layout`), light
      and dark theme, with number masking on
- [ ] New user-facing strings exist in both locales
- [ ] Markdown formats still round-trip; no data-loss path added
- [ ] Docs updated when behaviour, format, or a convention changed
- [ ] Diff is focused: no drive-by reformatting, no build output, no unrelated files
