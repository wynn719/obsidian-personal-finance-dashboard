/**
 * 分批建仓（Position Tracker）的数据模型。
 *
 * 三条约定贯穿整个模块：
 * 1) 金额一律用整数「分」（Cents），只在 toCents / 写入文件两个边界取整；
 * 2) 计划只描述「打算怎么买」，不记录实际成交与行情：阶段状态是**用户意图**派生态，
 *    pending / completed / skipped / voided 全部来自文件里的 confirmed / skipped / voided 标记；
 * 3) 机器 token（first/left/right、CN/HK/US）用英文小写，UI 文案统一走 i18n。
 *
 * 本文件不依赖 obsidian，可被 node --test 直接打包运行。
 */

/** 金额：整数分 */
export type Cents = number;

export type AccCurrency = "CNY" | "HKD" | "USD";

export type AccMarket = "CN" | "HK" | "US" | "OTHER";

export type AccAssetType = "stock" | "etf" | "fund" | "bond" | "other";

/** 阶段类型：首次建仓 / 左侧补仓（越跌越买）/ 右侧确认（趋势确认后追加） */
export type StageKind = "first" | "left" | "right";

/** 触发模式：相对锚定价跌幅 / 指定目标价 */
export type TriggerMode = "drop" | "target";

/** 金额策略：固定 / 递增 / 自定义 */
export type AmountMode = "fixed" | "ladder" | "custom";

export type StageStatus =
  | "pending" // 待执行
  | "completed" // 用户已标记完成
  | "skipped" // 已跳过（用户显式标记）
  | "voided"; // 已失效（计划调整时作废）

export type PlanStatus = "pending" | "active" | "completed" | "archived";

export const CURRENCIES: AccCurrency[] = ["CNY", "HKD", "USD"];
export const MARKETS: AccMarket[] = ["CN", "HK", "US", "OTHER"];
export const ASSET_TYPES: AccAssetType[] = ["stock", "etf", "fund", "bond", "other"];
export const STAGE_KINDS: StageKind[] = ["first", "left", "right"];
export const TRIGGER_MODES: TriggerMode[] = ["drop", "target"];
export const AMOUNT_MODES: AmountMode[] = ["fixed", "ladder", "custom"];

// ============================================================
// 阶段
// ============================================================

export interface AccumulationStage {
  /** 1-based 序号，写入文件 */
  order: number;
  /** 显示名，如「左侧补仓-15%」 */
  label: string;
  kind: StageKind;
  triggerMode: TriggerMode;
  /**
   * 触发锚定价 = 建计划时的首次参考买入价。
   * 创建后不再随行情变化，保证触发价永不漂移。
   */
  anchorPrice: number;
  /** mode=drop 时有效：相对 anchorPrice 的跌幅（8 表示 -8%） */
  dropPct: number;
  /** mode=target 时有效：显式目标价。两种模式同时保留，切换时按锚定价互算，不丢数据 */
  targetPrice?: number;
  /** 该阶段计划投入（分） */
  plannedCents: Cents;
  /** 是否必须人工确认（right 阶段强制 true） */
  requiresConfirm: boolean;
  /** 用户标记完成 / 右侧确认的日期 */
  confirmedAt?: string;
  skippedAt?: string;
  skipReason?: string;
  /** 计划调整时作废未执行阶段 */
  voidedAt?: string;
}

/** 阶段 + 派生态，UI 与计算层统一消费 */
export interface StageView {
  stage: AccumulationStage;
  /** 派生触发价（永不持久化，也不读文件里那一列） */
  triggerPrice: number;
  status: StageStatus;
}

// ============================================================
// 计划调整历史
// ============================================================

/** 计划调整历史（append-only） */
export interface PlanAdjustment {
  date: string;
  /** 0 = 计划级字段；>0 = 阶段级 */
  stageOrder: number;
  /** 字段机器名：planned / dropPct / targetPrice / totalBudget */
  field: string;
  before: string;
  after: string;
  note: string;
}

// ============================================================
// 文件里的原始分节（round-trip 用）
// ============================================================

