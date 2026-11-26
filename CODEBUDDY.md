# CODEBUDDY.md This file provides guidance to CodeBuddy when working with code in this repository.

## Project Overview

Obsidian Personal Finance Dashboard — an Obsidian plugin for tracking personal assets, income/expenses, and dividends. Data is persisted as **per-year Markdown files** (e.g. `Finance/2025.md`, `Finance/2026.md`) inside the Obsidian Vault, parsed at load time into in-memory structures, and rendered via a custom `ItemView` with Chart.js visualizations.

## Build & Development Commands

### Install dependencies
```bash
npm install
```

### Development mode (watch & auto-rebuild)
```bash
npm run dev
```
Runs esbuild in watch mode. Output goes to `main.js` in project root. To test, symlink or copy `main.js`, `manifest.json`, and `styles.css` into your Obsidian vault's `.obsidian/plugins/personal-finance-dashboard/` directory.

### Production build
```bash
npm run build
```
Runs `tsc -noEmit -skipLibCheck` for type checking, then esbuild in production mode (no sourcemaps, tree-shaking), then copies `main.js`, `manifest.json`, `styles.css` into `dist/`.

### Type checking only
```bash
npx tsc -noEmit -skipLibCheck
```

## Fixture / Testing

`npm test` runs the unit tests: `scripts/test.mjs` bundles each suite entry (`tests/*/entry.mjs`) into a temporary ESM bundle with esbuild and hands it to Node's built-in test runner — no test framework is installed, and none should be added. Anything importing `obsidian` is aliased to `tests/stubs/obsidian.mjs`; the stub's `Notice` records messages on `globalThis.__FD_NOTICES__` so UI feedback is assertable.

Four suites:

- `tests/accumulation/` — plans, parser/serializer, cents math, metrics
- `tests/finance/` — calculator + view models, period, recurring, valuation, utils/i18n, Markdown formats, the `DataStore` cross-year logic, all `use-cases/`, and a **fixture integration test** that loads the real `fixture/Finance/*.md`, computes period/home/holdings/overview views and verifies save→reload symmetry
- `tests/market/` — symbol/market mapping, ETF premium parsing, dividend TTM, index MA250 signal
- `tests/misc/` — `Misc.md` round-trips, holdings tracker math, tab a11y, `runCommand` feedback

The `fixture/` directory is a sample Obsidian vault (`Finance/2025.md`, `Finance/2026.md`, `Finance/Misc.md`, plus a sample plan under `Finance/Investment/Accumulation/plans/`). Point Obsidian at it as a vault and enable the plugin for manual testing. `npm run setup-fixture` turns the plugin's three files into file-level symlinks to the repo-root build output.

## Architecture

### Entry Point & Plugin Lifecycle

`src/main.ts` — `FinanceDashboardPlugin` extends Obsidian's `Plugin`. On load it:
1. Reads persisted settings via `this.loadData()` (includes migration from legacy `dataFilePath` to `dataFolderPath`)
2. Creates `DataStore` and calls `load()` to parse all year files, then `startWatching()` for live file change detection
3. Creates `FinanceCalculator` wrapping the store
4. Registers the `FinanceDashboardView` as a custom view type (`finance-dashboard-view`)
5. Registers a single `onFormHandlerReady` handler so the view can receive form requests from commands and the dashboard
6. Registers ribbon icon, commands, and settings tab

### Data Layer — `src/storage/` + `src/domain/`

Split into four modules; **only `finance-repository.ts` imports `obsidian`**:

- `src/storage/finance-markdown.ts` — year-file format: `MarkdownParser` / `MarkdownSerializer`, pure string processing
- `src/storage/misc-markdown.ts` — `Misc.md` format: `MiscMarkdownParser` / `MiscMarkdownSerializer`, pure string processing
- `src/storage/finance-repository.ts` — `DataStore`: vault IO, per-year lookup, file watching, observer
- `src/domain/valuation.ts` — `convertCurrency` / `holdingMarketValue` / `totalHoldingValue` (FX + market value, pure)

`DataStore` implements `domain/finance-reader.ts` (`FinanceReader`), which is the only surface `FinanceCalculator` depends on.

Central persistence manager. Core design:

