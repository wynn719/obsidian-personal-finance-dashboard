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

`npm test` runs the unit tests: `scripts/test.mjs` bundles the pure modules (`src/accumulation/*`, no `obsidian` import) into a temporary ESM bundle with esbuild and hands it to Node's built-in test runner — no test framework is installed, and none should be added.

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

### Data Layer — `src/data-store.ts`

Central persistence manager. Core design:

- **Per-year storage**: `dataByYear: Map<string, FinanceData>` holds parsed data keyed by year string (e.g. `"2025"`)
- **All years are readable**: the assets tab period can span years. `getAvailableDataMonths()` + `getAllSnapshots()` / `getAllCashFlowRecords()` / `getAllDividendRecords()` and the `*InRange()` variants read across `dataByYear`; `getSnapshotByMonth` / `getCashFlowByMonth` also search every loaded year. `currentYear` mainly drives the legacy single-year getters and default file loading
- **Markdown ↔ Memory**: Two internal classes handle serialization:
  - `MarkdownParser.parse(markdown)` — State machine line-by-line parser. Detects sections via `# Asset Snapshots` / `# Cash Flow Records` / `# Dividend Records` headings. Asset snapshots have `## YYYY-MM` sub-headings with optional `>` blockquote notes and `|` table rows. Cash flow and dividends are flat tables
  - `MarkdownSerializer.serialize(data)` — Writes back to Markdown. Snapshots sorted by month descending, cash flow by date descending, dividends by date ascending
- **File watching**: Registers `vault.on("modify", ...)` to detect external edits to any `{dataFolder}/{year}.md` file. Uses `isSaving` flag + 500ms delay to avoid self-triggering. Any year change notifies listeners because the period may show a non-current year
- **Cross-year writes**: create/update/delete resolve the record's owning year, write via `saveYear(year)` (no `currentYear` switch), and save both years when a record moves across a year boundary
- **Observer pattern**: `listeners[]` array notified via `notifyChange()` — the dashboard view subscribes to re-render on data changes

### Calculation Layer — `src/calculator.ts`

`FinanceCalculator` — pure computation, no side effects. The whole assets tab shares one `MonthRange` (see `src/period.ts`, pure range math):
- `getPeriodMetrics(range)` — last snapshot inside the range for total assets + MoM; income / expense / dividends summed inside the range. Never borrows a snapshot from outside the period
- `getAllocationRows(month, targets)` — actual vs target for the period's last snapshot
- `getMonthlyOverview(settings, range)` — snapshots inside the range, with a pre-range baseline so the first row still has MoM / investment return
- `getMonthlyCashFlowForRange(range)` — every month in the range, income vs expense
- `getMonthlyTotalAssetsForRange(range)` — snapshot months inside the range
- `getDividendSummaryForRange(range)` / `getAllCategoriesForRange(range)`

### View Layer — `src/views/dashboard-view.tsx`

`FinanceDashboardView` extends `ItemView`. It is a thin shell: it clears `contentEl`, adds the `finance-dashboard` class and mounts the Preact app once via `createRoot` (`FinanceApp`). All rendering happens inside Preact components; the view also exposes `openForm(spec)` so command-palette entries can push a form into the same secondary-page stack. Sections rendered in order:
1. **Header** — page-level statistics period selector (month / quarter / YTD / last 6 months / custom range, with a contextual month / quarter / year picker), the resulting range + as-of snapshot caption, and action buttons (mask toggle, add snapshot/cashflow/dividend, refresh)
2. **Metric Cards** — 6-column grid of KPI cards
3. **Asset Allocation Table** — With deviation warnings (>10% highlighted)
4. **Charts** — Doughnut (asset distribution) + Bar+Line combo (monthly income vs expense vs net cash flow), using Chart.js
5. **Monthly Overview Table** — Dynamic columns based on discovered asset categories
6. **Dividend Summary** — Grouped by stock with grand total
7. **Cash Flow Details** — Filterable (all/income/expense) with pagination (max 50)

`FinanceApp` (`src/react/dashboard-app.tsx`) owns the page-level tab state and derives all view data synchronously from `DataStore` / `FinanceCalculator` on every store notification. On full layouts the Workbench / Allocation tabs become a fixed, full-height left icon rail (`SideNav`, blue square active tile); only the right main column scrolls. Compact / mobile keep the top text tab bar, and both are hidden while a secondary form page is open.

Number masking: `maskNumbers` boolean toggles all financial values to `"***"`.

### Form Layer — `src/react/forms/`

All create/edit forms are described by one `FinanceFormSpec` union (`form-registry.tsx`) and rendered by one factory (`renderFinanceForm`). There is no Modal presentation anymore:
- The form is wrapped in `FormPage` (back toolbar + white form card) and pushed onto `FinanceApp`'s `formStack`, mirroring the accumulation module's list/detail view stack.
- `Esc` pops one level: form → previous page; accumulation detail → list → workbench.
- Command-palette entries call `FinanceDashboardView.openForm(spec)`, which reuses/creates the dashboard leaf and feeds the same stack (with a pending-spec queue if React has not mounted yet).

`FinanceFormSpec` covers snapshots (month categories), cash flow (income/expense categories), dividends (stock-name datalist), holdings (single holding / holdings table), and accumulation plans/trades. Forms validate input, call the corresponding store method, and show `Notice` on success.

### Models — `src/models.ts`

Core interfaces: `AssetSnapshot` (monthly, flat category list), `CashFlowRecord`, `DividendRecord`, `TargetAllocation`, `FinanceSettings`, `FinanceData`. Default settings use Chinese category presets (货币短债, 中长债, 黄金, 高股息, 港美A).

### i18n — `src/i18n.ts`

Full English + Chinese translation strings. `t(key, params?)` with `{placeholder}` interpolation. Module-level `currentLocale` set via `setLocale()`.

### Utilities — `src/utils.ts`

`generateId()`, `formatCurrency()`, `formatCurrencyCompact()` (万/k units for large numbers), `formatPercent()`, `formatChange()`, `getCurrentMonth/Date/Year()`, `createEl()`.

### Settings — `src/settings.ts`

`FinanceSettingTab` — Obsidian settings page. Configures locale, data folder path, target allocation percentages (with 100% validation), and comma-separated category lists (asset/income/expense). Category changes auto-sync target allocations.

### Styling — `styles.css`

Design system with CSS custom properties (`--fd-*`). Supports light/dark themes via Obsidian's `--background-*` / `--text-*` variables. Responsive rules are container-driven: `LayoutProvider` writes `data-layout="full|compact|mobile"` (container width ≥1100 / 768–1099 / <768) on the view root, and CSS uses `[data-layout="…"]` selectors — **no width media queries inside the dashboard**. Form pages live inside that provider; on desktop they widen to 760px and center, while mobile keeps full width and touch-sized controls. Includes print styles, reduced-motion support, and touch optimizations.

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
- **UI 入口**：工作台的 `AccumulationCard`，点进后整块面板切到 `AccumulationModule` 的 `list` / `detail` 视图栈。全端的增改表单也走同一套下钻：`FinanceApp` 维护 `formStack`，`FormPage` 提供返回工具条；命令面板通过 `FinanceDashboardView.openForm(spec)` 进入同一栈。`Esc` 统一弹栈（表单 → 上一页；建仓详情 → 列表 → 工作台）。
