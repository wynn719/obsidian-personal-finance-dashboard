import { Plugin, TFile, EventRef } from "obsidian";
import {
  FinanceData,
  AssetSnapshot,
  CashFlowRecord,
  DividendRecord,
  CategoryAmount,
  MiscData,
  StockHolding,
  HoldingCurrency,
  IndexSignal,
  IndexSignalZone,
  DividendYieldRow,
  EtfPremiumRow,
  RecurringExpense,
  RecurringFrequency,
} from "./models";
import { generateId, roundAmount } from "./utils";
import { isValidDateString } from "./recurring";
import type { MonthRange } from "./period";

const DEFAULT_DATA_FOLDER = "Finance";
const DEFAULT_MISC_FILE_PATH = "Finance/Misc.md";

/**
 * Convert an amount between holding currencies via the CNY fxRate.
 * fxRate is CNY per 1 unit of `from`; cross rates (e.g. HKD→USD) go via CNY.
 */
export function convertCurrency(
  amount: number,
  from: HoldingCurrency,
  to: HoldingCurrency,
  fxRate: number,
): number {
  if (from === to) return amount;
  const safeRate = fxRate > 0 ? fxRate : 1;
  const inCny = from === "CNY" ? amount : amount * safeRate;
  if (to === "CNY") return inCny;
  // to !== CNY: divide by its rate vs CNY — approximate with the same rate
  // when converting from CNY (only used for display toggling)
  return inCny / safeRate;
}

/**
 * Handles persistence of finance data to per-year Markdown files in the vault.
 *
 * File structure:
 *   Finance/2025.md
 *   Finance/2026.md
 *
 * Each file contains:
 * ---
 * # Asset Snapshots
 * ## 2025-03
 * > note text
 * | Category | Amount | Details |
 * |----------|--------|---------|
 * | 货币短债 | 1992493 | 微众 1029440, ... |
 *
 * # Cash Flow Records
 * | Date | Type | Category | Amount | Note |
 * |------|------|----------|--------|------|
 * | 2025-03-15 | income | 工资 | 63184 | 3月工资 |
 *
 * # Dividend Records
 * | Date | Stock | Amount | Note |
 * |------|-------|--------|------|
 * | 2025-06-15 | 五粮液 | 2578 | 五粮液第一次分红 |
 *
 * Non-yearly data (holdings, recurring-expense rules, signal caches) lives in
 * the standalone Misc file — see the MiscMarkdownParser section below.
 */
export class DataStore {
  private dataByYear: Map<string, FinanceData> = new Map();
  private currentYear: string;
  private plugin: Plugin;
  private dataFolderPath: string;
  private listeners: Array<() => void> = [];
  private fileChangeRef: EventRef | null = null;
  private miscRenameRef: EventRef | null = null;
  private isSaving = false;

  // Standalone misc data (non-yearly), persisted to a single Markdown file
  private miscData: MiscData = { stockHoldings: [] };
  private miscDataFilePath: string;

  constructor(plugin: Plugin, dataFolderPath?: string, miscDataFilePath?: string) {
    this.plugin = plugin;
    this.dataFolderPath = dataFolderPath ?? DEFAULT_DATA_FOLDER;
    this.miscDataFilePath = miscDataFilePath ?? DEFAULT_MISC_FILE_PATH;
    this.currentYear = String(new Date().getFullYear());
  }

  /** Update the misc data file path (called when settings change) */
  setMiscDataFilePath(path: string): void {
    this.miscDataFilePath = path;
  }

  getMiscDataFilePath(): string {
    return this.miscDataFilePath;
  }

  /** The misc file may live outside dataFolderPath – extract its parent folder */
  private getMiscParentFolder(): string {
    const lastSlash = this.miscDataFilePath.lastIndexOf("/");
    return lastSlash > 0 ? this.miscDataFilePath.substring(0, lastSlash) : "";
  }

  /** Update the data folder path (called when settings change) */
  setDataFolderPath(path: string): void {
    this.dataFolderPath = path;
  }

  getDataFolderPath(): string {
    return this.dataFolderPath;
  }

  /** Get the file path for a given year */
  private getYearFilePath(year: string): string {
    return `${this.dataFolderPath}/${year}.md`;
  }

  // ============================================================
  // Year management
  // ============================================================

  getCurrentYear(): string {
    return this.currentYear;
  }

  setCurrentYear(year: string): void {
    this.currentYear = year;
  }

  /** Scan the data folder for available year files (e.g. 2025.md → "2025") */
  async getAvailableYears(): Promise<string[]> {
    const adapter = this.plugin.app.vault.adapter;
    const years: string[] = [];

    if (await adapter.exists(this.dataFolderPath)) {
      const listing = await adapter.list(this.dataFolderPath);
      for (const filePath of listing.files) {
        const match = filePath.match(/(\d{4})\.md$/);
        if (match) {
          years.push(match[1]);
        }
      }
    }

    // Always include current calendar year
    const calendarYear = String(new Date().getFullYear());
    if (!years.includes(calendarYear)) {
      years.push(calendarYear);
    }

    return years.sort();
  }

  /** Get the current year's data */
  private getData(): FinanceData {
    return (
      this.dataByYear.get(this.currentYear) ?? {
        assetSnapshots: [],
        cashFlowRecords: [],
        dividendRecords: [],
      }
    );
  }

  // ============================================================
  // Lifecycle
  // ============================================================

  async load(): Promise<void> {
    // Load current year first
    await this.loadYear(this.currentYear);
    // Also pre-load all available years so that getDividendsByYear etc. work synchronously
    const years = await this.getAvailableYears();
    for (const y of years) {
      if (y !== this.currentYear) {
        await this.loadYear(y);
      }
    }
    // Load standalone misc data
    await this.loadMisc();
  }

  async loadYear(year: string): Promise<void> {
    try {
      const adapter = this.plugin.app.vault.adapter;
      const filePath = this.getYearFilePath(year);

      if (await adapter.exists(filePath)) {
        const raw = await adapter.read(filePath);
        this.dataByYear.set(year, MarkdownParser.parse(raw));
      } else {
        this.dataByYear.set(year, {
          assetSnapshots: [],
          cashFlowRecords: [],
          dividendRecords: [],
        });
      }
    } catch (e) {
      console.error(`Finance Dashboard: Failed to load data for ${year}`, e);
      this.dataByYear.set(year, {
        assetSnapshots: [],
        cashFlowRecords: [],
        dividendRecords: [],
      });
    }
  }

