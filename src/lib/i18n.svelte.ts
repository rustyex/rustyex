// Translation support. English is the source. The catalogs live in src/lib/i18n.
// t() reads the language from a $state, so text in a template changes when the language changes.
import { de } from "./i18n/de";
import { en, type MessageKey } from "./i18n/en";
import { DEVICE } from "./platform";
import { format, pluralForm, prefOf, resolveLocale, type LanguagePref, type Locale } from "./i18n/locale";

export type { MessageKey } from "./i18n/en";
export type { LanguagePref, Locale } from "./i18n/locale";

const catalogs: Record<Locale, Record<MessageKey, string>> = { en, de };
const PREF_KEY = "rustyex.uiLanguage";

/** The saved choice and the language in use. Tests use English. main.ts calls initLocale before the first render. */
export const i18n = $state<{ pref: LanguagePref; locale: Locale }>({ pref: "system", locale: "en" });

function systemLanguages(): readonly string[] {
  if (typeof navigator === "undefined") return [];
  if (navigator.languages?.length) return navigator.languages;
  return navigator.language ? [navigator.language] : [];
}

function apply() {
  i18n.locale = resolveLocale(i18n.pref, systemLanguages());
  if (typeof document !== "undefined") document.documentElement.lang = i18n.locale;
}

function readPref() {
  let saved: string | null = null;
  try { saved = localStorage.getItem(PREF_KEY); } catch { /* The choice stays "system". */ }
  i18n.pref = prefOf(saved);
  apply();
}

/**
 * Reads the saved choice and the system language. main.ts calls this before the app mounts.
 * A change of the system language and a choice in another window of rustyex apply at once.
 */
export function initLocale() {
  readPref();
  if (typeof window === "undefined") return;
  window.addEventListener("languagechange", apply);
  window.addEventListener("storage", (e) => { if (e.key === PREF_KEY) readPref(); });
}

/** Saves a new choice and applies it at once. */
export function setLanguage(pref: LanguagePref) {
  i18n.pref = prefOf(pref);
  try { localStorage.setItem(PREF_KEY, i18n.pref); } catch { /* The choice stays for this session. */ }
  apply();
}

/** The text of a key in the current language, with placeholders such as {name} filled in. */
export function t(key: MessageKey, vars?: Record<string, string | number>): string {
  return format(catalogs[i18n.locale][key] ?? en[key] ?? key, vars);
}

/** Like t for a key that is built at run time. An unknown key returns the fallback. */
export function tOr(key: string, fallback: string, vars?: Record<string, string | number>): string {
  const cat = catalogs[i18n.locale] as Record<string, string>;
  const text = Object.hasOwn(cat, key) ? cat[key] : Object.hasOwn(en, key) ? (en as Record<string, string>)[key] : undefined;
  return text === undefined ? fallback : format(text, vars);
}

type PluralSuffix<S extends string> = MessageKey extends infer K ? (K extends `${infer B}.${S}` ? B : never) : never;
/** Keys with a ".one" and an ".other" form. */
export type PluralBase = Extract<PluralSuffix<"one">, PluralSuffix<"other">>;

/** The text for a count. The count fills the placeholder {n}. */
export function tn(base: PluralBase, n: number, vars?: Record<string, string | number>): string {
  const key: MessageKey = `${base}.${pluralForm(i18n.locale, n)}`;
  return t(key, { n, ...vars });
}

/** German labels run longer than English ones. Menus with a fixed width grow by this share. */
const WIDTH_FACTOR: Record<Locale, number> = { en: 1, de: 1.2 };

/** A width in px for the current language. */
export function localeWidth(px: number): number {
  return Math.round(px * WIDTH_FACTOR[i18n.locale]);
}

/** The word for this device, "Mac" or "computer", in the UI language. */
export function device(): string {
  return DEVICE === "Mac" ? DEVICE : t("device.computer");
}
