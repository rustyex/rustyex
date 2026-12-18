// Repair of the local data. The panel in Settings, Advanced shows the steps and their results.
import { DEVICE } from "../platform";
import { api } from "../api";
import type { RepairInfo } from "../api/repair";
import { describeSearch, describeServer, describeUnread } from "../repair";
import { errText } from "../util";
import { app } from "./core.svelte";
import { notify } from "./core.svelte";
import { selectRoom, refreshRooms } from "./rooms.svelte";
import { syncServerReadState } from "./read.svelte";

export type StepStatus = "pending" | "running" | "done" | "skipped" | "error";
export interface RepairStep { id: "search" | "unread" | "server"; label: string; status: StepStatus; detail: string }

const fresh = (): RepairStep[] => [
  { id: "search", label: "Rebuild the search index", status: "pending", detail: "" },
  { id: "unread", label: "Recount unread from the cache", status: "pending", detail: "" },
  { id: "server", label: "Check the read state with Webex", status: "pending", detail: "" },
];

export const repair = $state<{ running: boolean; finished: boolean; steps: RepairStep[]; info: RepairInfo | null; clearResult: string }>({
  running: false, finished: false, steps: fresh(), info: null, clearResult: "",
});

export async function loadRepairInfo() {
  try { repair.info = await api.repairInfo(); } catch { repair.info = null; }
}

async function runStep(step: RepairStep, work: () => Promise<{ status: StepStatus; detail: string }>) {
  step.status = "running";
  try {
    const r = await work();
    step.status = r.status;
    step.detail = r.detail;
  } catch (e) {
    step.status = "error";
    step.detail = errText(e);
  }
}

/** Runs the three steps one after the other. A failed step does not stop the next one. */
export async function runRepair() {
  if (repair.running) return;
  repair.running = true;
  repair.finished = false;
  repair.clearResult = "";
  repair.steps = fresh();
  const [search, unread, server] = repair.steps;
  await runStep(search, async () => ({ status: "done", detail: describeSearch(await api.repairRebuildSearch()) }));
  await runStep(unread, async () => ({ status: "done", detail: describeUnread(await api.repairRecountUnread()) }));
  await runStep(server, async () => {
    const r = await syncServerReadState();
    return { status: r.status === "done" ? "done" : "skipped", detail: describeServer(r.status, r.moved) };
  });
  await refreshRooms();
  await loadRepairInfo();
  repair.running = false;
  repair.finished = true;
}

/** Asks first, then deletes the cached messages. The next sync loads them again. */
export function confirmClearCache() {
  app.confirm = {
    title: "Clear the message cache",
    body: `rustyex deletes all cached messages on this ${DEVICE} and loads them again from Webex. Search and spaces are empty until that is done. Drafts, saved items and settings stay.`,
    label: "Clear the cache",
    danger: true,
    run: clearCache,
  };
}

async function clearCache() {
  try {
    const n = await api.repairClearCache();
    app.messages = {};
    app.noMore = {};
    await refreshRooms();
    if (app.selectedId) void selectRoom(app.selectedId);
    repair.clearResult = "Deleted " + n + (n === 1 ? " message." : " messages.") + " rustyex loads the history again.";
    await loadRepairInfo();
  } catch (e) {
    notify(errText(e));
  }
}
