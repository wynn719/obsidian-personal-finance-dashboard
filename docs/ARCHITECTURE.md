# Architecture

Deep reference for the code base. Start with [`AGENTS.md`](../AGENTS.md) for the rules and the map;
this file explains how each layer works and why. Read only the sections you touch.

- [Runtime lifecycle](#runtime-lifecycle)
- [Data layer](#data-layer)
- [Write path](#write-path)
- [Calculation layer](#calculation-layer)
- [View layer](#view-layer)
- [Forms and secondary pages](#forms-and-secondary-pages)
- [Module notes](#module-notes)
- [Market data](#market-data)
- [i18n, shared helpers, settings](#i18n-shared-helpers-settings)
- [Styling](#styling)

## Runtime lifecycle

`src/main.ts` — `FinanceDashboardPlugin extends Plugin`:

1. `loadSettings()` — reads `this.loadData()`, migrates legacy `dataFilePath` → `dataFolderPath`,
   derives `miscDataFilePath` / `accumulationFolderPath` defaults, applies the locale.
2. `new DataStore(plugin, dataFolderPath, miscPath)` → `load()` parses every year file plus
   `Misc.md`, then `startWatching()`.
3. `new AccumulationStore(plugin, accumulationFolderPath)` and `new CheckinStore(plugin,
   "{dataFolder}/Checkins.md")` — both loaded and watched the same way. The check-in path is derived,
   so changing the data folder in settings re-points it; the store also migrates a legacy
   `Habits.md` in the same folder on first load.
4. `new FinanceCalculator(dataStore)` — the calculator only needs the `FinanceReader` port.
5. `registerView(VIEW_TYPE_FINANCE, leaf => new FinanceDashboardView(leaf, dataStore, calculator,
   settings, accumulationStore, checkinStore))`.
6. Ribbon icon, commands (open dashboard, add snapshot/cash flow/dividend/holding, refresh market
   data, …) and the settings tab. Commands go through `view.openForm(spec)` so they reuse the same
   secondary-page stack.

## Data layer

Three independent stores, one shared shape: parse Markdown on load, keep an in-memory model, write
back the whole file it owns, notify listeners. `obsidian` stays out of `domain/`, `shared/` and the
`*-markdown.ts` parsers/serializers; the stores are the only data-layer modules importing it.

### `DataStore` — `src/storage/finance-repository.ts`

Holds `dataByYear: Map<"2025", FinanceData>` plus the `Misc.md` model (`MiscData`). Implements
`domain/finance-reader.ts` (`FinanceReader`), the only surface the calculator sees.

- **Per-year storage**: the assets tab period can span years, so *all* loaded years are readable —
  `getAvailableDataMonths()`, `getAllSnapshots()`, `getAllCashFlowRecords()`,
  `getAllDividendRecords()` and the `*InRange` variants walk the map. `getSnapshotByMonth` /
  `getCashFlowByMonth` also search every year. `currentYear` only drives the legacy single-year
  getters and which file is loaded by default.
- **Markdown ⇄ memory**: `finance-markdown.ts` is a line-by-line state machine. Sections are detected
  by `# Asset Snapshots`, `# Cash Flow Records`, `# Dividend Records`; snapshots use `## YYYY-MM`
  sub-headings with optional `>` blockquote notes and `|` table rows; cash flow and dividends are
  flat tables. `MarkdownSerializer.serialize(data)` writes snapshots by month descending, cash flow
  by date descending, dividends by date ascending.
- **Amounts**: numeric cells are read with `parseFloat` so cents survive a round trip (`parseInt`
  used to truncate `200.5` to `200`).
- **Cross-year writes**: create/update/delete resolve the record's owning year and call
  `saveYear(year)` — never "switch `currentYear` then save" — and save both years when a record
  moves across a year boundary.
- **File watching**: `vault.on("modify")` for any `{dataFolder}/{year}.md` or the Misc file. An
  `isSaving` flag plus a 500 ms delay suppresses self-triggering. Any year change notifies listeners,
  because the visible period may be a different year.
- **Observer**: `listeners[]` + `notifyChange()`; the dashboard subscribes and re-renders.
- **`Misc.md`** (`misc-markdown.ts`) holds non-yearly data: stock holdings, recurring rules, and the
  market caches (index signal, dividend yields, ETF premiums, market turnover + weekly history).
  Sections are dispatched by `#` headings; `parseTableRowKeepEmpty` keeps empty columns so table
  shapes stay stable.

### `AccumulationStore` — `src/accumulation/store.ts`

One Markdown file per plan under `Finance/Investment/Accumulation/plans/{symbol}-{id}.md`, archived
to `archive/` instead of deleted. Uses `vault.adapter` only (`exists/read/write/process/mkdir/list/
rename/remove/trashSystem`), a per-plan write queue, and content-hash comparison for self-trigger
suppression. Files that fail to parse are marked and never written back.

All other accumulation modules (`types`, `money`, `table`, `parser`, `serializer`, `calc`,
`template`, `stats`) are pure. Format and hand-editing rules: [`ACCUMULATION.md`](ACCUMULATION.md).

### `CheckinStore` — `src/storage/checkins-store.ts`

Single `{dataFolder}/Checkins.md`; `checkins-markdown.ts` parses/serializes it, `domain/checkins.ts`
is the pure math (day matrix, levels, streaks). The format has two independent parts: `# Items` is
an optional palette of shortcut buttons, `# Logs` is the source of truth (`Date | Item`). A log may
name anything, including something that is not a shortcut; deleting a shortcut never deletes its
logs. Unknown top-level sections are preserved verbatim on write-back. A legacy `Habits.md` in the
same folder is renamed to `Checkins.md` on first load (if the rename fails the store still reads the
old file and writes new data to the new path). Same IO semantics as the accumulation store:
adapter-only, atomic `process` where available, content hash for self-trigger suppression (a boolean
`isSaving` would be per-instance and unreliable across stores), all read-modify-write work serialised
through one Promise queue with copy-on-write (a failed write leaves the in-memory data untouched).

## Write path

Forms do not validate or write. Every mutation goes through a use-case in `src/use-cases/` that owns
field validation, record construction and orchestration:

| Module | Responsibility |
| --- | --- |
| `cash-flow.ts`, `dividend.ts`, `recurring-expense.ts`, `holding.ts`, `snapshot.ts` | `saveX(store, input)` → `CommandResult<T>`; record deletes live here too |
| `checkin.ts` | toggle a day's log, add/remove shortcut items; returns the new checked state |
| `month.ts` | `deleteMonth()` — a snapshot and its cash flows are two independent read-modify-writes in the same year file, so it attempts both, never lets the first failure skip the second, and reports `modal.common.deletePartial` |
| `result.ts` | `CommandResult` + `ok()` / `fail()`; failures carry a `TranslationKey`, never a `Notice` |
| `validation.ts` | `hasText` / `hasDate` / `hasMonth` / `parsePositiveAmount` |
| `refresh-market-data.ts` | the one impure use-case: orchestrates the five network services and writes results through `DataStore` |

Use-cases depend on narrow ports (`CashFlowPort`, `HoldingPort`, `CheckinPort`, …) that the stores
satisfy structurally, so tests pass plain fakes. `src/react/command-feedback.ts` is the **only**
place a result becomes a `Notice` (`runCommand`), and a form closes only when it returns `true`.

## Calculation layer

`FinanceCalculator` (`src/domain/calculator.ts`) is pure and takes a `FinanceReader`. The whole
assets tab shares one `MonthRange` (`src/domain/period.ts`, pure range math):

- `getPeriodMetrics(range)` — last snapshot inside the range for total assets + MoM; income /
  expense / dividends summed inside the range; never borrows a snapshot from outside the period
- `getAllocationRows(month, targets)` — actual vs target for the range's last snapshot
- `getMonthlyOverview(settings, range)` — snapshots inside the range with a pre-range baseline so the
  first row still has MoM / investment return
- `getMonthlyCashFlowForRange(range)`, `getMonthlyTotalAssetsForRange(range)`
- `getDividendSummaryForRange(range)`, `getAllCategoriesForRange(range)`
- View models (the UI never derives domain values itself): `getHoldingsView(displayCurrency)`,
  `getRecurringView(range, today)`, `getCashFlowRecordsForRange(range)` (newest first, table order),
  `getHomeView(targets, fallbackMonth)` (latest snapshot + metrics + allocation rows + snapshot for
  the pie chart)

**Models** — `src/domain/models.ts`: `AssetSnapshot` (monthly, flat category list),
`CashFlowRecord`, `DividendRecord`, `StockHolding` (optional diluted `costPrice`),
`RecurringExpense` (weekly/monthly rule), `TargetAllocation`, `FinanceSettings`, `FinanceData`.
Default settings use Chinese category presets (货币短债, 中长债, 黄金, 高股息, 港美A).

## View layer

`src/views/dashboard-view.tsx` — `FinanceDashboardView extends ItemView`, a thin shell: clears
`contentEl`, adds the `finance-dashboard` class, mounts the Preact app once via `createRoot`, and
exposes `openForm(spec)` for command-palette entries (with a pending-spec queue until React mounts).

`FinanceApp` (`src/react/dashboard-app.tsx`) owns:

- tab state `home | workbench | assets` (persisted in `localStorage` key `finance-dashboard:active-tab`,
  falling back to `home`)
- the `pageStack` for secondary pages
- synchronous recomputation of view models on every store notification

**Tabs**

1. **Home** — latest snapshot total + MoM, allocation vs target, asset distribution doughnut, live
   holdings treemap. Always the latest snapshot, independent of the Allocation period.
2. **Workbench** — check-in heatmap, MA250 strategy signal, ETF premium monitor, A-share/HSTECH
   turnover monitor, position tracker card, holdings tracker, high-dividend TTM. DOM order is display
   order; reorder there. On mobile the MA250 and ETF cards are wrapped in `.finance-market-pair`
   (two equal-height columns) and the turnover card follows as a full-width compact card; on
   compact / full all three are independent masonry cards. Inside the pair the ETF card switches
   to a compact low-premium list (scrolls after three rows) and hides the low/all filter; the full
   table and toggle remain outside the pair.
3. **Allocation (assets)** — page-level period selector (month / quarter / YTD / last 6 months /
   custom), period income/expense/surplus/dividend strip, dividend summary, monthly cash-flow
   bar+line chart, monthly total-assets line chart, monthly overview table, cash-flow details,
   recurring-expenses card.

**Mounting strategy differs on purpose**: the workbench panel stays mounted and is hidden with CSS so
card state (filters, expansion) survives a tab switch; the assets panel is conditionally rendered
because Chart.js initialises at width 0 inside `display:none` and may not recover. The turnover
chart follows the same rule from the other side: the card stays mounted, but its chart is
conditionally rendered only while the Workbench tab is visible (`active`) and the layout is not
mobile, so Chart.js never starts at zero width.

**Navigation** is container-driven (`LayoutProvider` measures the container, not the viewport):
mobile `<768` uses a sticky full-bleed 56 px top tab bar (32 px icon disc + 12 px label, solid accent
disc when active); compact `768–1099` and full `≥1100` use a flush-left 72 px icon rail (36 px icon
tile + 11 px label, solid accent tile when active) with only the right/main column scrolling. Both are
APG tabs widgets: `role="tablist"/"tab"/"tabpanel"`, roving tabindex, Left/Right or Up/Down plus
Home/End, panels labelled by their tab, and a per-instance monotonic id prefix
(`react/infra/tab-a11y.ts`) so ids stay unique with several dashboard leaves open. The navs are hidden
while a secondary form page is open.

**Mobile actions**: the header action cluster becomes a fixed bottom-right FAB
(`components/action-fab.tsx`, `.finance-fab`): labeled speed dial over a scrim, Esc/scrim/selection
dismissal, focus management, `aria-expanded` + `role="menu"`. Mounted inside the dashboard DOM (not
portaled) so it hides with the leaf; Obsidian's `.workspace-leaf` (`position: relative; contain:
strict`) makes fixed descendants leaf-relative. `bottom` = `--fd-fab-bottom` + safe-area, clearing
Obsidian's floating toolbar. The FAB has no manual refresh: files are watched and market data
refreshes on mount / from card buttons.

**Privacy**: `maskNumbers` renders every financial value as `***` (charts, tables, cards alike).

## Forms and secondary pages

All create/edit forms are described by one `FinanceFormSpec` union (`forms/form-registry.tsx`) and
rendered by `renderFinanceForm`. There is no Modal presentation:

- The form is wrapped in `FormPage` (back toolbar + card) and pushed onto `FinanceApp.pageStack`. The
  accumulation list/detail screens are entries of the same stack (`{ kind: "acc" }`) and use
  `FormPage`'s `bare` variant (no card, no desktop max-width), so forms and drill-downs share one
  shell, one scroll restoration and one Esc behaviour. The accumulation list's filter/sort state
  lives outside the stack so it survives the detail round trip.
- Secondary-page toolbar reading order is fixed: back · title · status chip · spacer · meta · actions.
  Actions go through `PageAction` (`components/common/page-actions.tsx`): icon-only secondary actions
  are 36×36, the single primary action is 36 high with a visible label, every icon button carries
  `aria-label`. Do not put `.finance-btn` / `.finance-btn-small` in that slot — `.finance-acc-module`
  compresses the former to 26 px and the latter is the 22 px table-row control. The toolbar is sticky
  at the top of the page scroll container.
- `Esc` pops one level: detail → list, or form → previous page.
- Command-palette entries call `FinanceDashboardView.openForm(spec)`, which reuses/creates the
  dashboard leaf and feeds the same stack.

The spec covers snapshots (month categories), cash flow (income/expense categories), dividends
(stock-name datalist), holdings (single holding / holdings table), recurring rules and
accumulation plans. The holding form also captures an optional per-share diluted `costPrice`
in the native currency (may be ≤ 0) for the workbench holdings tracker.

## Module notes

### Recurring expenses (Allocation tab)

`src/domain/recurring.ts` is pure: it expands `RecurringExpense` rules into charge dates
(`occurrencesInRange` / `occurrencesInMonth`), totals them, resolves the next charge and derives
`active / upcoming / ended`. Weekly = every 7 days from `startDate`; monthly = same day-of-month
clamped to the month length. Rules are stored in `Misc.md` under `# Recurring Expenses` (no id column;
ids regenerate on parse) and are **virtual**: the calculator merges them into `periodExpense`,
`getMonthlyOverview` and `getMonthlyCashFlowForRange`. They never become rows in year files.

### Holdings tracker (workbench)

`src/domain/holdings-tracker.ts` is pure: maps `StockHolding[]` to card rows, computes
`(price − costPrice) / costPrice × 100` for positive costs, treats `costPrice ≤ 0` as a recovered
holding (holding P/L instead of return), sorts accordingly and groups by A-share / HK / US trading
currency. `components/holding-tracker.tsx` renders it with `CardHeader` + `DataTable`, reuses
`useQuoteRefresh`, and opens the holdings manager through `onEditHoldings`.

### Check-in heatmap (workbench)

`domain/checkins.ts` is pure and takes "today" from the caller (no system clock inside):
`recentWeeks` (N complete Monday-start weeks ending with the current week), `weekDates`, `levelOf`
(0–4 distinct logs per day, capped at `CHECKIN_MAX_LEVEL = 4`), `currentStreak`, `monthShortLabels`
and weekday labels per locale. `components/checkin-heatmap.tsx` renders a GitHub-contribution-style
53 × 7 grid (one year): the column count is derived from `RECENT_WEEKS` and passed inline as
`grid-template-columns`, month labels sit over the week containing each month's 1st, only
Mon / Wed / Fri get a left rail label, future days are disabled, and clicking a cell selects that
day. A year does not fit a narrow pane, so the grid lives in `.finance-checkin-scroll`
(`overflow-x: auto`) and is pinned to the right edge (most recent weeks) on mount and whenever the
layout resizes while the user is still parked there — a `ResizeObserver` re-pins because the
workbench panel mounts hidden with zero width. A bottom day bar holds shortcut chips acting on the
selected day (defaults to today). Logs are independent of the shortcut palette, so deleting a
shortcut keeps its history; hand-written one-off logs still render as dashed chips. Logs older than
the one-year window stay in `Checkins.md` and still count for the streak, but are not rendered.
Keyboard users get a roving tabindex (arrow keys move a day/week, Home returns to today); `focus()`
scrolls the cell into view. The component re-checks the date every minute and on focus/visibility so
an Obsidian window left open overnight does not log into yesterday.
Writes go through `use-cases/checkin.ts`; the store replaces its data object on every successful
write, so identity-based memoisation is safe.

### Accumulation (position tracker)

`src/accumulation/` is fully decoupled from `DataStore`. Plan-only: integer cents, no fills, no
quote fetching. Stage state is derived from the persisted user marks (`confirmedAt` / `skippedAt` /
`voidedAt` → `completed` / `skipped` / `voided`, else `pending`); progress counts planned amounts of
completed stages. Legacy `Trades` / `Prices` sections and the `currentPrice` / `priceUpdatedAt`
frontmatter keys are dropped on the next save. Details: [`ACCUMULATION.md`](ACCUMULATION.md).

## Market data

Five independent sources, all fetched through `services/` and cached into `Misc.md`:

| Service | Source / notes |
| --- | --- |
| `quote-service.ts` | Live quotes + FX (`qt.gtimg.cn`); also used by holdings valuation |
| `index-signal-service.ts` | CSI Dividend Low-Volatility 100 (930955) MA250: official T+1 daily bars + intraday price from East Money `push2` (fallback Xueqiu), cached 10 min; real-time price is only spliced when its trade date is later than the last bar; MA250/deviation computed client-side; zones buy <0, hold 0–3, sell 3–6, overheat >6 |
| `market-turnover-service.ts` | SSE+SZSE combined turnover + HSTECH turnover. Current: Tencent quote field `[37]` (万元) from `sh000001` + `sz399001` + `hkHSTECH`. History: Tencent `day/query` returns the last 5 sessions of cumulative minute amount (元); last bar matches the quote. Same-clock-time delta while the session is open, full-day after close; current-week bars for the desktop / compact chart. History failure degrades to current values only |
| `etf-premium-service.ts` | QDII ETF premiums (`qt.gtimg.cn`): fields `[44]` scale (100M), `[77]` premium %, `[78]` IOPV |
| `dividend-yield-service.ts` | TTM dividend yield: East Money `RPT_SHAREBONUS_DET` + live quote; `priceAtYield` derives the 5%-yield price shown in the table (not persisted) |

`net/http.ts` owns the two awkward parts shared by these services: GBK decoding from raw
`ArrayBuffer` (Obsidian's `requestUrl` assumes UTF-8 and mangles Chinese names) and a small retry
policy.

`use-cases/refresh-market-data.ts` is the single entry point for all five refreshes: auto-run on view
mount (5-minute `AUTO_REFRESH_MIN_INTERVAL` de-duplication) and card refresh buttons. The turnover
step is the exception: the module-level `turnoverAttempted` flag makes the **auto step** run at most
once per plugin session; a manual refresh always runs (and sets the flag, so a later auto step does
not duplicate it). Steps run **serially** because each writes `Misc.md`; a single failure is logged,
not fatal; `forceHistory` is only used by manual refresh. Do not call the services directly from
components.

## i18n, shared helpers, settings

**i18n** — `src/i18n.ts` is a thin runtime (`t()`, `setLocale()`, `getLocale()`, module-level
`currentLocale`). Strings live in `src/locales/en.ts` and `src/locales/zh.ts`, both typed against
`TranslationStrings` (`src/locales/types.ts`), which is the contract that keeps the locales in sync.
`t(key, params?)` interpolates `{placeholder}`.

**Shared helpers** (`src/shared/`, dependency-free, split by responsibility):

- `ids.ts` — `generateId()` (timestamp + random; never persisted)
- `money.ts` — `roundAmount()`, the single rounding boundary before storage
- `dates.ts` — `getCurrentMonth/Date/Year()` (system clock only, locale-free)
- `format.ts` — `formatCurrency()`, `formatCurrencyCompact()` (万/k), `formatPercent()`,
  `formatChange()`, `formatClockTime()`; the only shared module that reads the active locale
- `etf-premium.ts` — ETF premium parsing helpers shared by the service and the card

**Settings** — `src/settings.ts` (`FinanceSettingTab`) configures locale, data folder path, target
allocation percentages (validated to 100%), and comma-separated asset/income/expense categories
(category changes re-sync target allocations). It depends on `SettingsHost` (settings +
`saveSettings` + the stores), not on the entry class — `main.ts` imports the settings tab, so
importing back would create a cycle.

## Styling

`styles.css` is the design system, built on `--fd-*` custom properties and Obsidian's
`--background-*` / `--text-*` for light/dark.

- **Typography**: one source of truth, `--fd-font-sans` in `:root` (`-apple-system, BlinkMacSystemFont,
  "SF Pro Text", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans SC", sans-serif`) —
  deliberately not `--font-interface`, so themes cannot change the ledger's glyphs. Numbers use
  `--fd-font-numeric` + `tabular-nums`. Chart.js draws on canvas, so `react/infra/chart.tsx` reads the
  same token with `getComputedStyle` and sets `Chart.defaults.font.family`; renaming a token means
  touching both.
- **Responsive**: container-driven. `LayoutProvider` writes `data-layout="full|compact|mobile"`
  (container width ≥1100 / 768–1099 / <768) on the view root; CSS uses `[data-layout="…"]` selectors
  and **no width media queries**. Only `hover: none`, `prefers-reduced-motion` and `print` media
  queries remain.
- **Cards**: `.finance-section` is the single card shell (`--fd-card-radius: 12px`,
  `--fd-card-shadow`, `--fd-card-padding: 12px`, `border: none`), applied globally — one card layer per
  module, no nested white/grey boxes, no per-module padding. Card titles are one size everywhere
  (`--fd-card-title-size/-weight/-line` = 14 px / 600 / 1.5), every title carries an icon
  (`--fd-title-icon-gap: 8px`), and content starts 8 px below the title
  (`--fd-title-content-gap`) with table cells flush to the card edge.
- **Canvas**: the dashboard and `.view-content` both consume `--fd-page-bg`, so removing card borders
  keeps the page tinted instead of white.
- **Masonry**: `.finance-masonry` is a CSS grid with `grid-auto-rows: 1px; grid-auto-flow: row dense`;
  `infra/masonry.tsx` measures each child and writes `gridRowEnd`. Column count =
  `clamp(1, floor((W+16)/(MIN_COL+16)), 3)` with `MIN_COL = 460` (the allocation table's 6 columns need
  ~430 px of content). Gutters are baked into the span, so children must not set margins. `data-span`
  lets heroes span two columns when `cols >= 2`; hidden panels (`clientWidth === 0`) are skipped.
  Container resizes are coalesced to the next frame; child resizes are written back synchronously
  before paint (a card that grows, e.g. the ETF filter, must never overlap the card below it). The
  observed set is re-synced on every commit because mobile ↔ full rebuilds the market-signal cards
  (the `.finance-market-pair` wrapper) — observing only the nodes from the first render silently
  stops tracking them.
- **Toolbar/controls**: `.finance-btn` / `.finance-btn-small` are page/table controls, not toolbar
  actions (see `PageAction`). Focus styles, reduced motion, print styles and touch target sizes are
  part of the system — new components should consume existing tokens rather than invent values.
