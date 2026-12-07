import { clampPct } from "../../../accumulation/money";

interface AccProgressProps {
  /** 0~100 */
  value: number;
  /** 超出预算等异常态改用警示色 */
  over?: boolean;
}

/** 进度条。纯 CSS，不用图表库：它只有一段长度要表达。 */
export function AccProgress({ value, over }: AccProgressProps) {
  return (
    <span className="finance-acc-bar" data-over={over ? "true" : undefined}>
      <span className="finance-acc-bar-fill" style={{ width: `${clampPct(value)}%` }} />
    </span>
  );
}
