// Local pins. They stay on this computer, in local storage. Other people do not see them.
import { notify } from "./core.svelte";
import { t, device } from "../i18n.svelte";
import { addPin, isPinned, makePin, parsePins, removePin, type Pin, type PinMap } from "../pins";
import type { MessageView } from "../types";

const KEY = "rustyex.pins";

function read(): string | null {
  try { return localStorage.getItem(KEY); } catch { return null; }
}

export const pins = $state<{ byRoom: PinMap }>({ byRoom: parsePins(read()) });

function save() {
  try { localStorage.setItem(KEY, JSON.stringify(pins.byRoom)); } catch { /* ignore */ }
}

export const pinsOf = (roomId: string): Pin[] => pins.byRoom[roomId] ?? [];
export const messageIsPinned = (roomId: string, id: string) => isPinned(pinsOf(roomId), id);

function put(roomId: string, list: Pin[]) {
  const next = { ...pins.byRoom };
  if (list.length > 0) next[roomId] = list;
  else delete next[roomId];
  pins.byRoom = next;
  save();
}

export function pinMessage(m: MessageView) {
  put(m.roomId, addPin(pinsOf(m.roomId), makePin(m)));
  notify(t("notice.pins.pinned", { device: device() }));
}

export function unpinMessage(roomId: string, id: string) {
  const before = pinsOf(roomId);
  put(roomId, removePin(before, id));
  notify(t("notice.pins.unpinned"), { label: t("common.undo"), run: () => put(roomId, before) });
}
