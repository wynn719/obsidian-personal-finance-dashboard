/**
 * 热力记录的持久化：单文件 `{dataFolder}/Checkins.md`。
 *
 * 与 AccumulationStore 同一套 IO 语义：
 *   - 只走 vault.adapter（不缓存 TFile，不经过 Vault 的 modify 通道）
 *   - 写盘优先 adapter.process 原子替换，没有则退回 write
 *   - 自触发用内容 hash 判定（isSaving 布尔是 DataStore 实例级的，跨 store 无效）
 *   - 读改写全部串进一条 Promise 队列；写成功后才替换内存数据
 *
 * 旧版文件 `Habits.md` 在首次加载时改名迁移；改名失败则继续读旧路径，
 * 下一次写入仍落到新路径，不会碰旧文件。
 */

import type { EventRef, Plugin, TFile } from "obsidian";
import {
  emptyCheckinData,
  type CheckinData,
  type CheckinExtraSection,
} from "../domain/checkins";
import { CheckinMarkdownParser, CheckinMarkdownSerializer } from "./checkins-markdown";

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

/** 新文件同目录下的旧文件名；用户改目录时跟着新路径走 */
function legacyPathFor(path: string): string {
  const index = path.lastIndexOf("/");
  const folder = index >= 0 ? path.slice(0, index + 1) : "";
  return `${folder}Habits.md`;
}

/** 旧文件必须带插件的区块标题，避免把数据目录里同名的普通笔记当成数据源 */
function looksLikeCheckinData(raw: string): boolean {
  return /^#\s+(Activities|Items|条目|快捷项)\s*$/im.test(raw);
}

function cloneData(data: CheckinData): CheckinData {
  return {
    items: [...data.items],
    logs: data.logs.map((log) => ({ ...log })),
    extraSections: (data.extraSections ?? []).map(
      (section): CheckinExtraSection => ({
        title: section.title,
        lines: [...section.lines],
      }),
    ),
  };
}

export class CheckinStore {
  private plugin: Plugin;
  private filePath: string;
  private legacyFilePath: string;
  private data: CheckinData = emptyCheckinData();
  private listeners: Array<() => void> = [];
  private queue: Promise<unknown> = Promise.resolve();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private lastWrittenHash = "";
  private eventRefs: EventRef[] = [];

  constructor(plugin: Plugin, filePath: string, legacyFilePath?: string) {
    this.plugin = plugin;
    this.filePath = filePath;
    this.legacyFilePath = legacyFilePath ?? legacyPathFor(filePath);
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
    this.legacyFilePath = legacyPathFor(path);
    void this.load();
  }

  // ============================================================
  // 生命周期
  // ============================================================

  async load(): Promise<void> {
    await this.migrateLegacy();

    let raw = "";
    try {
      const source = await this.resolveSourcePath();
      if (source) raw = await this.adapter.read(source);
    } catch (error) {
      console.error("Finance Dashboard: failed to read check-ins file", error);
    }

    if (raw) {
      this.data = CheckinMarkdownParser.parse(raw);
      this.lastWrittenHash = hashContent(raw);
    } else {
      this.data = emptyCheckinData();
      this.lastWrittenHash = "";
    }
    this.notifyChange();
  }

  async reload(): Promise<void> {
    await this.load();
  }

  /**
   * 旧版 Habits.md → 新版 Checkins.md；新文件已存在时以新文件为准。
   * 只有带数据区块标题的旧文件才改名，避免误伤数据目录里同名的普通笔记。
   */
  private async migrateLegacy(): Promise<void> {
    if (!this.legacyFilePath || this.legacyFilePath === this.filePath) return;

    try {
      if (await this.adapter.exists(this.filePath)) return;
      if (!(await this.adapter.exists(this.legacyFilePath))) return;

      const raw = await this.adapter.read(this.legacyFilePath);
      if (!looksLikeCheckinData(raw)) return;

      await this.adapter.rename(this.legacyFilePath, this.filePath);
    } catch (error) {
      console.error("Finance Dashboard: failed to migrate habits file", error);
    }
  }

  /** 优先读新文件；迁移失败时退回旧文件，保证已有数据还能看见 */
  private async resolveSourcePath(): Promise<string | null> {
    if (await this.adapter.exists(this.filePath)) return this.filePath;

    if (this.legacyFilePath && (await this.adapter.exists(this.legacyFilePath))) {
      const raw = await this.adapter.read(this.legacyFilePath);
      if (looksLikeCheckinData(raw)) return this.legacyFilePath;
    }
    return null;
  }

  startWatching(): void {
    const vault = this.plugin.app.vault;
    const isSource = (path: string) =>
      path === this.filePath || path === this.legacyFilePath;

    this.eventRefs.push(
      vault.on("modify", (file: TFile) => {
        if (isSource(file.path)) this.scheduleReload();
      }),
    );
    this.eventRefs.push(
      vault.on("create", (file: TFile) => {
        if (isSource(file.path)) this.scheduleReload();
      }),
    );
    this.eventRefs.push(
      vault.on("delete", (file: TFile) => {
        if (file.path !== this.filePath) return;
        this.data = emptyCheckinData();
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
      const source = await this.resolveSourcePath();
      if (!source) return;
      raw = await this.adapter.read(source);
    } catch {
      return;
    }
    if (hashContent(raw) === this.lastWrittenHash) return;

    this.data = CheckinMarkdownParser.parse(raw);
    this.lastWrittenHash = hashContent(raw);
    this.notifyChange();
  }

  // ============================================================
  // 读
  // ============================================================

  getData(): CheckinData {
    return this.data;
  }

  getItems(): string[] {
    return this.data.items;
  }

  hasItem(name: string): boolean {
    return this.data.items.includes(name);
  }

  // ============================================================
  // 写
  // ============================================================

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const next = this.queue.then(task, task);
    this.queue = next.catch(() => undefined);
    return next;
  }

  /** 先在副本上改，写盘成功后才替换内存数据；写失败不留半截状态 */
  private async mutate(apply: (draft: CheckinData) => void): Promise<void> {
    await this.enqueue(async () => {
      const next = cloneData(this.data);
      apply(next);
      await this.persist(next);
    });
  }

  private async persist(data: CheckinData): Promise<void> {
    const raw = CheckinMarkdownSerializer.serialize(data);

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

    this.data = data;
    this.lastWrittenHash = hashContent(raw);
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

  /** 打卡 / 取消记录（同一天同一条只存一行；允许快捷项之外的临时记录） */
  async toggle(date: string, label: string): Promise<void> {
    await this.mutate((draft) => {
      const index = draft.logs.findIndex(
        (log) => log.date === date && log.label === label,
      );
      if (index >= 0) draft.logs.splice(index, 1);
      else draft.logs.push({ date, label });
    });
  }

  /** 只记一次，不参与开关；同一天重复添加是幂等的 */
  async addLog(date: string, label: string): Promise<void> {
    await this.mutate((draft) => {
      if (draft.logs.some((log) => log.date === date && log.label === label)) return;
      draft.logs.push({ date, label });
    });
  }

  async addItem(name: string): Promise<void> {
    await this.mutate((draft) => {
      if (draft.items.includes(name)) return;
      draft.items.push(name);
    });
  }

  /** 删快捷项不删历史记录 —— 记录是事实，快捷项只是入口 */
  async removeItem(name: string): Promise<void> {
    await this.mutate((draft) => {
      const index = draft.items.indexOf(name);
      if (index < 0) return;
      draft.items.splice(index, 1);
    });
  }
}
