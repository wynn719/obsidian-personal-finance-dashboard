import {
  Fragment,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { CardChip, CardHeader, CardIconButton } from "./common/card-header";
import { Icon } from "../infra/icon";
import { runCommand } from "../command-feedback";
import { getLocale, t } from "../../i18n";
import { getCurrentDate } from "../../shared/dates";
import {
  addDays,
  currentStreak,
  levelOf,
  logsOn,
  mondayIndex,
  monthShortLabels,
  parseDateKey,
  recentWeeks,
  weekdayLabels,
  type CheckinLevel,
} from "../../domain/checkins";
import {
  addCheckinItem,
  removeCheckinItem,
  toggleCheckin,
} from "../../use-cases/checkin";
import type { CheckinStore } from "../../storage/checkins-store";

/** 近一年 = 53 个完整周（GitHub 同款列数），最后一列是当前周 */
const RECENT_WEEKS = 53;
const RECENT_MONTHS = 12;
/** 只给 周一 / 周三 / 周五 三行写左侧标签，与 GitHub 一致 */
const LABELED_WEEKDAYS = [0, 2, 4];

/**
 * 热力记录卡（工作台）—— GitHub contribution graph 风格。
 *
 * 53 列 × 7 行：每列一周（周一 → 周日），每格一天；颜色只表达当天记录条数。
 * 顶部按「该周是否包含某月 1 号」标月份，左侧只标周一 / 周三 / 周五。
 * 一年放不进取值区，所以整图横向滚动，默认停在最右（最近几周）。
 * 点格子 = 选日期，底部快捷项和输入框都作用于「选中日」；未来日期置灰不可点。
 * 快捷项只是入口，不是记录的前提；删除快捷项只删入口，历史记录仍留在图里。
 */
export function CheckinHeatmapSection({ store }: { store: CheckinStore }) {
  const data = useCheckinData(store);
  const [today, setToday] = useState(getCurrentDate);
  const [selected, setSelected] = useState(today);
  const locale = getLocale();
  const labels = weekdayLabels(locale);
  const monthLabels = monthShortLabels(locale);

  const [editing, setEditing] = useState(() => store.getData().items.length === 0);
  const [itemDraft, setItemDraft] = useState("");
  const graphRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  /** 用户是否停在最右端；只有在这种情况下，布局变化才重新贴右 */
  const pinnedRef = useRef(true);

  // 跨天时把「今天」推进；只有选中日还停在旧今天时才跟着走，
  // 避免用户正在回看某一天时被强行拉回今天。
  useEffect(() => {
    const sync = () => {
      const next = getCurrentDate();
      if (next === today) return;
      if (selected === today) setSelected(next);
      setToday(next);
    };
    const timer = setInterval(sync, 60_000);
    document.addEventListener("visibilitychange", sync);
    window.addEventListener("focus", sync);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", sync);
      window.removeEventListener("focus", sync);
    };
  }, [today, selected]);

  const weeks = recentWeeks(today, RECENT_WEEKS);
  const rangeStart = weeks[0][0];
  const rangeDates = new Set(weeks.flat());

  // 选中日只在窗口内有效；长期开着窗口时防止它滑出近一年
  useEffect(() => {
    if (selected < rangeStart || selected > today) setSelected(today);
  }, [selected, rangeStart, today]);

  // 一列一年，窄容器必然放不下：横向滚动，默认停在最右（最新）。
  // 工作台 panel 是常驻 + CSS 隐藏的，挂载时宽度为 0、量不到 scrollWidth，
  // 所以同时观察容器：第一次拿到真实宽度（0 → n）时再贴右。
  useEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller) return;

    const pin = () => {
      scroller.scrollLeft = scroller.scrollWidth - scroller.clientWidth;
    };
    const sync = () => {
      pinnedRef.current =
        scroller.scrollWidth - scroller.scrollLeft - scroller.clientWidth < 8;
    };

    pin();
    scroller.addEventListener("scroll", sync, { passive: true });

    const observer = new ResizeObserver(() => {
      if (pinnedRef.current) pin();
    });
    observer.observe(scroller);
    if (graphRef.current) observer.observe(graphRef.current);

    return () => {
      scroller.removeEventListener("scroll", sync);
      observer.disconnect();
    };
  }, [rangeStart]);

  const selectedLogs = logsOn(data, selected);
  const todayDone = logsOn(data, today).length > 0;
  const streak = currentStreak(data, today);
  const rangeLogCount = data.logs.filter((log) => rangeDates.has(log.date)).length;

  // 月份标签落在「该周包含 1 号」的那一列；53 周大致 12~13 个标签
  const weekMonthLabels = weeks.map((week) => {
    const first = week.find((key) => key.endsWith("-01"));
    if (!first) return "";
    return monthLabels[Number(first.slice(5, 7)) - 1] ?? "";
  });

  // 快捷项在前、临时记录在后；快捷项被删掉后，历史记录仍以临时条目的形式留在这里
  const chips = [
    ...data.items,
    ...selectedLogs.filter((name) => !data.items.includes(name)),
  ];

  const focusDate = (key: string) => {
    window.requestAnimationFrame(() => {
      graphRef.current
        ?.querySelector<HTMLButtonElement>(`[data-date="${key}"]`)
        ?.focus();
    });
  };

  const handleCellKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    dateKey: string,
  ) => {
    if (event.key === "Home") {
      event.preventDefault();
      setSelected(today);
      focusDate(today);
      return;
    }

    const delta =
      event.key === "ArrowLeft"
        ? -7
        : event.key === "ArrowRight"
          ? 7
          : event.key === "ArrowUp"
            ? -1
            : event.key === "ArrowDown"
              ? 1
              : 0;
    if (!delta) return;

    event.preventDefault();
    let next = addDays(dateKey, delta);
    if (next < rangeStart) next = rangeStart;
    if (next > today) next = today;
    if (next === dateKey) return;

    setSelected(next);
    focusDate(next);
  };

  const submitItem = async (event: FormEvent) => {
    event.preventDefault();
    const name = itemDraft.trim();
    if (!name) return;
    const saved = await runCommand(addCheckinItem(store, name));
    if (saved) setItemDraft("");
  };

  const hasItems = data.items.length > 0;

  return (
    <div className="finance-section finance-checkin-section">
      <CardHeader
        icon="activity"
        title={t("checkin.title")}
        chips={
          <CardChip>
            {todayDone ? t("checkin.status.done") : t("checkin.status.none")}
          </CardChip>
        }
        aside={streak > 0 ? t("checkin.streak", { days: streak }) : undefined}
        actions={
          <CardIconButton
            icon={editing ? "check" : "settings-2"}
            label={editing ? t("checkin.manage.done") : t("checkin.manage")}
            onClick={() => setEditing((value) => !value)}
          />
        }
      />

      <div className="finance-checkin-scroll" ref={scrollRef}>
        <div
          className="finance-checkin-graph"
          ref={graphRef}
          role="group"
          aria-label={t("checkin.title")}
          style={{
            gridTemplateColumns: `var(--checkin-label-col) repeat(${weeks.length}, var(--checkin-cell))`,
          }}
        >
          <span className="finance-checkin-month" aria-hidden="true" />
          {weekMonthLabels.map((label, index) => (
            <span className="finance-checkin-month" key={`month-${index}`}>
              {label}
            </span>
          ))}

          {Array.from({ length: 7 }, (_, row) => (
            <Fragment key={`row-${row}`}>
              <span className="finance-checkin-weekday" aria-hidden="true">
                {LABELED_WEEKDAYS.includes(row) ? labels[row] : ""}
              </span>
              {weeks.map((week) => {
                const key = week[row];
                const cellLogs = logsOn(data, key);
                return (
                  <HeatCell
                    key={key}
                    dateKey={key}
                    level={levelOf(cellLogs.length)}
                    logs={cellLogs}
                    selected={key === selected}
                    future={key > today}
                    tabIndex={key === selected ? 0 : -1}
                    onSelect={() => setSelected(key)}
                    onKeyDown={(event) => handleCellKeyDown(event, key)}
                  />
                );
              })}
            </Fragment>
          ))}
        </div>
      </div>

      <div className="finance-checkin-footer">
        <span className="finance-checkin-summary">
          {t("checkin.rangeSummary", {
            months: RECENT_MONTHS,
            count: rangeLogCount,
          })}
        </span>
        <div className="finance-checkin-legend" aria-hidden="true">
          <span>{t("checkin.legend.less")}</span>
          {([0, 1, 2, 3, 4] as CheckinLevel[]).map((level) => (
            <span key={level} data-level={level} className="finance-checkin-swatch" />
          ))}
          <span>{t("checkin.legend.more")}</span>
        </div>
      </div>

      <div className="finance-checkin-daybar">
        <span className="finance-checkin-daylabel">
          {formatDayLabel(selected, today, labels)}
        </span>
        {chips.map((name) => {
          const on = selectedLogs.includes(name);
          return (
            <button
              key={name}
              type="button"
              className="finance-checkin-chip"
              data-on={on ? "1" : "0"}
              data-adhoc={data.items.includes(name) ? undefined : "1"}
              aria-pressed={on}
              title={
                data.items.includes(name)
                  ? undefined
                  : t("checkin.adhocHint")
              }
              onClick={() => {
                void runCommand(toggleCheckin(store, selected, name));
              }}
            >
              {name}
            </button>
          );
        })}
      </div>

      {!hasItems && !editing ? (
        <p className="finance-checkin-hint">{t("checkin.empty")}</p>
      ) : null}

      {editing ? (
        <div className="finance-checkin-manage">
          <div className="finance-checkin-manage-head">
            <span className="finance-checkin-manage-title">
              {t("checkin.manage")}
            </span>
            <span className="finance-checkin-manage-note">
              {t("checkin.manage.note")}
            </span>
          </div>

          {hasItems ? (
            <div className="finance-checkin-manage-list">
              {data.items.map((name) => (
                <span className="finance-checkin-manage-item" key={name}>
                  <span className="finance-checkin-manage-name">{name}</span>
                  <button
                    type="button"
                    className="finance-checkin-manage-del"
                    aria-label={t("checkin.manage.remove", { name })}
                    title={t("checkin.manage.remove", { name })}
                    onClick={() => {
                      void runCommand(removeCheckinItem(store, name));
                    }}
                  >
                    <Icon name="x" />
                  </button>
                </span>
              ))}
            </div>
          ) : (
            <p className="finance-checkin-empty">{t("checkin.empty")}</p>
          )}

          <form className="finance-checkin-add" onSubmit={(event) => void submitItem(event)}>
            <input
              className="finance-checkin-input"
              value={itemDraft}
              onChange={(event) => setItemDraft(event.currentTarget.value)}
              placeholder={t("checkin.manage.placeholder")}
              aria-label={t("checkin.manage.placeholder")}
            />
            <button
              type="submit"
              className="finance-checkin-add-btn"
              disabled={!itemDraft.trim()}
            >
              {t("checkin.manage.add")}
            </button>
          </form>
        </div>
      ) : null}
    </div>
  );
}

