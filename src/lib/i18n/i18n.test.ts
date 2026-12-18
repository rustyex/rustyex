import { describe, expect, it } from "vitest";
import { de } from "./de";
import { en } from "./en";
import { format, intlLocale, placeholders, pluralForm, prefOf, resolveLocale } from "./locale";
import { areas } from "./areas";
import { coreEn } from "./en";
import { dateFormat, formatNumber, i18n, t, tn, tOr } from "../i18n.svelte";

const enKeys = Object.keys(en).sort();

describe("catalogs", () => {
  it("has every English key in German", () => {
    const missing = enKeys.filter((k) => !(k in de));
    expect(missing).toEqual([]);
  });

  it("has no German key that English lacks", () => {
    const extra = Object.keys(de).filter((k) => !(k in en));
    expect(extra).toEqual([]);
  });

  it("has no empty German text", () => {
    const empty = enKeys.filter((k) => !de[k as keyof typeof de].trim());
    expect(empty).toEqual([]);
  });

  it("uses the same placeholders in both languages", () => {
    const diff = enKeys.filter((k) => placeholders(en[k as keyof typeof en]).join() !== placeholders(de[k as keyof typeof de]).join());
    expect(diff).toEqual([]);
  });

  it("keeps the keys of each part under its own prefix", () => {
    const corePrefixes = new Set(Object.keys(coreEn).map((k) => k.split(".")[0]));
    for (const [name, part] of Object.entries(areas)) {
      expect(corePrefixes.has(name), name).toBe(false);
      const wrong = Object.keys(part.en).filter((k) => !k.startsWith(name + "."));
      expect(wrong, name).toEqual([]);
    }
    const total = Object.keys(coreEn).length + Object.values(areas).reduce((n, p) => n + Object.keys(p.en).length, 0);
    expect(Object.keys(en).length).toBe(total);
  });

  it("has both plural forms for every plural key", () => {
    const one = enKeys.filter((k) => k.endsWith(".one")).map((k) => k.slice(0, -4));
    const other = enKeys.filter((k) => k.endsWith(".other")).map((k) => k.slice(0, -6));
    expect(one.sort()).toEqual(other.sort());
  });
});

describe("locale helpers", () => {
  it("prefers a saved language over the system", () => {
    expect(resolveLocale("de", ["en-US"])).toBe("de");
    expect(resolveLocale("en", "de-DE")).toBe("en");
  });

  it("follows the first known system language", () => {
    expect(resolveLocale("system", ["fr-FR", "de-AT", "en"])).toBe("de");
    expect(resolveLocale(null, "de_CH")).toBe("de");
    expect(resolveLocale(undefined, ["ja-JP"])).toBe("en");
    expect(resolveLocale("xx", [])).toBe("en");
  });

  it("reads unknown saved values as system", () => {
    expect(prefOf("de")).toBe("de");
    expect(prefOf("fr")).toBe("system");
    expect(prefOf(null)).toBe("system");
  });

  it("fills placeholders and keeps unknown ones", () => {
    expect(format("Hi {name}, {n} new", { name: "Ada", n: 3 })).toBe("Hi Ada, 3 new");
    expect(format("Hi {name}", {})).toBe("Hi {name}");
    expect(placeholders("{b} and {a} and {b}")).toEqual(["a", "b"]);
  });

  it("keeps the system region for dates when the language matches", () => {
    expect(intlLocale("de", ["de-AT", "en-US"])).toBe("de-AT");
    expect(intlLocale("de", ["en-US", "de_CH"])).toBe("de-CH");
    expect(intlLocale("en", ["de-DE", "en-GB"])).toBe("en-GB");
    expect(intlLocale("de", ["en-US"])).toBe("de");
    expect(intlLocale("en", "fr-FR")).toBe("en");
    expect(intlLocale("en", null)).toBe("en");
  });

  it("picks the plural form", () => {
    expect(pluralForm("en", 1)).toBe("one");
    expect(pluralForm("en", 2)).toBe("other");
    expect(pluralForm("de", 0)).toBe("other");
  });
});

describe("t", () => {
  it("starts in English and switches with the locale", () => {
    expect(i18n.locale).toBe("en");
    expect(t("common.cancel")).toBe("Cancel");
    i18n.locale = "de";
    try {
      expect(t("common.cancel")).toBe("Abbrechen");
      expect(t("confirm.remove.body", { name: "Ada" })).toBe("Ada aus diesem Bereich entfernen?");
      expect(tn("set.seconds", 1)).toBe("1 Sekunde");
      expect(tn("set.seconds", 5)).toBe("5 Sekunden");
    } finally {
      i18n.locale = "en";
    }
    expect(tn("set.minutes", 2)).toBe("2 minutes");
  });

  it("formats dates and numbers in the app language", () => {
    const d = new Date(2026, 2, 4, 15, 5);
    i18n.locale = "de";
    try {
      expect(dateFormat({ month: "long" }).format(d)).toBe("März");
      expect(formatNumber(12345)).toBe("12.345");
    } finally {
      i18n.locale = "en";
    }
    expect(dateFormat({ month: "long" }).format(d)).toBe("March");
    expect(formatNumber(12345)).toBe("12,345");
  });

  it("falls back for unknown dynamic keys", () => {
    expect(tOr("nav.inbox", "x")).toBe("Inbox");
    expect(tOr("nav.unknown", "Custom")).toBe("Custom");
    expect(tOr("toString", "Plain")).toBe("Plain");
    expect(format("{toString}", {})).toBe("{toString}");
  });
});