  async save(): Promise<void> {
    await this.saveYear(this.currentYear);
  }

  /**
   * Persist one year file without touching `currentYear`.
   * Cross-year edits need this: the dashboard can show a 2025 period while
   * the store's active year is still 2026.
   */
  private async saveYear(year: string): Promise<void> {
    this.isSaving = true;
    try {
      const adapter = this.plugin.app.vault.adapter;

      // Ensure folder exists
      if (!(await adapter.exists(this.dataFolderPath))) {
        await adapter.mkdir(this.dataFolderPath);
      }

      const data: FinanceData = this.dataByYear.get(year) ?? {
        assetSnapshots: [],
        cashFlowRecords: [],
        dividendRecords: [],
      };
      const filePath = this.getYearFilePath(year);
      const markdown = MarkdownSerializer.serialize(data);
      await adapter.write(filePath, markdown);
    } finally {
      setTimeout(() => {
        this.isSaving = false;
      }, 500);
    }
  }

  /** Get (and lazily create) the in-memory data bucket for a year */
  private getDataForYear(year: string): FinanceData {
    const existing = this.dataByYear.get(year);
    if (existing) return existing;

    const data: FinanceData = {
      assetSnapshots: [],
      cashFlowRecords: [],
      dividendRecords: [],
    };
    this.dataByYear.set(year, data);
    return data;
  }

  // ============================================================
  // File watcher – detect external edits to any year file
  // ============================================================

  startWatching(): void {
    this.fileChangeRef = this.plugin.app.vault.on(
      "modify",
      async (file: TFile) => {
        if (this.isSaving) return;

        // Misc data file: exact path match (not matched by the year regex below)
        if (file.path === this.miscDataFilePath) {
          console.log(
            "Finance Dashboard: External change detected for misc data, reloading…",
          );
          await this.loadMisc();
          this.notifyChange();
          return;
        }

        if (
          file.path.startsWith(this.dataFolderPath + "/") &&
          file.path.endsWith(".md")
        ) {
          const match = file.path.match(/(\d{4})\.md$/);
          if (match) {
            const year = match[1];
            console.log(
              `Finance Dashboard: External change detected for ${year}, reloading…`,
            );
            await this.loadYear(year);
            // The assets tab period can show any loaded year, not just currentYear
            this.notifyChange();
          }
        }
      },
    );

    // If the misc file is moved/renamed externally, reload from its configured path
    this.miscRenameRef = this.plugin.app.vault.on(
      "rename",
      async (file: TFile, oldPath: string) => {
        if (oldPath === this.miscDataFilePath && !this.isSaving) {
          console.log(
            "Finance Dashboard: Misc data file moved/renamed, reloading…",
          );
          await this.loadMisc();
          this.notifyChange();
        }
      },
    );

    this.plugin.registerEvent(this.fileChangeRef);
    this.plugin.registerEvent(this.miscRenameRef);
  }

  stopWatching(): void {
    if (this.fileChangeRef) {
      this.plugin.app.vault.offref(this.fileChangeRef);
      this.fileChangeRef = null;
    }
    if (this.miscRenameRef) {
      this.plugin.app.vault.offref(this.miscRenameRef);
      this.miscRenameRef = null;
    }
  }

  /**
   * Switch to a different year, loading its data if needed.
   */
  async switchYear(year: string): Promise<void> {
    this.currentYear = year;
    if (!this.dataByYear.has(year)) {
      await this.loadYear(year);
    }
    this.notifyChange();
  }

  /**
   * Force reload data from disk (useful for manual refresh).
   */
  async reload(): Promise<void> {
    await this.loadYear(this.currentYear);
    this.notifyChange();
  }

  // ============================================================
  // Misc data (standalone file, non-yearly)
  // ============================================================

  async loadMisc(): Promise<void> {
    try {
      const adapter = this.plugin.app.vault.adapter;
      if (await adapter.exists(this.miscDataFilePath)) {
        const raw = await adapter.read(this.miscDataFilePath);
        this.miscData = MiscMarkdownParser.parse(raw);
      } else {
        this.miscData = { stockHoldings: [] };
      }
    } catch (e) {
      console.error("Finance Dashboard: Failed to load misc data", e);
      this.miscData = { stockHoldings: [] };
    }
  }

  async saveMisc(): Promise<void> {
    this.isSaving = true;
    try {
      const adapter = this.plugin.app.vault.adapter;
      const parent = this.getMiscParentFolder();
      if (parent && !(await adapter.exists(parent))) {
        await adapter.mkdir(parent);
      }
      await adapter.write(
        this.miscDataFilePath,
        MiscMarkdownSerializer.serialize(this.miscData),
      );
    } finally {
      setTimeout(() => {
        this.isSaving = false;
      }, 500);
    }
  }

  /** Force reload misc data from disk and notify listeners */
  async reloadMisc(): Promise<void> {
    await this.loadMisc();
    this.notifyChange();
  }

  getHoldings(): StockHolding[] {
    return [...this.miscData.stockHoldings].sort(
      (a, b) =>
        this.holdingValue(b, "CNY") - this.holdingValue(a, "CNY"),
    );
  }

  /**
   * Market value in the given display currency.
   * Native value = shares × price (falls back to stored amount before
   * first refresh); converted via per-holding fxRate when needed.
   * Rounded to 2 decimals — float multiplication of prices such as
   * 1290.88 leaves artifacts (60671.36000000001) that would leak into
   * totals and the Markdown file otherwise.
   */
  holdingValue(
    h: StockHolding,
    displayCurrency: HoldingCurrency = "CNY",
  ): number {
    const native =
      (h.shares ?? 0) > 0 && (h.price ?? 0) > 0
        ? h.shares * (h.price ?? 0)
        : h.amount;
    return roundAmount(
      convertCurrency(native, h.currency ?? "CNY", displayCurrency, h.fxRate ?? 1),
    );
  }

  getTotalHoldingsAmount(displayCurrency: HoldingCurrency = "CNY"): number {
    return this.miscData.stockHoldings.reduce(
      (sum, h) => sum + this.holdingValue(h, displayCurrency),
      0,
    );
  }