- **Per-year storage**: `dataByYear: Map<string, FinanceData>` holds parsed data keyed by year string (e.g. `"2025"`)
- **All years are readable**: the assets tab period can span years. `getAvailableDataMonths()` + `getAllSnapshots()` / `getAllCashFlowRecords()` / `getAllDividendRecords()` and the `*InRange()` variants read across `dataByYear`; `getSnapshotByMonth` / `getCashFlowByMonth` also search every loaded year. `currentYear` mainly drives the legacy single-year getters and default file loading
- **Markdown ↔ Memory**: two format modules handle serialization:
  - `finance-markdown.ts` — `MarkdownParser.parse(markdown)` is a state-machine line-by-line parser. Detects sections via `# Asset Snapshots` / `# Cash Flow Records` / `# Dividend Records` headings. Asset snapshots have `## YYYY-MM` sub-headings with optional `>` blockquote notes and `|` table rows. Cash flow and dividends are flat tables; `MarkdownSerializer.serialize(data)` writes them back (snapshots by month descending, cash flow by date descending, dividends by date ascending)
  - `misc-markdown.ts` — the non-yearly `Finance/Misc.md` format (holdings, recurring rules, signal caches)
- **File watching**: Registers `vault.on("modify", ...)` to detect external edits to any `{dataFolder}/{year}.md` file. Uses `isSaving` flag + 500ms delay to avoid self-triggering. Any year change notifies listeners because the period may show a non-current year
- **Amounts**: the parser reads numeric cells with `parseFloat` so cents survive a round trip (the old `parseInt` silently truncated `200.5` to `200`)
- **Cross-year writes**: create/update/delete resolve the record's owning year, write via `saveYear(year)` (no `currentYear` switch), and save both years when a record moves across a year boundary
- **Recurring expense rules**: non-yearly, stored in `Misc.md` under `# Recurring Expenses` (one row per rule; no id column, ids regenerate on parse). `src/domain/recurring.ts` expands them at read time — weekly = every 7 days from `startDate`, monthly = same day-of-month clamped to the month length — and `FinanceCalculator` merges the result into expense totals. Nothing is written to the yearly cash-flow tables
- **Observer pattern**: `listeners[]` array notified via `notifyChange()` — the dashboard view subscribes to re-render on data changes

### Write Path — `src/use-cases/`

Forms no longer validate or write to the store themselves. Every write goes through a use-case that owns field validation, record construction and orchestration:

- `cash-flow.ts` / `dividend.ts` / `recurring-expense.ts` / `holding.ts` / `snapshot.ts` — `saveX(store, input)` returns `CommandResult<T>`; the record-level deletes are here too
- `month.ts` — `deleteMonth()`: a snapshot and its cash flows live in the same year file but are two independent read-modify-writes, so it attempts both, never lets the first failure skip the second, and reports `modal.common.deletePartial`
- `result.ts` — `CommandResult` + `ok()` / `fail()`; failures carry a `TranslationKey`, never a `Notice`
- `validation.ts` — shared field checks (`hasText` / `hasDate` / `hasMonth` / `parsePositiveAmount`)

Use-cases depend on narrow ports (`CashFlowPort`, `HoldingPort`, …) that `DataStore` satisfies structurally, so tests can pass plain fakes. `src/react/command-feedback.ts` is the **only** place a result becomes a `Notice` (`runCommand`), and a form closes only when it returns true. Do not add `new Notice` to a form — return a failed `CommandResult` instead.

`refresh-market-data.ts` is the exception: it orchestrates the four network services and writes their results through `DataStore`, so it is the one use-case that is not pure — it exists here because "refresh the market data" is an application command, not a domain rule. The card-level refresh buttons and the auto-refresh on view mount both go through it.

Accumulation (`src/accumulation/store.ts`) still writes directly from its own forms; that module is self-contained and was intentionally left alone.

### Calculation Layer — `src/domain/calculator.ts`

