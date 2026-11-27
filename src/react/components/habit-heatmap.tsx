import { useEffect, useMemo, useState, type FormEvent } from "react";
import { CardChip, CardHeader, CardIconButton, CardSegment } from "./common/card-header";
import { Icon } from "../infra/icon";
import { runCommand } from "../command-feedback";
import { getLocale, t } from "../../i18n";
import { getCurrentDate } from "../../shared/dates";
import {
  activitiesOn,
  activeDates,
  currentStreak,
  levelOn,
  mondayIndex,
  monthMatrix,
  parseDateKey,
  weekDates,
  weekdayLabels,
  weekdayShortLabels,
  type HabitLevel,
} from "../../domain/habits";
import {
  addHabitActivity,
  removeHabitActivity,
  toggleHabit,
} from "../../use-cases/habit";
import type { HabitStore } from "../../storage/habits-store";

type HabitView = "week" | "month";

/**
 * 运动打卡热力图卡（工作台）。
 *
 * 两态共用一套格子：
 *   - 周（默认）：本周 7 格，格内含「星期 + 日期 + 当天条目」，一屏看完今天有没有动
 *   - 月：整月 7 列日历，格子只剩日期数字，绿阶铺满
 * 点格子 = 选日期，底部快捷条目作用于「选中日」；默认选中今天，所以打开即可打卡。
 * 周 / 月切换在卡片头分段控件 —— 点格子与切视图不能共用一个点击。
 */