  /** Update quote-driven fields (name/price/change/fx/time/amount) after a refresh */
  async updateHoldingQuotes(
    updates: Array<{
      id: string;
      name: string;
      price: number;
      changePercent: number;
      currency: HoldingCurrency;
      fxRate: number;
    }>,
  ): Promise<void> {
    let changed = false;
    for (const u of updates) {
      const h = this.miscData.stockHoldings.find((x) => x.id === u.id);
      if (!h) continue;
      h.name = u.name;
      h.price = u.price;
      h.priceChangePercent = u.changePercent;
      h.currency = u.currency;
      h.fxRate = u.fxRate;
      h.quoteTime = new Date().toISOString();
      if ((h.shares ?? 0) > 0) {
        h.amount = roundAmount((h.shares ?? 0) * u.price);
      }
      changed = true;
    }
    if (changed) {
      await this.saveMisc();
      this.notifyChange();
    }
  }

  async addHolding(holding: StockHolding): Promise<void> {
    this.miscData.stockHoldings.push(holding);
    await this.saveMisc();
    this.notifyChange();
  }

  async updateHolding(holding: StockHolding): Promise<void> {
    const idx = this.miscData.stockHoldings.findIndex(
      (h) => h.id === holding.id,
    );
    if (idx >= 0) {
      this.miscData.stockHoldings[idx] = holding;
      await this.saveMisc();
      this.notifyChange();
    }
  }

  async deleteHolding(id: string): Promise<void> {
    this.miscData.stockHoldings = this.miscData.stockHoldings.filter(
      (h) => h.id !== id,
    );
    await this.saveMisc();
    this.notifyChange();
  }

  // ------------------------------------------------------------
  // Recurring expenses (rules expanded at read time, never written
  // to the yearly cash-flow tables)
  // ------------------------------------------------------------

  /** Every recurring-expense rule, stable order for the card */
  getRecurringExpenses(): RecurringExpense[] {
    return [...(this.miscData.recurringExpenses ?? [])].sort(
      (a, b) =>
        a.startDate.localeCompare(b.startDate) ||
        a.name.localeCompare(b.name),
    );
  }

  async addRecurringExpense(rule: RecurringExpense): Promise<void> {
    if (!this.miscData.recurringExpenses) {
      this.miscData.recurringExpenses = [];
    }
    this.miscData.recurringExpenses.push(rule);
    await this.saveMisc();
    this.notifyChange();
  }

  async updateRecurringExpense(rule: RecurringExpense): Promise<void> {
    const rules = this.miscData.recurringExpenses ?? [];
    const index = rules.findIndex((r) => r.id === rule.id);
    if (index < 0) return;

    rules[index] = rule;
    await this.saveMisc();
    this.notifyChange();
  }

  async deleteRecurringExpense(id: string): Promise<void> {
    const rules = this.miscData.recurringExpenses ?? [];
    const next = rules.filter((r) => r.id !== id);
    if (next.length === rules.length) return;

    this.miscData.recurringExpenses = next;
    await this.saveMisc();
    this.notifyChange();
  }

  // ------------------------------------------------------------
  // Market signal caches (manually refreshed, persisted to Misc.md)
  // ------------------------------------------------------------

  getIndexSignal(): IndexSignal | null {
    return this.miscData.indexSignal ?? null;
  }

  async updateIndexSignal(signal: IndexSignal): Promise<void> {
    this.miscData.indexSignal = signal;
    await this.saveMisc();
    this.notifyChange();
  }

  getDividendYields(): DividendYieldRow[] {
    return [...(this.miscData.dividendYields ?? [])].sort(
      (a, b) => b.yieldPct - a.yieldPct,
    );
  }

  async updateDividendYields(rows: DividendYieldRow[]): Promise<void> {
    this.miscData.dividendYields = rows;
    await this.saveMisc();
    this.notifyChange();
  }

  getEtfPremiums(): EtfPremiumRow[] {
    return [...(this.miscData.etfPremiums ?? [])].sort(
      (a, b) => a.premium - b.premium,
    );
  }

  async updateEtfPremiums(rows: EtfPremiumRow[]): Promise<void> {
    this.miscData.etfPremiums = rows;
    await this.saveMisc();
    this.notifyChange();
  }

  // ============================================================
  // Change listeners (for Dashboard refresh)
  // ============================================================

