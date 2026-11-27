/**
 * 热力记录的写用例。
 *
 * 与其它 use-case 一致：只返回带翻译 key 的 Result，不弹 Notice、不碰 UI。
 */

import type { CheckinData } from "../domain/checkins";
import { fail, ok, type CommandResult } from "./result";
import { hasDate, hasText } from "./validation";

export interface CheckinPort {
  getData(): CheckinData;
  toggle(date: string, label: string): Promise<void>;
  addLog(date: string, label: string): Promise<void>;
  addItem(name: string): Promise<void>;
  removeItem(name: string): Promise<void>;
}

/** `|` 会截断 Markdown 表格，换行会破坏行结构；两者都不允许 */
function isSafeLabel(label: string): boolean {
  return !/[\r\n|]/.test(label);
}

/** 打卡 / 取消记录。返回切换后该日该条是否处于勾选态。 */
export async function toggleCheckin(
  store: CheckinPort,
  date: string,
  label: string,
): Promise<CommandResult<boolean>> {
  const name = label.trim();
  if (!hasDate(date)) return fail("modal.checkin.invalidDate");
  if (!hasText(name)) return fail("modal.checkin.invalidName");
  if (!isSafeLabel(name)) return fail("modal.checkin.invalidChars");

  const wasOn = store
    .getData()
    .logs.some((log) => log.date === date && log.label === name);

  try {
    await store.toggle(date, name);
  } catch (error) {
    console.error("toggleCheckin failed", error);
    return fail("modal.common.saveFailed");
  }
  return ok(!wasOn);
}

/** 当天临时记一件事；不要求它已经是快捷项，也不自动加进快捷项。 */
export async function addCheckinLog(
  store: CheckinPort,
  date: string,
  raw: string,
): Promise<CommandResult<string>> {
  const name = raw.trim();
  if (!hasDate(date)) return fail("modal.checkin.invalidDate");
  if (!hasText(name)) return fail("modal.checkin.invalidName");
  if (!isSafeLabel(name)) return fail("modal.checkin.invalidChars");

  const exists = store
    .getData()
    .logs.some((log) => log.date === date && log.label === name);
  if (exists) {
    return fail("modal.checkin.alreadyLogged", { date, name });
  }

  try {
    await store.addLog(date, name);
  } catch (error) {
    console.error("addCheckinLog failed", error);
    return fail("modal.common.saveFailed");
  }
  return ok(name);
}

export async function addCheckinItem(
  store: CheckinPort,
  raw: string,
): Promise<CommandResult<string>> {
  const name = raw.trim();
  if (!hasText(name)) return fail("modal.checkin.invalidName");
  if (!isSafeLabel(name)) return fail("modal.checkin.invalidChars");
  if (store.getData().items.includes(name)) {
    return fail("modal.checkin.duplicateItem");
  }

  try {
    await store.addItem(name);
  } catch (error) {
    console.error("addCheckinItem failed", error);
    return fail("modal.common.saveFailed");
  }
  return ok(name, { key: "modal.checkin.itemAdded", params: { name } });
}

export async function removeCheckinItem(
  store: CheckinPort,
  name: string,
): Promise<CommandResult<void>> {
  if (!store.getData().items.includes(name)) {
    return fail("modal.checkin.invalidName");
  }

  try {
    await store.removeItem(name);
  } catch (error) {
    console.error("removeCheckinItem failed", error);
    return fail("modal.common.deleteFailed");
  }
  return ok(undefined, { key: "modal.checkin.itemRemoved", params: { name } });
}
