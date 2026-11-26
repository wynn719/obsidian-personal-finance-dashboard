/**
 * 建仓计划模板与金额策略。
 *
 * 两套预设，差别不是「档位深浅」的微调，而是对标的的不同假设：
 *
 * - dividend：对齐需求里的原始示例（0 / -8 / -15 / -25 / -35% 加右侧确认，
 *   金额 10000/15000/20000/25000/25000/30000，总预算 125000）。
 *   适合高股息个股、均值回归标的 —— 越跌越买，反弹到 +4% 再确认趋势。
 *
 * - broad：宽基指数（标普/纳指/沪深300 等）。指数长期上行，-25% 以下
 *   多年不触发，深档位等于把预算长期挂在空仓；所以前重后轻：45% 底仓，
 *   再按 -6 / -12 / -18 / -25% 分四档。不做右侧确认 —— 对指数来说
 *   +4% 只是一两周的波动噪音，场内 QDII 还可能只是溢价扩张。
 *
 * 换预算时按比例缩放，并把取整残差并进最后一档，保证 Σ 阶段金额 === 可分配预算。
 */

import { t } from "../i18n";
import { clampPct } from "./money";
import type {
  AccAssetType,
  AccumulationStage,
  AmountMode,
  StageKind,
  TriggerMode,
} from "./types";
import { computeTriggerPrice } from "./calc";

export const DEFAULT_TEMPLATE_BUDGET_CENTS = 125000 * 100;

export type TemplatePresetId = "dividend" | "broad";

interface TemplateStageDef {
  /** 相对参考价的跌幅（%） */
  dropPct: number;
  /** 相对权重：按可分配预算等比分配，不是绝对金额 */
  weight: number;
}

interface TemplatePreset {
  id: TemplatePresetId;
  stages: TemplateStageDef[];
  /** 右侧确认档：确认位 = 参考价 × (1 + premiumPct / 100) */
  rightSide?: { premiumPct: number; weight: number };
}

export const TEMPLATE_PRESETS: Record<TemplatePresetId, TemplatePreset> = {
  dividend: {
    id: "dividend",
    stages: [
      { dropPct: 0, weight: 10000 },
      { dropPct: 8, weight: 15000 },
      { dropPct: 15, weight: 20000 },
      { dropPct: 25, weight: 25000 },
      { dropPct: 35, weight: 25000 },
    ],
    rightSide: { premiumPct: 4, weight: 30000 },
  },
  broad: {
    id: "broad",
    stages: [
      { dropPct: 0, weight: 45 },
      { dropPct: 6, weight: 15 },
      { dropPct: 12, weight: 15 },
      { dropPct: 18, weight: 15 },
      { dropPct: 25, weight: 10 },
    ],
  },
};

/**
 * 新建计划时的默认预设：只有个股走原模板，其余（ETF / 场外基金 / 债券 /
 * 其他）一律走宽基。红利 ETF 也落在 broad —— 它的波动比个股小，浅档位
 * 同样比 -35% 合理；想要更深的档位，用户可以在表单里切回 dividend。
 */
export function defaultPresetForAssetType(assetType: AccAssetType): TemplatePresetId {
  return assetType === "stock" ? "dividend" : "broad";
}

export function stageLabel(kind: StageKind, dropPct: number, index: number): string {
  if (kind === "first") return t("acc.stage.kind.first");
  if (kind === "right") return t("acc.stage.kind.right");
  const pctText = Number.isFinite(dropPct) ? `-${Math.round(dropPct)}%` : `#${index}`;
  return `${t("acc.stage.kind.left")} ${pctText}`;
}

/**
 * 生成模板阶段。budgetCents 为「可分配预算」（已扣预留），
 * referencePrice 为首次参考买入价，决定所有触发价。
 */
