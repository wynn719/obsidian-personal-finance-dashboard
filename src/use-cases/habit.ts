/**
 * 运动打卡的写用例。
 *
 * 与其它 use-case 一致：只返回带翻译 key 的 Result，不弹 Notice、不碰 UI。
 */

import type { HabitData } from "../domain/habits";
import { fail, ok, type CommandResult } from "./result";
import { hasDate, hasText } from "./validation";

export interface HabitPort {
  getData(): HabitData;
  toggle(date: string, activity: string): Promise<void>;
  addActivity(name: string): Promise<void>;
  removeActivity(name: string): Promise<void>;
}

/** 打卡 / 取消打卡。返回切换后该日该条目是否处于勾选态。 */
export async function toggleHabit(
  store: HabitPort,
  date: string,
  activity: string,
): Promise<CommandResult<boolean>> {
  if (!hasDate(date)) return fail("modal.habit.invalidDate");
  if (!hasText(activity)) return fail("modal.habit.invalidName");

  const wasOn = store
    .getData()
    .logs.some((log) => log.date === date && log.activity === activity);

  try {
    await store.toggle(date, activity);
  } catch (error) {
    console.error("toggleHabit failed", error);
    return fail("modal.common.saveFailed");
  }
  return ok(!wasOn);
}

export async function addHabitActivity(
  store: HabitPort,
  raw: string,
): Promise<CommandResult<string>> {
  const name = raw.trim();
  if (!hasText(name)) return fail("modal.habit.invalidName");
  if (store.getData().activities.includes(name)) return fail("modal.habit.duplicate");

  try {
    await store.addActivity(name);
  } catch (error) {
    console.error("addHabitActivity failed", error);
    return fail("modal.common.saveFailed");
  }
  return ok(name, { key: "modal.habit.added", params: { name } });
}

export async function removeHabitActivity(
  store: HabitPort,
  name: string,
): Promise<CommandResult<void>> {
  if (!store.getData().activities.includes(name)) return fail("modal.habit.invalidName");

  try {
    await store.removeActivity(name);
  } catch (error) {
    console.error("removeHabitActivity failed", error);
    return fail("modal.common.deleteFailed");
  }
  return ok(undefined, { key: "modal.habit.removed", params: { name } });
}