  onChange(listener: () => void): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }

  private notifyChange(): void {
    this.listeners.forEach((l) => l());
  }

  // ============================================================
  // Cross-year reads (the dashboard period can span years)
  // ============================================================

  /** Every month that has a snapshot, cash-flow or dividend record */
  getAvailableDataMonths(): string[] {
    const months = new Set<string>();
    this.dataByYear.forEach((data) => {
      data.assetSnapshots.forEach((s) => months.add(s.month));
      data.cashFlowRecords.forEach((r) =>
        months.add(r.date.substring(0, 7)),
      );
      data.dividendRecords.forEach((r) =>
        months.add(r.date.substring(0, 7)),
      );
    });
    return Array.from(months).filter(Boolean).sort();
  }

  // ============================================================
  // Asset Snapshots
  // ============================================================

  getSnapshots(): AssetSnapshot[] {
    return this.getData().assetSnapshots;
  }

  /** Snapshot for a month, searching every loaded year file */
  getSnapshotByMonth(month: string): AssetSnapshot | undefined {
    const current = this.getData().assetSnapshots.find(
      (s) => s.month === month,
    );
    if (current) return current;

    for (const [year, data] of this.dataByYear) {
      if (year === this.currentYear) continue;
      const found = data.assetSnapshots.find((s) => s.month === month);
      if (found) return found;
    }
    return undefined;
  }

  getLatestSnapshot(): AssetSnapshot | undefined {
    const snapshots = this.getData().assetSnapshots;
    if (snapshots.length === 0) return undefined;
    return [...snapshots].sort((a, b) => b.month.localeCompare(a.month))[0];
  }

  /** Every snapshot across all loaded years, ascending */
  getAllSnapshots(): AssetSnapshot[] {
    const all: AssetSnapshot[] = [];
    this.dataByYear.forEach((data) => {
      all.push(...data.assetSnapshots);
    });
    return all.sort((a, b) => a.month.localeCompare(b.month));
  }

  /** Snapshots inside an inclusive month range, ascending */
  getSnapshotsInRange(range: MonthRange): AssetSnapshot[] {
    return this.getAllSnapshots().filter(
      (s) => s.month >= range.start && s.month <= range.end,
    );
  }

  /** Snapshot immediately before `month` (across years) */
  getPreviousSnapshotBefore(month: string): AssetSnapshot | undefined {
    const earlier = this.getAllSnapshots().filter((s) => s.month < month);
    return earlier.length > 0 ? earlier[earlier.length - 1] : undefined;
  }

  async addOrUpdateSnapshot(snapshot: AssetSnapshot): Promise<void> {
    const targetYear = snapshot.month.substring(0, 4);
    const yearsToSave = new Set<string>([targetYear]);

    // Remove the old copy (same id) from every year, and any same-month entry
    // in the target year. This makes editing a snapshot across months/years a
    // move instead of leaving a duplicate behind.
    for (const [year, data] of this.dataByYear) {
      const before = data.assetSnapshots.length;
      data.assetSnapshots = data.assetSnapshots.filter(
        (s) =>
          s.id !== snapshot.id &&
          !(year === targetYear && s.month === snapshot.month),
      );
      if (
        data.assetSnapshots.length !== before &&
        year !== targetYear
      ) {
        yearsToSave.add(year);
      }
    }

    const target = this.getDataForYear(targetYear);
    const existingIndex = target.assetSnapshots.findIndex(
      (s) => s.month === snapshot.month,
    );
    if (existingIndex >= 0) {
      target.assetSnapshots[existingIndex] = snapshot;
    } else {
      target.assetSnapshots.push(snapshot);
    }

    for (const year of yearsToSave) {
      await this.saveYear(year);
    }
    this.notifyChange();
  }

  async deleteSnapshot(month: string): Promise<void> {
    const year = month.substring(0, 4);
    const data = this.dataByYear.get(year);
    if (!data) return;

    const before = data.assetSnapshots.length;
    data.assetSnapshots = data.assetSnapshots.filter(
      (s) => s.month !== month,
    );
    if (data.assetSnapshots.length === before) return;

    await this.saveYear(year);
    this.notifyChange();
  }

  // ============================================================
  // Cash Flow Records
  // ============================================================

  getCashFlowRecords(): CashFlowRecord[] {
    return this.getData().cashFlowRecords;
  }

  /** Cash-flow records for a month, searching every loaded year file */
  getCashFlowByMonth(month: string): CashFlowRecord[] {
    const result: CashFlowRecord[] = [];
    this.dataByYear.forEach((data) => {
      result.push(
        ...data.cashFlowRecords.filter((r) => r.date.startsWith(month)),
      );
    });
    return result.sort((a, b) => a.date.localeCompare(b.date));
  }

  /** Every cash-flow record across all loaded years, ascending by date */
  getAllCashFlowRecords(): CashFlowRecord[] {
    const all: CashFlowRecord[] = [];
    this.dataByYear.forEach((data) => {
      all.push(...data.cashFlowRecords);
    });
    return all.sort((a, b) => a.date.localeCompare(b.date));
  }

  /** Cash-flow records inside an inclusive month range */
  getCashFlowRecordsInRange(range: MonthRange): CashFlowRecord[] {
    return this.getAllCashFlowRecords().filter((r) => {
      const month = r.date.substring(0, 7);
      return month >= range.start && month <= range.end;
    });
  }

  async addCashFlow(record: CashFlowRecord): Promise<void> {
    const year = record.date.substring(0, 4);
    this.getDataForYear(year).cashFlowRecords.push(record);
    await this.saveYear(year);
    this.notifyChange();
  }

  async updateCashFlow(record: CashFlowRecord): Promise<void> {
    const oldYear = this.findCashFlowYear(record.id);
    const targetYear = record.date.substring(0, 4);
    const yearsToSave = new Set<string>([targetYear]);

    if (oldYear) {
      const oldData = this.dataByYear.get(oldYear);
      if (oldData) {
        oldData.cashFlowRecords = oldData.cashFlowRecords.filter(
          (r) => r.id !== record.id,
        );
        if (oldYear !== targetYear) yearsToSave.add(oldYear);
      }
    }

    this.getDataForYear(targetYear).cashFlowRecords.push(record);
    for (const year of yearsToSave) {
      await this.saveYear(year);
    }
    this.notifyChange();
  }

  async deleteCashFlow(id: string): Promise<void> {
    const year = this.findCashFlowYear(id);
    if (!year) return;

    const data = this.dataByYear.get(year);
    if (!data) return;
    data.cashFlowRecords = data.cashFlowRecords.filter(
      (r) => r.id !== id,
    );
    await this.saveYear(year);
    this.notifyChange();
  }

  async deleteCashFlowByMonth(month: string): Promise<void> {
    const year = month.substring(0, 4);
    const data = this.dataByYear.get(year);
    if (!data) return;

    const before = data.cashFlowRecords.length;
    data.cashFlowRecords = data.cashFlowRecords.filter(
      (r) => !r.date.startsWith(month),
    );
    if (data.cashFlowRecords.length === before) return;

    await this.saveYear(year);
    this.notifyChange();
  }

  private findCashFlowYear(id: string): string | null {
    for (const [year, data] of this.dataByYear) {
      if (data.cashFlowRecords.some((r) => r.id === id)) return year;
    }
    return null;
  }

  // ============================================================
  // Dividend Records
  // ============================================================

  getDividendRecords(): DividendRecord[] {
    return this.getData().dividendRecords;
  }

  getDividendsByYear(year: string): DividendRecord[] {
    // Since data is already per-year, just return all if matching current year
    if (year === this.currentYear) {
      return this.getData().dividendRecords;
    }
    // Load data for the requested year (may be different from currentYear)
    const data = this.dataByYear.get(year);
    if (data) {
      return data.dividendRecords;
    }
    // Fallback: year not loaded yet, return empty
    return [];
  }

  /** Every dividend record across all loaded years, ascending by date */
  getAllDividendRecords(): DividendRecord[] {
    const all: DividendRecord[] = [];
    this.dataByYear.forEach((data) => {
      all.push(...data.dividendRecords);
    });
    return all.sort((a, b) => a.date.localeCompare(b.date));
  }

  /** Dividend records inside an inclusive month range */
  getDividendRecordsInRange(range: MonthRange): DividendRecord[] {
    return this.getAllDividendRecords().filter((r) => {
      const month = r.date.substring(0, 7);
      return month >= range.start && month <= range.end;
    });
  }

  async addDividend(record: DividendRecord): Promise<void> {
    const year = record.date.substring(0, 4);
    this.getDataForYear(year).dividendRecords.push(record);
    await this.saveYear(year);
    this.notifyChange();
  }

  async updateDividend(record: DividendRecord): Promise<void> {
    const oldYear = this.findDividendYear(record.id);
    const targetYear = record.date.substring(0, 4);
    const yearsToSave = new Set<string>([targetYear]);

    if (oldYear) {
      const oldData = this.dataByYear.get(oldYear);
      if (oldData) {
        oldData.dividendRecords = oldData.dividendRecords.filter(
          (r) => r.id !== record.id,
        );
        if (oldYear !== targetYear) yearsToSave.add(oldYear);
      }
    }

    this.getDataForYear(targetYear).dividendRecords.push(record);
    for (const year of yearsToSave) {
      await this.saveYear(year);
    }
    this.notifyChange();
  }

  async deleteDividend(id: string): Promise<void> {
    const year = this.findDividendYear(id);
    if (!year) return;

    const data = this.dataByYear.get(year);
    if (!data) return;
    data.dividendRecords = data.dividendRecords.filter(
      (r) => r.id !== id,
    );
    await this.saveYear(year);
    this.notifyChange();
  }

  private findDividendYear(id: string): string | null {
    for (const [year, data] of this.dataByYear) {
      if (data.dividendRecords.some((r) => r.id === id)) return year;
    }
    return null;
  }
}

