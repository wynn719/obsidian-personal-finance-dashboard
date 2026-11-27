/**
 * 用 esbuild 把各测试入口打成临时 bundle，再交给 node --test。
 * 不引入 vitest/jest —— 本仓库的依赖表里没有测试框架，也不该为它加一个。
 */
import esbuild from "esbuild";
import { mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const here = fileURLToPath(new URL(".", import.meta.url));
const root = resolve(here, "..");

/** 每个 suite 一个入口 + 一个测试目录 + 一个传给测试的环境变量（bundle 路径） */
const suites = [
  {
    name: "accumulation",
    entry: "tests/accumulation/entry.mjs",
    testDir: "tests/accumulation",
    env: "ACC_BUNDLE",
  },
  {
    name: "market",
    entry: "tests/market/entry.mjs",
    testDir: "tests/market",
    env: "MARKET_BUNDLE",
  },
  {
    name: "misc",
    entry: "tests/misc/entry.mjs",
    testDir: "tests/misc",
    env: "MISC_BUNDLE",
  },
  {
    name: "finance",
    entry: "tests/finance/entry.mjs",
    testDir: "tests/finance",
    env: "FINANCE_BUNDLE",
  },
  {
    name: "checkins",
    entry: "tests/checkins/entry.mjs",
    testDir: "tests/checkins",
    env: "CHECKIN_BUNDLE",
  },
];

let failed = false;

for (const suite of suites) {
  const outDir = mkdtempSync(join(tmpdir(), `fd-${suite.name}-test-`));
  const outfile = join(outDir, "bundle.mjs");

  await esbuild.build({
    entryPoints: [join(root, suite.entry)],
    bundle: true,
    platform: "node",
    format: "esm",
    target: "node20",
    outfile,
    logLevel: "warning",
    alias: { obsidian: join(root, "tests/stubs/obsidian.mjs") },
  });

  const testDir = join(root, suite.testDir);
  const files = readdirSync(testDir)
    .filter((name) => name.endsWith(".test.mjs"))
    .sort()
    .map((name) => join(testDir, name));

  if (files.length === 0) {
    console.error(`no test files found in ${suite.testDir}`);
    process.exit(1);
  }

  const result = spawnSync(process.execPath, ["--test", ...files], {
    stdio: "inherit",
    env: { ...process.env, [suite.env]: outfile },
  });

  if (result.status !== 0) failed = true;
}

process.exit(failed ? 1 : 0);
