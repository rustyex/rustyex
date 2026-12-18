// My status text and my scheduled out of office. Both stay on this Mac.
// The public People API of Webex only reads the status, so rustyex cannot set a text there.
// The plane status shows in rustyex only. Other people see the status that Webex knows.
import { api } from "../api";
import { t } from "../i18n.svelte";
import { errText } from "../util";
import { cleanStatusText, MAX_REPLY, parseOutOfOffice, periodKey, phaseOf, replyDue, replyText, validateOutOfOffice, type OutOfOffice, type Phase } from "../outOfOffice";
import type { MessageView } from "../types";
import { app, notify } from "./core.svelte";

const TEXT_KEY = "rustyex.statusText";
const OOO_KEY = "rustyex.outOfOffice";
const ANSWERED_KEY = "rustyex.outOfOffice.answered";

function read(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}
function write(key: string, value: string) {
  try { localStorage.setItem(key, value); } catch { /* The value stays for this session. */ }
}

/** The clock in ms. A timer moves it, so the phase of the schedule updates. */
export const clock = $state({ now: Date.now() });

export const ownStatus = $state({
  text: cleanStatusText(read(TEXT_KEY) ?? ""),
  ooo: parseOutOfOffice(read(OOO_KEY), new Date()),
});

let answered: { key: string; ids: Record<string, true> } = readAnswered();

function readAnswered(): { key: string; ids: Record<string, true> } {
  try {
    const v = JSON.parse(read(ANSWERED_KEY) ?? "null");
    if (v && typeof v.key === "string" && v.ids && typeof v.ids === "object") return v;
  } catch { /* use the empty list */ }
  return { key: "", ids: {} };
}

export function setStatusText(text: string) {
  ownStatus.text = cleanStatusText(text);
  write(TEXT_KEY, ownStatus.text);
}

/** Saves the schedule. Returns an error text, or null. */
export function saveOutOfOffice(next: OutOfOffice): string | null {
  const c = { ...next, message: next.message.slice(0, MAX_REPLY) };
  const error = c.enabled ? validateOutOfOffice(c) : null;
  if (error) return error;
  ownStatus.ooo = c;
  write(OOO_KEY, JSON.stringify(c));
  clock.now = Date.now();
  return null;
}

export const oooPhase = (): Phase => phaseOf(ownStatus.ooo, clock.now);
/** True while the schedule runs. The avatar then shows the plane. */
export const oooActive = () => oooPhase() === "active";

let timer: ReturnType<typeof setInterval> | undefined;

/** Starts the clock that updates the phase. Call it once after the login. */
export function startOutOfOfficeClock() {
  stopOutOfOfficeClock();
  clock.now = Date.now();
  timer = setInterval(() => (clock.now = Date.now()), 30_000);
}

export function stopOutOfOfficeClock() {
  clearInterval(timer);
  timer = undefined;
}

/**
 * Answers a new message in a direct space while the schedule runs and the user turned the reply on.
 * Each person gets one reply per run. Messages from before the run do not count.
 */
export async function maybeAutoReply(m: MessageView) {
  const c = ownStatus.ooo;
  const room = app.rooms.find((r) => r.id === m.roomId);
  if (!room?.isDirect || m.isMine || m.parentId || !m.authorId || m.authorId === app.me?.id) return;
  const now = Date.now();
  if (answered.key !== periodKey(c)) answered = { key: periodKey(c), ids: {} };
  if (!replyDue(c, now, answered.ids, m.authorId)) return;
  if (Date.parse(m.created) < now - 5 * 60_000) return;
  answered.ids[m.authorId] = true;
  write(ANSWERED_KEY, JSON.stringify(answered));
  try {
    await api.sendMessage(m.roomId, replyText(c));
  } catch (e) {
    delete answered.ids[m.authorId];
    write(ANSWERED_KEY, JSON.stringify(answered));
    notify(t("notice.ownStatus.replyFail", { error: errText(e) }));
  }
}