`FinanceCalculator` — pure computation, no side effects. It depends on the `FinanceReader` interface (`src/domain/finance-reader.ts`), not on the concrete `DataStore`, so tests can pass a plain object. The whole assets tab shares one `MonthRange` (see `src/domain/period.ts`, pure range math):
- `getPeriodMetrics(range)` — last snapshot inside the range for total assets + MoM; income / expense / dividends summed inside the range. Never borrows a snapshot from outside the period
- `getAllocationRows(month, targets)` — actual vs target for the period's last snapshot
- `getMonthlyOverview(settings, range)` — snapshots inside the range, with a pre-range baseline so the first row still has MoM / investment return
- `getMonthlyCashFlowForRange(range)` — every month in the range, income vs expense
- `getMonthlyTotalAssetsForRange(range)` — snapshot months inside the range
- `getDividendSummaryForRange(range)` / `getAllCategoriesForRange(range)`
- **View models** (added so the UI never derives domain values itself):
  - `getHoldingsView(displayCurrency)` — holdings + market value + portfolio weight + total, sorted as the store returns them
  - `getRecurringView(range, today)` — recurring rules expanded into the period + `periodTotal`
  - `getCashFlowRecordsForRange(range)` — the period's records, newest first (table order)
  - `getHomeView(targets, fallbackMonth)` — latest snapshot, its `PeriodDashboardMetrics`, its allocation rows and the snapshot itself for the pie chart

### View Layer — `src/views/dashboard-view.tsx`

`FinanceDashboardView` extends `ItemView`. It is a thin shell: it clears `contentEl`, adds the `finance-dashboard` class and mounts the Preact app once via `createRoot` (`FinanceApp`). All rendering happens inside Preact components; the view also exposes `openForm(spec)` so command-palette entries can push a form into the same secondary-page stack.

`FinanceApp` (`src/react/dashboard-app.tsx`) owns the page-level tab state (`home` / `workbench` / `assets`) and recomputes its view models synchronously on every store notification. **All domain derivation happens in `FinanceCalculator`** (`getPeriodMetrics`, `getHomeView`, `getHoldingsView`, `getRecurringView`, `getCashFlowRecordsForRange`, `getMonthly*`); components receive plain props and only do presentation formatting. A props interface lives next to the component that consumes it — there is no shared `react/types.ts` barrel. Only two navigation forms exist: mobile (<768) uses a sticky, full-bleed 56px top tab bar (`Tabs`: 32px icon disc on the left + 12px label on the right, solid accent disc + bold label for the active tab); compact / full (≥768) use a flush-left 72px icon rail (`SideNav`: 36px icon tile + 11px label, solid accent tile for the active tab) that hugs the view's left/top/bottom edges, with only the right main column scrolling. Both are APG tabs widgets (`tablist` / `tab` / `tabpanel`, roving tabindex, Left/Right or Up/Down plus Home/End); panels carry `role="tabpanel"` and are labelled by their tab, and the per-instance monotonic id prefix keeps ids unique when multiple dashboard leaves are open. The old compact segmented/capsule control is gone. Compact / full are app-shell layouts; compact keeps the Obsidian floating action-bar reserve as bottom padding inside the scroll container. Both navs are hidden while a secondary form page is open.

On mobile, the Home/Allocation header action cluster is replaced by a fixed bottom-right FAB (`src/react/components/action-fab.tsx`, `.finance-fab`): tapping it expands a labeled speed dial upward over a scrim, with Esc/scrim/selection dismissal, focus management and `aria-expanded`/`role="menu"` semantics. Desktop and compact keep the icon-only header actions. The FAB is mounted inside the dashboard DOM (not portaled) so it hides with the leaf; Obsidian's `.workspace-leaf` (`position: relative; contain: strict`) makes fixed descendants leaf-relative, so the FAB/scrim stay inside the current pane. Its `bottom` offset is `--fd-fab-bottom` + safe-area, clearing Obsidian's floating toolbar. The FAB deliberately has no manual "refresh" action: local files are watched, and remote market data refreshes on view mount / card buttons.

Tab contents:
1. **Home** — desktop header actions (mask / add snapshot / edit holdings; mobile: expandable FAB); latest-snapshot total assets + MoM, asset allocation vs target, asset-distribution doughnut, and the live stock holdings treemap. Always uses the latest snapshot, never the Allocation period.
2. **Workbench** — MA250 strategy signal and ETF premium monitor first, then the position tracker card, holdings tracker and high-dividend TTM.
3. **Allocation** — page-level period selector (month / quarter / YTD / last 6 months / custom) with contextual picker and range caption; period income/expense/surplus/dividend strip, dividend summary, Bar+Line monthly cash-flow chart, monthly total-assets line chart, monthly overview table, cash-flow details, and the recurring-expenses card. Only range-based modules live here.

Number masking: `maskNumbers` boolean toggles all financial values to `"***"`.

### Form Layer — `src/react/forms/`