// ============================================================
// Markdown Parser – reads Markdown into FinanceData
// ============================================================

/** Parse a markdown table row into cell values (shared by both parsers) */
function parseMarkdownTableRow(line: string): string[] {
  return line
    .split("|")
    .map((cell) => cell.trim())
    .filter((cell) => cell.length > 0);
}

class MarkdownParser {
  static parse(markdown: string): FinanceData {
    const data: FinanceData = {
      assetSnapshots: [],
      cashFlowRecords: [],
      dividendRecords: [],
    };

    const lines = markdown.split("\n");
    let currentSection: "none" | "assets" | "cashflow" | "dividends" = "none";
    let currentMonth: string | null = null;
    let currentNote: string | null = null;
    let currentCategories: CategoryAmount[] = [];
    let inTable = false;
    let headerParsed = false;

    const flushSnapshot = () => {
      if (currentMonth && currentCategories.length > 0) {
        const totalAssets = currentCategories.reduce(
          (sum, c) => sum + c.amount,
          0,
        );
        data.assetSnapshots.push({
          id: `snap-${currentMonth}`,
          month: currentMonth,
          categories: [...currentCategories],
          totalAssets,
          note: currentNote ?? undefined,
        });
      }
      currentMonth = null;
      currentNote = null;
      currentCategories = [];
      inTable = false;
      headerParsed = false;
    };

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();

      // Detect top-level sections (# heading)
      if (/^#\s+/.test(line) && !/^##\s+/.test(line)) {
        // Flush any pending asset snapshot
        if (currentSection === "assets") {
          flushSnapshot();
        }

        if (line.includes("Asset Snapshots") || line.includes("资产快照")) {
          currentSection = "assets";
        } else if (
          line.includes("Cash Flow Records") ||
          line.includes("收支记录")
        ) {
          currentSection = "cashflow";
          inTable = false;
          headerParsed = false;
        } else if (
          line.includes("Dividend Records") ||
          line.includes("股息记录")
        ) {
          currentSection = "dividends";
          inTable = false;
          headerParsed = false;
        } else {
          currentSection = "none";
        }
        continue;
      }

      if (currentSection === "assets") {
        // Detect month heading (## YYYY-MM)
        const monthMatch = line.match(/^##\s+(\d{4}-\d{2})/);
        if (monthMatch) {
          flushSnapshot();
          currentMonth = monthMatch[1];
          continue;
        }

        // Detect note (> blockquote)
        if (line.startsWith(">")) {
          currentNote = line.substring(1).trim();
          continue;
        }

        // Parse table rows
        if (line.startsWith("|")) {
          if (!inTable) {
            inTable = true;
            headerParsed = false;
            continue; // Skip header row
          }
          if (!headerParsed) {
            headerParsed = true;
            continue; // Skip separator row (|---|---|---|)
          }

          const cells = parseMarkdownTableRow(line);
          if (cells.length >= 2) {
            const category = cells[0];
            const amount = parseInt(cells[1], 10) || 0;
            const details = cells[2] || undefined;
            currentCategories.push({ category, amount, details });
          }
          continue;
        }

        // Empty line or non-table line resets table state
        if (line === "") {
          inTable = false;
          headerParsed = false;
        }
      }

      if (currentSection === "cashflow") {
        if (line.startsWith("|")) {
          if (!inTable) {
            inTable = true;
            headerParsed = false;
            continue; // Skip header row
          }
          if (!headerParsed) {
            headerParsed = true;
            continue; // Skip separator row
          }

          const cells = parseMarkdownTableRow(line);
          if (cells.length >= 4) {
            const record: CashFlowRecord = {
              id: generateId(),
              date: cells[0],
              type: cells[1] as "income" | "expense",
              category: cells[2],
              amount: parseInt(cells[3], 10) || 0,
              note: cells[4] || undefined,
            };
            data.cashFlowRecords.push(record);
          }
          continue;
        }

        if (line === "") {
          inTable = false;
          headerParsed = false;
        }
      }

      if (currentSection === "dividends") {
        if (line.startsWith("|")) {
          if (!inTable) {
            inTable = true;
            headerParsed = false;
            continue; // Skip header row
          }
          if (!headerParsed) {
            headerParsed = true;
            continue; // Skip separator row
          }

          const cells = parseMarkdownTableRow(line);
          if (cells.length >= 3) {
            const record: DividendRecord = {
              id: generateId(),
              date: cells[0],
              stockName: cells[1],
              amount: parseInt(cells[2], 10) || 0,
              note: cells[3] || undefined,
            };
            data.dividendRecords.push(record);
          }
          continue;
        }

        if (line === "") {
          inTable = false;
          headerParsed = false;
        }
      }
    }

    // Flush last pending asset snapshot
    if (currentSection === "assets") {
      flushSnapshot();
    }

    return data;
  }

  /** Parse a markdown table row into cell values */
  private static parseTableRow(line: string): string[] {
    return parseMarkdownTableRow(line);
  }
}

// ============================================================
// Markdown Serializer – writes FinanceData to Markdown
// ============================================================

