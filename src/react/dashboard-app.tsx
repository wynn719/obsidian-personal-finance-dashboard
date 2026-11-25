import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useFinanceData } from "./use-finance-data";
import { useDashboardPeriod } from "./hooks/use-dashboard-period";
import { Icon } from "./icon";
import { CardHeader, CardIconButton } from "./components/card-header";
import { PieChart, BarChart, TotalAssetsChart } from "./chart";
import { HoldingsTreemapChart } from "./holdings-chart";
import { useQuoteRefresh } from "./hooks/use-quote-refresh";
import { LayoutProvider, useLayout } from "./responsive";
import { Masonry } from "./masonry";
import { Header, HomeHeader } from "./components/header";
import { MobileActionFab } from "./components/action-fab";
import { SideNav } from "./components/side-nav";
import { Tabs } from "./components/tabs";
import {
  PeriodMetricsCard,
  TotalAssetsCard,
} from "./components/metric-cards";
import { IndexSignalSection } from "./components/index-signal";
import { DividendYieldSection } from "./components/dividend-yield";
import { EtfPremiumSection } from "./components/etf-premium";
import { HoldingTrackerSection } from "./components/holding-tracker";
import { AssetAllocationTable } from "./components/asset-allocation";
import { MonthlyOverviewTable } from "./components/monthly-overview";
import { DividendSummaryTable } from "./components/dividend-summary";
import { CashFlowDetailsTable } from "./components/cash-flow-details";
import { RecurringExpensesSection } from "./components/recurring-expenses";
import { AccumulationCard } from "./components/accumulation/accumulation-card";
import { AccumulationModule, type AccScreen } from "./components/accumulation/accumulation-module";
import { FormPage } from "./forms/form-page";
import {
  financeFormTitle,
  renderFinanceForm,
  type FinanceFormDeps,
  type FinanceFormSpec,
} from "./forms/form-registry";
import { t } from "../i18n";
import { tabDomId, tabPanelDomId } from "./tab-a11y";
import { autoRefreshAll } from "../market-refresh";
import { defaultDateInRange } from "../period";
import { buildRecurringRows } from "../recurring";
import { getCurrentDate } from "../utils";
import type { DashboardAction, FinanceAppProps } from "./types";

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
  // 工作台内的视图栈：null = 市场信号瀑布流；否则是建仓视图（list / detail）
  const [accScreen, setAccScreen] = useState<AccScreen | null>(null);
  // 表单二级页栈：只增删不改写，返回即弹栈，底层页面状态因此原样保留
  const [formStack, setFormStack] = useState<FinanceFormSpec[]>([]);
  const { refreshing, refreshQuotes } = useQuoteRefresh(store);
  // 每一层二级页进入时的 scrollTop；弹栈时逐层还原（持仓管理 → 单条编辑也适用）
  const scrollStackRef = useRef<number[]>([]);
  const scrollRestoreRef = useRef<number | null>(null);
  const prevFormLenRef = useRef(0);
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

  // 全端统一的表单入口：不再按 mobile / desktop 分流。
  // 关键：scrollTop 必须在 setState 之前同步取。等 React 提交后再读，
  // 仪表盘已被二级页替换、容器高度变小，浏览器早就把 scrollTop 夹成 0 了。
  const requestForm = useCallback(
    (spec: FinanceFormSpec) => {
      scrollStackRef.current.push(getActiveScroller().scrollTop);
      setFormStack((prev) => [...prev, spec]);
    },
    [getActiveScroller],
  );

  const closeForm = useCallback(() => {
    const top = scrollStackRef.current.pop();
    if (top !== undefined) scrollRestoreRef.current = top;
    setFormStack((prev) => prev.slice(0, -1));
  }, []);

  // 进场滚到顶；弹栈后在绘制前恢复上一层的位置。
  // 用 layout effect 避免先闪一下顶部再跳回去。
  useLayoutEffect(() => {
    const len = formStack.length;
    const prevLen = prevFormLenRef.current;
    prevFormLenRef.current = len;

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
      if (prevFormLenRef.current !== len) return;
      if (
        Math.abs(scroller.scrollTop - top) > 1 &&
        scroller.scrollHeight - scroller.clientHeight >= top
      ) {
        scroller.scrollTop = top;
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, [container, formStack.length, getActiveScroller]);

  // 命令面板等外部入口通过 ItemView 注入的 handler 进入同一个栈
  useEffect(() => {
    onFormHandlerReady?.(requestForm);
    return () => onFormHandlerReady?.(null);
  }, [onFormHandlerReady, requestForm]);

  const formDeps = useMemo<FinanceFormDeps>(
    () => ({
      store,
      settings,
      accumulationStore,
      openForm: requestForm,
    }),
    [store, settings, accumulationStore, requestForm],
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

  // 派生数据（每次 store / 周期变化触发重渲染时重算）
  // 资产配置 tab 只保留按区间汇总的指标；时点数据已迁到主页。
  const metrics = calculator.getPeriodMetrics(range);
  const asOfMonth = metrics.asOfMonth;

  // 主页时点数据：全局最新快照，不跟随资产配置 tab 的周期。
  const allSnapshots = store.getAllSnapshots();
  const latestSnapshot = allSnapshots[allSnapshots.length - 1];
  const homeMonth = latestSnapshot?.month ?? currentMonth;
  const homeMetrics = calculator.getPeriodMetrics({
    start: homeMonth,
    end: homeMonth,
  });
  const homeAllocRows = homeMetrics.asOfMonth
    ? calculator.getAllocationRows(
        homeMetrics.asOfMonth,
        settings.targetAllocations,
      )
    : [];
  const homeDefaultMonth = latestSnapshot?.month ?? currentMonth;

  const overviewRows = calculator.getMonthlyOverview(settings, range);
  const allCategories = calculator.getAllCategoriesForRange(range);
  const cashFlowData = calculator.getMonthlyCashFlowForRange(range);
  const totalAssetsData = calculator.getMonthlyTotalAssetsForRange(range);
  const { rows: dividendRows, grandTotal } =
    calculator.getDividendSummaryForRange(range);
  const cashFlowRecords = [...store.getCashFlowRecordsInRange(range)].sort(
    (a, b) => b.date.localeCompare(a.date),
  );
  // 经常性支出：规则存 Misc.md，这里按当前周期展开成每次扣款
  const recurringRows = buildRecurringRows(
    store.getRecurringExpenses(),
    range,
    getCurrentDate(),
  );
  const recurringPeriodTotal = recurringRows.reduce(
    (sum, row) => sum + row.periodTotal,
    0,
  );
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

  // 持仓数据（非年度，Misc.md）；Treemap 占比统一按人民币口径换算
  const holdings = store.getHoldings();
  const holdingsTotal = store.getTotalHoldingsAmount("CNY");

  const handleEditMonth = (month: string) => {
    const snap = store.getSnapshotByMonth(month);
    if (snap) requestForm({ kind: "snapshot", snapshot: snap });
  };
  const handleDeleteMonth = async (month: string) => {
    await store.deleteSnapshot(month);
    await store.deleteCashFlowByMonth(month);
  };
  const handleDeleteCashFlow = async (id: string) => {
    await store.deleteCashFlow(id);
  };

  const activeForm = formStack[formStack.length - 1] ?? null;
  // 建仓视图只在工作台可见；切到资产配置时不应被 Esc 关掉看不见的详情页
  const visibleAccScreen = tab === "workbench" ? accScreen : null;

  // Esc 统一返回：表单弹栈；建仓详情 → 列表 → 工作台
  useEffect(() => {
    if (!activeForm && !visibleAccScreen) return;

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

      if (activeForm) {
        closeForm();
        return;
      }
      if (visibleAccScreen?.kind === "detail") {
        setAccScreen({ kind: "list" });
        return;
      }
      setAccScreen(null);
    };

    // 捕获阶段监听：Obsidian 自己也监听 Esc（用于聚焦叶子），需要先一步拿到
    doc.addEventListener("keydown", onKeyDown, true);
    return () => doc.removeEventListener("keydown", onKeyDown, true);
  }, [activeForm, visibleAccScreen, closeForm, container]);

  const tabItems = [
    { key: "home", label: t("tab.home"), icon: "home" },
    { key: "workbench", label: t("tab.workbench"), icon: "layout-grid" },
    { key: "assets", label: t("tab.assets"), icon: "pie-chart" },
  ];

  // 二级页打开时整页让给表单：返回工具条就是这一页的导航，避免误切 tab。
  // 大屏下外层是固定高度的滚动容器，表单长页在右侧容器内滚动。
  if (activeForm) {
    return (
      <div
        key="finance-page-scroll"
        className="finance-page-scroll"
        ref={formScrollRef}
      >
        <FormPage title={financeFormTitle(activeForm)} onBack={closeForm}>
          {renderFinanceForm(activeForm, formDeps, closeForm)}
        </FormPage>
      </div>
    );
  }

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
                    snapshot={latestSnapshot}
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
                      holdings={holdings}
                      total={holdingsTotal}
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
            点建仓卡进入建仓视图时，整块面板换成视图栈（list / detail），左上角返回。 */}
        <div
          className="finance-tab-panel"
          role="tabpanel"
          id={tabPanelDomId(tabIdPrefix, "workbench")}
          aria-labelledby={tabDomId(tabIdPrefix, "workbench")}
          data-active={tab === "workbench"}
        >
          <div className="finance-tab-panel" data-active={accScreen === null}>
            <Masonry maxCols={3}>
              <IndexSignalSection store={store} />
              <EtfPremiumSection store={store} />
              <AccumulationCard
                store={accumulationStore}
                maskNumbers={maskNumbers}
                holdings={holdings}
                fxReferenceRates={settings.fxReferenceRates}
                onOpenAll={() => setAccScreen({ kind: "list" })}
                onOpenPlan={(planId) => setAccScreen({ kind: "detail", planId })}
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

          {/* 建仓视图覆盖整个工作台面板：信号卡只被隐藏、不卸载，
              返回时筛选/展开状态还在。无 Chart.js，不必担心 0 宽画布。 */}
          {tab === "workbench" && accScreen !== null ? (
            <AccumulationModule
              store={accumulationStore}
              screen={accScreen}
              maskNumbers={maskNumbers}
              holdings={holdings}
              fxReferenceRates={settings.fxReferenceRates}
              onNavigate={setAccScreen}
              onBack={() => setAccScreen(null)}
              onEditPlan={(plan) =>
                requestForm({ kind: "accumulation-plan", plan })
              }
              onOpenTrade={(planId, trade) =>
                requestForm({ kind: "accumulation-trade", planId, trade })
              }
              onCreate={() => requestForm({ kind: "accumulation-plan" })}
            />
          ) : null}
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
              onDelete={(id) => store.deleteRecurringExpense(id)}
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