All create/edit forms are described by one `FinanceFormSpec` union (`form-registry.tsx`) and rendered by one factory (`renderFinanceForm`). There is no Modal presentation anymore:
- The form is wrapped in `FormPage` (back toolbar + white form card) and pushed onto `FinanceApp`'s `pageStack`. The accumulation list / detail screens are entries of the same stack (`{kind:"acc"}`) and use `FormPage`'s `bare` variant (no white card, no desktop max-width), so forms and drill-downs share one shell, one scroll restore and one Esc behaviour. The accumulation list's filter / sort state lives outside the stack so it survives the detail round trip.
- The secondary-page toolbar has one fixed reading order: back · title · status chip · spacer · meta · actions. All page actions go through `PageAction` (`src/react/components/common/page-actions.tsx`): icon-only secondary actions are 36×36, the single primary action is 36 high with a visible label, and every icon button carries `aria-label`. Do not put `.finance-btn` / `.finance-btn-small` in this slot — `.finance-acc-module` would compress the former to 26px and the latter is the 22px table-row control. The toolbar is sticky at the top of the page scroll container, so back stays reachable on long forms.
- `Esc` pops one level: detail → list → workbench, or form → previous page.
- Command-palette entries call `FinanceDashboardView.openForm(spec)`, which reuses/creates the dashboard leaf and feeds the same stack (with a pending-spec queue if React has not mounted yet).

`FinanceFormSpec` covers snapshots (month categories), cash flow (income/expense categories), dividends (stock-name datalist), holdings (single holding / holdings table), and accumulation plans/trades. The holding form also captures an optional per-share diluted `costPrice` in the native currency (may be ≤ 0), used by the workbench holdings tracker. Forms validate input, call the corresponding store method, and show `Notice` on success.

### Recurring expenses (Allocation tab)

`src/domain/recurring.ts` is a pure module (no `obsidian` import): it expands `RecurringExpense` rules into charge dates (`occurrencesInRange` / `occurrencesInMonth`), totals them, resolves the next charge and derives `active / upcoming / ended`. The form (`src/react/forms/recurring-expense-form.tsx`) writes rules to `Misc.md`; the card (`src/react/components/recurring-expenses.tsx`) lists rules with the period's charge count and total. Rules are virtual — the calculator merges them into `periodExpense`, `getMonthlyOverview` and `getMonthlyCashFlowForRange`, so they never appear as rows in the year files.

### Holdings tracker (workbench)

`src/domain/holdings-tracker.ts` is a pure module (no `obsidian` import): it maps `StockHolding[]` to card rows, computes `(price − costPrice) / costPrice × 100` for positive costs, handles `costPrice ≤ 0` as a recovered holding (no return, holding P/L instead), sorts accordingly, and groups rows into A-share / HK / US by trading currency. `src/react/components/holding-tracker.tsx` renders the card with `CardHeader` + `DataTable`, reuses `useQuoteRefresh` for manual refresh, and opens the existing holdings manager through `onEditHoldings`. The card is mounted in the workbench masonry after `AccumulationCard`.

### Models — `src/domain/models.ts`

Core interfaces: `AssetSnapshot` (monthly, flat category list), `CashFlowRecord`, `DividendRecord`, `StockHolding` (including optional diluted `costPrice`), `RecurringExpense` (weekly/monthly rule), `TargetAllocation`, `FinanceSettings`, `FinanceData`. Default settings use Chinese category presets (货币短债, 中长债, 黄金, 高股息, 港美A).

### i18n — `src/i18n.ts` + `src/locales/`

`src/i18n.ts` is a thin runtime (`t()`, `setLocale()`, `getLocale()`, module-level `currentLocale`). The strings live in `src/locales/en.ts` and `src/locales/zh.ts`, both typed against `TranslationStrings` in `src/locales/types.ts` — that shared interface is what guarantees the two locales have identical keys. `t(key, params?)` supports `{placeholder}` interpolation.

### Shared Helpers — `src/shared/`

Dependency-free helpers, split by responsibility instead of one `utils.ts` barrel:

- `ids.ts` — `generateId()` (timestamp + random; ids are never persisted)
- `money.ts` — `roundAmount()` (the single rounding boundary before storage)
- `dates.ts` — `getCurrentMonth/Date/Year()` (system clock only, locale-free)
- `format.ts` — `formatCurrency()`, `formatCurrencyCompact()` (万/k units), `formatPercent()`, `formatChange()`, `formatClockTime()`; this is the only shared module that reads the active locale

