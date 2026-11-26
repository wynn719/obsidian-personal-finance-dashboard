import type { ReactNode } from "react";
import { t } from "../../i18n";
import { Icon } from "../infra/icon";

interface FormPageProps {
  title: ReactNode;
  onBack: () => void;
  /** 内容自带卡片（建仓列表 / 详情）：不再套白色底卡，也不限宽 */
  bare?: boolean;
  /** 工具条右侧动作（建仓详情：状态徽标 + 编辑 / 归档 / 删除） */
  actions?: ReactNode;
  children: ReactNode;
}

/**
 * 二级页外壳 —— 全站唯一的「下钻页面」容器。
 *
 * 表单、持仓管理、建仓列表 / 详情都挂在这一层上：顶部一条返回工具条
 * （右侧可放本页动作），下面是页面内容。内容自带卡片的页面用 `bare`
 * （不套白底卡、桌面不限宽），表单类用默认的白色表单卡。
 * Esc 与「返回」按钮走 FinanceApp 同一个弹栈动作。
 */
export function FormPage({
  title,
  onBack,
  bare = false,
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
        <span className="finance-form-page-title">{title}</span>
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
