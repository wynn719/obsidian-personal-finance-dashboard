/**
 * obsidian 模块的测试替身。
 * 纯计算模块不该碰它；保留这个桩是为了将来把 store 的纯逻辑也纳入测试时，
 * esbuild 的 `alias: { obsidian: ... }` 有个确定的落点。
 */
export class Plugin {}
export class Modal {}
export class ItemView {}
export class PluginSettingTab {}
export class Setting {}
/** Notices are pushed onto a process-global so tests can assert UI feedback. */
globalThis.__FD_NOTICES__ ??= [];
export class Notice {
  constructor(message) {
    globalThis.__FD_NOTICES__.push(String(message));
  }
}
export class TFile {}
export class EventRef {}
export const normalizePath = (p) => p;
export const setIcon = () => {};

/** 网络请求不该在单测里真的发出去；需要时在测试里替换这个导出 */
export async function requestUrl() {
  throw new Error("requestUrl is not available in unit tests");
}
