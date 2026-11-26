/**
 * 建仓计划里的场内 ETF 溢价判读。
 *
 * 场内 QDII（513500/513650/159612/159655 等）的「价格」是含溢价的成交价，
 * 不是净值。参考价带着 +6% 溢价建仓时，溢价一回落，-8% 档就会「触发」，
 * 但指数根本没跌；反过来指数跌了、溢价涨了，价格不动，该补的仓也不触发。
 * 所以触发价只是价格条件，溢价高的时候不该当成「跌到位」。
 *
 * 数据来自 EtfPremiumSection 的缓存（Misc.md），本文件只做纯查表，不联网。
 */

import type { EtfPremiumRow } from "../domain/models";

/** 溢价警戒线（%）：超过它，场内价就不再代表净值 */
export const ETF_PREMIUM_WARN_PCT = 3;

/** 按标的代码找溢价行；带 sh/sz 前缀、大小写不一致都能对上 */
export function findEtfPremium(
  rows: EtfPremiumRow[] | undefined,
  symbol: string,
): EtfPremiumRow | undefined {
  if (!rows || rows.length === 0) return undefined;
  const code = symbol.trim().replace(/^(sh|sz)/i, "").toUpperCase();
  if (!code) return undefined;
  return rows.find((row) => row.code.toUpperCase() === code);
}

/** 溢价是否已高到会干扰触发价（负溢价 / 折价不算） */
export function isPremiumHigh(row: EtfPremiumRow | undefined): boolean {
  return row !== undefined && row.premium > ETF_PREMIUM_WARN_PCT;
}
