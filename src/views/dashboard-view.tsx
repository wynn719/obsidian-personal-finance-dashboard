import { ItemView, WorkspaceLeaf } from "obsidian";
import { createRoot, type Root } from "react-dom/client";
import { DataStore } from "../storage/finance-repository";
import { FinanceCalculator } from "../domain/calculator";
import { FinanceSettings } from "../domain/models";
import { FinanceApp } from "../react/dashboard-app";
import type { AccumulationStore } from "../accumulation/store";
import type { CheckinStore } from "../storage/checkins-store";
import type { FinanceFormSpec } from "../react/forms/form-registry";
import { t } from "../i18n";

export const VIEW_TYPE_FINANCE = "finance-dashboard-view";

export class FinanceDashboardView extends ItemView {
  private store: DataStore;
  private calculator: FinanceCalculator;
  private settings: FinanceSettings;
  private accumulationStore: AccumulationStore;
  private checkinStore: CheckinStore;
  private root: Root | null = null;

  private formOpener: ((spec: FinanceFormSpec) => void) | null = null;
  private pendingForm: FinanceFormSpec | null = null;

  constructor(
    leaf: WorkspaceLeaf,
    store: DataStore,
    calculator: FinanceCalculator,
    settings: FinanceSettings,
    accumulationStore: AccumulationStore,
    checkinStore: CheckinStore,
  ) {
    super(leaf);
    this.store = store;
    this.calculator = calculator;
    this.settings = settings;
    this.accumulationStore = accumulationStore;
    this.checkinStore = checkinStore;
  }

  getViewType(): string {
    return VIEW_TYPE_FINANCE;
  }

  getDisplayText(): string {
    return t("dashboard.title").replace(/^[^\s]+\s/, "");
  }

  getIcon(): string {
    return "wallet";
  }

  /**
   * 外部（命令面板 / ribbon）把表单送进仪表盘二级页。
   * React 尚未挂载时先存 pending，等 onFormHandlerReady 注册后补发。
   */
  openForm(spec: FinanceFormSpec): void {
    if (this.formOpener) {
      this.formOpener(spec);
    } else {
      this.pendingForm = spec;
    }
  }

  /** 由 FinanceApp 在挂载时注册「压入表单栈」的能力。必须用箭头属性保持引用稳定。 */
  public onFormHandlerReady = (
    open: ((spec: FinanceFormSpec) => void) | null,
  ): void => {
    this.formOpener = open;
    if (open && this.pendingForm) {
      const spec = this.pendingForm;
      this.pendingForm = null;
      open(spec);
    }
  };

  async onOpen(): Promise<void> {
    // 防御：onOpen 若被重复调用，先卸载旧 root 避免 createRoot 二次创建报错
    if (this.root) {
      this.root.unmount();
      this.root = null;
    }
    this.contentEl.empty();
    this.contentEl.addClass("finance-dashboard");
    this.root = createRoot(this.contentEl);
    this.root.render(
      <FinanceApp
        container={this.contentEl}
        store={this.store}
        calculator={this.calculator}
        settings={this.settings}
        onFormHandlerReady={this.onFormHandlerReady}
        accumulationStore={this.accumulationStore}
        checkinStore={this.checkinStore}
      />,
    );
  }

  async onClose(): Promise<void> {
    // 先 unmount（触发 React cleanup：Chart.destroy 等），再清 DOM
    if (this.root) {
      this.root.unmount();
      this.root = null;
    }
    this.contentEl.empty();
  }
}
