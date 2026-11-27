/**
 * 运动打卡的持久化：单文件 `{dataFolder}/Habits.md`。
 *
 * 与 AccumulationStore 同一套 IO 语义：
 *   - 只走 vault.adapter（不缓存 TFile，不经过 Vault 的 modify 通道）
 *   - 写盘优先 adapter.process 原子替换，没有则退回 write
 *   - 自触发用内容 hash 判定（isSaving 布尔是 DataStore 实例级的，跨 store 无效）
 *   - 读改写全部串进一条 Promise 队列
 */

import type { EventRef, Plugin, TFile } from "obsidian";
import {
  emptyHabitData,
  type HabitData,
} from "../domain/habits";
import { HabitMarkdownParser, HabitMarkdownSerializer } from "./habits-markdown";

const DEBOUNCE_MS = 300;

function hashContent(text: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return `${(hash >>> 0).toString(16)}:${text.length}`;
}

function dirname(path: string): string {
  const index = path.lastIndexOf("/");
  return index > 0 ? path.substring(0, index) : "";
}

export class HabitStore {
  private plugin: Plugin;
  private filePath: string;
  private data: HabitData = emptyHabitData();
  private listeners: Array<() => void> = [];
  private queue: Promise<unknown> = Promise.resolve();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private lastWrittenHash = "";
  private eventRefs: EventRef[] = [];

  constructor(plugin: Plugin, filePath: string) {
    this.plugin = plugin;
    this.filePath = filePath;
  }

  private get adapter() {
    return this.plugin.app.vault.adapter;
  }

  getFilePath(): string {
    return this.filePath;
  }

  setFilePath(path: string): void {
    if (!path || path === this.filePath) return;
    this.filePath = path;
    void this.load();
  }

  // ============================================================
  // 生命周期
  // ============================================================

  async load(): Promise<void> {
    let raw = "";
    try {
      if (await this.adapter.exists(this.filePath)) {
        raw = await this.adapter.read(this.filePath);
      }
    } catch (error) {
      console.error("Finance Dashboard: failed to read habits file", error);
    }

    if (raw) {
      this.data = HabitMarkdownParser.parse(raw);
      this.lastWrittenHash = hashContent(raw);
    } else {
      this.data = emptyHabitData();
      this.lastWrittenHash = "";
    }
    this.notifyChange();
  }

  async reload(): Promise<void> {
    await this.load();
  }

  startWatching(): void {
    const vault = this.plugin.app.vault;

    this.eventRefs.push(
      vault.on("modify", (file: TFile) => {
        if (file.path === this.filePath) this.scheduleReload();
      }),
    );
    this.eventRefs.push(
      vault.on("create", (file: TFile) => {
        if (file.path === this.filePath) this.scheduleReload();
      }),
    );
    this.eventRefs.push(
      vault.on("delete", (file: TFile) => {
        if (file.path !== this.filePath) return;
        this.data = emptyHabitData();
        this.lastWrittenHash = "";
        this.notifyChange();
      }),
    );
    this.eventRefs.push(
      vault.on("rename", (file: TFile, oldPath: string) => {
        // 文件被改名 = 数据源搬走了，后续写盘会重建旧路径；这里只重新加载
        if (oldPath === this.filePath || file.path === this.filePath) {
          this.scheduleReload();
        }
      }),
    );
  }

  stopWatching(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    for (const ref of this.eventRefs) this.plugin.app.vault.offref(ref);
    this.eventRefs = [];
  }

  onChange(listener: () => void): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter((item) => item !== listener);
    };
  }

  private notifyChange(): void {
    for (const listener of this.listeners) listener();
  }

  private scheduleReload(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.reloadIfChanged();
    }, DEBOUNCE_MS);
  }

  /** 自己刚写的（hash 一致）直接吞掉，避免写完再解析造成的重渲染抖动 */
  private async reloadIfChanged(): Promise<void> {
    let raw: string;
    try {
      if (!(await this.adapter.exists(this.filePath))) return;
      raw = await this.adapter.read(this.filePath);
    } catch {
      return;
    }
    if (hashContent(raw) === this.lastWrittenHash) return;

    this.data = HabitMarkdownParser.parse(raw);
    this.lastWrittenHash = hashContent(raw);
    this.notifyChange();
  }

  // ============================================================
  // 读
  // ============================================================

  getData(): HabitData {
    return this.data;
  }

  getActivities(): string[] {
    return this.data.activities;
  }

  hasActivity(name: string): boolean {
    return this.data.activities.includes(name);
  }

  // ============================================================
  // 写
  // ============================================================

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const next = this.queue.then(task, task);
    this.queue = next.catch(() => undefined);
    return next;
  }

  private async persist(): Promise<void> {
    const raw = HabitMarkdownSerializer.serialize(this.data);
    this.lastWrittenHash = hashContent(raw);

    const folder = dirname(this.filePath);
    if (folder) await this.ensureFolder(folder);

    const adapter = this.adapter as unknown as {
      exists(path: string): Promise<boolean>;
      write(path: string, data: string): Promise<void>;
      process?: (path: string, fn: (data: string) => string) => Promise<unknown>;
    };

    if (await adapter.exists(this.filePath)) {
      if (typeof adapter.process === "function") {
        await adapter.process(this.filePath, () => raw);
      } else {
        await adapter.write(this.filePath, raw);
      }
    } else {
      await adapter.write(this.filePath, raw);
    }
    this.notifyChange();
  }

  private async ensureFolder(path: string): Promise<void> {
    const parts = path.split("/").filter(Boolean);
    let current = "";
    for (const part of parts) {
      current = current ? `${current}/${part}` : part;
      if (!(await this.adapter.exists(current))) {
        await this.adapter.mkdir(current);
      }
    }
  }

  /** 打卡 / 取消打卡（同一天同一活动只存一行） */
  async toggle(date: string, activity: string): Promise<void> {
    await this.enqueue(async () => {
      const index = this.data.logs.findIndex(
        (log) => log.date === date && log.activity === activity,
      );
      if (index >= 0) {
        this.data.logs.splice(index, 1);
      } else {
        if (!this.data.activities.includes(activity)) {
          throw new Error(`unknown habit activity: ${activity}`);
        }
        this.data.logs.push({ date, activity });
      }
      await this.persist();
    });
  }

  async addActivity(name: string): Promise<void> {
    await this.enqueue(async () => {
      if (this.data.activities.includes(name)) return;
      this.data.activities.push(name);
      await this.persist();
    });
  }

  /** 删条目连带清掉它的历史打卡 —— 留着就是不可见的孤儿行 */
  async removeActivity(name: string): Promise<void> {
    await this.enqueue(async () => {
      const index = this.data.activities.indexOf(name);
      if (index < 0) return;
      this.data.activities.splice(index, 1);
      this.data.logs = this.data.logs.filter((log) => log.activity !== name);
      await this.persist();
    });
  }
}
