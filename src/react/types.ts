import type { DataStore } from "../data-store";
import type { FinanceCalculator } from "../calculator";
import type { AccumulationStore } from "../accumulation/store";
import type {
  FinanceSettings,
  AssetSnapshot,
  CashFlowRecord,
  DividendRecord,
  RecurringExpense,
  StockHolding,
  HoldingCurrency,
} from "../models";
import type { FinanceFormSpec } from "./forms/form-registry";
import type { DashboardPeriodController } from "./hooks/use-dashboard-period";
import type { RecurringRow } from "../recurring";
import type {
  PeriodDashboardMetrics,
  AllocationRow,
  MonthlyOverviewRow,
  MonthlyCashFlowRow,
  MonthlyTotalAssetsRow,
  DividendSummaryRow,
} from "../calculator";

// ===== 顶层注入 =====
export interface FinanceAppProps {
  /** 仪表盘根容器节点（Obsidian contentEl），供 LayoutProvider 测量并下发 data-layout。 */
  container: HTMLElement;
  store: DataStore;
  calculator: FinanceCalculator;
  settings: FinanceSettings;
  /**
   * 把「压入表单二级页」的能力注册给 ItemView。
   * 命令面板等仪表盘外入口通过它把表单请求送进来；桌面端与移动端同一套。
   */
  onFormHandlerReady?:
    | ((open: ((spec: FinanceFormSpec) => void) | null) => void)
    | null;
  /** 分批建仓（Position Tracker） */
  accumulationStore: AccumulationStore;
}

// ===== Header =====
/**
 * 页头 / FAB 共用的一份操作定义。
 * 桌面页头按数组顺序渲染图标按钮；移动端 FAB 会把它渲染成带文字的快捷操作，
 * 并把 `utility`（金额遮罩）稳定排到菜单末尾。顺序只在这里维护，避免两处漂移。
 */
export interface DashboardAction {
  key: string;
  /** Obsidian 图标名 */
  icon: string;
  /** 同时作为可见文案、title 与 aria-label */
  label: string;
  onSelect: () => void;
  /** 当前是否处于开启态（金额遮罩） */
  active?: boolean;
  /** 开关型动作：桌面 aria-pressed，FAB 用 menuitemcheckbox */
  toggle?: boolean;
  /** 工具型动作：FAB 菜单里排到最后（如隐藏/显示金额） */
  utility?: boolean;
}

export interface HeaderProps {
  /** Page-level statistics period controlling the whole assets tab */
  period: DashboardPeriodController;
  /** Snapshot month used by point-in-time modules; null when none exists */
  asOfMonth: string | null;
  actions: DashboardAction[];
}

/** 主页（当前持仓等不受周期影响的模块）顶部操作栏 */
export interface HomeHeaderProps {
  actions: DashboardAction[];
}

/** 移动端右下角悬浮操作按钮（点开展开快捷操作） */
export interface MobileActionFabProps {
  actions: DashboardAction[];
}

// ===== MetricCards =====
export interface MetricCardsProps {
  metrics: PeriodDashboardMetrics;
  maskNumbers: boolean;
}

// ===== AssetAllocationTable =====
export interface AssetAllocationTableProps {
  rows: AllocationRow[];
  asOfMonth: string | null;
  maskNumbers: boolean;
}

// ===== Chart 组件 =====
export interface PieChartProps {
  snapshot: AssetSnapshot | undefined;
  maskNumbers: boolean;
}
export interface BarChartProps {
  data: MonthlyCashFlowRow[];
  maskNumbers: boolean;
}
export interface TotalAssetsChartProps {
  data: MonthlyTotalAssetsRow[];
  maskNumbers: boolean;
}

// ===== MonthlyOverviewTable =====
export interface MonthlyOverviewTableProps {
  rows: MonthlyOverviewRow[];
  allCategories: string[];
  maskNumbers: boolean;
  onEditMonth: (month: string) => void;
  onDeleteMonth: (month: string) => Promise<void>;
}

