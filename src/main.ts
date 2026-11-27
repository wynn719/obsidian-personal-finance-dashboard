import { Plugin, WorkspaceLeaf } from "obsidian";
import { FinanceSettings, DEFAULT_SETTINGS } from "./domain/models";
import { DataStore } from "./storage/finance-repository";
import { FinanceCalculator } from "./domain/calculator";
import { AccumulationStore } from "./accumulation/store";
import { CheckinStore } from "./storage/checkins-store";
import {
  FinanceDashboardView,
  VIEW_TYPE_FINANCE,
} from "./views/dashboard-view";
import type { FinanceFormSpec } from "./react/forms/form-registry";
import { FinanceSettingTab } from "./settings";
import { setLocale, t } from "./i18n";

export default class FinanceDashboardPlugin extends Plugin {
  settings: FinanceSettings = DEFAULT_SETTINGS;
  dataStore: DataStore = null!;
  calculator: FinanceCalculator = null!;
  accumulationStore: AccumulationStore = null!;
  checkinStore: CheckinStore = null!;

  async onload(): Promise<void> {
    // Load settings
    await this.loadSettings();

    // Initialize data store & start watching for external changes
    this.dataStore = new DataStore(
      this,
      this.settings.dataFolderPath,
      this.settings.miscDataFilePath,
    );
    await this.dataStore.load();
    this.dataStore.startWatching();

    // Initialize the accumulation (position tracker) store
    this.accumulationStore = new AccumulationStore(
      this,
      this.settings.accumulationFolderPath,
    );
    await this.accumulationStore.load();
    this.accumulationStore.startWatching();

    // 热力记录：单文件，跟着年度数据文件夹走（换目录时由设置页同步路径）
    // 旧版 Habits.md 由 store 在首次加载时自动迁移为 Checkins.md。
    this.checkinStore = new CheckinStore(
      this,
      `${this.settings.dataFolderPath}/Checkins.md`,
    );
    await this.checkinStore.load();
    this.checkinStore.startWatching();

    // Initialize calculator
    this.calculator = new FinanceCalculator(this.dataStore);

    // Register the dashboard view (stock holdings module included)
    this.registerView(VIEW_TYPE_FINANCE, (leaf) => {
      const view = new FinanceDashboardView(
        leaf,
        this.dataStore,
        this.calculator,
        this.settings,
        this.accumulationStore,
        this.checkinStore,
      );

      return view;
    });

    // Add ribbon icon
    this.addRibbonIcon("wallet", t("ribbon.openDashboard"), () => {
      this.activateDashboard();
    });

    // Register commands
    this.addCommand({
      id: "open-finance-dashboard",
      name: t("command.openDashboard"),
      callback: () => this.activateDashboard(),
    });

    this.addCommand({
      id: "add-asset-snapshot",
      name: t("command.addSnapshot"),
      callback: () => void this.openFinanceForm({ kind: "snapshot" }),
    });

    this.addCommand({
      id: "add-income-expense",
      name: t("command.addIncomeExpense"),
      callback: () => void this.openFinanceForm({ kind: "cashflow" }),
    });

    this.addCommand({
      id: "add-dividend",
      name: t("command.addDividend"),
      callback: () => void this.openFinanceForm({ kind: "dividend" }),
    });

    this.addCommand({
      id: "add-recurring-expense",
      name: t("command.addRecurringExpense"),
      callback: () => void this.openFinanceForm({ kind: "recurring" }),
    });

    this.addCommand({
      id: "add-stock-holding",
      name: t("command.addHolding"),
      callback: () => void this.openFinanceForm({ kind: "holding" }),
    });

    this.addCommand({
      id: "add-accumulation-plan",
      name: t("command.addAccumulationPlan"),
      callback: () => void this.openFinanceForm({ kind: "accumulation-plan" }),
    });

    this.addCommand({
      id: "refresh-finance-data",
      name: t("command.refreshData"),
      callback: async () => {
        await this.dataStore.reload();
        await this.dataStore.reloadMisc();
      },
    });

    // Register settings tab
    this.addSettingTab(new FinanceSettingTab(this.app, this));
  }

  onunload(): void {
    this.dataStore.stopWatching();
    this.accumulationStore.stopWatching();
    this.checkinStore.stopWatching();
  }

  // ============================================================
  // Settings
  // ============================================================

  async loadSettings(): Promise<void> {
    const savedData = await this.loadData();
    this.settings = Object.assign({}, DEFAULT_SETTINGS, savedData);

    // fxReferenceRates 是嵌套对象：Object.assign 是浅合并，会让设置页的修改
    // 直接写进 DEFAULT_SETTINGS 的同一个对象里，旧用户升级也拿不到完整默认值。
    const savedFx = (savedData as { fxReferenceRates?: Partial<Record<"HKD" | "USD", number>> } | null)
      ?.fxReferenceRates;
    this.settings.fxReferenceRates = {
      HKD: savedFx?.HKD ?? DEFAULT_SETTINGS.fxReferenceRates.HKD,
      USD: savedFx?.USD ?? DEFAULT_SETTINGS.fxReferenceRates.USD,
    };
    if (!this.settings.accumulationFolderPath) {
      this.settings.accumulationFolderPath = DEFAULT_SETTINGS.accumulationFolderPath;
    }

    // Migrate old dataFilePath to dataFolderPath
    if (
      savedData &&
      (savedData as Record<string, unknown>).dataFilePath &&
      !savedData.dataFolderPath
    ) {
      const oldPath = (savedData as Record<string, unknown>)
        .dataFilePath as string;
      // Extract folder from old file path (e.g. "Finance/Finance Dashboard.md" → "Finance")
      const lastSlash = oldPath.lastIndexOf("/");
      this.settings.dataFolderPath =
        lastSlash > 0 ? oldPath.substring(0, lastSlash) : "Finance";
      // Clean up old key
      delete (this.settings as unknown as Record<string, unknown>).dataFilePath;
      await this.saveSettings();
    }

    setLocale(this.settings.locale);
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
  }

  // ============================================================
  // Dashboard activation
  // ============================================================

  async activateDashboard(): Promise<void> {
    const leaf = await this.getOrCreateDashboardLeaf();
    if (leaf) await this.app.workspace.revealLeaf(leaf);
  }

  /** 复用已有的仪表盘 leaf；没有就新开一个 tab。 */
  private async getOrCreateDashboardLeaf(): Promise<WorkspaceLeaf | null> {
    const { workspace } = this.app;
    let leaf = workspace.getLeavesOfType(VIEW_TYPE_FINANCE)[0];

    if (!leaf) {
      // Create a new tab in the main editor area (like Thino)
      leaf = workspace.getLeaf("tab");
      await leaf.setViewState({
        type: VIEW_TYPE_FINANCE,
        active: true,
      });
    }

    return leaf;
  }

  // ============================================================
  // Form entry (single secondary-page presentation on all platforms)
  // ============================================================

  /**
   * 唯一的表单入口：命令面板 / ribbon 等「仪表盘之外」的调用先确保
   * 仪表盘已打开，再把 spec 推进它的二级页栈。
   *
   * 表单不再弹 Modal，因此桌面上也能得到和移动端一致的返回体验。
   */
  private async openFinanceForm(spec: FinanceFormSpec): Promise<void> {
    const leaf = await this.getOrCreateDashboardLeaf();
    if (!leaf) return;

    await leaf.loadIfDeferred();
    await this.app.workspace.revealLeaf(leaf);
    const view = leaf.view;
    if (view instanceof FinanceDashboardView) {
      view.openForm(spec);
    }
  }
}
