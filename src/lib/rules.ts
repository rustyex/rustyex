// Local rules for spaces. A rule has a condition on the name or the type of a space and one action.
// Rules run on this computer only. Webex does not know them. Pure logic.
import { t } from "./i18n.svelte";

export type NameOp = "contains" | "startsWith" | "endsWith" | "equals";
export type SpaceType = "any" | "direct" | "group";
export type ActionKind = "folder" | "mute" | "muteWeekends" | "notify";
export type NotifyValue = "all" | "mentions" | "off";

export interface Rule {
  id: string;
  /** Empty text matches every name. */
  nameOp: NameOp;
  nameText: string;
  spaceType: SpaceType;
  action: ActionKind;
  /** The folder name for "folder". The level for "notify". Unused for the others. */
  value: string;
}

export interface RuleRoom { id: string; title: string; isDirect: boolean; folder: string | null; muted: boolean; notify?: NotifyValue }

export interface Patch { roomId: string; folder?: string | null; muted?: boolean; notify?: NotifyValue }

export const MAX_RULES = 30;
export const ACTION_LABELS: Record<ActionKind, string> = {
  folder: "Move to folder",
  mute: "Mute",
  muteWeekends: "Mute on weekends",
  notify: "Set notification level",
};

/** Returns an error text for a rule that cannot work, or null. */
export function checkRule(r: Rule): string | null {
  if (r.nameText.trim() === "" && r.spaceType === "any") return t("logic.rule.err.nameOrType");
  if (r.action === "folder" && r.value.trim() === "") return t("logic.rule.err.folderName");
  if (r.action === "folder" && r.value.trim().length > 40) return t("logic.rule.err.folderLong", { max: 40 });
  if (r.action === "notify" && !["all", "mentions", "off"].includes(r.value)) return t("logic.rule.err.notifyLevel");
  return null;
}

export function matches(r: Rule, room: RuleRoom): boolean {
  if (r.spaceType === "direct" && !room.isDirect) return false;
  if (r.spaceType === "group" && room.isDirect) return false;
  const text = r.nameText.trim().toLowerCase();
  if (!text) return true;
  const title = room.title.toLowerCase();
  switch (r.nameOp) {
    case "contains": return title.includes(text);
    case "startsWith": return title.startsWith(text);
    case "endsWith": return title.endsWith(text);
    case "equals": return title === text;
  }
}

export const isWeekend = (d: Date) => d.getDay() === 0 || d.getDay() === 6;

/** A short sentence that describes the rule. */
export function describeRule(r: Rule): string {
  const type = r.spaceType === "direct" ? t("logic.rule.type.direct") : r.spaceType === "group" ? t("logic.rule.type.group") : t("logic.rule.type.any");
  const target = r.nameText.trim() ? t("logic.rule.target", { type, name: t(`logic.rule.name.${r.nameOp}`, { text: r.nameText.trim() }) }) : type;
  const action = r.action === "folder" ? t("logic.rule.act.folder", { folder: r.value.trim() })
    : r.action === "notify" ? t(r.value === "mentions" ? "logic.rule.act.notifyMentions" : r.value === "off" ? "logic.rule.act.notifyOff" : "logic.rule.act.notifyAll")
    : r.action === "mute" ? t("logic.rule.act.mute")
    : t("logic.rule.act.muteWeekends");
  return t("logic.rule.sentence", { target, action });
}

export interface Plan { patches: Patch[]; weekendMuted: string[] }

/**
 * Works out what the rules change. It only lists differences, so a second run gives no patches.
 * weekendMuted holds the spaces that a weekend rule muted. On a weekday they get unmuted again.
 * A later rule overrides an earlier one for the same action.
 */
export function planRules(rules: Rule[], rooms: RuleRoom[], now: Date, weekendMuted: string[]): Plan {
  const weekend = isWeekend(now);
  const held = new Set(weekendMuted);
  const patches: Patch[] = [];
  for (const room of rooms) {
    let folder: string | undefined;
    let notify: NotifyValue | undefined;
    let mute = false;
    let weekendRule = false;
    for (const r of rules) {
      if (checkRule(r) || !matches(r, room)) continue;
      if (r.action === "folder") folder = r.value.trim();
      else if (r.action === "notify") notify = r.value as NotifyValue;
      else if (r.action === "mute") mute = true;
      else weekendRule = true;
    }
    const patch: Patch = { roomId: room.id };
    if (folder !== undefined && folder !== room.folder) patch.folder = folder;
    if (notify !== undefined && notify !== (room.notify ?? "all")) patch.notify = notify;
    let muted = room.muted;
    if (mute) muted = true;
    if (weekendRule && weekend && !room.muted) { muted = true; held.add(room.id); }
    // On a weekday a space that a weekend rule muted gets sound again, even when the rule is gone.
    if (!weekend && held.has(room.id)) { if (!mute) muted = false; held.delete(room.id); }
    if (muted !== room.muted) patch.muted = muted;
    if (Object.keys(patch).length > 1) patches.push(patch);
  }
  // A space that left the list cannot stay in the set.
  const ids = new Set(rooms.map((r) => r.id));
  return { patches, weekendMuted: [...held].filter((id) => ids.has(id)) };
}

/** Reads the stored text. Broken data gives an empty list. */
export function parseRules(raw: string | null): Rule[] {
  if (!raw) return [];
  let data: unknown;
  try { data = JSON.parse(raw); } catch { return []; }
  if (!Array.isArray(data)) return [];
  const ops = ["contains", "startsWith", "endsWith", "equals"];
  const types = ["any", "direct", "group"];
  const acts = ["folder", "mute", "muteWeekends", "notify"];
  return data
    .filter((r): r is Rule => !!r && typeof r.id === "string" && ops.includes(r.nameOp) && types.includes(r.spaceType) && acts.includes(r.action) && typeof r.nameText === "string" && typeof r.value === "string")
    .map((r) => ({ id: r.id, nameOp: r.nameOp, nameText: r.nameText, spaceType: r.spaceType, action: r.action, value: r.value }))
    .slice(0, MAX_RULES);
}
