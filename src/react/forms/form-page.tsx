import type { ReactNode } from "react";
import { t } from "../../i18n";
import { Icon } from "../icon";

interface FormPageProps {
  title: string;
  onBack: () => void;
  children: ReactNode;
}

/**
 * 表单「二级页」外壳。
 *
 * 全端（桌面 / 移动）不再用居中弹窗承载增删改表单，而是把表单铺成一页：
 * 顶部一条返回工具条 + 下方白色表单卡，视觉与建仓模块的 list/detail
 * 视图栈保持一致；Esc 与「返回」按钮走同一个弹栈动作。
 */
export function FormPage({ title, onBack, children }: FormPageProps) {
  return (
    <div className="finance-form-page">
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
      </div>
      <div className="finance-form-page-body finance-form-surface">
        {children}
      </div>
    </div>
  );
}