class MarkdownSerializer {
  static serialize(data: FinanceData): string {
    const parts: string[] = [];

    // Header
    parts.push("# Asset Snapshots\n");

    // Sort snapshots by month descending (newest first)
    const sortedSnapshots = [...data.assetSnapshots].sort((a, b) =>
      b.month.localeCompare(a.month),
    );

    for (const snapshot of sortedSnapshots) {
      parts.push(`## ${snapshot.month}`);
      if (snapshot.note) {
        parts.push(`> ${snapshot.note}`);
      }
      parts.push("");
      parts.push("| Category | Amount | Details |");
      parts.push("|----------|--------|---------|");

      for (const cat of snapshot.categories) {
        const details = cat.details ?? "";
        parts.push(`| ${cat.category} | ${cat.amount} | ${details} |`);
      }
      parts.push("");
    }

    // Cash Flow Records
    parts.push("# Cash Flow Records\n");

    if (data.cashFlowRecords.length > 0) {
      parts.push("| Date | Type | Category | Amount | Note |");
      parts.push("|------|------|----------|--------|------|");

      // Sort by date descending
      const sortedCashFlow = [...data.cashFlowRecords].sort((a, b) =>
        b.date.localeCompare(a.date),
      );

      for (const record of sortedCashFlow) {
        const note = record.note ?? "";
        parts.push(
          `| ${record.date} | ${record.type} | ${record.category} | ${record.amount} | ${note} |`,
        );
      }
      parts.push("");
    }

    // Dividend Records
    parts.push("# Dividend Records\n");

    if (data.dividendRecords.length > 0) {
      parts.push("| Date | Stock | Amount | Note |");
      parts.push("|------|-------|--------|------|");

      // Sort by date ascending
      const sortedDividends = [...data.dividendRecords].sort((a, b) =>
        a.date.localeCompare(b.date),
      );

      for (const record of sortedDividends) {
        const note = record.note ?? "";
        parts.push(
          `| ${record.date} | ${record.stockName} | ${record.amount} | ${note} |`,
        );
      }
      parts.push("");
    }

    return parts.join("\n");
  }
}

// ============================================================
// Misc Markdown Parser / Serializer – standalone non-yearly data file
//
// File structure:
//   Finance/Misc.md
//
//   # Stock Holdings
//   | Name | Amount | Symbol | Shares | Price | Change% | Currency | FXRate | CostPrice | UpdatedAt |
//   |------|--------|--------|--------|-------|---------|----------|--------|-----------|-----------|
//   | 五粮液 | 257800 | 000858 | 3600 | 71.83 | 0.79 | CNY | 1 | -8.5 | 2026-09-01T16:00:00+08:00 |
//   (CostPrice is the per-share diluted cost; it may be negative or zero.)
//
//   # Recurring Expenses
//   | Name | Amount | Category | Frequency | StartDate | EndDate | Note |
//   |------|--------|----------|-----------|-----------|---------|------|
//   | iCloud 存储 | 6 | 订阅 | monthly | 2025-01-15 |  |  |
//   (Frequency is weekly / monthly; EndDate blank = ongoing.)
//
//   # Index Signal
//   | IndexCode | Name | TradeDate | Close | MA250 | Deviation% | Zone | UpdatedAt |
//
//   # Dividend Yields
//   | Name | Symbol | DivType | AnnualPeriod | InterimPeriod | TTM | Price | Yield% | Pending | UpdatedAt |
//
//   # ETF Premiums
//   | Code | Name | Price | Premium% | Fee% | Scale | UpdatedAt |
//
// ============================================================

