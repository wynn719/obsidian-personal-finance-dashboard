import type { ReactNode } from "react";
import { t } from "../../i18n";
import { Icon } from "../infra/icon";

interface FormPageProps {
  title: ReactNode;
  /** 标题的纯文本版本，用于 title 提示（标题被省略时仍可读全名） */
  titleText?: string;
  onBack: () => void;
  /** 内容自带卡片（建仓列表 / 详情）：不再套白色底卡，也不限宽 */
  bare?: boolean;
  /** 标题旁的状态胶囊（建仓详情：计划状态） */
  chips?: ReactNode;
  /** 靠右的次要信息（持仓明细：行情更新时间），排在动作左侧 */
  meta?: ReactNode;
  /** 工具条右侧动作（建仓列表：新建；详情：编辑 / 归档 / 删除） */
  actions?: ReactNode;
  children: ReactNode;
}

/**
 * 二级页外壳 —— 全站唯一的「下钻页面」容器。
 *
 * 表单、持仓管理、建仓列表 / 详情都挂在这一层上：顶部一条返回工具条
 * （返回 · 标题 · 状态胶囊 · …… · 次要信息 · 动作），下面是页面内容。
 * 内容自带卡片的页面用 `bare`（不套白底卡、桌面不限宽），表单类用默认的
 * 白色表单卡。Esc 与「返回」按钮走 FinanceApp 同一个弹栈动作。
 *
 * 工具条的信息位与 CardHeader 同构，避免每个二级页各发明一套：
 *   title   → 本页主语（不可省略）
 *   chips   → 描述主语的短标签（计划状态）
 *   meta    → 靠右的次要数据（行情更新时间；mobile 隐藏）
 *   actions → 本页操作（统一由 PageAction 渲染，见 ./common/page-actions）
 */
export function FormPage({
  title,
  titleText,
  onBack,
  bare = false,
  chips,
  meta,
  actions,
  children,
}: FormPageProps) {
  return (
    <div
      className={
        bare ? "finance-form-page finance-form-page-bare" : "finance-form-page"
      }
    >
      <div className="finance-form-page-toolbar">
        <button
          type="button"
          className="finance-form-page-back"
          onClick={onBack}
          aria-label={t("form.back")}
          title={t("form.back")}
        >
          <Icon name="arrow-left" />
          <span className="finance-form-page-back-label">{t("form.back")}</span>
        </button>
        <span className="finance-form-page-title" title={titleText}>
          {title}
        </span>
        {chips ? <span className="finance-form-page-chips">{chips}</span> : null}
        <span className="finance-form-page-spacer" aria-hidden="true" />
        {meta ? <span className="finance-form-page-meta">{meta}</span> : null}
        {actions ? (
          <span className="finance-form-page-actions">{actions}</span>
        ) : null}
      </div>
      {bare ? (
        <div className="finance-form-page-plain">{children}</div>
      ) : (
        <div className="finance-form-page-body finance-form-surface">
          {children}
        </div>
      )}
    </div>
  );
}
