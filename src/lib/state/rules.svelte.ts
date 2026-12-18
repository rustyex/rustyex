// Local rules for spaces. They run on this computer when the app starts, when a new space appears
// and when the day changes. Webex does not know them.
import { untrack } from "svelte";
import { app } from "./core.svelte";
import { setPrefs } from "./spaces.svelte";
import { setNotifyLevel, notifyLevelOfRoom } from "./prefs.svelte";
import { checkRule, MAX_RULES, parseRules, planRules, type Rule, type RuleRoom } from "../rules";

const KEY = "rustyex.rules";
const HELD_KEY = "rustyex.rules.weekendMuted";

function read(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}
function write(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* ignore */ }
}

function readHeld(): string[] {
  try {
    const v = JSON.parse(read(HELD_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch { return []; }
}

export const rules = $state<{ list: Rule[] }>({ list: parseRules(read(KEY)) });

let seen = new Set<string>();
let started = false;

const roomOf = (r: (typeof app.rooms)[number]): RuleRoom => ({ id: r.id, title: r.title, isDirect: r.isDirect, folder: r.folder, muted: r.muted, notify: notifyLevelOfRoom(r) });

/** Applies the rules to the given spaces. Applies them to all spaces when ids is null. */
export async function applyRules(ids: Set<string> | null = null, now = new Date()): Promise<number> {
  const all = app.rooms.map(roomOf);
  const target = ids ? all.filter((r) => ids.has(r.id)) : all;
  // The weekend list covers every space, so a plan for a few spaces must not drop the others.
  const plan = planRules(rules.list, target, now, readHeld());
  const heldAll = new Set(readHeld());
  for (const r of target) heldAll.delete(r.id);
  for (const id of plan.weekendMuted) heldAll.add(id);
  write(HELD_KEY, [...heldAll]);
  for (const p of plan.patches) {
    const patch: { folder?: string | null; muted?: boolean } = {};
    if (p.folder !== undefined) patch.folder = p.folder;
    if (p.muted !== undefined) patch.muted = p.muted;
    if (Object.keys(patch).length > 0) await setPrefs(p.roomId, patch);
    if (p.notify !== undefined) await setNotifyLevel(p.roomId, p.notify);
  }
  return plan.patches.length;
}

/** Call when the list of spaces changes. The first call applies the rules to all spaces. Later calls only look at new spaces. */
export function onRoomsChanged() {
  if (app.rooms.length === 0) return;
  const ids = new Set(app.rooms.map((r) => r.id));
  const fresh = started ? new Set([...ids].filter((id) => !seen.has(id))) : null;
  started = true;
  seen = ids;
  if (fresh && fresh.size === 0) return;
  untrack(() => { void applyRules(fresh); });
}

/** Checks once a minute if the day changed, so weekend rules switch at midnight. Returns a stop function. */
export function startRulesClock(): () => void {
  let day = new Date().toDateString();
  const t = setInterval(() => {
    const d = new Date().toDateString();
    if (d !== day) { day = d; void applyRules(null); }
  }, 60_000);
  return () => clearInterval(t);
}

function put(list: Rule[]) {
  rules.list = list;
  write(KEY, list);
  void applyRules(null);
}

/** Returns an error text, or null. */
export function saveRule(rule: Rule): string | null {
  const err = checkRule(rule);
  if (err) return err;
  const i = rules.list.findIndex((r) => r.id === rule.id);
  if (i < 0 && rules.list.length >= MAX_RULES) return "You can have " + MAX_RULES + " rules.";
  put(i < 0 ? [...rules.list, rule] : rules.list.map((r) => (r.id === rule.id ? rule : r)));
  return null;
}

export function deleteRule(id: string) {
  put(rules.list.filter((r) => r.id !== id));
}

export function moveRule(id: string, delta: number) {
  const from = rules.list.findIndex((r) => r.id === id);
  const to = Math.max(0, Math.min(rules.list.length - 1, from + delta));
  if (from < 0 || to === from) return;
  const out = [...rules.list];
  const [item] = out.splice(from, 1);
  out.splice(to, 0, item);
  put(out);
}

export const newRuleId = () => "rule" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
