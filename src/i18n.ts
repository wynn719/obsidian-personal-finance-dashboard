import { en } from "./locales/en";
import { zh } from "./locales/zh";
import type { TranslationStrings } from "./locales/types";

export type Locale = "en" | "zh";

const translations: Record<Locale, TranslationStrings> = { en, zh };

let currentLocale: Locale = "en";

/**
 * Set the current locale for the i18n module.
 */
export function setLocale(locale: Locale): void {
  currentLocale = locale;
}

/**
 * Get the current locale.
 */
export function getLocale(): Locale {
  return currentLocale;
}

/**
 * Translate a key, with optional interpolation.
 * Usage: t("modal.snapshot.saved", { month: "2025-03" })
 */
export function t(
  key: keyof TranslationStrings,
  params?: Record<string, string | number>,
): string {
  let text =
    translations[currentLocale]?.[key] ?? translations["en"][key] ?? key;

  if (params) {
    for (const [k, v] of Object.entries(params)) {
      text = text.replace(new RegExp(`\\{${k}\\}`, "g"), String(v));
    }
  }

  return text;
}
