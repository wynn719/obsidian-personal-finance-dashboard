import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useFinanceData } from "./hooks/use-finance-data";
import { useDashboardPeriod } from "./hooks/use-dashboard-period";
import { Icon } from "./infra/icon";
import { CardHeader, CardIconButton } from "./components/common/card-header";
import { PieChart, BarChart, TotalAssetsChart } from "./infra/chart";
import { HoldingsTreemapChart } from "./infra/holdings-chart";
import { HoldingsManageActions } from "./components/holdings-manage";
import { useQuoteRefresh } from "./hooks/use-quote-refresh";
import { LayoutProvider, useLayout } from "./infra/responsive";
import { Masonry } from "./infra/masonry";
import { Header, HomeHeader, DashboardAction } from "./components/header";
import { MobileActionFab } from "./components/action-fab";
import { SideNav } from "./components/side-nav";
import { Tabs } from "./components/tabs";
import {
  PeriodMetricsCard,
  TotalAssetsCard,
} from "./components/metric-cards";
import { IndexSignalSection } from "./components/index-signal";
import { MarketTurnoverSection } from "./components/market-turnover";
import { DividendYieldSection } from "./components/dividend-yield";
import { EtfPremiumSection } from "./components/etf-premium";
import { HoldingTrackerSection } from "./components/holding-tracker";
import { AssetAllocationTable } from "./components/asset-allocation";
import { MonthlyOverviewTable } from "./components/monthly-overview";
import { DividendSummaryTable } from "./components/dividend-summary";
import { CashFlowDetailsTable } from "./components/cash-flow-details";
import { RecurringExpensesSection } from "./components/recurring-expenses";
import { CheckinHeatmapSection } from "./components/checkin-heatmap";
import { AccumulationCard } from "./components/accumulation/accumulation-card";
import { AccumulationModule, type AccScreen } from "./components/accumulation/accumulation-module";
import type { PlanListFilter, PlanSortKey } from "../accumulation/types";
import { FormPage } from "./forms/form-page";
import {
  financeFormTitle,
  renderFinanceForm,
  type FinanceFormDeps,
  type FinanceFormSpec,
} from "./forms/form-registry";
import { t } from "../i18n";
import { tabDomId, tabPanelDomId } from "./infra/tab-a11y";
import { autoRefreshAll } from "../use-cases/refresh-market-data";
import { deleteCashFlow } from "../use-cases/cash-flow";
import { deleteMonth } from "../use-cases/month";
import { deleteRecurringExpense } from "../use-cases/recurring-expense";
import { runCommand } from "./command-feedback";
import { defaultDateInRange } from "../domain/period";
import { getCurrentDate } from "../shared/dates";
import { formatClockTime } from "../shared/format";
import type { DataStore } from "../storage/finance-repository";
import type { FinanceCalculator } from "../domain/calculator";
import type { FinanceSettings } from "../domain/models";
import type { AccumulationStore } from "../accumulation/store";
import type { CheckinStore } from "../storage/checkins-store";

function ChartContainer({
  icon,
  title,
  children,
}: {
  icon: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="finance-section finance-chart-container">
      <CardHeader icon={icon} title={title} />
      {children}
    </div>
  );
}

type FinanceTab = "home" | "workbench" | "assets";

/**
 * 二级页栈的一层：表单，或建仓的列表 / 详情。
 *
 * 两者共用同一个栈、同一套 FormPage 外壳与滚动还原，Esc / 返回按钮
 * 一律弹栈 —— 不再为建仓另开一套 list/detail 状态机。
 */
type FinancePage = FinanceFormSpec | { kind: "acc"; screen: AccScreen };

function isAccPage(
  page: FinancePage,
): page is { kind: "acc"; screen: AccScreen } {
  return page.kind === "acc";
}

const TAB_STORAGE_KEY = "finance-dashboard:active-tab";

/**
 * 每个仪表盘实例一个前缀。
 *
 * 不用 Preact 的 useId：它的编号在多个 root 下可能从同一组计数重新开始，
 * 而同一个 document 里可能同时开多个 leaf；模块级自增能保证不重复，
 * 且 id 稳定、可读（finance-1 / finance-2）。
 */
let dashboardIdSeq = 0;
function nextDashboardId(): string {
  dashboardIdSeq += 1;
  return `finance-${dashboardIdSeq}`;
}

