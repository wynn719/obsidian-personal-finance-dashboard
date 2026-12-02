/**
 * Persistence for the finance data: per-year Markdown files plus the
 * standalone Misc file, vault file watching, and the in-memory query surface
 * the UI and the calculation layer read from.
 *
 * The Markdown formats live in `./finance-markdown` and `./misc-markdown`;
 * valuation math lives in `../domain/valuation`. This module is the only one
 * that touches Obsidian's vault API.
 */

import { Plugin, TFile, EventRef } from "obsidian";
import type {
  AssetSnapshot,
  CashFlowRecord,
  DividendRecord,
  DividendYieldRow,
  EtfPremiumRow,
  FinanceData,
  HoldingCurrency,
  IndexSignal,
  MarketTurnoverSnapshot,
  MiscData,
  RecurringExpense,
  StockHolding,
} from "../domain/models";
import { roundAmount } from "../shared/money";
import type { MonthRange } from "../domain/period";
import type { FinanceReader } from "../domain/finance-reader";
import {
  holdingMarketValue,
  totalHoldingValue,
} from "../domain/valuation";
import { MarkdownParser, MarkdownSerializer } from "./finance-markdown";
import { MiscMarkdownParser, MiscMarkdownSerializer } from "./misc-markdown";

const DEFAULT_DATA_FOLDER = "Finance";
const DEFAULT_MISC_FILE_PATH = "Finance/Misc.md";

export class DataStore implements FinanceReader {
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
   * Market value in the given display currency. The arithmetic lives in
   * `domain/valuation`; this is a convenience delegate for callers that
   * already hold the repository.
   */
  holdingValue(
    h: StockHolding,
    displayCurrency: HoldingCurrency = "CNY",
  ): number {
    return holdingMarketValue(h, displayCurrency);
  }

  getTotalHoldingsAmount(displayCurrency: HoldingCurrency = "CNY"): number {
    return totalHoldingValue(this.miscData.stockHoldings, displayCurrency);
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

  getMarketTurnover(): MarketTurnoverSnapshot | null {
    return this.miscData.marketTurnover ?? null;
  }

  async updateMarketTurnover(
    snapshot: MarketTurnoverSnapshot,
  ): Promise<void> {
    this.miscData.marketTurnover = snapshot;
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
