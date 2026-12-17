// Mock of the outbox commands for demo mode. Same shape as ../api/outbox.ts.
// Add ?outbox=1 to the demo URL to start with a scheduled and a failed message in the first space.
import type { OutboxApi } from "../api/outbox";
import type { OutboxView } from "../types";
import { messagesMock } from "./messages";
import { delay, emit, ids } from "./core";

const items: OutboxView[] = [];
let seeded = false;

function seed() {
  if (seeded) return;
  seeded = true;
  if (typeof location === "undefined" || !new URLSearchParams(location.search).has("outbox")) return;
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  tomorrow.setHours(9, 0, 0, 0);
  const base = { roomId: "r-1", parentId: null, files: [], late: false, created: new Date().toISOString() };
  items.push({ ...base, id: "ob-demo-1", markdown: "Morning all. Here is the release plan for **tomorrow**.", dueAt: tomorrow.toISOString(), state: "scheduled", error: null });
  items.push({ ...base, id: "ob-demo-2", markdown: "Can someone review the draft?", dueAt: null, state: "failed", error: "webex api returned 403: You do not have access to this space" });
}

function changed() {
  emit({ kind: "outboxChanged" });
}

/** Pretends that Webex accepted the message. */
async function deliver(item: OutboxView) {
  if (!items.includes(item)) return;
  item.state = "sending";
  changed();
  await delay(null, 700);
  if (!items.includes(item)) return;
  items.splice(items.indexOf(item), 1);
  await messagesMock.sendMessage(item.roomId, item.markdown, item.parentId);
  changed();
}

function arm(item: OutboxView) {
  const wait = item.dueAt ? Math.max(0, new Date(item.dueAt).getTime() - Date.now()) : 0;
  // setTimeout stops working above 2^31 ms. Far dates stay scheduled in the demo.
  if (wait < 2 ** 31 - 1) setTimeout(() => void deliver(item), wait + 800);
}

export const outboxMock: OutboxApi = {
  queueMessage: async (roomId, parentId, markdown, files = [], dueAt = null) => {
    seed();
    const later = dueAt && new Date(dueAt).getTime() > Date.now() ? dueAt : null;
    const item: OutboxView = {
      id: "ob-" + ids.n++, roomId, parentId, markdown, files: files.map((f) => ({ fileName: f.fileName, mimeType: f.mimeType })),
      dueAt: later, state: later ? "scheduled" : "queued", error: null, late: false, created: new Date().toISOString(),
    };
    items.push(item);
    arm(item);
    changed();
    return delay(structuredClone(item));
  },
  outbox: async () => {
    seed();
    return delay(structuredClone(items), 60);
  },
  cancelOutbox: async (id) => {
    const i = items.findIndex((x) => x.id === id);
    if (i >= 0) items.splice(i, 1);
    changed();
  },
  sendOutboxNow: async (id) => {
    const item = items.find((x) => x.id === id);
    if (!item) return;
    item.dueAt = null;
    item.error = null;
    item.state = "queued";
    changed();
    void deliver(item);
  },
};
