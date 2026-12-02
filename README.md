# 💰 Obsidian Personal Finance Dashboard

A beautifully designed [Obsidian](https://obsidian.md) plugin for tracking personal assets, income, expenses, dividends — and staged position building — all within your vault, powered by plain Markdown files.

> 🌐 中文文档见 [README.zh-CN.md](README.zh-CN.md)

![Obsidian](https://img.shields.io/badge/Obsidian-v0.15.0+-7c3aed?logo=obsidian&logoColor=white)
![License](https://img.shields.io/badge/License-MIT-green)
![Version](https://img.shields.io/github/v/release/wynn719/obsidian-personal-finance-dashboard?label=Version&color=blue)

---

## ✨ Features

- 📊 **Dashboard Overview** — Current total assets + MoM on Home; period income/expense/surplus/dividend metrics on Allocation
- 🎯 **Asset Allocation Tracking** — Compare actual allocations vs target percentages, with deviation warnings (>10% highlighted); current allocation lives on the Home tab, while the Allocation tab aggregates flows by month, quarter, year to date, trailing 6 months, or a custom range
- 📈 **Interactive Charts** — Doughnut chart for asset distribution + Bar/Line combo chart for monthly cash flow trends (powered by [Chart.js](https://www.chartjs.org/))
- 📅 **Monthly Overview Table** — Track each month's category amounts, MoM% changes, salary income, and investment returns
- 💸 **Cash Flow Management** — Record income and expenses with categories, filterable and paginated; recurring expenses (subscriptions / auto-debits) are entered once as a rule and expand weekly or monthly into the expense total
- 🏦 **Dividend Tracking** — Log dividend income by stock, with autocomplete and yearly summaries
- 🗂️ **Stock Holdings Treemap** — Home-tab module with a treemap + details table for stock holdings; just enter a stock code (A-share / HK / US) + share count — names auto-fetch, one-click quote refresh computes market value (multi-currency, valued in CNY) and writes it back to the standalone `Misc.md` file
- 🔎 **Holdings Tracker** — Workbench module grouping holdings into A-share / HK / US tables, with live price and diluted cost; diluted cost is entered in the holding form (optional, native currency, may be negative) and live quotes reuse the existing refresh path
- 🧭 **Market Signal Modules** — Four independent modules (results cached to `Misc.md`), each with its own refresh:
  - **MA250 strategy signal** — CSI Dividend Low-Volatility 100 (930955): deviation from its 250-day moving average with buy / hold / sell-sweet-spot / overheated zones (intraday live price fills in today's bar, so a refresh is never a day behind)
  - **High dividend TTM** — 9-stock A-share tracker: latest implemented annual + interim dividend per share ÷ live price, plus the price that would yield 5%
  - **US ETF premium monitor** — 16 Nasdaq / S&P 500 QDII ETFs: live premium vs latest NAV, fee & scale, rows ≤ 3% highlighted (filterable)
  - **A-share turnover monitor** — combined Shanghai + Shenzhen turnover, signed change vs the previous session at the same clock time, and Hang Seng TECH turnover in HKD; compact on mobile, with this week's daily turnover chart on desktop; auto-fetches once per plugin session, then only on 🔄
- 🔥 **Check-in Heatmap** — Workbench module for logging what you did each day on a GitHub-style heatmap of the past year (horizontally scrollable on narrow panes, pinned to the latest weeks); one tap for shortcuts; color depth = number of logs, and deleting a shortcut keeps its history (stored in `Checkins.md`)
- 📦 **Position Tracker (分批建仓)** — Plan a budget, split it into staged entries, and track real fills against the plan:
  - Two trigger modes per stage: drawdown vs the locked reference buy price, or an explicit target price
  - Three amount strategies (fixed / increasing / custom) with live budget validation — allocated, unallocated, and per-stage share
  - Record real trades independently of the plan: multiple fills per stage, partial execution, skipping a stage with a reason
  - Moving weighted-average cost, unrealized P/L, remaining budget, budget usage, and a per-stage plan-vs-actual deviation table
  - Manual price updates with a price history, so max drawdown is either genuinely computed or explicitly marked “incomplete”
  - One Markdown file per plan — hand-editable, round-trip safe, archived instead of deleted
- 📁 **Markdown-First** — All data stored as human-readable Markdown files, fully portable and versionable
- 🔒 **Privacy Mode** — One-click toggle to mask all financial numbers with `***`
- 🌐 **Bilingual** — Full English & Chinese (中文) support
- 🎨 **Theme-Aware** — Adapts to Obsidian's light/dark themes with a professional fintech design system
- 📱 **Responsive** — Works on both desktop and mobile Obsidian

---

## 🚀 Installation

1. Download the latest plugin folder package from [GitHub Releases](https://github.com/wynn719/obsidian-personal-finance-dashboard/releases)
2. Extract and copy the `personal-finance-dashboard` folder into your vault's plugin directory:
   ```
   {your-vault}/.obsidian/plugins/personal-finance-dashboard/
   ```
3. Open Obsidian **Settings** → **Community Plugins** → Enable **"Personal Finance Dashboard"**

---

## 📖 Usage

### Opening the Dashboard

- Click the **📊 wallet icon** in the left sidebar ribbon
- Or use the Command Palette: `Open Finance Dashboard`

### Commands

Every action is also available from the Command Palette:

| Command | Description |
|---------|-------------|
| `Open Finance Dashboard` | Open (or focus) the dashboard view |
| `Add Asset Snapshot` | Record a monthly asset snapshot |
| `Add Income/Expense` | Log a cash flow record |
| `Add Recurring Expense` | Add a recurring-expense rule |
| `Add Dividend` | Record dividend income |
| `Add Stock Holding` | Add a stock holding |
| `New Accumulation Plan` | Create a staged position-building plan |
| `Refresh Finance Data` | Reload data files from disk |

### Home, Workbench & Allocation Tabs

The dashboard is split into three page-level tabs; the active one is remembered across reloads (localStorage). There are only two nav forms: mobile (<768) uses a sticky full-width 56px top tab bar (32px icon disc on the left + 12px label on the right, hairline divider; the active tab gets a solid accent disc and a bold label) that stays visible while scrolling; compact / full (≥768, including tablet, landscape and split panes) use a flush-left 72px icon rail (36px icon tile + 11px label; the active tab gets a solid accent tile) that hugs the view's left, top and bottom edges, with only the right column scrolling. Both follow the APG tabs pattern: only the active tab is in the Tab order, and Left/Right (mobile) or Up/Down (rail) plus Home/End move and activate. There is no in-between segmented/capsule state.

On mobile (<768) the Home and Allocation headers no longer crowd a row of action icons: the actions move into a bottom-right floating action button (FAB). Tapping it expands a labeled quick-action menu upward (add snapshot / cash flow / dividend, edit holdings, hide amounts); tap the scrim, press Esc, or tap the FAB again to dismiss. It clears Obsidian's floating toolbar and the iPhone safe area. Desktop and tablet keep the header icon buttons.

| Tab | Contents |
|-----|----------|
| **Home** | Current total assets, allocation vs target, asset-distribution doughnut, stock holdings treemap + quote refresh (no period filtering) |
| **Workbench** | Check-in heatmap at the top, followed by the MA250 strategy signal + ETF premium monitor (two-column pair on mobile), the A-share turnover monitor (full-width compact card on mobile), the position tracker card, holdings tracker and high-dividend TTM |
| **Allocation** | Period income/expense/surplus/dividend metrics, dividend summary, two charts, monthly overview, cash-flow details, recurring expenses |

Two different mounting strategies on purpose: the workbench panel stays mounted (only hidden) when you enter the position-tracker view, so each signal card keeps its filters and expanded state on the way back; the allocation panel is rebuilt on switch so Chart.js measures a real container instead of a `display:none` one.

The Allocation tab has one page-level statistics period: monthly (pick a month), quarterly (pick a quarter), year to date (pick a year), trailing 6 months (ending at the latest data month), or a custom range. It aggregates only range-based modules: income, expenses, surpluses, dividends, monthly overview, cash-flow details, recurring expenses, and the monthly income/expense and total-assets charts. Point-in-time modules (total assets, allocation vs target, asset-distribution doughnut) live on the Home tab and always use the latest snapshot, independent of this period; stock holdings are live data there too, labelled "Current holdings". Month/quarter/year pickers span every loaded year, so the old standalone year selector is gone; new snapshots, income/expense records and dividends default to the period end.

### Position Tracker (分批建仓)

The build card on the workbench, after the MA250 signal and ETF premium monitor. Click its title or **All** to open the tracker — it takes over the workbench panel, with a back button in the top-left corner.

**Plan list** — market / asset type / status filters plus four sort keys (P&L, budget used, updated, distance to trigger). Each row shows price, average cost, invested, remaining budget, floating P&L, progress and the next trigger price.

**Creating a plan** — basics (name, symbol, market, asset type, currency, created date), capital (total budget, reference buy price, current price, reserved %), and the strategy:

| Concept | Meaning |
|---------|---------|
| **Stage** | One entry: initial buy, add-on-dip, or right-side confirmation |
| **Trigger mode** | `drawdown` — `reference price × (1 − drop%)`; `target` — an explicit price. Both parameters are kept, so switching modes never loses data |
| **Amount strategy** | `fixed` (equal split), `increasing` (linear ramp), or `custom` |
| **Template** | Two presets: `Broad index` (0 / −6 / −12 / −18 / −25 %, front-loaded, no right-side confirm, default for everything except single stocks) and `Dividend / single stock` (0 / −8 / −15 / −25 / −35 % plus a +4 % right-side confirm, the default for stocks). One click fills the stages; existing stages are confirmed before being replaced |

Budget validation is live: allocated, unallocated, and each stage's share are recomputed on every keystroke. Unallocated budget is allowed — it does not have to be distributed.

**Detail page** — ten metrics on top (budget, invested, remaining, usage, shares, average cost, current price, market value, unrealized P&L and its rate), then:

- **Next entry** — stage, trigger price, current price, distance (below/above), planned amount, remaining budget. Reaching the trigger is highlighted, but it is **not** a buy signal: record a trade, adjust the amount, or skip the stage yourself. Right-side confirmation only ever triggers on an explicit “mark confirmed”, never on a price rise.
- **On-exchange premium hint** — when the symbol is on the premium watchlist (513500 / 513650 / 159612 / 159655 etc.), "Next Entry" shows the cached premium. Above 3 % it warns that the trigger price does not mean the index has fallen that far, and asks for confirmation when recording a buy. Data comes from the last refresh of the workbench "ETF premium monitor"; no extra request is made.
- **Stage timeline** — planned vs actual per stage, status (pending / triggered / partial / done / skipped / void), trade date
- **Plan vs actual** — per-stage planned, actual, deviation, and share of budget, including a row for trades not assigned to any stage
- **Trades** — add / edit / delete; amount auto-computes from price × quantity but stays editable; fees count towards the budget
- **Price update** — inline, no dialog; also appends a price point (one per day) used for max drawdown
- **Plan changes**, **thesis** and **review** — the latter two are free text you own; the plugin never rewrites them

> Planning never overwrites history: stage status is *derived* from trades + current price, and editing a plan only touches stages that have no fills yet.

### Stock Holdings Module

- The "Stock Holdings Treemap" lives on the Home tab — no view switching needed
- On desktop, use the **Edit Holdings** button in the Home header; on mobile, expand the bottom-right FAB. Adding a holding only needs:
  - **Stock code**: A-share `600036` / HK `00700` / US `AAPL`
  - **Share count**: number of shares held
  - **Diluted cost (optional)**: diluted cost per share in the native currency, may be negative or zero; when ≤ 0 the tracker shows "Recovered" and the holding P/L; quote refresh never overwrites it
  - The stock name is fetched automatically from the quote API
- Click **🔄 Refresh Quotes** (holdings page top-right or the holdings card header) to fetch live prices — market value = shares × price is written back to `Misc.md` on every refresh (rounded to 2 decimals), with day change shown red-up/green-down (A-share convention)
- Multi-currency holdings (A-share / HK / US): the quote request automatically includes live FX rates (USD/HKD → CNY); market values and shares are uniformly converted to CNY behind the scenes (the price column shows the native currency)
- Click any treemap block (or the ✏️ button in the details table) to edit; 🗑️ to delete
- Quotes come from Tencent's public quote API (qt.gtimg.cn), no API key required

### Holdings Tracker

A standalone workbench card that reads the same holdings data and splits it into **A-share / HK / US** tables (a market with no holdings gets no empty table). Each table has four columns: name / code · currency, price, diluted cost, and holding return; positive-cost rows are sorted by return, recovered rows by holding P/L, and a missing cost shows `—` plus a prompt.

- **Holding return** = `(price − diluted cost) ÷ diluted cost × 100%`; price only, excluding dividends and fees. When diluted cost ≤ 0 the return is not applicable; the tracker shows "Recovered" plus the holding P/L amount
- Price and diluted cost are both **per-share native-currency** values, so the return needs no FX conversion
- Diluted cost is entered in the holding form and may be negative or zero; the card header links straight to the holdings manager, and its refresh button reuses the same quote request as the Home holdings card
- No background polling: quotes refresh once when the dashboard opens (deduplicated for 5 minutes), then only when you click 🔄

### Market Signal Modules

Four independent modules. The MA250 signal and ETF premium monitor sit at the top of the workbench (side by side in one row on mobile), the turnover monitor follows the pair, and the high-dividend TTM comes after the tracker card. Each is self-contained with its own refresh button. There is no background polling: the three signal modules refresh on dashboard open (deduplicated for 5 minutes) and on 🔄; the turnover monitor auto-fetches exactly once per plugin session, then only on 🔄. The last result of every module is cached in `Misc.md`, so it is still visible next time you open the dashboard.

| Module | What it shows | Data source |
|--------|---------------|-------------|
| **MA250 strategy signal** | CSI Dividend Low-Volatility 100 (930955): latest close vs the 250-day average, deviation, and strategy zone (buy < 0 / hold 0–3% / sell sweet spot 3–6% / overheated > 6%); during the session the live quote is appended as today's bar, so the card shows the current level instead of yesterday's close | csindex.com.cn (index-perf, T+1 daily) + East Money push2 / Xueqiu (intraday live) |
| **High dividend TTM** | 9 A-share tracker stocks: latest implemented annual + interim dividend per share ÷ live price, sorted by yield (the exact definition used by the companion daily automation); also shows its "5% price" = TTM ÷ 5% (derived in the UI, not persisted) | East Money dividend API + Tencent quotes |
| **US ETF premium monitor** | 16 Nasdaq / S&P 500 QDII ETFs: price, premium vs latest published NAV, combined fee and scale; shows only ≤ 3% rows by default, toggle for all 16; on mobile the pair card shows a low-premium summary (scrolls inside the list) and leaves the filter to desktop / wide layouts | Tencent quotes (qt.gtimg.cn) |
| **A-share turnover monitor** | Combined Shanghai + Shenzhen cumulative turnover (成交额), signed % vs the previous session at the same clock time (full-day after the close), and Hang Seng TECH turnover in HKD. Mobile keeps the three headline values; desktop / compact adds this week's daily turnover bars. One automatic fetch per plugin session, then only the 🔄 button | Tencent quotes (`qt.gtimg.cn`, field 37) + Tencent minute history (`web.ifzq.gtimg.cn`, last 5 sessions) |

> 💡 The ETF premium is computed by the quote API as price ÷ latest published NAV − 1 — the same definition as the low-premium scanner. Negative values mean a discount.

### Recording Data

The dashboard provides four types of data entry. On every platform they open as an in-dashboard secondary page with a back button and `Esc` support — the same drill-down pattern as the accumulation module:

| Action | What it does |
|--------|-------------|
| **➕ Add Snapshot** | Record a monthly asset snapshot — enter amounts for each asset category |
| **💰 Add Cash Flow** | Log an income or expense entry with date, amount, and category |
| **📈 Add Dividend** | Record dividend income with stock name, date, and amount |
| **🔁 Recurring Expense** | Register a subscription / auto-debit rule: amount, category, weekly or monthly, first charge date, optional end date; charges then expand automatically |

### Statistics Period

Use the **statistics period** control at the top of the Allocation tab to switch between monthly, quarterly, year-to-date, trailing 6 months, or a custom range. Each mode carries its own month / quarter / year dropdown spanning every loaded year; each year's data still lives in its own Markdown file. When the period has no snapshot, the view shows "no asset snapshot" instead of borrowing another period's data; otherwise the actual snapshot month is labelled next to the section title.

### Privacy Mode

Click the **mask icon** (🔒) in the header to toggle privacy mode — all financial numbers will be replaced with `***`.

---

## ⚙️ Configuration

Open **Settings** → **Personal Finance Dashboard** to configure:

| Setting | Description | Default |
|---------|-------------|---------|
| **Language** | Display language (English / 中文) | 中文 |
| **Data Folder** | Vault-relative path for data files | `Finance` |
| **Misc Data File Path** | Vault-relative path of the standalone file for non-yearly data (e.g. stock holdings) | `Finance/Misc.md` |
| **Accumulation Folder** | Vault-relative folder holding one Markdown file per position plan | `Finance/Investment/Accumulation` |
| **Reference FX Rates** | CNY per 1 HKD / USD, used only when live holding quotes have no rate | 0.92 / 7.10 |
| **Asset Categories** | Comma-separated asset category names | 货币短债, 中长债, 黄金, 高股息, 港美A |
| **Income Categories** | Comma-separated income category names | 工资, 副业, 投资收益, 其他收入 |
| **Expense Categories** | Comma-separated expense category names | 房租, 餐饮, 交通, 娱乐, 其他支出 |
| **Target Allocations** | Target percentage for each asset category (must sum to 100%) | 25%, 20%, 5%, 10%, 40% |

---

## 📄 Data Format

All data is stored as plain Markdown files in your vault under the configured data folder (default: `Finance/`). Each year gets its own file (e.g., `Finance/2025.md`); each position plan gets its own file too.

### File Structure

```
your-vault/
└── Finance/
    ├── 2024.md
    ├── 2025.md
    ├── 2026.md
    ├── Misc.md                        ← non-yearly data (holdings, signal caches)
    ├── Checkins.md                    ← check-in heatmap (shortcuts + daily logs)
    └── Investment/
        └── Accumulation/
            ├── plans/                 ← one file per plan, e.g. 600519-pl_7f3k2m9q.md
            └── archive/               ← archived plans live here
```

### Markdown Format

Each year file contains three sections:

#### Asset Snapshots

```markdown
# Asset Snapshots

## 2025-12
> 年末收官，股市震荡

| Category | Amount | Details |
|----------|--------|---------|
| 货币短债 | 1876542 | 微众 892340, 招商银行 583210, 支付宝 48920 |
| 中长债 | 218760 | 东财 98540, 理财通 82350 |
| 黄金 | 52380 | 支付宝 32180, 东财 20200 |
| 高股息 | 398540 | 中国神华 125600, 中国平安 98320 |
| 港美A | 1542680 | RSU 312450, 富途 398200 |

## 2025-11
> 港股反弹，A股震荡
...
```

#### Cash Flow Records

```markdown
# Cash Flow Records

| Date | Type | Category | Amount | Note |
|------|------|----------|--------|------|
| 2025-12-01 | income | 工资 | 35000 | 12月工资 |
| 2025-12-15 | expense | 房租 | 5500 | 12月房租 |
| 2025-12-20 | income | 副业 | 8000 | 自由职业收入 |
```

#### Dividend Records

```markdown
# Dividend Records

| Date | Stock | Amount | Note |
|------|-------|--------|------|
| 2025-06-15 | 中国神华 | 12500 | 年度分红 |
| 2025-07-20 | 招商银行 | 8600 | 中期分红 |
```

#### Misc.md — Non-Yearly Data

Non-yearly data lives in a standalone file (default `Finance/Misc.md`). Each `#` section holds one data type.

**Stock Holdings** — written by the holdings module:

```markdown
# Stock Holdings

| Name | Amount | Symbol | Shares | Price | Change% | Currency | FXRate | CostPrice | UpdatedAt |
|------|--------|--------|--------|-------|---------|----------|--------|-----------|-----------|
| 五粮液 | 258588 | 000858 | 3600 | 71.83 | 0.79 | CNY | 1 | 60.5 | 2026-09-01T16:00:00+08:00 |
| 腾讯控股 | 189802 | 00700 | 430 | 441.4 | -2.56 | HKD | 0.857 | 380 | 2026-09-01T16:00:00+08:00 |
```

`Amount` = shares × price in the native currency — recomputed and rounded to 2 decimals on every quote refresh, so the file never picks up floating-point artifacts. `FXRate` is the CNY rate at the last refresh (used to value non-CNY holdings in CNY). `CostPrice` is the per-share diluted cost in the native currency (optional, may be negative or zero): when > 0 it feeds the Holdings Tracker return; when ≤ 0 the card shows "Recovered" and the holding P/L instead. Quote refresh never changes it. Share percentages are computed at runtime from the total amount — nothing to maintain by hand.

> Files written by older versions (9 columns, no `CostPrice`) still load; the next save upgrades them to 10 columns.

**Recurring Expenses** — subscription / auto-debit rules, written by the recurring-expense form (also safe to edit by hand):

```markdown
# Recurring Expenses

| Name | Amount | Category | Frequency | StartDate | EndDate | Note |
|------|--------|----------|-----------|-----------|---------|------|
| iCloud storage | 6 | 订阅 | monthly | 2025-01-15 |  |  |
| Gym | 120 | 健身 | weekly | 2025-03-03 | 2026-06-30 | 年卡 |
```

- `Frequency` is `weekly` (every 7 days from `StartDate`) or `monthly` (same day-of-month as `StartDate`, clamped to the last day of shorter months — the 31st becomes Feb 28/29); hand-written `每周` / `每月` is accepted too
- `EndDate` is the last charge date (inclusive); leave it blank for an ongoing rule. To stop a rule while keeping history, set an end date
- Rules are **virtual entries**: nothing is written to the yearly `YYYY.md` cash-flow table. Charges are expanded inside the selected statistics period and merged into the expense total, monthly overview and monthly cash-flow chart — do not log the same charge by hand once a rule exists
- Editing a rule's amount also changes past periods; deleting a rule removes its whole history (use an end date if you only want to stop it)

**Market caches** — written by the four market modules on refresh (also safe to edit by hand):

```markdown
# Index Signal

| IndexCode | Name | TradeDate | Close | MA250 | Deviation% | Zone | UpdatedAt |
|-----------|------|-----------|-------|-------|------------|------|-----------|
| 930955 | 中证红利低波动100指数 | 2026-10-13 | 11495.63 | 11728.84 | -1.99 | buy | 2026-10-13T11:03:32.569Z |

# Dividend Yields

| Name | Symbol | DivType | AnnualPeriod | InterimPeriod | TTM | Price | Yield% | Pending | UpdatedAt |
|------|--------|---------|--------------|---------------|-----|-------|--------|---------|-----------|
| 招商银行 | 600036 | semi | 2025-12-31 | 2025-06-30 | 2.016 | 42.8 | 4.71 |  | 2026-10-13T11:03:32.569Z |

# ETF Premiums

| Code | Name | Price | Premium% | Fee% | Scale | UpdatedAt |
|------|------|-------|----------|------|-------|-----------|
| 513100 | 纳指ETF国泰 | 2.375 | 15.5 | 0.8 | 230.01 | 2026-10-13T11:03:32.432Z |

# Market Turnover

| TradeDate | AShare(100M) | PrevAShare(100M) | Change% | Basis | HsTech(100M HKD) | UpdatedAt | Live |
|-----------|--------------|------------------|---------|-------|------------------|-----------|------|
| 2026-12-02 | 18182.76 | 18995.65 | -4.28 | full-day | 502.91 | 2026-12-02T08:14:46.846Z | 0 |

# Market Turnover Week

| Date | AShare(100M) |
|------|--------------|
| 2026-11-30 | 23237.44 |
| 2026-12-01 | 18995.65 |
| 2026-12-02 | 18182.76 |
```

- `Index Signal` — `Zone` is `buy` / `hold` / `sell` / `overheat`; `Deviation%` is close ÷ MA250 − 1
- `Dividend Yields` — `DivType` is `semi` (annual + interim) or `annual`; an empty `Pending` cell means the latest annual report is already implemented; the "5% price" column is derived in the UI (TTM ÷ 5%) and is not written to the file
- `ETF Premiums` — `Premium%` is vs the latest published NAV (negative = discount); `Scale` is in 100M CNY
- `Market Turnover` — `AShare` / `PrevAShare` are in 100M CNY (亿元), `HsTech` is in 100M HKD (亿港元); `Basis` is `same-time` (intraday comparison at the same clock time) or `full-day`; `Live` is `1` when the A-share session was open at the last refresh
- `Market Turnover Week` — Mon..latest session daily totals captured at refresh time; a stale file keeps its original dates (and the card shows the date range) until the next refresh, so check it against `TradeDate` before reading it as this week

#### Check-in Heatmap (`Checkins.md`)

The workbench heatmap stores its data in a standalone file (default `Finance/Checkins.md`):

```markdown
# Items

| Name |
|------|
| Running |
| Reading |

# Logs

| Date | Item |
|------|------|
| 2026-11-26 | Running |
| 2026-11-26 | Gallery visit |
```

- `Items` is the optional shortcut palette; `Logs` is the source of truth and may name anything (the gallery visit above is not in `Items`)
- One row per day per label; heat depth = number of logs that day (4+ is the darkest)
- Deleting a shortcut keeps its history; click the chip on a day to remove a single log, or edit the file directly
- A legacy `Finance/Habits.md` is renamed to `Checkins.md` on first load

#### Accumulation plans — one file per plan

A plan file is a flat YAML frontmatter plus four tables and two free-text sections:

```markdown
---
id: pl_sample01
name: 贵州茅台
symbol: 600519
market: CN
assetType: stock
currency: CNY
createdAt: 2026-09-01
totalBudget: 125000.00
referencePrice: 1500
currentPrice: 1290.88
reserveRatio: 0
amountMode: custom
requireConfirmDefault: true
---

# Stages

| Order | Label | Kind | Mode | Anchor | Drop% | Target | Trigger | Planned | Confirm | ConfirmedAt | SkippedAt | SkipReason | VoidedAt |
|------|------|------|----------|--------|-------|--------|--------|----------|--------|--------|----------|----------|----------|
| 1 | 首次建仓 | first | drop | 1500 | 0.00 |  | 1500 | 10000.00 | true | 2026-09-12 |  |  |  |
| 2 | 左侧补仓 -8% | left | drop | 1500 | 8.00 |  | 1380 | 15000.00 | false |  |  |  |  |

# Trades

| ID | Date | Stage | Side | Price | Quantity | Amount | Fee | Note |
|----|------|------|------|------|----------|--------|-----|------|
| pl_t0001 | 2026-09-12 | 1 | buy | 1402.5 | 7 | 9817.50 | 5.00 | 提前建仓 |

# Prices

| Date | Price | Note |
|------|-------|------|
| 2026-09-12 | 1402.5 | 建仓日 |

# Adjustments

| Date | Stage | Field | Before | After | Note |
|------|------|-------|--------|--------|------|
| 2026-10-25 | 3 | planned | 18000.00 | 20000.00 | 加深档位 |

# Investment Thesis

高股息 + 强现金流，20 倍以下分批建仓。

# Review

右侧确认未触发，未走到最深一档。
```

- Money is written with 2 decimals and **no thousands separators**; the currency lives in frontmatter
- The `Trigger` column is a **read-only derived column** — it is always recomputed from `Anchor × (1 − Drop%)` (or `Target`), so editing it by hand has no effect. Anchor prices are locked at creation, which is why fills never shift the plan
- Stage status (`pending` / `triggered` / `partial` / `completed`) is **derived** from trades + current price; only `SkippedAt`, `VoidedAt` and `ConfirmedAt` are persisted
- Unknown frontmatter keys, unknown `#` sections and the two free-text sections are preserved verbatim
- A file the parser cannot understand is reported and frozen (never overwritten) — see [docs/ACCUMULATION.md](docs/ACCUMULATION.md) for the full format, hand-editing rules and calculation definitions

> 💡 **Tip**: Since data is plain Markdown, you can edit it directly in Obsidian or any text editor. The plugin will auto-detect changes and refresh.

---

## 🏗️ Architecture

```
src/
├── main.ts                     # Plugin entry point & lifecycle
├── settings.ts                 # Obsidian settings tab
├── domain/                     # Pure logic, no obsidian import
│   ├── models.ts               # Types & default settings
│   ├── period.ts               # MonthRange math & period presets
│   ├── recurring.ts            # Recurring rule expansion
│   ├── calculator.ts           # Period metrics + view models
│   ├── valuation.ts            # FX conversion + holding market value
│   ├── finance-reader.ts       # Read interface the calculator depends on
│   ├── market-code.ts          # A-share exchange prefix table
│   └── holdings-tracker.ts     # Pure holdings tracker math (return + sorting)
├── services/                   # Remote market data (network at the edge)
│   ├── quote-service.ts        # Live quotes + FX rates (qt.gtimg.cn)
│   ├── index-signal-service.ts # MA250 strategy signal (csindex.com.cn)
│   ├── market-turnover-service.ts # SSE+SZSE / HSTECH turnover (Tencent quotes + minute history)
│   ├── etf-premium-service.ts  # Nasdaq/S&P QDII ETF premiums (qt.gtimg.cn)
│   └── dividend-yield-service.ts # TTM dividend yields (East Money + quotes)
├── storage/                    # Vault IO & Markdown formats
│   ├── finance-markdown.ts     # Year files: Markdown ⇄ FinanceData
│   ├── misc-markdown.ts        # Misc.md: Markdown ⇄ MiscData
│   └── finance-repository.ts   # DataStore: year files, Misc, file watching
├── net/
│   └── http.ts                 # GBK GET + retry (shared by quote services)
├── use-cases/                  # Validated write commands + refresh orchestration
│   ├── result.ts               # CommandResult + ok/fail (translation keys)
│   ├── validation.ts           # Field-level checks
│   ├── cash-flow.ts            # save / delete cash flow
│   ├── dividend.ts             # save dividend
│   ├── recurring-expense.ts    # save / delete recurring rule
│   ├── holding.ts              # save / delete holding
│   ├── snapshot.ts             # save asset snapshot
│   ├── month.ts                # deleteMonth (both halves, partial-failure aware)
│   └── refresh-market-data.ts  # fetch all five remote sources, write to Misc.md
├── shared/                     # Dependency-free helpers (no domain rules)
│   ├── ids.ts                  # generateId
│   ├── money.ts                # roundAmount (single rounding boundary)
│   ├── dates.ts                # current month / date / year
│   └── format.ts               # locale-aware display formatting
├── locales/                    # Translation data (en / zh)
│   ├── types.ts                # TranslationStrings key contract
│   ├── en.ts
│   └── zh.ts
├── i18n.ts                     # t() / locale switching (thin runtime)
├── accumulation/               # Position tracker — pure TS, no obsidian import
│   ├── types.ts                # Plan / stage / trade / price models (integer cents)
│   ├── money.ts                # Cent arithmetic & comma-free formatting
│   ├── table.ts                # Markdown table I/O (empty cells preserved)
│   ├── parser.ts               # frontmatter + sections → plan (tolerant)
│   ├── serializer.ts           # plan → Markdown (round-trip safe)
│   ├── calc.ts                 # Cost basis, budget, triggers, plan-vs-actual, drawdown
│   ├── template.ts             # Default stage template & amount strategies
│   ├── store.ts                # AccumulationStore: adapter IO, write queue, hash dedupe
│   └── stats.ts                # Portfolio review statistics (batch 2, placeholder)
├── react/                      # Preact UI layer
│   ├── dashboard-app.tsx       # Top-level dashboard component & tab state
│   ├── command-feedback.ts     # CommandResult → Notice (the only place)
│   ├── infra/                  # Framework-level UI plumbing (no business rules)
│   │   ├── chart.tsx           # Chart.js wrappers
│   │   ├── holdings-chart.tsx  # Holdings treemap
│   │   ├── masonry.tsx         # Desktop masonry grid (measured row spans)
│   │   ├── responsive.tsx      # Container-driven layout (LayoutProvider / useLayout)
│   │   ├── tab-a11y.ts         # APG tabs keyboard handling & id helpers
│   │   └── icon.tsx            # Obsidian icon wrapper
│   ├── hooks/                  # use-finance-data / use-accumulation-data /
│   │                           #   use-dashboard-period / use-quote-refresh
│   ├── components/             # Feature components; each props interface lives in its file
│   │   ├── common/             # card-header, data-table (shared primitives)
│   │   └── accumulation/       # card, list, detail, timeline, trades…
│   └── forms/                  # Snapshot / cash flow / recurring / dividend / holding / accumulation
│                               #   + form-page (secondary page shell) & form-registry (shared spec)
└── views/
    └── dashboard-view.tsx      # ItemView shell (createRoot mount)
```

### Key Design Decisions

- **Markdown as Source of Truth** — No proprietary database; data stays portable and human-readable
- **Per-Year Files, Per-Plan Files** — Yearly data stays comparable year over year; a plan is its own file so hand-editing, archiving and diffing stay trivial
- **Preact UI Layer** — Components are written with React-style JSX and run on Preact (esbuild aliases `react` → `preact/compat`); the view shell stays native Obsidian (`ItemView` + `createRoot`)
- **Container-Driven Responsive Layout** — A `ResizeObserver` on the view container derives a `full` / `compact` / `mobile` layout and dispatches it via a `data-layout` attribute + context; components consume that instead of guessing from the viewport (fixes the Obsidian split-pane mismatch)
- **Observer Pattern** — `DataStore`, `AccumulationStore` and `CheckinStore` each notify the UI on any data change for automatic re-rendering
- **Manual Refresh, Cached to Disk** — Market data modules (quotes, index signal, dividend yields, ETF premiums, turnover) persist their last result to `Misc.md`; there is no background polling or timer. Opening the dashboard refreshes them (5-minute dedupe), except the turnover monitor, which auto-fetches once per plugin session; after that each card refreshes on 🔄
- **No Live Prices in the Tracker** — The position tracker deliberately takes manual prices only. It never places orders, and “price hit the trigger” is never treated as a buy signal
- **Integer Cents** — All money in the tracker is stored as integer cents, rounded only at the parse/write boundary, so Markdown never accumulates float artefacts
- **Derived Stage State** — Trades are the single source of truth: stage status is recomputed on read, which is what makes plan edits unable to corrupt history
- **Cross-Year Writes** — Adding records to a different year automatically handles file switching

---

## 🛠️ Development

### Prerequisites

- [Node.js](https://nodejs.org/) v20+ (project uses Volta pin: `20.20.2`)
- [Obsidian](https://obsidian.md) installed

### Setup

```bash
# Install dependencies
npm install

# Type check + bundle + copy the build output to dist/
npm run build
```

The `fixture/` directory is a ready-to-use Obsidian vault with sample financial data (`Finance/2025.md`, `Finance/2026.md`, `Finance/Misc.md`, `Finance/Checkins.md`) plus a sample position plan (`Finance/Investment/Accumulation/plans/600519-pl_sample01.md`). Open it as a vault in Obsidian and enable the plugin to start testing.

> 💡 `npm run setup-fixture` points the fixture vault's three plugin files (`main.js` / `manifest.json` / `styles.css`) at the **repo-root build output** with file-level symlinks, so `npm run dev` alone is enough for watch-driven iteration — reload the plugin in Obsidian (Cmd/Ctrl+R) to pick up a rebuild. Never symlink the whole plugin folder: that has twice ended up pointing at `dist/` and silently loading a stale bundle.

### AI-assisted development

Agent guidance lives in exactly one file: [`AGENTS.md`](AGENTS.md) — build/test commands, the layer
rules, conventions and the pitfalls that have cost real time. [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)
holds the deep dive. `CODEBUDDY.md` is a symlink to `AGENTS.md` and
`.github/copilot-instructions.md` points at it, so every agent tool reads the same text; DeepSeek
Harness reads `AGENTS.md` directly.

Reusable procedures live in [`.agents/skills/`](.agents/skills) in the
[Agent Skills](https://agentskills.io) format, which DeepSeek Harness discovers natively. The other
tools' folders (`.codebuddy/skills`, `.workbuddy/skills`, `.github/skills`) are symlinks to it, so a
skill is added or edited in one place only.

### Build Commands

| Command | Description |
|---------|-------------|
| `npm run build` | Production build — type check + minified bundle + copy to `dist/` |
| `npm run dev` | Watch mode — incremental rebuild of the repo-root `main.js` |
| `npm test` | Unit tests — bundles the pure modules with esbuild, then runs `node --test` |
| `npm run setup-fixture` | Re-point the fixture vault's plugin files at the repo-root build output |
| `npx tsc -noEmit -skipLibCheck` | Type checking only |

### Tests

`npm test` needs no test framework: `scripts/test.mjs` bundles the pure modules into a temporary ESM bundle, then hands it to Node's built-in test runner. Covered: money parsing/formatting, moving weighted-average cost (partial sells, full liquidation, oversell), budget boundaries, stage status derivation, right-side confirmation, trigger-price anchoring, next-entry hints, insufficient-drawdown samples, cross-currency FX fallbacks, frontmatter tolerance, empty-cell column integrity, escaped pipes, unknown-key preservation, serialization idempotency, `AccumulationStore` CRUD against an in-memory adapter, and allocation period ranges plus cross-year store CRUD (`tests/finance`).

### Releasing

Push a tag (e.g. `git tag v1.0.13 && git push origin v1.0.13`) — the [release workflow](.github/workflows/release.yml) builds the plugin on GitHub Actions and publishes a release with `main.js`, `manifest.json`, `styles.css` and a zip. No manual packaging.

### Tech Stack

- **TypeScript** 5.3 — with `strictNullChecks` enabled
- **Preact** 10 — UI layer, running React-style code via the `preact/compat` alias
- **esbuild** — fast bundling (watch mode + minified production builds)
- **Chart.js** 4 — interactive charts, plus `chartjs-chart-treemap` for the holdings treemap
- **Obsidian API** — plugin framework (declared as an external module)
- **node:test** — unit tests, no extra dependency

---

## 📝 License

This project is licensed under the [MIT License](LICENSE).

---

## 🙏 Acknowledgments

- [Obsidian](https://obsidian.md) — The wonderful knowledge base app
- [Chart.js](https://www.chartjs.org/) — Simple yet flexible JavaScript charting
- The Obsidian plugin development community for their excellent documentation and examples