export function buildTemplateStages(
  budgetCents: number,
  referencePrice: number,
  presetId: TemplatePresetId = "dividend",
): AccumulationStage[] {
  const preset = TEMPLATE_PRESETS[presetId] ?? TEMPLATE_PRESETS.dividend;
  const weights = preset.stages.map((stage) => stage.weight);
  if (preset.rightSide) weights.push(preset.rightSide.weight);
  const amounts = distribute(Math.max(0, budgetCents), weights);

  const stages: AccumulationStage[] = preset.stages.map((stage, index) => {
    const kind: StageKind = index === 0 ? "first" : "left";
    return {
      order: index + 1,
      label: stageLabel(kind, stage.dropPct, index + 1),
      kind,
      triggerMode: "drop" as TriggerMode,
      anchorPrice: referencePrice,
      dropPct: stage.dropPct,
      plannedCents: amounts[index],
      requiresConfirm: index === 0,
    };
  });

  const rightSide = preset.rightSide;
  if (rightSide) {
    const order = stages.length + 1;
    stages.push({
      order,
      label: stageLabel("right", 0, order),
      kind: "right",
      triggerMode: "target",
      anchorPrice: referencePrice,
      dropPct: 0,
      targetPrice:
        referencePrice > 0 ? round4(referencePrice * (1 + rightSide.premiumPct / 100)) : undefined,
      plannedCents: amounts[amounts.length - 1],
      requiresConfirm: true,
    });
  }

  return stages;
}

function round4(value: number): number {
  return Math.round(value * 10000) / 10000;
}

function distribute(totalCents: number, weights: number[]): number[] {
  const sumWeights = weights.reduce((sum, weight) => sum + weight, 0);
  if (sumWeights <= 0 || totalCents <= 0) return weights.map(() => 0);
  const values = weights.map((weight) => Math.round((totalCents * weight) / sumWeights));
  const diff = totalCents - values.reduce((sum, value) => sum + value, 0);
  if (values.length > 0) values[values.length - 1] += diff;
  return values;
}

/**
 * 按策略重算各阶段金额。
 * fixed = 均分；ladder = 线性递增（首档 1、每档 +50%）；custom = 原样不动。
 */
export function applyAmountMode(
  stages: AccumulationStage[],
  mode: AmountMode,
  deployableCents: number,
): AccumulationStage[] {
  if (mode === "custom" || stages.length === 0) return stages.map((stage) => ({ ...stage }));

  const weights =
    mode === "fixed"
      ? stages.map(() => 1)
      : stages.map((_, index) => 1 + index * 0.5);

  const values = distribute(deployableCents, weights);
  return stages.map((stage, index) => ({ ...stage, plannedCents: values[index] }));
}

/**
 * 切换触发模式：两套参数同时保留，切过去时按锚定价互算，切回来仍是原值。
 * 这是「不要因为切换模式丢计划」的关键。
 */
export function applyTriggerMode(
  stages: AccumulationStage[],
  mode: TriggerMode,
): AccumulationStage[] {
  return stages.map((stage) => {
    if (mode === "target") {
      const targetPrice =
        stage.targetPrice !== undefined && stage.targetPrice > 0
          ? stage.targetPrice
          : Math.round(computeTriggerPrice({ ...stage, triggerMode: "drop" }) * 10000) / 10000;
      return { ...stage, triggerMode: "target", targetPrice };
    }
    const anchor = stage.anchorPrice > 0 ? stage.anchorPrice : 0;
    const price =
      stage.targetPrice !== undefined && stage.targetPrice > 0
        ? stage.targetPrice
        : computeTriggerPrice(stage);
    const dropPct =
      anchor > 0 ? Math.round(((anchor - price) / anchor) * 10000) / 100 : stage.dropPct;
    return {
      ...stage,
      triggerMode: "drop",
      dropPct: Math.max(0, Math.min(100, dropPct)),
    };
  });
}

/** 预留比例 → 可分配预算 */
export function deployableCents(totalBudgetCents: number, reserveRatio: number): number {
  return totalBudgetCents - Math.round((totalBudgetCents * clampPct(reserveRatio)) / 100);
}