/** 一段 `# 标题` + 其后原始行（含空行，不含标题行） */
export interface RawSection {
  title: string;
  lines: string[];
}

export interface PlanWarning {
  level: "info" | "warn" | "error";
  /** 机器码，供 UI 映射文案 */
  code: string;
  /** 出问题的位置，如「阶段计划:12」 */
  where: string;
  detail: string;
}

// ============================================================
// 计划（读入后 UI 直接消费）
// ============================================================

export interface AccumulationPlan {
  // —— frontmatter ——
  id: string;
  name: string;
  symbol: string;
  market: AccMarket;
  assetType: AccAssetType;
  currency: AccCurrency;
  createdAt: string;
  updatedAt: string;
  totalBudgetCents: Cents;
  referencePrice: number;
  /** 预留资金比例 0~100：不参与阶段分配 */
  reserveRatio: number;
  amountMode: AmountMode;
  requireConfirmDefault: boolean;
  /** 手工覆盖的汇率（CNY per 1 unit）；缺省走持仓 fxRate → 设置参考汇率 */
  fxRateOverride?: number;
  archivedAt?: string;

  // —— 表格 ——
  stages: AccumulationStage[];
  adjustments: PlanAdjustment[];

  // —— 自由正文（逐行原样保留）——
  logic: string;
  review: string;

  // —— round-trip 附件 ——
  /** 未识别的 frontmatter 键（保留原始整行） */
  extraFrontmatter: string[];
  /** 未识别的 `#` 分节，原样回写 */
  unknownSections: RawSection[];
  /** 各表里无法解析的行，原样附在表体末尾 */
  orphanRows: Record<string, string[]>;
  /** 解析期发现的问题，不阻断加载 */
  warnings: PlanWarning[];
}

// ============================================================
// 计算结果
// ============================================================

export interface BudgetCheck {
  totalBudgetCents: Cents;
  reservedCents: Cents;
  /** 可分配 = 总预算 - 预留 */
  deployableCents: Cents;
  allocatedCents: Cents;
  /** 允许 > 0（保留未分配） */
  unallocatedCents: Cents;
  overAllocated: boolean;
  /** 各阶段占可分配预算的百分比 */
  stageRatios: number[];
}

export interface NextAction {
  stageOrder: number;
  label: string;
  triggerPrice: number;
  plannedCents: Cents;
  /** right 阶段：只提示「需手动确认」，绝不由价格自动判定 */
  needsManualConfirm: boolean;
}

export interface PlanListRow {
  plan: AccumulationPlan;
  status: PlanStatus;
  /** 完成进度：Σ 已完成阶段的计划额 / Σ 应执行的计划额 */
  progressPct: number;
  budget: BudgetCheck;
  /** 总预算折算到人民币（工作台合计用） */
  budgetDisplayCents: Cents;
  next: NextAction | null;
  broken: boolean;
}

export interface PlanListFilter {
  market: AccMarket | "all";
  assetType: AccAssetType | "all";
  status: PlanStatus | "all";
}

export type PlanSortKey = "progress" | "updatedAt";

// ============================================================
// 新建 / 更新入参
// ============================================================

export interface NewPlanInput {
  name: string;
  symbol: string;
  market: AccMarket;
  assetType: AccAssetType;
  currency: AccCurrency;
  createdAt: string;
  totalBudgetCents: Cents;
  referencePrice: number;
  reserveRatio: number;
  amountMode: AmountMode;
  requireConfirmDefault: boolean;
  logic: string;
  stages: AccumulationStage[];
}

/** 只允许改「计划」：阶段、预算、策略参数；阶段状态通过 confirm / skip 维护 */
export interface PlanPatch {
  name?: string;
  symbol?: string;
  market?: AccMarket;
  assetType?: AccAssetType;
  currency?: AccCurrency;
  totalBudgetCents?: Cents;
  referencePrice?: number;
  reserveRatio?: number;
  amountMode?: AmountMode;
  requireConfirmDefault?: boolean;
  fxRateOverride?: number;
  logic?: string;
  review?: string;
  stages?: AccumulationStage[];
}
