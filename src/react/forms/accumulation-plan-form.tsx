import { useMemo, useState } from "react";
import { Notice } from "obsidian";
import { computeTriggerPrice } from "../../accumulation/calc";
import { formatCents, formatPct, formatPctPlain, formatPrice, parseMoneyToCents, parseNumber } from "../../accumulation/money";
import {
  applyAmountMode,
  buildTemplateStages,
  defaultPresetForAssetType,
  deployableCents,
  stageLabel,
  type TemplatePresetId,
} from "../../accumulation/template";
import type {
  AccAssetType,
  AccCurrency,
  AccMarket,
  AccumulationPlan,
  AccumulationStage,
  AmountMode,
  PlanAdjustment,
  StageKind,
  TriggerMode,
} from "../../accumulation/types";
import type { AccumulationStore } from "../../accumulation/store";
import { t } from "../../i18n";
import type { EtfPremiumRow } from "../../domain/models";
import { fetchQuoteName, resolveSymbol } from "../../services/quote-service";
import { ETF_PREMIUM_WARN_PCT, findEtfPremium, isPremiumHigh } from "../../shared/etf-premium";
import { formatPercent } from "../../shared/format";
import { getCurrentDate } from "../../shared/dates";
import { Icon } from "../infra/icon";

interface AccumulationPlanFormProps {
  store: AccumulationStore;
  existingPlan?: AccumulationPlan;
  /** 缓存的 ETF 溢价：参考价带溢价时提前提示，别等建完仓才发现 */
  premiums?: EtfPremiumRow[];
  onClose: () => void;
}

interface StageDraft {
  key: string;
  /** 持久化的阶段序号：删除中间某档后保留原编号，成交记录才不会串档 */
  order: number;
  kind: StageKind;
  triggerMode: TriggerMode;
  dropPct: string;
  targetPrice: string;
  planned: string;
  requiresConfirm: boolean;
}

const MARKETS: AccMarket[] = ["CN", "HK", "US", "OTHER"];
const ASSET_TYPES: AccAssetType[] = ["stock", "etf", "fund", "bond", "other"];
const CURRENCIES: AccCurrency[] = ["CNY", "HKD", "USD"];
const AMOUNT_MODES: AmountMode[] = ["custom", "fixed", "ladder"];

/**
 * 从代码推断市场：5 位纯数字 → 港股，6 位纯数字 → A 股，字母开头 → 美股。
 * 走 `resolveSymbol` 而不是自己正则，保证与行情接口的口径一致。
 */
function marketFromSymbol(symbol: string): AccMarket | null {
  const resolved = resolveSymbol(symbol);
  if (!resolved) return null;
  if (resolved.code.startsWith("hk")) return "HK";
  if (resolved.code.startsWith("us")) return "US";
  if (/^(sh|sz|bj)/.test(resolved.code)) return "CN";
  return "OTHER";
}

/**
 * 从 6 位 A 股代码推断品种。
 *
 * 只在「行情拉取成功」后调用，所以不存在场外基金误判：
 * 场外基金代码查不到行情，压根走不到这里。能查到行情的 6 位码一定是
 * 场内标的，段位表可信。港美股无法从代码区分股票/ETF，返回 null 不猜。
 *
 * 段位依据见 `src/domain/market-code.ts` 的注释。
 */
function assetTypeFromSymbol(symbol: string): AccAssetType | null {
  const s = symbol.trim().toUpperCase();
  if (!/^\d{6}$/.test(s)) return null;
  const head = s.slice(0, 2);
  if (head === "11" || head === "12") return "bond"; // 沪深可转债
  if (["50", "51", "52", "56", "58", "15", "16", "18"].includes(head)) return "etf";
  if (head === "39") return null; // 深证指数：不是可交易标的
  return "stock";
}

function todayString(): string {
  return getCurrentDate();
}

function draftFromStage(stage: AccumulationStage): StageDraft {
  return {
    key: `s${stage.order}-${Math.random().toString(36).slice(2, 6)}`,
    order: stage.order,
    kind: stage.kind,
    triggerMode: stage.triggerMode,
    dropPct: String(stage.dropPct),
    targetPrice: stage.targetPrice !== undefined ? String(stage.targetPrice) : "",
    planned: (stage.plannedCents / 100).toFixed(2),
    requiresConfirm: stage.requiresConfirm,
  };
}