/** Split the misc markdown into `# section` blocks (title + raw lines) */
function splitMiscSections(
  markdown: string,
): Array<{ title: string; lines: string[] }> {
  const sections: Array<{ title: string; lines: string[] }> = [];
  let current: { title: string; lines: string[] } | null = null;
  for (const raw of markdown.split("\n")) {
    const line = raw.trim();
    if (/^#\s+/.test(line) && !/^##\s+/.test(line)) {
      current = { title: line.replace(/^#\s+/, ""), lines: [] };
      sections.push(current);
    } else if (current) {
      current.lines.push(raw);
    }
  }
  return sections;
}

/**
 * Parse a markdown table row keeping empty cells — required for positional
 * parsing of sections with optional columns (unlike parseMarkdownTableRow,
 * which drops empty cells and shifts indices).
 */
function parseTableRowKeepEmpty(line: string): string[] {
  let s = line.trim();
  if (s.startsWith("|")) s = s.slice(1);
  if (s.endsWith("|")) s = s.slice(0, -1);
  return s.split("|").map((cell) => cell.trim());
}

/** Extract data rows (header + separator skipped) from a markdown table block */
function extractTableRows(lines: string[]): string[][] {
  const rows: string[][] = [];
  let headerSkipped = false;
  for (const raw of lines) {
    const line = raw.trim();
    if (!line.startsWith("|")) continue;
    if (!headerSkipped) {
      headerSkipped = true;
      continue; // header row
    }
    const cells = parseTableRowKeepEmpty(line);
    if (cells.length > 0 && cells.every((c) => c === "" || /^:?-+:?$/.test(c))) {
      continue; // separator row (|---|)
    }
    rows.push(cells);
  }
  return rows;
}

/** Parse rows of the `# Stock Holdings` section (legacy column variants supported) */
function parseHoldingRows(lines: string[]): StockHolding[] {
  const holdings: StockHolding[] = [];
  let inTable = false;
  let headerParsed = false;

  for (const raw of lines) {
    const line = raw.trim();

    if (line.startsWith("|")) {
      if (!inTable) {
        inTable = true;
        headerParsed = false;
        continue; // Skip header row
      }
      if (!headerParsed) {
        headerParsed = true;
        continue; // Skip separator row (|---|---|---|)
      }
      // Keep empty cells: an empty CostPrice followed by UpdatedAt must not
      // shift the timestamp into the cost column.
      const cells = parseTableRowKeepEmpty(line);
      if (cells.length >= 2) {
        // Current 10-column: Name | Amount | Symbol | Shares | Price | Change% | Currency | FXRate | CostPrice | UpdatedAt
        // Legacy 9-column: same without CostPrice (cost stays undefined)
        // Legacy 8-column (with Note): Note dropped
        // Legacy 7-column (without Currency/FXRate): currency inferred from symbol
        // Legacy 3-column (Name | Amount | Note): only name/amount survive
        const hasQuoteCols = cells.length >= 6;
        const hasCurrencyCols = cells.length >= 8;
        const hasCostCol = cells.length >= 10;
        const name = cells[0];
        // Normalize legacy float artifacts (60671.36000000001 → 60671.36),
        // so old files self-heal on the next save
        const amount = roundAmount(parseFloat(cells[1]) || 0);
        let symbol = hasQuoteCols ? cells[2].trim() : "";
        let shares = hasQuoteCols ? parseFloat(cells[3]) || 0 : 0;
        let price = hasQuoteCols ? parseFloat(cells[4]) || 0 : 0;
        let changePct = hasQuoteCols
          ? parseFloat(cells[5].replace("%", "")) || 0
          : 0;
        let currency: HoldingCurrency | undefined = hasCurrencyCols
          ? (cells[6].trim().toUpperCase() as HoldingCurrency)
          : undefined;
        let fxRate = hasCurrencyCols ? parseFloat(cells[7]) || 0 : 0;
        let quoteTime: string | undefined;
        let costPrice: number | undefined;

        if (hasCostCol) {
          const cost = parseFloat(cells[8]);
          // 摊薄成本允许为负或 0；空 cell / 非法文本才视为未填写
          costPrice = Number.isFinite(cost) ? roundAmount(cost, 4) : undefined;
          quoteTime = cells[9] || undefined;
        } else if (cells.length >= 9) {
          quoteTime = cells[8] || undefined;
        } else if (cells.length >= 8) {
          // Legacy 8-column: cells[6]=Note, cells[7]=UpdatedAt — wait for
          // actual 9-col detection above; for 8 cols assume Note variant
          quoteTime = undefined;
        }

        // Infer currency from symbol when missing/invalid
        if (
          !currency ||
          !["CNY", "HKD", "USD"].includes(currency) ||
          fxRate <= 0
        ) {
          if (/^\d{5}$/.test(symbol)) {
            currency = "HKD";
            fxRate = fxRate > 0 ? fxRate : 0.86;
          } else if (symbol && /^[A-Z]/i.test(symbol)) {
            currency = "USD";
            fxRate = fxRate > 0 ? fxRate : 6.72;
          } else {
            currency = "CNY";
            fxRate = 1;
          }
        }

        holdings.push({
          id: generateId(),
          name,
          amount,
          symbol,
          shares,
          currency,
          fxRate,
          price: price > 0 ? price : undefined,
          costPrice,
          priceChangePercent: hasQuoteCols ? changePct : undefined,
          quoteTime: quoteTime || undefined,
        });
      }
      continue;
    }

    if (line === "") {
      inTable = false;
      headerParsed = false;
    }
  }

  return holdings;
}

/** Parse the `# Recurring Expenses` section */
function parseRecurringExpenseRows(lines: string[]): RecurringExpense[] {
  const rules: RecurringExpense[] = [];

  // Name | Amount | Category | Frequency | StartDate | EndDate | Note
  for (const cells of extractTableRows(lines)) {
    if (cells.length < 5) continue;

    const name = cells[0].trim();
    const amount = roundAmount(parseFloat(cells[1]) || 0);
    const category = cells[2].trim();
    const frequency = parseRecurringFrequency(cells[3]);
    const startDate = cells[4].trim();
    const endDate = cells[5]?.trim() || undefined;
    const note = cells[6]?.trim() || undefined;

    if (!name || !category || !frequency) continue;
    if (!Number.isFinite(amount) || amount <= 0) continue;
    if (!isValidDateString(startDate)) continue;
    // An end date earlier than the first charge is a broken row, not "ongoing"
    if (endDate && !isValidDateString(endDate)) continue;
    if (endDate && endDate < startDate) continue;

    rules.push({
      id: generateId(),
      name,
      amount,
      category,
      frequency,
      startDate,
      endDate,
      note,
    });
  }

  return rules;
}

/** Accept English and Chinese frequency labels; unknown values are rejected */
function parseRecurringFrequency(
  raw: string,
): RecurringFrequency | null {
  const value = raw.trim().toLowerCase();
  if (value === "weekly" || value === "每周") return "weekly";
  if (value === "monthly" || value === "每月") return "monthly";
  return null;
}

/** Parse the `# Index Signal` section (a single data row) */
function parseIndexSignalRows(lines: string[]): IndexSignal | null {
  const rows = extractTableRows(lines);
  if (rows.length === 0) return null;
  // IndexCode | Name | TradeDate | Close | MA250 | Deviation% | Zone | UpdatedAt | Live | Change%
  // Live / Change% 是盘中实时价的附加列；老文件只有前 8 列，读不到就按非实时处理。
  const cells = rows[0];
  if (cells.length < 8) return null;
  const indexCode = cells[0].trim();
  const tradeDate = cells[2].trim();
  const close = parseFloat(cells[3]);
  const ma250 = parseFloat(cells[4]);
  const zone = cells[6].trim() as IndexSignalZone;
  if (!indexCode || !tradeDate) return null;
  if (!Number.isFinite(close) || !Number.isFinite(ma250)) return null;
  if (!["buy", "hold", "sell", "overheat"].includes(zone)) return null;
  const deviation = roundAmount(parseFloat(cells[5]));
  const live = cells.length >= 10 && cells[8].trim() === "1";
  const changePercent = cells.length >= 10 ? parseFloat(cells[9]) : NaN;
  return {
    indexCode,
    indexName: cells[1].trim(),
    tradeDate,
    close,
    ma250,
    deviation: Number.isFinite(deviation) ? deviation : 0,
    zone,
    updatedAt: cells[7].trim(),
    ...(live ? { live: true } : {}),
    ...(Number.isFinite(changePercent)
      ? { changePercent: roundAmount(changePercent) }
      : {}),
  };
}

/** Parse the `# Dividend Yields` section */
function parseDividendYieldRows(lines: string[]): DividendYieldRow[] {
  const rows: DividendYieldRow[] = [];
  // Name | Symbol | DivType | AnnualPeriod | InterimPeriod | TTM | Price | Yield% | Pending | UpdatedAt
  for (const cells of extractTableRows(lines)) {
    if (cells.length < 8) continue;
    const name = cells[0].trim();
    const symbol = cells[1].trim();
    const divType = cells[2].trim() === "semi" ? "semi" : "annual";
    const annualPeriod = cells[3].trim();
    const interimPeriod = cells[4].trim() || undefined;
    const ttmPerShare = roundAmount(parseFloat(cells[5]) || 0, 4);
    const price = roundAmount(parseFloat(cells[6]) || 0);
    const yieldPct = roundAmount(parseFloat(cells[7]) || 0);
    if (!name || !symbol) continue;
    rows.push({
      name,
      symbol,
      divType,
      annualPeriod,
      interimPeriod,
      ttmPerShare,
      price,
      yieldPct,
      pendingAnnual: cells[8]?.trim() || undefined,
      updatedAt: cells[9]?.trim() || "",
    });
  }
  return rows;
}

/** Parse the `# ETF Premiums` section */
function parseEtfPremiumRows(lines: string[]): EtfPremiumRow[] {
  const rows: EtfPremiumRow[] = [];
  // Code | Name | Price | Premium% | Fee% | Scale | UpdatedAt
  for (const cells of extractTableRows(lines)) {
    if (cells.length < 6) continue;
    const code = cells[0].trim();
    const price = roundAmount(parseFloat(cells[2]) || 0, 3);
    const premium = roundAmount(parseFloat(cells[3]));
    if (!code) continue;
    rows.push({
      code,
      name: cells[1].trim(),
      price,
      premium,
      fee: roundAmount(parseFloat(cells[4]) || 0),
      scale: roundAmount(parseFloat(cells[5]) || 0),
      updatedAt: cells[6]?.trim() || "",
    });
  }
  return rows;
}

export class MiscMarkdownParser {
  static parse(markdown: string): MiscData {
    const data: MiscData = { stockHoldings: [] };

    for (const section of splitMiscSections(markdown)) {
      const title = section.title;
      if (title.includes("Stock Holdings") || title.includes("股票持仓")) {
        data.stockHoldings = parseHoldingRows(section.lines);
      } else if (
        title.includes("Recurring Expenses") ||
        title.includes("经常性支出")
      ) {
        data.recurringExpenses = parseRecurringExpenseRows(section.lines);
      } else if (
        title.includes("Index Signal") ||
        title.includes("指数信号")
      ) {
        data.indexSignal = parseIndexSignalRows(section.lines) ?? undefined;
      } else if (
        title.includes("Dividend Yields") ||
        title.includes("股息率")
      ) {
        data.dividendYields = parseDividendYieldRows(section.lines);
      } else if (title.includes("ETF Premium") || title.includes("ETF溢价")) {
        data.etfPremiums = parseEtfPremiumRows(section.lines);
      }
    }

    return data;
  }
}

export class MiscMarkdownSerializer {
  static serialize(data: MiscData): string {
    const parts: string[] = [];

    parts.push("# Stock Holdings\n");

    if (data.stockHoldings.length > 0) {
      parts.push(
        "| Name | Amount | Symbol | Shares | Price | Change% | Currency | FXRate | CostPrice | UpdatedAt |",
      );
      parts.push(
        "|------|--------|--------|--------|-------|---------|----------|--------|-----------|-----------|",
      );

      // Sort by CNY market value descending (primary ordering for the allocation view)
      const value = (h: StockHolding) =>
        convertCurrency(
          (h.shares ?? 0) > 0 && (h.price ?? 0) > 0
            ? (h.shares ?? 0) * (h.price ?? 0)
            : h.amount,
          h.currency ?? "CNY",
          "CNY",
          h.fxRate ?? 1,
        );
      const sorted = [...data.stockHoldings].sort((a, b) => value(b) - value(a));
      for (const h of sorted) {
        parts.push(
          `| ${h.name} | ${roundAmount(h.amount)} | ${h.symbol} | ${h.shares} | ${
            h.price ?? ""
          } | ${h.priceChangePercent ?? ""} | ${h.currency ?? "CNY"} | ${
            h.fxRate ?? 1
          } | ${h.costPrice ?? ""} | ${h.quoteTime ?? ""} |`,
        );
      }
      parts.push("");
    }

    // ---- Recurring expense rules ----
    if (data.recurringExpenses && data.recurringExpenses.length > 0) {
      parts.push("# Recurring Expenses\n");
      parts.push(
        "| Name | Amount | Category | Frequency | StartDate | EndDate | Note |",
      );
      parts.push(
        "|------|--------|----------|-----------|-----------|---------|------|",
      );
      const sorted = [...data.recurringExpenses].sort(
        (a, b) =>
          a.startDate.localeCompare(b.startDate) ||
          a.name.localeCompare(b.name),
      );
      for (const rule of sorted) {
        parts.push(
          `| ${rule.name} | ${rule.amount} | ${rule.category} | ${
            rule.frequency
          } | ${rule.startDate} | ${rule.endDate ?? ""} | ${rule.note ?? ""} |`,
        );
      }
      parts.push("");
    }

    // ---- Index Signal cache (single row) ----
    if (data.indexSignal) {
      const s = data.indexSignal;
      parts.push("# Index Signal\n");
      parts.push(
        "| IndexCode | Name | TradeDate | Close | MA250 | Deviation% | Zone | UpdatedAt | Live | Change% |",
      );
      parts.push(
        "|-----------|------|-----------|-------|-------|------------|------|-----------|------|---------|",
      );
      parts.push(
        `| ${s.indexCode} | ${s.indexName} | ${s.tradeDate} | ${s.close} | ${s.ma250} | ${s.deviation} | ${s.zone} | ${s.updatedAt} | ${s.live ? 1 : 0} | ${s.changePercent ?? ""} |`,
      );
      parts.push("");
    }

    // ---- TTM dividend yields cache (sorted by yield desc) ----
    if (data.dividendYields && data.dividendYields.length > 0) {
      parts.push("# Dividend Yields\n");
      parts.push(
        "| Name | Symbol | DivType | AnnualPeriod | InterimPeriod | TTM | Price | Yield% | Pending | UpdatedAt |",
      );
      parts.push(
        "|------|--------|---------|--------------|---------------|-----|-------|--------|---------|-----------|",
      );
      const sorted = [...data.dividendYields].sort(
        (a, b) => b.yieldPct - a.yieldPct,
      );
      for (const r of sorted) {
        parts.push(
          `| ${r.name} | ${r.symbol} | ${r.divType} | ${r.annualPeriod} | ${
            r.interimPeriod ?? ""
          } | ${r.ttmPerShare} | ${r.price} | ${r.yieldPct} | ${
            r.pendingAnnual ?? ""
          } | ${r.updatedAt} |`,
        );
      }
      parts.push("");
    }

    // ---- ETF premium cache (sorted by premium asc) ----
    if (data.etfPremiums && data.etfPremiums.length > 0) {
      parts.push("# ETF Premiums\n");
      parts.push("| Code | Name | Price | Premium% | Fee% | Scale | UpdatedAt |");
      parts.push("|------|------|-------|----------|------|-------|-----------|");
      const sorted = [...data.etfPremiums].sort(
        (a, b) => a.premium - b.premium,
      );
      for (const r of sorted) {
        parts.push(
          `| ${r.code} | ${r.name} | ${r.price} | ${r.premium} | ${r.fee} | ${r.scale} | ${r.updatedAt} |`,
        );
      }
      parts.push("");
    }

    return parts.join("\n");
  }
}
