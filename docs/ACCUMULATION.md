# 分批建仓跟踪（Position Tracker）

工作台第一张卡「分批建仓」→ 点标题/「全部」进入建仓视图（列表 → 详情）。数据全部落在 Vault 的 Markdown 里，重启不丢、手改可读。

> 这是一个**计划工具**：只描述「打算在什么价位、分几档、每档投多少」，不记录实际成交、不抓行情、不算持仓与浮盈。执行完一档后由你手动标记完成；实际持仓仍在「股票持仓」里维护。

## 1. 文件布局

```
Finance/Investment/Accumulation/
  plans/     600519-pl_7f3k2m9q.md      ← 每个计划一个文件
  archive/   00700-pl_tencent1.md       ← 归档后移到这里
```

- 目录由设置项「建仓数据文件夹」决定，默认 `Finance/Investment/Accumulation`，**与年度数据文件夹互相独立**。
- 文件名固定 `{symbol}-{id}.md`：同一标的多轮建仓不会互相覆盖；纯 id 会让文件树里认不出标的。
- 插件创建后不会自动改名。归档 = 写 `archivedAt` + 文件移到 `archive/`。

## 2. 文件格式

frontmatter 只支持**扁平 `key: value`**（没有嵌套、列表、块标量、锚点）。写了不支持的语法，插件会把文件判为「解析失败」并**冻结写入**——宁可报错，也不静默丢内容。

```markdown
---
id: pl_7f3k2m9q
name: 贵州茅台
symbol: 600519
market: CN            # CN | HK | US | OTHER
assetType: stock      # stock | etf | fund | bond | other
currency: CNY         # CNY | HKD | USD
createdAt: 2026-09-01
updatedAt: 2026-11-03T06:20:11.000Z
totalBudget: 125000.00
referencePrice: 1500
reserveRatio: 0
amountMode: custom    # fixed | ladder | custom
requireConfirmDefault: true
---

# Stages
| Order | Label | Kind | Mode | Anchor | Drop% | Target | Trigger | Planned | Confirm | ConfirmedAt | SkippedAt | SkipReason | VoidedAt |
```

两张表：`# Stages` / `# Adjustments`；两段正文：`# Investment Thesis` / `# Review`。
分节标题中英文都认，写回时统一用英文（与 `Finance/Misc.md` 的习惯一致）。

### 金额与日期

- 金额固定 2 位小数、**不带千位分隔符**、不写币种符号（币种在 frontmatter）。
- 价格最多 4 位、去尾零。
- 百分比字段不带 `%`（列名带）；日期一律 `YYYY-MM-DD`。

### 手改这几条要知道

| 位置 | 归属 | 行为 |
|---|---|---|
| frontmatter 已知键 | 插件 | 每次保存全量重写 |
| frontmatter 未知键 | 你 | 原样保留（可以加自己的元数据） |
| 两张表 | 插件 | 保存时重排、补格式；解析不了的行原样留在表尾 |
| `# Investment Thesis` / `# Review` | 你 | 逐行原样保留，插件只读不改 |
| 其它 `#` 分节 | 你 | 整段原样保留，跟在文末 |

- **`Trigger` 列是只读派生列**：读入时忽略你手写的值，永远按 `锚定价 × (1 − 跌幅%)`（或 `Target` 目标价）重算。想改触发价，改 `Drop%` 或 `Target`。
- **触发价锚定在 `referencePrice`**：优先级高于任何行情，计划建好后不会漂移。
- 单元格里的 `|` 要写成 `\|`，否则整行会被切错列。

### 旧数据清理

历史版本写过 `# Trades`、`# Prices` 分节，以及 `currentPrice`、`priceUpdatedAt` 两个 frontmatter 字段。这些功能已下线：

- 读入时直接忽略，不报错；
- 下一次保存该计划时（编辑、标记完成/跳过、归档、改正文）会被一并从文件里删除；
- 不主动改写文件，避免在用户没有操作时静默删数据。想立刻清理，打开计划点一次「编辑 → 保存」即可。

## 3. 计算口径

金额一律用整数「分」运算，只在读入和写盘两个边界取整。

| 指标 | 口径 |
|---|---|
| 预留资金 | 总预算 × `reserveRatio`，不参与阶段分配 |
| 可分配 | 总预算 − 预留资金 |
| 已分配 | Σ 未作废阶段的计划金额 |
| 未分配 | 可分配 − 已分配（可为负，负值用警示色标超分配） |
| 建仓进度 | Σ 已完成阶段的计划额 ÷ Σ 应执行阶段的计划额；跳过、作废阶段不计入分母 |

**阶段状态是用户意图派生态**：文件里只有 `SkippedAt`、`VoidedAt`、`ConfirmedAt` 三个标记，`待执行 / 已完成 / 已跳过 / 已失效` 全部由它们推导。

优先级：`已失效` > `已跳过` > `已完成` > `待执行`。详情页时间线里每档都有「标记完成」与「跳过」按钮；完成后该档参数在编辑计划时会被锁定，避免误改历史。

**计划状态**：有 `archivedAt` → 已归档；全部阶段完成/跳过 → 已完成；部分完成/跳过 → 进行中；否则未开始。

**下一次建仓**取第一个未了结的阶段，给出触发价、计划金额。触发价只代表「价格到了这个位置」，不等于该买——是否执行、是否跳过，都在详情页手动决定。

**右侧确认阶段只看 `ConfirmedAt`**：价格涨过确认位不会自动触发，必须手动「标记已确认」。左侧阶段全部了结之前，它也不会出现在「下一次建仓」里。

## 4. 多币种

- 计划内所有金额按本币存储与展示，列表里每行带币种后缀。
- 跨计划汇总（工作台卡片合计）优先用 `Finance/Misc.md` 里持仓行情写入的 `fxRate`（`CNY per 1 unit`），读不到再回落设置项「参考汇率」，最后兜底 1。
- 单计划可用 frontmatter `fxRateOverride` 覆盖。

## 5. 容错与并发

- 解析失败的计划文件不会出现在列表里，而是在列表下方列出路径，点开直接看原文；此时它的编辑入口全部禁用。
- 写盘用 `adapter.process` 原子替换（旧版本没有该方法时退回 `write`）。
- 同一计划的读改写串行排队；写盘前若发现磁盘内容与上次写入不同，会先把磁盘内容读回来，再叠加本次改动——你刚手改的表格不会被插件的旧内存覆盖。
- 写完盘会收到 `modify` 事件，插件用内容 hash 判定「这是我自己写的」并吞掉，不会触发重解析抖动。

## 6. 单元测试

```bash
npm test
```

用 esbuild 把纯计算模块打成临时 bundle，再交给 `node --test`（不引入测试框架）。
覆盖：金额进制与格式化、预算边界、阶段状态优先级、手动完成/跳过、触发价锚定、下一次建仓、跨币种与汇率回落、frontmatter 缺字段/非法语法、空 cell 不串列、转义竖线、未知键与未知分节保留、旧 Trades/Prices 数据清除、序列化幂等。