function HeatCell({
  dateKey,
  level,
  logs,
  selected,
  future,
  tabIndex,
  onSelect,
  onKeyDown,
}: {
  dateKey: string;
  level: CheckinLevel;
  logs: string[];
  selected: boolean;
  future: boolean;
  tabIndex: number;
  onSelect: () => void;
  onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => void;
}) {
  const separator = t("checkin.listSeparator");
  const label = future
    ? t("checkin.dayFuture", { date: dateKey })
    : logs.length
      ? t("checkin.dayEvents", { date: dateKey, events: logs.join(separator) })
      : t("checkin.dayEmpty", { date: dateKey });

  return (
    <button
      type="button"
      className="finance-checkin-cell"
      data-date={dateKey}
      data-level={level}
      data-selected={selected ? "1" : undefined}
      data-future={future ? "1" : undefined}
      onClick={future ? undefined : onSelect}
      onKeyDown={future ? undefined : onKeyDown}
      disabled={future}
      tabIndex={future ? -1 : tabIndex}
      title={label}
      aria-label={label}
      aria-pressed={selected}
    />
  );
}

/** 订阅 CheckinStore；store 在写盘成功后 notifyChange 时重渲染 */
function useCheckinData(store: CheckinStore) {
  const [, setTick] = useState(0);
  useEffect(() => store.onChange(() => setTick((tick) => tick + 1)), [store]);
  return store.getData();
}

function formatDayLabel(key: string, today: string, labels: string[]): string {
  const date = parseDateKey(key);
  if (!date) return key;
  const base = t("checkin.dayLabel", {
    month: date.getMonth() + 1,
    day: date.getDate(),
    weekday: labels[mondayIndex(key)],
  });
  return key === today ? `${base} · ${t("checkin.today")}` : base;
}