// ===== DividendSummaryTable =====
export interface DividendSummaryTableProps {
  periodLabel: string;
  rows: DividendSummaryRow[];
  grandTotal: number;
  maskNumbers: boolean;
}

// ===== CashFlowDetailsTable =====
export interface CashFlowDetailsTableProps {
  records: CashFlowRecord[];
  maskNumbers: boolean;
  /** True when recurring rules exist: the table alone is not the full expense picture */
  showRecurringHint?: boolean;
  onEdit: (record: CashFlowRecord) => void;
  onDelete: (id: string) => Promise<void>;
}

// ===== Recurring expenses =====
export interface RecurringExpenseSectionProps {
  rows: RecurringRow[];
  /** Sum of the expanded charges inside the selected period */
  periodTotal: number;
  maskNumbers: boolean;
  onAdd: () => void;
  onEdit: (rule: RecurringExpense) => void;
  onDelete: (id: string) => Promise<void>;
}

// ===== 表单 =====
export interface AssetSnapshotFormProps {
  store: DataStore;
  settings: FinanceSettings;
  existingSnapshot?: AssetSnapshot;
  /** Default month for a new snapshot (the selected period's end) */
  defaultMonth?: string;
  onClose: () => void;
}
export interface CashFlowFormProps {
  store: DataStore;
  settings: FinanceSettings;
  defaultType: CashFlowRecord["type"];
  existingRecord?: CashFlowRecord;
  /** Default date for a new record (the selected period's end) */
  defaultDate?: string;
  onClose: () => void;
}
export interface RecurringExpenseFormProps {
  store: DataStore;
  settings: FinanceSettings;
  existingRule?: RecurringExpense;
  onClose: () => void;
}
export interface DividendFormProps {
  store: DataStore;
  existingRecord?: DividendRecord;
  /** Default date for a new record (the selected period's end) */
  defaultDate?: string;
  onClose: () => void;
}

// ===== Holdings 模块（股票持仓占比，内嵌于主仪表盘） =====
export interface HoldingsTreemapChartProps {
  holdings: StockHolding[];
  /** Total in the display currency */
  total: number;
  maskNumbers: boolean;
  /** Currency used for treemap areas (defaults to CNY) */
  displayCurrency?: HoldingCurrency;
  onEditHolding: ((holding: StockHolding) => void) | null;
}
export interface HoldingsTableProps {
  holdings: StockHolding[];
  /** Total market value in displayCurrency */
  total: number;
  maskNumbers: boolean;
  /** Currency used for value/share columns */
  displayCurrency: HoldingCurrency;
  onEdit: (holding: StockHolding) => void;
  onDelete: (id: string) => Promise<void>;
  /** 弹窗内使用：去掉外层 section 卡片壳（h2/边框） */
  bare?: boolean;
}
export interface HoldingsManageProps {
  store: DataStore;
  onAddHolding: () => void;
  onEditHolding: (holding: StockHolding) => void;
}
export interface HoldingFormProps {
  store: DataStore;
  existingHolding?: StockHolding;
  onClose: () => void;
}

// ===== Market signals（策略信号 / TTM 股息率 / ETF 溢价，内嵌于主仪表盘） =====
export interface IndexSignalSectionProps {
  store: DataStore;
}
export interface DividendYieldSectionProps {
  store: DataStore;
  maskNumbers: boolean;
}
export interface EtfPremiumSectionProps {
  store: DataStore;
}
export interface HoldingTrackerSectionProps {
  store: DataStore;
  maskNumbers: boolean;
  /** 打开现有持仓管理页，补录 / 修改摊薄成本 */
  onEditHoldings: () => void;
}

// ===== Tabs（页面级 tab 条） =====
export interface TabItem {
  key: string;
  label: string;
  icon?: string;
}
export interface TabsProps {
  value: string;
  onChange: (value: string) => void;
  items: TabItem[];
  /** 每个仪表盘实例的唯一前缀，保证多叶子打开时 tab / panel id 不冲突 */
  idPrefix: string;
}