/** 读取上次停留的 tab；读不到（首次 / 存储不可用）就落在主页 */
function readStoredTab(): FinanceTab {
  try {
    const stored = window.localStorage.getItem(TAB_STORAGE_KEY);
    return stored === "workbench" || stored === "assets" || stored === "home"
      ? stored
      : "home";
  } catch {
    return "home";
  }
}

function FinanceAppContent({
  container,
  store,
  calculator,
  settings,
  onFormHandlerReady,
  accumulationStore,
  checkinStore,
}: FinanceAppProps) {
  const { layout } = useLayout();
  // 同一个 DOM 里可能同时存在多个仪表盘 leaf；模块级自增前缀避免 id 冲突。
  const [tabIdPrefix] = useState(nextDashboardId);
  // 只有 mobile 用吸顶 top bar；compact / full 共用左侧图标栏（没有第三种胶囊态）
  const isRail = layout !== "mobile";
  const { currentMonth } = useFinanceData(store);
  // 资产配置 tab 的周期选择器：整页共用，切 tab 也不会丢
  const period = useDashboardPeriod(store, currentMonth);
  const { range } = period;
  const [maskNumbers, setMaskNumbers] = useState(false);
  const [tab, setTab] = useState<FinanceTab>(readStoredTab);
  // 二级页栈：只增删不改写，返回即弹栈，底层页面状态因此原样保留
  const [pageStack, setPageStack] = useState<FinancePage[]>([]);
  // 建仓列表的筛选 / 排序放在栈外：进详情、换 tab 都不丢
  const [accFilter, setAccFilter] = useState<PlanListFilter>({
    market: "all",
    assetType: "all",
    status: "all",
  });
  const [accSortKey, setAccSortKey] = useState<PlanSortKey>("nextTrigger");
  const { refreshing, refreshQuotes } = useQuoteRefresh(store);
  // 每一层二级页进入时的 scrollTop；弹栈时逐层还原（持仓管理 → 单条编辑也适用）
  const scrollStackRef = useRef<number[]>([]);
  const scrollRestoreRef = useRef<number | null>(null);
  const prevStackLenRef = useRef(0);
  // 大屏右侧滚动容器；表单页自己的滚动容器
  const mainScrollRef = useRef<HTMLDivElement>(null);
  const formScrollRef = useRef<HTMLDivElement>(null);

  /** 当前真正持有滚动位置的元素：表单页 → 大屏右侧主区 → 根容器 */
  const getActiveScroller = useCallback((): HTMLElement => {
    if (isRail) {
      if (formScrollRef.current) return formScrollRef.current;
      if (mainScrollRef.current) return mainScrollRef.current;
    }
    return container;
  }, [container, isRail]);

  // 全端统一的二层页入口：不再按 mobile / desktop 分流。
  // 关键：scrollTop 必须在 setState 之前同步取。等 React 提交后再读，
  // 页面已被二级页替换、容器高度变小，浏览器早就把 scrollTop 夹成 0 了。
  const pushPage = useCallback(
    (page: FinancePage, scrollTop?: number) => {
      scrollStackRef.current.push(scrollTop ?? getActiveScroller().scrollTop);
      setPageStack((prev) => [...prev, page]);
    },
    [getActiveScroller],
  );

  /** 命令面板等外部入口送进来的表单：与页面内入口压同一个栈 */
  const requestForm = useCallback(
    (spec: FinanceFormSpec) => pushPage(spec),
    [pushPage],
  );

  const closePage = useCallback(() => {
    const top = scrollStackRef.current.pop();
    if (top !== undefined) scrollRestoreRef.current = top;
    setPageStack((prev) => prev.slice(0, -1));
  }, []);

  // 进场滚到顶；弹栈后在绘制前恢复上一层的位置。
  // 用 layout effect 避免先闪一下顶部再跳回去。
  useLayoutEffect(() => {
    const len = pageStack.length;
    const prevLen = prevStackLenRef.current;
    prevStackLenRef.current = len;

    if (len > prevLen) {
      container.scrollTop = 0;
      if (formScrollRef.current) formScrollRef.current.scrollTop = 0;
      return;
    }
    if (len >= prevLen) return;

    const top = scrollRestoreRef.current;
    scrollRestoreRef.current = null;
    if (top === null) return;
    const scroller = getActiveScroller();
    scroller.scrollTop = top;

    // 图表 / masonry 可能在下一次绘制后才把高度补全；如果第一次被夹住，
    // 下一帧再补一次（deps 变化时 cleanup 会取消，不会跟新页面抢滚动）。
    const raf = window.requestAnimationFrame(() => {
      if (prevStackLenRef.current !== len) return;
      if (
        Math.abs(scroller.scrollTop - top) > 1 &&
        scroller.scrollHeight - scroller.clientHeight >= top
      ) {
        scroller.scrollTop = top;
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, [container, pageStack.length, getActiveScroller]);

  // 命令面板等外部入口通过 ItemView 注入的 handler 进入同一个栈
  useEffect(() => {
    onFormHandlerReady?.(requestForm);
    return () => onFormHandlerReady?.(null);
  }, [onFormHandlerReady, requestForm]);

  const formDeps = useMemo<FinanceFormDeps>(
    () => ({
      store,
      calculator,
      settings,
      accumulationStore,
      openForm: requestForm,
    }),
    [store, calculator, settings, accumulationStore, requestForm],
  );

  // 打开视图时把所有需要远程拉取的数据各拉一遍：
  // 年线信号 / TTM 股息率 / ETF 溢价 / 持仓行情。
  // 5 分钟内重复打开不会重复请求；失败只写日志，页面继续用缓存值。
  useEffect(() => {
    void autoRefreshAll(store);
  }, [store]);

  const changeTab = (next: FinanceTab) => {
    setTab(next);
    // 大屏右侧是独立滚动容器：切 tab 回到顶部，避免落在上一页的中段
    if (mainScrollRef.current) mainScrollRef.current.scrollTop = 0;
    try {
      window.localStorage.setItem(TAB_STORAGE_KEY, next);
    } catch {
      // 存储不可用不影响切换本身
    }
  };

  // 派生数据全部来自 FinanceCalculator：组件只消费结果，不再自己算。
  const metrics = calculator.getPeriodMetrics(range);
  const asOfMonth = metrics.asOfMonth;

  // 主页时点数据：全局最新快照，不跟随资产配置 tab 的周期。
  const home = calculator.getHomeView(settings.targetAllocations, currentMonth);
  const homeMonth = home.month;
  const homeMetrics = home.metrics;
  const homeAllocRows = home.allocation;
  const homeDefaultMonth = home.month;

  const overviewRows = calculator.getMonthlyOverview(settings, range);
  const allCategories = calculator.getAllCategoriesForRange(range);
  const cashFlowData = calculator.getMonthlyCashFlowForRange(range);
  const totalAssetsData = calculator.getMonthlyTotalAssetsForRange(range);
  const { rows: dividendRows, grandTotal } =
    calculator.getDividendSummaryForRange(range);
  const cashFlowRecords = calculator.getCashFlowRecordsForRange(range);
  // 经常性支出：规则存 Misc.md，这里按当前周期展开成每次扣款
  const { rows: recurringRows, periodTotal: recurringPeriodTotal } =
    calculator.getRecurringView(range, getCurrentDate());
  const defaultPeriodDate = defaultDateInRange(range, getCurrentDate());

  // 页头 / FAB 共用同一份动作定义：桌面按现有顺序，移动端 FAB 把遮罩排到最后。
  // 回调与默认值全部沿用改造前的逻辑，只换入口形态。
  const maskAction: DashboardAction = {
    key: "mask",
    icon: maskNumbers ? "eye-off" : "eye",
    label: maskNumbers
      ? t("dashboard.btn.showNumbers")
      : t("dashboard.btn.hideNumbers"),
    onSelect: () => setMaskNumbers((value) => !value),
    active: maskNumbers,
    toggle: true,
    utility: true,
  };

  const homeActions: DashboardAction[] = [
    maskAction,
    {
      key: "snapshot",
      icon: "bar-chart-3",
      label: t("dashboard.btn.addSnapshot"),
      onSelect: () =>
        requestForm({ kind: "snapshot", defaultMonth: homeDefaultMonth }),
    },
    {
      key: "holdings",
      icon: "pie-chart",
      label: t("dashboard.btn.editHoldings"),
      onSelect: () => requestForm({ kind: "holdings" }),
    },
  ];

  const assetActions: DashboardAction[] = [
    maskAction,
    {
      key: "snapshot",
      icon: "bar-chart-3",
      label: t("dashboard.btn.addSnapshot"),
      onSelect: () =>
        requestForm({ kind: "snapshot", defaultMonth: range.end }),
    },
    {
      key: "cashflow",
      icon: "banknote",
      label: t("dashboard.btn.addCashFlow"),
      onSelect: () =>
        requestForm({
          kind: "cashflow",
          defaultType: "income",
          defaultDate: defaultPeriodDate,
        }),
    },
    {
      key: "dividend",
      icon: "target",
      label: t("dashboard.btn.addDividend"),
      onSelect: () =>
        requestForm({
          kind: "dividend",
          defaultDate: defaultPeriodDate,
        }),
    },
  ];

  // 持仓数据（非年度，Misc.md）；市值与占比统一由 calculator 按人民币口径算好
  const holdingsView = calculator.getHoldingsView("CNY");
  const holdings = holdingsView.rows.map((row) => row.holding);
  // 持仓明细页操作栏里的「更新于」：取最近一次成功的行情刷新时间
  const lastQuoteTime = holdings
    .map((holding) => holding.quoteTime)
    .filter((time): time is string => Boolean(time))
    .sort()
    .pop();

  const handleEditMonth = (month: string) => {
    const snap = store.getSnapshotByMonth(month);
    if (snap) requestForm({ kind: "snapshot", snapshot: snap });
  };
  const handleDeleteMonth = async (month: string) => {
    await runCommand(deleteMonth(store, month));
  };
  const handleDeleteCashFlow = async (id: string) => {
    await runCommand(deleteCashFlow(store, id));
  };

  /** 卡片直接点某条计划：先垫一层列表，返回时落在列表（沿用原下钻路径） */
  const openAccPlanFromCard = (planId: string) => {
    pushPage({ kind: "acc", screen: { kind: "list" } });
    pushPage({ kind: "acc", screen: { kind: "detail", planId } }, 0);
  };

  const activePage = pageStack[pageStack.length - 1] ?? null;

  // Esc 统一返回：二级页一律弹一栈（建仓详情 → 列表 → 工作台就是连弹两栈）
  useEffect(() => {
    if (!activePage) return;

    const doc = container.ownerDocument;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.isComposing) return;
      // 菜单 / 弹窗 / 建议列表等浮层打开时，Esc 先交给它们自己处理
      if (
        doc.querySelector(
          ".modal-container, .menu, .prompt, .suggestion-container",
        )
      ) {
        return;
      }

      event.preventDefault();
      event.stopPropagation();
      closePage();
    };

    // 捕获阶段监听：Obsidian 自己也监听 Esc（用于聚焦叶子），需要先一步拿到
    doc.addEventListener("keydown", onKeyDown, true);
    return () => doc.removeEventListener("keydown", onKeyDown, true);
  }, [activePage, closePage, container]);

  const tabItems = [
    { key: "home", label: t("tab.home"), icon: "home" },
    { key: "workbench", label: t("tab.workbench"), icon: "layout-grid" },
    { key: "assets", label: t("tab.assets"), icon: "pie-chart" },
  ];

  // 二级页打开时整页让给这一层：返回工具条就是这一页的导航，避免误切 tab。
  // 大屏下外层是固定高度的滚动容器，长页在右侧容器内滚动。
  // 表单与建仓列表 / 详情走同一个分支，外壳统一由 FormPage 提供。
  if (activePage) {
    // 持仓明细把刷新 / 新增放进标题右侧；其余二级页沿用无动作的工具条。
    // 「更新于」是次要信息，走 FormPage 的 meta 槽，不混进按钮簇。
    const pageActions =
      !isAccPage(activePage) && activePage.kind === "holdings" ? (
        <HoldingsManageActions
          refreshing={refreshing}
          onRefresh={refreshQuotes}
          onAddHolding={() => requestForm({ kind: "holding" })}
        />
      ) : null;
    const pageMeta =
      !isAccPage(activePage) && activePage.kind === "holdings" && lastQuoteTime
        ? t("holdings.quoteUpdatedAt", {
            time: formatClockTime(lastQuoteTime),
          })
        : null;

    return (
      <div
        key="finance-page-scroll"
        className="finance-page-scroll"
        ref={formScrollRef}
      >
        {isAccPage(activePage) ? (
          <AccumulationModule
            store={accumulationStore}
            screen={activePage.screen}
            maskNumbers={maskNumbers}
            premiums={store.getEtfPremiums()}
            holdings={holdings}
            fxReferenceRates={settings.fxReferenceRates}
            filter={accFilter}
            sortKey={accSortKey}
            onFilterChange={setAccFilter}
            onSortChange={setAccSortKey}
            onOpenPlan={(planId) =>
              pushPage({ kind: "acc", screen: { kind: "detail", planId } })
            }
            onBack={closePage}
            onEditPlan={(plan) =>
              requestForm({ kind: "accumulation-plan", plan })
            }
            onOpenTrade={(planId, trade) =>
              requestForm({ kind: "accumulation-trade", planId, trade })
            }
            onCreate={() => requestForm({ kind: "accumulation-plan" })}
          />
        ) : (
          <FormPage
            title={financeFormTitle(activePage)}
            onBack={closePage}
            meta={pageMeta}
            actions={pageActions}
          >
            {renderFinanceForm(activePage, formDeps, closePage)}
          </FormPage>
        )}
      </div>
    );
  }

  // 移动端把两张市场信号卡收进同一行；桌面 / compact 仍作为瀑布流的两张独立卡片
  const marketSignals = (
    <>
      <IndexSignalSection store={store} />
      <EtfPremiumSection store={store} />
    </>
  );

  return (
    <div key="finance-shell" className="finance-shell">
      {/* 导航只渲染一套：compact / full 用左侧图标栏，mobile 用吸顶 top bar。
          不再靠 CSS 同时挂两套再 display:none，避免 DOM 里出现两个 nav。 */}
      {isRail ? (
        <SideNav
          value={tab}
          onChange={(next) => changeTab(next as FinanceTab)}
          items={tabItems}
          idPrefix={tabIdPrefix}
        />
      ) : null}
      <div className="finance-shell-main" ref={mainScrollRef}>
        {isRail ? null : (
          <Tabs
            value={tab}
            onChange={(next) => changeTab(next as FinanceTab)}
            items={tabItems}
            idPrefix={tabIdPrefix}
          />
        )}
        {/* 主页：不随统计周期变化的时点数据 + 当前持仓 */}
        {tab === "home" ? (
          <div
            className="finance-tab-panel"
            role="tabpanel"
            id={tabPanelDomId(tabIdPrefix, "home")}
            aria-labelledby={tabDomId(tabIdPrefix, "home")}
          >
            <div className="finance-home-panel">
              <HomeHeader actions={homeActions} />
              <Masonry maxCols={3}>
                <TotalAssetsCard
                  metrics={homeMetrics}
                  maskNumbers={maskNumbers}
                />
                <AssetAllocationTable
                  rows={homeAllocRows}
                  asOfMonth={homeMetrics.asOfMonth}
                  maskNumbers={maskNumbers}
                />
                <ChartContainer
                  icon="pie-chart"
                  title={t("chart.assetDistribution")}
                >
                  <PieChart
                    snapshot={home.snapshot}
                    maskNumbers={maskNumbers}
                  />
                </ChartContainer>
                <div
                  className="finance-section finance-chart-container finance-holdings-chart"
                  data-span="2"
                >
                  <CardHeader
                    icon="pie-chart"
                    title={t("holdings.chartTitle")}
                    meta={t("holdings.current")}
                    actions={
                      holdings.length > 0 ? (
                        <CardIconButton
                          icon="refresh-cw"
                          label={t("holdings.btn.refreshQuotes")}
                          onClick={refreshQuotes}
                          disabled={refreshing}
                          spinning={refreshing}
                        />
                      ) : null
                    }
                  />
                  {holdings.length > 0 ? (
                    <HoldingsTreemapChart
                      view={holdingsView}
                      maskNumbers={maskNumbers}
                      onEditHolding={(holding) =>
                        requestForm({ kind: "holding", holding })
                      }
                    />
                  ) : (
                    <div className="finance-holdings-empty">
                      <p className="finance-empty">{t("holdings.empty")}</p>
                      <button
                        className="finance-btn finance-btn-cta finance-holdings-cta"
                        onClick={() => requestForm({ kind: "holdings" })}
                      >
                        <Icon name="plus" />
                        <span className="finance-btn-label">
                          {t("holdings.btn.addHolding")}
                        </span>
                      </button>
                    </div>
                  )}
                </div>
              </Masonry>
            </div>
          </div>
        ) : null}

        {/* 工作台：红利低波信号 + 美股溢价监控置顶（打开工作台先看两个监控），
            其后是建仓卡 + 持仓跟踪 + 高股息。顺序即瀑布流顺序，改这里即可换位。
            常驻挂载、靠 CSS 隐藏 —— 切回时不丢各卡的筛选/展开状态。
            点建仓卡进入的是二级页栈的一层，和其它下钻页面同一套外壳与返回。 */}
        <div
          className="finance-tab-panel"
          role="tabpanel"
          id={tabPanelDomId(tabIdPrefix, "workbench")}
          aria-labelledby={tabDomId(tabIdPrefix, "workbench")}
          data-active={tab === "workbench"}
        >
          <Masonry maxCols={3}>
            <CheckinHeatmapSection store={checkinStore} />
            {layout === "mobile" ? (
              <div className="finance-market-pair">{marketSignals}</div>
            ) : (
              marketSignals
            )}
            <MarketTurnoverSection
              store={store}
              active={tab === "workbench"}
            />
            <AccumulationCard
              store={accumulationStore}
              maskNumbers={maskNumbers}
              holdings={holdings}
              fxReferenceRates={settings.fxReferenceRates}
              onOpenAll={() =>
                pushPage({ kind: "acc", screen: { kind: "list" } })
              }
              onOpenPlan={openAccPlanFromCard}
              onCreate={() => requestForm({ kind: "accumulation-plan" })}
            />
            <HoldingTrackerSection
              store={store}
              maskNumbers={maskNumbers}
              onEditHoldings={() => requestForm({ kind: "holdings" })}
            />
            <DividendYieldSection store={store} maskNumbers={maskNumbers} />
          </Masonry>
        </div>

        {/* 资产配置：条件渲染而非隐藏 —— 三张 Chart 在 display:none 容器里会以
            0 宽初始化，切回来未必能自动 resize，重建更稳妥。
            周期选择器留在面板内；操作按钮桌面在页头，移动端收进右下角 FAB。 */}
        {tab === "assets" ? (
          <div
            className="finance-tab-panel"
            role="tabpanel"
            id={tabPanelDomId(tabIdPrefix, "assets")}
            aria-labelledby={tabDomId(tabIdPrefix, "assets")}
          >
            <Header
              period={period}
              asOfMonth={asOfMonth}
              actions={assetActions}
            />

            {/* 桌面瀑布流：周期指标带占两栏，其余卡片按高度自动分配列；
                两张宽表（月度总览 / 现金流）列数太多，放在瀑布流下方整行铺满。 */}
            <Masonry maxCols={3}>
              <PeriodMetricsCard metrics={metrics} maskNumbers={maskNumbers} />
              <DividendSummaryTable
                periodLabel={period.rangeLabel}
                rows={dividendRows}
                grandTotal={grandTotal}
                maskNumbers={maskNumbers}
              />
              <ChartContainer
                icon="bar-chart-3"
                title={t("chart.monthlyIncomeVsExpense")}
              >
                <BarChart data={cashFlowData} maskNumbers={maskNumbers} />
              </ChartContainer>
              <ChartContainer
                icon="line-chart"
                title={t("chart.monthlyTotalAssets")}
              >
                <TotalAssetsChart
                  data={totalAssetsData}
                  maskNumbers={maskNumbers}
                />
              </ChartContainer>
            </Masonry>

            <MonthlyOverviewTable
              rows={overviewRows}
              allCategories={allCategories}
              maskNumbers={maskNumbers}
              onEditMonth={handleEditMonth}
              onDeleteMonth={handleDeleteMonth}
            />

            <RecurringExpensesSection
              rows={recurringRows}
              periodTotal={recurringPeriodTotal}
              maskNumbers={maskNumbers}
              onAdd={() => requestForm({ kind: "recurring" })}
              onEdit={(rule) => requestForm({ kind: "recurring", rule })}
              onDelete={async (id) => {
                await runCommand(deleteRecurringExpense(store, id));
              }}
            />

            <CashFlowDetailsTable
              records={cashFlowRecords}
              maskNumbers={maskNumbers}
              showRecurringHint={recurringRows.length > 0}
              onEdit={(record) => requestForm({ kind: "cashflow", record })}
              onDelete={handleDeleteCashFlow}
            />
          </div>
        ) : null}
      </div>

      {/* 移动端：主页 / 资产配置的页头操作收进右下角 FAB。
          桌面 / 紧凑布局仍走页头图标按钮；工作台不提供这组全局操作。
          key={tab} 保证切 tab 时收起菜单并重置焦点。 */}
      {layout === "mobile" && (tab === "home" || tab === "assets") ? (
        <MobileActionFab
          key={tab}
          actions={tab === "home" ? homeActions : assetActions}
        />
      ) : null}
    </div>
  );
}

/**
 * 响应式外壳：LayoutProvider 负责测量仪表盘容器宽度并下发 data-layout。
 * 表单页必须挂在 Provider 内部，才能和列表/详情一样消费同一套布局模式。
 */
export function FinanceApp(props: FinanceAppProps) {
  return (
    <LayoutProvider container={props.container}>
      <FinanceAppContent {...props} />
    </LayoutProvider>
  );
}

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
  /** 热力记录（工作台热力图） */
  checkinStore: CheckinStore;
}
