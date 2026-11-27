import { App, Plugin, PluginSettingTab, Setting, Notice, setIcon } from "obsidian";
import { FinanceSettings, TargetAllocation } from "./domain/models";
import { t, setLocale, Locale } from "./i18n";

/**
 * What the settings tab needs from the plugin — deliberately narrow so this
 * module never imports the entry point (which imports it back).
 */
export interface SettingsHost {
  settings: FinanceSettings;
  saveSettings(): Promise<void>;
  dataStore: {
    reload(): Promise<void>;
    setDataFolderPath(path: string): void;
    setMiscDataFilePath(path: string): void;
    reloadMisc(): Promise<void>;
  };
  accumulationStore: {
    setFolderPath(path: string): void;
  };
  checkinStore: {
    setFilePath(path: string): void;
  };
}

export class FinanceSettingTab extends PluginSettingTab {
  plugin: SettingsHost & Plugin;

  constructor(app: App, plugin: SettingsHost & Plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();
    // 设置页在 .finance-dashboard 之外，字体由 styles.css 的 .finance-settings 单独接管
    containerEl.addClass("finance-settings");

    containerEl.createEl("h2", { text: t("settings.title") });

    const settings = this.plugin.settings;

    // ============================================================
    // Language
    // ============================================================
    new Setting(containerEl)
      .setName(t("settings.language"))
      .setDesc(t("settings.languageDesc"))
      .addDropdown((dropdown) => {
        dropdown
          .addOption("en", "English")
          .addOption("zh", "中文")
          .setValue(settings.locale)
          .onChange(async (value) => {
            settings.locale = value as Locale;
            setLocale(settings.locale);
            await this.plugin.saveSettings();
            // Re-render settings page with new locale
            this.display();
            // Trigger Dashboard re-render with new locale
            await this.plugin.dataStore.reload();
          });
      });

    // ============================================================
    // Data Folder Path
    // ============================================================
    new Setting(containerEl)
      .setName(t("settings.dataFolderPath"))
      .setDesc(t("settings.dataFolderPathDesc"))
      .addText((text) => {
        text
          .setPlaceholder("Finance")
          .setValue(settings.dataFolderPath)
          .onChange(async (value) => {
            const trimmed = value.trim();
            if (trimmed.length > 0) {
              settings.dataFolderPath = trimmed;
              this.plugin.dataStore.setDataFolderPath(trimmed);
              this.plugin.checkinStore.setFilePath(`${trimmed}/Checkins.md`);
              await this.plugin.saveSettings();
            }
          });
        text.inputEl.style.width = "300px";
      });

    // ============================================================
    // Misc Data File Path (standalone non-yearly data, e.g. stock holdings)
    // ============================================================
    new Setting(containerEl)
      .setName(t("settings.miscDataFilePath"))
      .setDesc(t("settings.miscDataFilePathDesc"))
      .addText((text) => {
        text
          .setPlaceholder("Finance/Misc.md")
          .setValue(settings.miscDataFilePath)
          .onChange(async (value) => {
            const trimmed = value.trim();
            if (trimmed.length > 0) {
              // Guard against colliding with a per-year data file
              if (/(\d{4})\.md$/.test(trimmed)) {
                new Notice(t("settings.miscDataFilePathInvalid"));
                return;
              }
              settings.miscDataFilePath = trimmed;
              this.plugin.dataStore.setMiscDataFilePath(trimmed);
              await this.plugin.saveSettings();
              await this.plugin.dataStore.reloadMisc();
            }
          });
        text.inputEl.style.width = "300px";
      });

    // ============================================================
    // Accumulation folder (one Markdown file per plan)
    // ============================================================
    new Setting(containerEl)
      .setName(t("settings.accumulationFolderPath"))
      .setDesc(t("settings.accumulationFolderPathDesc"))
      .addText((text) => {
        text
          .setPlaceholder("Finance/Investment/Accumulation")
          .setValue(settings.accumulationFolderPath)
          .onChange(async (value) => {
            const trimmed = value.trim();
            if (trimmed.length === 0) return;
            // 计划文件绝不能长成 2025.md，否则会被 DataStore 当年份文件重载
            if (/(\d{4})\.md$/i.test(trimmed)) {
              new Notice(t("settings.miscDataFilePathInvalid"));
              return;
            }
            settings.accumulationFolderPath = trimmed;
            this.plugin.accumulationStore.setFolderPath(trimmed);
            await this.plugin.saveSettings();
          });
        text.inputEl.style.width = "300px";
      });

    // ============================================================
    // Reference FX rates (only used when holding quotes have no rate)
    // ============================================================
    containerEl.createEl("h3", { text: t("settings.fxRates") });
    containerEl.createEl("p", {
      text: t("settings.fxRatesDesc"),
      cls: "setting-item-description",
    });

    const fxFields: Array<{ key: "HKD" | "USD"; labelKey: "settings.fxRate.hkd" | "settings.fxRate.usd" }> = [
      { key: "HKD", labelKey: "settings.fxRate.hkd" },
      { key: "USD", labelKey: "settings.fxRate.usd" },
    ];
    for (const field of fxFields) {
      new Setting(containerEl).setName(t(field.labelKey)).addText((text) => {
        text
          .setValue(String(settings.fxReferenceRates[field.key]))
          .onChange(async (value) => {
            const num = parseFloat(value);
            if (!isNaN(num) && num > 0) {
              settings.fxReferenceRates[field.key] = num;
              await this.plugin.saveSettings();
            }
          });
        text.inputEl.type = "number";
        text.inputEl.step = "0.01";
        text.inputEl.style.width = "100px";
      });
    }

    // ============================================================
    // Target Allocations
    // ============================================================
    containerEl.createEl("h3", { text: t("settings.targetAllocation") });
    containerEl.createEl("p", {
      text: t("settings.targetAllocationDesc"),
      cls: "setting-item-description",
    });

    settings.targetAllocations.forEach((alloc, idx) => {
      new Setting(containerEl).setName(alloc.category).addText((text) => {
        text
          .setPlaceholder("Target %")
          .setValue(String(alloc.percentage))
          .onChange(async (value) => {
            const num = parseFloat(value);
            if (!isNaN(num) && num >= 0) {
              settings.targetAllocations[idx].percentage = num;
              await this.plugin.saveSettings();
            }
          });
        text.inputEl.type = "number";
        text.inputEl.style.width = "80px";
      });
    });

    // Show total
    const total = settings.targetAllocations.reduce(
      (sum, a) => sum + a.percentage,
      0,
    );
    const totalEl = containerEl.createEl("p", {
      text: t("settings.targetTotal", { total: total.toString() }),
    });
    if (Math.abs(total - 100) > 0.01) {
      totalEl.style.color = "#e84393";
      totalEl.textContent += t("settings.targetWarning");
    } else {
      totalEl.style.color = "#00b894";
      const checkIcon = totalEl.createSpan({ cls: "finance-icon" });
      setIcon(checkIcon, "check-circle");
    }

    // ============================================================
    // Asset Categories
    // ============================================================
    containerEl.createEl("h3", { text: t("settings.assetCategories") });

    new Setting(containerEl)
      .setName(t("settings.categories"))
      .setDesc(t("settings.categoriesDesc.asset"))
      .addTextArea((text) => {
        text
          .setValue(settings.assetCategories.join(", "))
          .onChange(async (value) => {
            settings.assetCategories = value
              .split(",")
              .map((s) => s.trim())
              .filter((s) => s.length > 0);

            // Sync target allocations
            this.syncTargetAllocations(settings);
            await this.plugin.saveSettings();
          });
        text.inputEl.rows = 2;
        text.inputEl.style.width = "100%";
      });

    // ============================================================
    // Income Categories
    // ============================================================
    containerEl.createEl("h3", { text: t("settings.incomeCategories") });

    new Setting(containerEl)
      .setName(t("settings.categories"))
      .setDesc(t("settings.categoriesDesc.income"))
      .addTextArea((text) => {
        text
          .setValue(settings.incomeCategories.join(", "))
          .onChange(async (value) => {
            settings.incomeCategories = value
              .split(",")
              .map((s) => s.trim())
              .filter((s) => s.length > 0);
            await this.plugin.saveSettings();
          });
        text.inputEl.rows = 2;
        text.inputEl.style.width = "100%";
      });

    // ============================================================
    // Expense Categories
    // ============================================================
    containerEl.createEl("h3", { text: t("settings.expenseCategories") });

    new Setting(containerEl)
      .setName(t("settings.categories"))
      .setDesc(t("settings.categoriesDesc.expense"))
      .addTextArea((text) => {
        text
          .setValue(settings.expenseCategories.join(", "))
          .onChange(async (value) => {
            settings.expenseCategories = value
              .split(",")
              .map((s) => s.trim())
              .filter((s) => s.length > 0);
            await this.plugin.saveSettings();
          });
        text.inputEl.rows = 2;
        text.inputEl.style.width = "100%";
      });
  }

  /**
   * Ensure target allocations stay in sync with asset categories.
   * Add new categories with 0%, keep existing ones.
   */
  private syncTargetAllocations(settings: FinanceSettings): void {
    const existing = new Map(
      settings.targetAllocations.map((a) => [a.category, a.percentage]),
    );

    settings.targetAllocations = settings.assetCategories.map((cat) => ({
      category: cat,
      percentage: existing.get(cat) ?? 0,
    }));
  }
}
