// Pure helpers of the translation support. They hold no state, so tests can run them without the UI.

/** The languages of the UI. English is the source language. */
export const LOCALES = ["en", "de"] as const;
export type Locale = (typeof LOCALES)[number];
/** The saved choice. "system" follows the language of the system. */
export type LanguagePref = "system" | Locale;

export function isLocale(v: unknown): v is Locale {
  return typeof v === "string" && (LOCALES as readonly string[]).includes(v);
}

/** The UI language. A saved language wins. Otherwise the first system language that rustyex has. English is the fallback. */
export function resolveLocale(pref: string | null | undefined, system: string | readonly string[] | null | undefined): Locale {
  if (isLocale(pref)) return pref;
  const list = typeof system === "string" ? [system] : (system ?? []);
  for (const tag of list) {
    const base = String(tag).toLowerCase().split(/[-_]/)[0];
    if (isLocale(base)) return base;
  }
  return "en";
}

/** Reads a saved choice. Unknown values mean "system". */
export function prefOf(saved: string | null | undefined): LanguagePref {
  return isLocale(saved) ? saved : "system";
}

/** Fills placeholders such as {name}. A missing value keeps the placeholder. */
export function format(template: string, vars?: Record<string, string | number>): string {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (all, name: string) => (Object.hasOwn(vars, name) && vars[name] !== undefined ? String(vars[name]) : all));
}

/** The placeholder names of a message, sorted. */
export function placeholders(template: string): string[] {
  return [...new Set([...template.matchAll(/\{(\w+)\}/g)].map((m) => m[1]))].sort();
}

const pluralRules: Partial<Record<Locale, Intl.PluralRules>> = {};

/** The plural form of a count. English and German only need "one" and "other". */
export function pluralForm(locale: Locale, n: number): "one" | "other" {
  return (pluralRules[locale] ??= new Intl.PluralRules(locale)).select(n) === "one" ? "one" : "other";
}