`market-code.ts` and `holdings-tracker.ts` are pure as well and now live under `src/domain/`. The old `utils.createEl()` DOM helper was dead code and has been removed.

### Settings — `src/settings.ts`

`FinanceSettingTab` — Obsidian settings page. Configures locale, data folder path, target allocation percentages (with 100% validation), and comma-separated category lists (asset/income/expense). Category changes auto-sync target allocations.

It depends on `SettingsHost` (settings + `saveSettings` + the two stores), not on the `main.ts` entry class — the entry imports the settings tab, so importing back would create a cycle.

### Styling — `styles.css`

Design system with CSS custom properties (`--fd-*`). Supports light/dark themes via Obsidian's `--background-*` / `--text-*` variables. **Typography has a single source of truth**: `--fd-font-sans` in `:root` (`-apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans SC", sans-serif`) — deliberately not `--font-interface`, so themes can't change the ledger's glyphs. `.finance-dashboard`, form controls inside it, the accumulation prose block, and the settings tab (`.finance-settings`, class added in `settings.ts`) all consume it; numbers use `--fd-font-numeric` + `tabular-nums`. Chart.js draws on canvas (no CSS inheritance), so `src/react/infra/chart.tsx` reads the same token via `getComputedStyle` and sets `Chart.defaults.font.family` — rename the token in both places. Responsive rules are container-driven: `LayoutProvider` writes `data-layout="full|compact|mobile"` (container width ≥1100 / 768–1099 / <768) on the view root, and CSS uses `[data-layout="…"]` selectors — **no width media queries inside the dashboard**. Form pages live inside that provider; on desktop they widen to 760px and center, while mobile keeps full width and touch-sized controls. Includes print styles, reduced-motion support, and touch optimizations.

## Key Conventions

- **Data format**: Each year's data lives in `{dataFolderPath}/{year}.md`. The Markdown format is the source of truth — it's human-readable and editable
- **IDs**: Snapshot IDs use `snap-{YYYY-MM}` format; all other records use `generateId()` (timestamp + random)
- **Preact UI**: components are JSX running on Preact 10 (`react` → `preact/compat` via the esbuild `preactAlias` plugin); only the `ItemView` shell is an imperative Obsidian API
- **External `obsidian` module**: Declared as external in esbuild config — it's provided by the Obsidian runtime
- **Node version**: Volta pinned to Node 20.20.2
- **TypeScript**: `strictNullChecks` enabled, `noImplicitAny` disabled. ESNext modules, ES6 target

## 分批建仓模块（Position Tracker）

`src/accumulation/` 是一个与 `DataStore` 完全解耦的独立模块，数据落在 `Finance/Investment/Accumulation/plans/{symbol}-{id}.md`（每计划一文件），归档移到 `archive/`。格式与手改规则见 `docs/ACCUMULATION.md`。

- **纯计算层**：`types.ts` / `money.ts` / `table.ts` / `parser.ts` / `serializer.ts` / `calc.ts` / `template.ts` 不 import obsidian，可直接用 `node --test` 跑（`npm test`）。
- **持久化**：`store.ts` 的 `AccumulationStore` 只用 `vault.adapter`（`exists/read/write/process/mkdir/list/rename/remove/trashSystem`），带按计划的写队列 + 内容 hash 自触发抑制；解析失败的文件只标记不写回。
- **金额**：一律整数「分」（`Cents`），只在 `toCents` 与写盘两个边界取整。不要复用 `utils.formatCurrency`（它带千位分隔符）。
- **阶段状态**：派生态。文件里只存 `skippedAt` / `voidedAt` / `confirmedAt`，`pending/triggered/partial/completed` 由成交 + 现价推导。
- **UI 入口**：工作台的 `AccumulationCard`。建仓列表 / 详情不是独立的视图机，而是 `FinanceApp` 二级页栈（`pageStack`）里的一层（`{kind:"acc", screen}`），与所有增改表单同一套 `FormPage` 外壳、同一套 scrollTop 还原与 `Esc` 弹栈；命令面板通过 `FinanceDashboardView.openForm(spec)` 进入同一栈。列表筛选 / 排序状态放在栈外的 `FinanceApp`，进出详情不丢。`FormPage` 的 `bare` 变体给自带卡片的页面用（建仓两页：不套白底卡、桌面不限宽）。