export function HabitHeatmapSection({ store }: { store: HabitStore }) {
  const data = useHabitData(store);
  const today = getCurrentDate();
  const locale = getLocale();
  const labels = weekdayLabels(locale);

  const [view, setView] = useState<HabitView>("week");
  const [selected, setSelected] = useState(today);
  const [cursor, setCursor] = useState(() => monthOf(today));
  const [editing, setEditing] = useState(() => store.getData().activities.length === 0);
  const [draft, setDraft] = useState("");

  const days = useMemo(() => weekDates(selected), [selected]);
  const grid = useMemo(
    () => monthMatrix(cursor.year, cursor.month),
    [cursor.year, cursor.month],
  );
  const selectedEvents = activitiesOn(data, selected);
  const todayDone = activitiesOn(data, today).length > 0;
  const streak = currentStreak(data, today);

  // 不要 useMemo(data)：store 是原地改数组 + notify，引用不变会漏更新
  const active = activeDates(data);
  const monthActive = grid.filter(
    (cell) => cell.key !== null && active.has(cell.key),
  ).length;

  const changeView = (next: HabitView) => {
    setView(next);
    if (next === "month") setCursor(monthOf(selected));
  };

  const shiftMonth = (delta: number) => {
    const date = new Date(cursor.year, cursor.month + delta, 1);
    setCursor({ year: date.getFullYear(), month: date.getMonth() });
  };

  const submitActivity = async (event: FormEvent) => {
    event.preventDefault();
    const name = draft.trim();
    if (!name) return;
    const saved = await runCommand(addHabitActivity(store, name));
    if (saved) setDraft("");
  };

  const hasActivities = data.activities.length > 0;

  return (
    <div className="finance-section finance-habit-section">
      <CardHeader
        icon="activity"
        title={t("habit.title")}
        chips={
          <CardChip>
            {todayDone ? t("habit.status.done") : t("habit.status.none")}
          </CardChip>
        }
        aside={streak > 0 ? t("habit.streak", { days: streak }) : undefined}
        actions={
          <>
            <CardSegment
              value={view}
              options={[
                { value: "week" as HabitView, label: t("habit.view.week") },
                { value: "month" as HabitView, label: t("habit.view.month") },
              ]}
              onChange={changeView}
            />
            <CardIconButton
              icon={editing ? "check" : "settings-2"}
              label={editing ? t("habit.manage.done") : t("habit.manage")}
              onClick={() => setEditing((value) => !value)}
            />
          </>
        }
      />

      {hasActivities ? (
        <>
          {view === "month" ? (
            <div className="finance-habit-monthnav">
              <button
                type="button"
                className="finance-habit-nav"
                aria-label={t("habit.prevMonth")}
                title={t("habit.prevMonth")}
                onClick={() => shiftMonth(-1)}
              >
                <Icon name="chevron-left" />
              </button>
              <span className="finance-habit-monthlabel">
                {t("habit.monthTitle", {
                  year: cursor.year,
                  month: cursor.month + 1,
                })}
              </span>
              <button
                type="button"
                className="finance-habit-nav"
                aria-label={t("habit.nextMonth")}
                title={t("habit.nextMonth")}
                onClick={() => shiftMonth(1)}
              >
                <Icon name="chevron-right" />
              </button>
              <span className="finance-habit-monthcount">
                {t("habit.monthCount", { days: monthActive })}
              </span>
            </div>
          ) : null}

          {view === "month" ? (
            <div className="finance-habit-weekdays">
              {weekdayShortLabels(locale).map((label, index) => (
                <span key={index}>{label}</span>
              ))}
            </div>
          ) : null}

          <div
            className="finance-habit-grid"
            data-view={view}
            role="group"
            aria-label={t("habit.title")}
          >
            {view === "week"
              ? days.map((key, index) => (
                  <HabitCell
                    key={key}
                    dateKey={key}
                    weekday={labels[index]}
                    level={levelOn(data, key)}
                    events={activitiesOn(data, key)}
                    today={key === today}
                    selected={key === selected}
                    compact={false}
                    onSelect={() => setSelected(key)}
                  />
                ))
              : grid.map((cell, index) =>
                  cell.key ? (
                    <HabitCell
                      key={cell.key}
                      dateKey={cell.key}
                      day={cell.day ?? undefined}
                      level={levelOn(data, cell.key)}
                      events={activitiesOn(data, cell.key)}
                      today={cell.key === today}
                      selected={cell.key === selected}
                      compact
                      onSelect={() => setSelected(cell.key as string)}
                    />
                  ) : (
                    <span key={`blank-${index}`} className="finance-habit-blank" />
                  ),
                )}
          </div>

          <div className="finance-habit-legend" aria-hidden="true">
            <span>{t("habit.legend.less")}</span>
            {([0, 1, 2, 3, 4] as HabitLevel[]).map((level) => (
              <span key={level} data-level={level} className="finance-habit-swatch" />
            ))}
            <span>{t("habit.legend.more")}</span>
          </div>
        </>
      ) : null}

      {editing || !hasActivities ? (
        <div className="finance-habit-manage">
          {hasActivities ? (
            <div className="finance-habit-manage-list">
              {data.activities.map((name) => (
                <span className="finance-habit-manage-item" key={name}>
                  <span className="finance-habit-manage-name">{name}</span>
                  <button
                    type="button"
                    className="finance-habit-manage-del"
                    aria-label={t("habit.manage.remove", { name })}
                    title={t("habit.manage.remove", { name })}
                    onClick={() => {
                      void runCommand(removeHabitActivity(store, name));
                    }}
                  >
                    <Icon name="x" />
                  </button>
                </span>
              ))}
            </div>
          ) : (
            <p className="finance-habit-empty">{t("habit.empty")}</p>
          )}

          <form className="finance-habit-add" onSubmit={(event) => void submitActivity(event)}>
            <input
              className="finance-habit-input"
              value={draft}
              onChange={(event) => setDraft(event.currentTarget.value)}
              placeholder={t("habit.manage.placeholder")}
              aria-label={t("habit.manage.placeholder")}
            />
            <button type="submit" className="finance-habit-add-btn" disabled={!draft.trim()}>
              {t("habit.manage.add")}
            </button>
          </form>
        </div>
      ) : (
        <div className="finance-habit-daybar">
          <span className="finance-habit-daylabel">{formatDayLabel(selected, today, labels)}</span>
          {data.activities.map((name) => {
            const on = selectedEvents.includes(name);
            return (
              <button
                key={name}
                type="button"
                className="finance-habit-chip"
                data-on={on ? "1" : "0"}
                aria-pressed={on}
                onClick={() => {
                  void runCommand(toggleHabit(store, selected, name));
                }}
              >
                {name}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function HabitCell({
  dateKey,
  day,
  weekday,
  level,
  events,
  today,
  selected,
  compact,
  onSelect,
}: {
  dateKey: string;
  day?: number;
  weekday?: string;
  level: HabitLevel;
  events: string[];
  today: boolean;
  selected: boolean;
  compact: boolean;
  onSelect: () => void;
}) {
  const dayNumber = day ?? Number(dateKey.slice(8));
  const label = events.length
    ? t("habit.dayEvents", { date: dateKey, events: events.join("、") })
    : t("habit.dayEmpty", { date: dateKey });

  return (
    <button
      type="button"
      className="finance-habit-cell"
      data-level={level}
      data-compact={compact ? "1" : undefined}
      data-today={today ? "1" : undefined}
      data-selected={selected ? "1" : undefined}
      onClick={onSelect}
      title={label}
      aria-label={label}
      aria-pressed={selected}
    >
      {compact ? (
        <span className="finance-habit-cell-date">{dayNumber}</span>
      ) : (
        <>
          <span className="finance-habit-cell-head">
            <span className="finance-habit-cell-weekday">{weekday}</span>
            {today ? <span className="finance-habit-cell-dot" /> : null}
          </span>
          <span className="finance-habit-cell-date">{dayNumber}</span>
          <span className="finance-habit-cell-events">
            {events.length ? events.join(" · ") : ""}
          </span>
          <span className="finance-habit-cell-dots" aria-hidden="true">
            {events.map((name) => (
              <span key={name} className="finance-habit-cell-pip" />
            ))}
          </span>
        </>
      )}
    </button>
  );
}

/** 订阅 HabitStore；store 内部 notifyChange 时重渲染 */
function useHabitData(store: HabitStore) {
  const [, setTick] = useState(0);
  useEffect(() => store.onChange(() => setTick((tick) => tick + 1)), [store]);
  return store.getData();
}

function monthOf(key: string): { year: number; month: number } {
  const date = parseDateKey(key) ?? new Date();
  return { year: date.getFullYear(), month: date.getMonth() };
}

function formatDayLabel(key: string, today: string, labels: string[]): string {
  const date = parseDateKey(key);
  if (!date) return key;
  const base = t("habit.dayLabel", {
    month: date.getMonth() + 1,
    day: date.getDate(),
    weekday: labels[mondayIndex(key)],
  });
  return key === today ? `${base} · ${t("habit.today")}` : base;
}