export function AccumulationPlanForm({
  store,
  existingPlan,
  premiums,
  onClose,
}: AccumulationPlanFormProps) {
  const [name, setName] = useState(existingPlan?.name ?? "");
  const [symbol, setSymbol] = useState(existingPlan?.symbol ?? "");
  const [market, setMarket] = useState<AccMarket>(existingPlan?.market ?? "CN");
  const [assetType, setAssetType] = useState<AccAssetType>(existingPlan?.assetType ?? "etf");
  const [currency, setCurrency] = useState<AccCurrency>(existingPlan?.currency ?? "CNY");
  const [createdAt, setCreatedAt] = useState(existingPlan?.createdAt ?? todayString());
  const [totalBudget, setTotalBudget] = useState(
    existingPlan ? (existingPlan.totalBudgetCents / 100).toFixed(2) : "125000.00",
  );
  const [referencePrice, setReferencePrice] = useState(
    existingPlan ? String(existingPlan.referencePrice) : "",
  );
  const [reserveRatio, setReserveRatio] = useState(
    existingPlan ? String(existingPlan.reserveRatio) : "0",
  );
  const [amountMode, setAmountMode] = useState<AmountMode>(existingPlan?.amountMode ?? "custom");
  // 模板只影响「套用模板」按钮；默认跟着资产类型走（ETF/基金 → 宽基）
  const [preset, setPreset] = useState<TemplatePresetId>(defaultPresetForAssetType(assetType));
  const [presetTouched, setPresetTouched] = useState(false);
  const [requireConfirmDefault, setRequireConfirmDefault] = useState(
    existingPlan?.requireConfirmDefault ?? true,
  );
  const [logic, setLogic] = useState(existingPlan?.logic ?? "");
  const [triggerMode, setTriggerMode] = useState<TriggerMode>(
    existingPlan?.stages[0]?.triggerMode ?? "drop",
  );
  const [drafts, setDrafts] = useState<StageDraft[]>(
    existingPlan ? existingPlan.stages.map(draftFromStage) : [],
  );

  /** 行情查询进行中（代码失焦后异步拉取） */
  const [looking, setLooking] = useState(false);
  /**
   * 用户手动改过的字段名。自动填充只写没动过的字段 ——
   * 否则先改市场再回头改代码，刚定的市场会被接口结果盖掉。
   *
   * 编辑已有计划时这些字段全部预置为「已改过」：点开表单只是失焦，
   * 不该把存好的名称/市场洗成接口返回值。只有换了标的才重置（见 handleSymbolChange）。
   */
  const [touched, setTouched] = useState<Set<string>>(
    existingPlan ? new Set(["name", "market", "assetType", "currency"]) : new Set(),
  );

  const markTouched = (field: string) =>
    setTouched((prev) => (prev.has(field) ? prev : new Set(prev).add(field)));

  /** 编辑态下改了代码 = 换了标的，恢复自动填充；代码没变则保持用户已填内容 */
  const handleSymbolChange = (value: string) => {
    setSymbol(value);
    if (existingPlan && value.trim() !== existingPlan.symbol.trim()) {
      setTouched(new Set());
    }
  };

  // 已确认 / 已跳过 / 已作废的阶段不允许改参数：状态标记不能被新计划覆盖
  const lockedOrders = useMemo(() => {
    if (!existingPlan) return new Set<number>();
    return new Set(
      existingPlan.stages
        .filter((stage) => stage.confirmedAt || stage.skippedAt || stage.voidedAt)
        .map((stage) => stage.order),
    );
  }, [existingPlan]);

  const premium = findEtfPremium(premiums, symbol);
  const premiumHigh = isPremiumHigh(premium);

  const budgetCents = parseMoneyToCents(totalBudget) ?? 0;
  const refPrice = parseNumber(referencePrice) ?? 0;
  const reserve = parseNumber(reserveRatio) ?? 0;
  const deployable = deployableCents(budgetCents, reserve);

  const plannedValues = drafts.map((draft) => parseMoneyToCents(draft.planned) ?? 0);
  const allocated = plannedValues.reduce((sum, value) => sum + value, 0);
  const unallocated = deployable - allocated;
  const overBudget = allocated > deployable;

  /**
   * 锚定价必须由调用方显式传入：保存时可能刚补完参考价，
   * 此时闭包里的 `refPrice` 还是旧值，用它会算错触发价。
   */
  const toStages = (anchorPrice: number): AccumulationStage[] =>
    [...drafts]
      .sort((a, b) => a.order - b.order)
      .map((draft) => {
      const dropPct = parseNumber(draft.dropPct) ?? 0;
      const target = parseNumber(draft.targetPrice);
      // 状态标记不在草稿里编辑，但必须原样带回去，否则保存计划会把完成/跳过记录抹掉
      const previous = existingPlan?.stages.find((stage) => stage.order === draft.order);
      return {
        order: draft.order,
        label: stageLabel(draft.kind, dropPct, draft.order),
        kind: draft.kind,
        triggerMode: draft.triggerMode,
        anchorPrice,
        dropPct,
        targetPrice: target !== null && target > 0 ? target : undefined,
        plannedCents: parseMoneyToCents(draft.planned) ?? 0,
        requiresConfirm: draft.kind === "right" ? true : draft.requiresConfirm,
        confirmedAt: previous?.confirmedAt,
        skippedAt: previous?.skippedAt,
        skipReason: previous?.skipReason,
        voidedAt: previous?.voidedAt,
      };
    });

  const patchDraft = (key: string, patch: Partial<StageDraft>) => {
    setDrafts((prev) => prev.map((draft) => (draft.key === key ? { ...draft, ...patch } : draft)));
  };

  /**
   * 代码失焦 / 回车 → 拉一次行情，把能推的字段一次填好。
   *
   * 只写「用户没动过」的字段；总预算、留存比例、阶段参数属于人做决策，不碰。
   * 参考价与现价都锚定最新价，但仅在空着时填 —— 已填的观察价优先。
   */
  const handleSymbolLookup = async () => {
    const code = symbol.trim();
    if (!code || looking) return;
    setLooking(true);
    try {
      const fetched = await fetchQuoteName(code);
      if (!fetched) return;
      const inferredMarket = marketFromSymbol(code);
      if (!touched.has("name")) setName(fetched.name);
      if (!touched.has("market") && inferredMarket) setMarket(inferredMarket);
      if (!touched.has("currency")) setCurrency(fetched.currency as AccCurrency);
      if (!touched.has("assetType")) {
        const inferredType = assetTypeFromSymbol(code);
        if (inferredType) {
          setAssetType(inferredType);
          // 阶段还没生成时才跟随类型切模板；用户手动选过就不动
          if (!presetTouched && drafts.length === 0) {
            setPreset(defaultPresetForAssetType(inferredType));
          }
        }
      }
      const price = String(fetched.price);
      if (!referencePrice.trim()) setReferencePrice(price);
    } finally {
      setLooking(false);
    }
  };

  const handleTemplate = () => {
    if (refPrice <= 0) {
      new Notice(t("acc.form.err.refPrice"));
      return;
    }
    // 模板会整段替换阶段：已经手填过就别静默覆盖
    if (drafts.length > 0 && !confirm(t("acc.form.templateOverwrite"))) return;
    setDrafts(
      buildTemplateStages(deployable > 0 ? deployable : budgetCents, refPrice, preset).map(
        draftFromStage,
      ),
    );
    setAmountMode("custom");
  };

  const handleTriggerMode = (mode: TriggerMode) => {
    setTriggerMode(mode);
    setDrafts((prev) =>
      prev.map((draft) => {
        if (mode === "target") {
          const dropPct = parseNumber(draft.dropPct) ?? 0;
          const explicit = parseNumber(draft.targetPrice);
          const target =
            explicit !== null && explicit > 0 ? explicit : Math.round(refPrice * (1 - dropPct / 100) * 10000) / 10000;
          return { ...draft, triggerMode: mode, targetPrice: String(target) };
        }
        const target = parseNumber(draft.targetPrice);
        const dropPct =
          target !== null && target > 0 && refPrice > 0
            ? Math.round(((refPrice - target) / refPrice) * 10000) / 100
            : parseNumber(draft.dropPct) ?? 0;
        return {
          ...draft,
          triggerMode: mode,
          dropPct: String(Math.max(0, Math.min(100, dropPct))),
        };
      }),
    );
  };

  const handleAmountMode = (mode: AmountMode) => {
    setAmountMode(mode);
    if (mode === "custom") return;
    const computed = applyAmountMode(toStages(refPrice), mode, deployable > 0 ? deployable : budgetCents);
    // 用 order 对齐，不用下标：草稿的顺序可能和持久化顺序不同
    const byOrder = new Map(computed.map((stage) => [stage.order, stage]));
    setDrafts((prev) =>
      prev.map((draft) => ({
        ...draft,
        planned: ((byOrder.get(draft.order)?.plannedCents ?? 0) / 100).toFixed(2),
      })),
    );
  };

  const handleAddStage = () => {
    setDrafts((prev) => {
      const last = prev[prev.length - 1];
      const nextDrop = last ? (parseNumber(last.dropPct) ?? 0) + 10 : 0;
      const maxOrder = prev.reduce((max, draft) => Math.max(max, draft.order), 0);
      return [
        ...prev,
        {
          key: `s-new-${Date.now()}`,
          order: maxOrder + 1,
          kind: prev.length === 0 ? "first" : "left",
          triggerMode,
          dropPct: String(Math.min(95, nextDrop)),
          targetPrice: "",
          planned: "0.00",
          requiresConfirm: requireConfirmDefault,
        },
      ];
    });
  };

  const handleRemoveStage = (key: string) => {
    const target = drafts.find((draft) => draft.key === key);
    if (!target) return;
    if (lockedOrders.has(target.order)) {
      new Notice(t("acc.err.brokenPlan"));
      return;
    }
    setDrafts((prev) => prev.filter((draft) => draft.key !== key));
  };

  const buildAdjustments = (stages: AccumulationStage[]): PlanAdjustment[] => {
    if (!existingPlan) return [];
    const result: PlanAdjustment[] = [];
    const date = todayString();
    for (const stage of stages) {
      const before = existingPlan.stages.find((item) => item.order === stage.order);
      if (!before) continue;
      if (before.plannedCents !== stage.plannedCents) {
        result.push({
          date,
          stageOrder: stage.order,
          field: "planned",
          before: formatCents(before.plannedCents),
          after: formatCents(stage.plannedCents),
          note: "",
        });
      }
      if (before.dropPct !== stage.dropPct) {
        result.push({
          date,
          stageOrder: stage.order,
          field: "dropPct",
          before: formatPct(-before.dropPct),
          after: formatPct(-stage.dropPct),
          note: "",
        });
      }
      if ((before.targetPrice ?? 0) !== (stage.targetPrice ?? 0)) {
        result.push({
          date,
          stageOrder: stage.order,
          field: "targetPrice",
          before: before.targetPrice !== undefined ? String(before.targetPrice) : "",
          after: stage.targetPrice !== undefined ? String(stage.targetPrice) : "",
          note: "",
        });
      }
    }
    if (existingPlan.totalBudgetCents !== budgetCents) {
      result.push({
        date,
        stageOrder: 0,
        field: "totalBudget",
        before: formatCents(existingPlan.totalBudgetCents),
        after: formatCents(budgetCents),
        note: "",
      });
    }
    return result;
  };

  const handleSubmit = async () => {
    if (!symbol.trim()) {
      new Notice(t("acc.form.err.symbol"));
      return;
    }
    if (budgetCents <= 0) {
      new Notice(t("acc.form.err.budget"));
      return;
    }

    // 名称 / 参考价留空时先补一次行情：
    // 用户可能填完代码直接点保存，没走到失焦查询。
    let finalName = name.trim();
    let finalRefPrice = refPrice;
    if (!finalName || finalRefPrice <= 0) {
      const fetched = await fetchQuoteName(symbol.trim());
      if (fetched) {
        if (!finalName) {
          finalName = fetched.name;
          setName(fetched.name);
        }
        if (finalRefPrice <= 0) {
          finalRefPrice = fetched.price;
          setReferencePrice(String(fetched.price));
        }
      }
    }
    if (!finalName) {
      new Notice(t("acc.form.err.name"));
      return;
    }
    if (finalRefPrice <= 0) {
      new Notice(t("acc.form.err.refPrice"));
      return;
    }
    if (drafts.length === 0) {
      new Notice(t("acc.form.err.stageEmpty"));
      return;
    }
    if (plannedValues.some((value) => value < 0)) {
      new Notice(t("acc.form.err.stageAmount"));
      return;
    }
    if (overBudget && !confirm(t("acc.form.overBudgetConfirm"))) return;

    const stages = toStages(finalRefPrice);

    try {
      if (existingPlan) {
        await store.updatePlan(
          existingPlan.id,
          {
            name: finalName,
            symbol: symbol.trim(),
            market,
            assetType,
            currency,
            totalBudgetCents: budgetCents,
            referencePrice: finalRefPrice,
            reserveRatio: reserve,
            amountMode,
            requireConfirmDefault,
            logic,
            stages,
          },
          buildAdjustments(stages),
        );
      } else {
        await store.createPlan({
          name: finalName,
          symbol: symbol.trim(),
          market,
          assetType,
          currency,
          createdAt,
          totalBudgetCents: budgetCents,
          referencePrice: finalRefPrice,
          reserveRatio: reserve,
          amountMode,
          requireConfirmDefault,
          logic,
          stages,
        });
      }
      new Notice(t("acc.form.saved"));
      onClose();
    } catch (error) {
      console.error(error);
      new Notice(t("acc.err.saveFailed"));
    }
  };

  return (
    <div className="finance-modal-form finance-acc-form">
      <h2>
        {existingPlan ? t("acc.form.titleEdit") : t("acc.form.titleCreate")}
      </h2>

      <h3 className="finance-acc-form-section">{t("acc.form.section.basic")}</h3>
      <div className="finance-acc-form-grid">
        <label className="finance-field">
          <span className="finance-field-label">{t("acc.form.symbol")}</span>
          <input
            type="text"
            value={symbol}
            placeholder={t("acc.form.symbolPlaceholder")}
            onChange={(event) => handleSymbolChange(event.target.value)}
            onBlur={handleSymbolLookup}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                void handleSymbolLookup();
              }
            }}
          />
          <span className="finance-field-hint">
            {looking ? t("acc.form.symbolLooking") : t("acc.form.symbolHint")}
          </span>
        </label>
        <label className="finance-field">
          <span className="finance-field-label">{t("acc.form.name")}</span>
          <input
            type="text"
            value={name}
            placeholder={t("acc.form.namePlaceholder")}
            onChange={(event) => {
              markTouched("name");
              setName(event.target.value);
            }}
          />
        </label>
        <label className="finance-field">
          <span className="finance-field-label">{t("acc.form.market")}</span>
          <select
            value={market}
            onChange={(event) => {
              markTouched("market");
              setMarket(event.target.value as AccMarket);
            }}
          >
            {MARKETS.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
        </label>
        <label className="finance-field">
          <span className="finance-field-label">{t("acc.form.assetType")}</span>
          <select
            value={assetType}
            onChange={(event) => {
              markTouched("assetType");
              const nextType = event.target.value as AccAssetType;
              setAssetType(nextType);
              if (!presetTouched && drafts.length === 0) {
                setPreset(defaultPresetForAssetType(nextType));
              }
            }}
          >
            {ASSET_TYPES.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
        </label>
        <label className="finance-field">
          <span className="finance-field-label">{t("acc.form.currency")}</span>
          <select
            value={currency}
            onChange={(event) => {
              markTouched("currency");
              setCurrency(event.target.value as AccCurrency);
            }}
          >
            {CURRENCIES.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
        </label>
        <label className="finance-field">
          <span className="finance-field-label">{t("acc.form.createdAt")}</span>
          <input
            type="date"
            value={createdAt}
            onChange={(event) => setCreatedAt(event.target.value)}
          />
        </label>
      </div>

      <h3 className="finance-acc-form-section">{t("acc.form.section.budget")}</h3>
      <div className="finance-acc-form-grid">
        <label className="finance-field">
          <span className="finance-field-label">{t("acc.form.totalBudget")}</span>
          <input
            type="number"
            min="0"
            step="0.01"
            value={totalBudget}
            onChange={(event) => setTotalBudget(event.target.value)}
          />
        </label>
        <label className="finance-field">
          <span className="finance-field-label">{t("acc.form.refPrice")}</span>
          <input
            type="number"
            min="0"
            step="0.001"
            value={referencePrice}
            onChange={(event) => setReferencePrice(event.target.value)}
          />
        </label>
        <label className="finance-field">
          <span className="finance-field-label">{t("acc.form.reserveRatio")}</span>
          <input
            type="number"
            min="0"
            max="100"
            step="1"
            value={reserveRatio}
            onChange={(event) => setReserveRatio(event.target.value)}
          />
        </label>
      </div>

      <div className="finance-acc-budget">
        <span>
          {t("acc.form.deployable")} <strong>{formatCents(deployable)}</strong>
        </span>
        <span>
          {t("acc.form.allocated")} <strong>{formatCents(allocated)}</strong>
        </span>
        <span className={unallocated < 0 ? "finance-down" : undefined}>
          {t("acc.form.unallocated")} <strong>{formatCents(unallocated)}</strong>
        </span>
      </div>
      {overBudget ? (
        <p className="finance-acc-warning">{t("acc.warning.overBudget")}</p>
      ) : null}

      {premiumHigh && premium ? (
        <p className="finance-acc-warning">
          <Icon name="alert-triangle" />
          <span>
            {t("acc.form.premiumWarn", {
              pct: formatPercent(premium.premium),
              threshold: ETF_PREMIUM_WARN_PCT,
              date: premium.updatedAt.slice(0, 10),
            })}
          </span>
        </p>
      ) : null}

      <h3 className="finance-acc-form-section">{t("acc.form.section.strategy")}</h3>
      <div className="finance-acc-form-grid">
        <label className="finance-field">
          <span className="finance-field-label">{t("acc.form.triggerMode")}</span>
          <select
            value={triggerMode}
            onChange={(event) => handleTriggerMode(event.target.value as TriggerMode)}
          >
            <option value="drop">{t("acc.stage.mode.drop")}</option>
            <option value="target">{t("acc.stage.mode.target")}</option>
          </select>
        </label>
        <label className="finance-field">
          <span className="finance-field-label">{t("acc.form.amountMode")}</span>
          <select
            value={amountMode}
            onChange={(event) => handleAmountMode(event.target.value as AmountMode)}
          >
            {AMOUNT_MODES.map((value) => (
              <option key={value} value={value}>
                {t(
                  value === "fixed"
                    ? "acc.form.amountMode.fixed"
                    : value === "ladder"
                      ? "acc.form.amountMode.ladder"
                      : "acc.form.amountMode.custom",
                )}
              </option>
            ))}
          </select>
        </label>
        <label className="finance-field finance-field-check">
          <span className="finance-field-label">{t("acc.form.requireConfirm")}</span>
          <input
            type="checkbox"
            checked={requireConfirmDefault}
            onChange={(event) => setRequireConfirmDefault(event.target.checked)}
          />
        </label>
      </div>

      <div className="finance-acc-stage-toolbar">
        <span className="finance-acc-muted finance-acc-stage-hint">
          {preset === "broad"
            ? t("acc.template.hint.broad")
            : t("acc.template.hint.dividend")}
        </span>
        <span className="finance-acc-head-actions">
          <select
            className="finance-acc-preset-select"
            aria-label={t("acc.form.templatePreset")}
            title={t("acc.form.templatePreset")}
            value={preset}
            onChange={(event) => {
              setPreset(event.target.value as TemplatePresetId);
              setPresetTouched(true);
            }}
          >
            <option value="broad">{t("acc.template.broad")}</option>
            <option value="dividend">{t("acc.template.dividend")}</option>
          </select>
          <button className="finance-btn" onClick={handleTemplate}>
            <Icon name="wand-2" />
            <span className="finance-btn-label">{t("acc.form.template")}</span>
          </button>
          <button className="finance-btn" onClick={handleAddStage}>
            <Icon name="plus" />
            <span className="finance-btn-label">{t("acc.form.stage.add")}</span>
          </button>
        </span>
      </div>

      <div className="finance-acc-stage-editor">
        {drafts.length === 0 ? (
          /* 空表头比空列表更让人困惑：直接说清楚下一步做什么 */
          <p className="finance-empty finance-acc-stage-empty">
            {t("acc.form.stage.empty")}
          </p>
        ) : (
          <>
            <div className="finance-acc-stage-editor-head">
              <span>#</span>
              <span>{t("acc.form.stage.drop")}</span>
              <span>{t("acc.form.stage.target")}</span>
              <span>{t("acc.form.stage.planned")}</span>
              <span>{t("acc.form.stageRatio")}</span>
              <span></span>
            </div>
            {[...drafts]
              .sort((a, b) => a.order - b.order)
              .map((draft) => {
                const locked = lockedOrders.has(draft.order);
                const planned = parseMoneyToCents(draft.planned) ?? 0;
                const ratio = deployable > 0 ? (planned / deployable) * 100 : 0;
                const preview = computeTriggerPrice({
                  order: draft.order,
                  label: "",
                  kind: draft.kind,
                  triggerMode: draft.triggerMode,
                  anchorPrice: refPrice,
                  dropPct: parseNumber(draft.dropPct) ?? 0,
                  targetPrice: parseNumber(draft.targetPrice) ?? undefined,
                  plannedCents: planned,
                  requiresConfirm: draft.requiresConfirm,
                });
                return (
                  <div
                    className="finance-acc-stage-editor-row"
                    key={draft.key}
                    data-locked={locked ? "true" : undefined}
                  >
                    <span className="finance-acc-stage-order">
                      {draft.order}
                      <span className="finance-acc-muted">
                        {" "}
                        {t("acc.stage.col.trigger")} {preview > 0 ? formatPrice(preview) : "—"}
                      </span>
                    </span>
                    <input
                      type="number"
                      step="0.5"
                      disabled={locked}
                      value={draft.dropPct}
                      onChange={(event) => patchDraft(draft.key, { dropPct: event.target.value })}
                    />
                    <input
                      type="number"
                      step="0.001"
                      disabled={locked}
                      value={draft.targetPrice}
                      placeholder="—"
                      onChange={(event) =>
                        patchDraft(draft.key, { targetPrice: event.target.value })
                      }
                    />
                    <input
                      type="number"
                      step="0.01"
                      disabled={locked}
                      value={draft.planned}
                      onChange={(event) => patchDraft(draft.key, { planned: event.target.value })}
                    />
                    <span className="finance-acc-stage-preview">
                      {formatPctPlain(ratio, 1)}
                    </span>
                    <button
                      className="finance-btn-small"
                      disabled={locked}
                      onClick={() => handleRemoveStage(draft.key)}
                      title={t("acc.form.stage.remove")}
                    >
                      <Icon name="trash-2" />
                    </button>
                  </div>
                );
              })}
          </>
        )}
      </div>

      <h3 className="finance-acc-form-section">{t("acc.form.section.text")}</h3>
      <label className="finance-field">
        <span className="finance-field-label">{t("acc.form.logic")}</span>
        <textarea rows={4} value={logic} onChange={(event) => setLogic(event.target.value)} />
      </label>

      <div className="finance-acc-form-actions">
        <button className="finance-btn" onClick={onClose}>
          {t("acc.form.cancel")}
        </button>
        <button className="finance-btn finance-btn-cta" onClick={handleSubmit}>
          {t("acc.form.save")}
        </button>
      </div>
    </div>
  );
}
