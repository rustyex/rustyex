// Registry of rail views, room tabs and dialogs. NavRail, RoomPane, MeetingsView and App read it.
// A later task replaces a stub component and sets enabled to true.
import type { Component } from "svelte";
import type { IconName } from "../Icon.svelte";
import type { RoomView } from "../types";
import SavedView from "./SavedView.svelte";
import InboxView from "../InboxView.svelte";
import { savedBadge } from "../state/saved.svelte";
import CallingView from "./CallingView.svelte";
import TeamPage from "./TeamPage.svelte";
import PeopleView from "./PeopleView.svelte";
import RecordingsTab from "./RecordingsTab.svelte";
import ForwardDialog from "./ForwardDialog.svelte";
import AvailabilityMenu from "./AvailabilityMenu.svelte";
import PreJoinSheet from "./PreJoinSheet.svelte";
import ScheduleDialog from "./ScheduleDialog.svelte";
import SummaryDialog from "../llm/SummaryDialog.svelte";
import McpApprovalDialog from "../McpApprovalDialog.svelte";
import { registryRev } from "./registry.svelte";

/** A view in the main area that a button of the nav rail opens. */
export interface RailViewDef {
  id: string;
  label: string;
  icon: IconName;
  component: Component;
  order: number;
  enabled: boolean;
  /** Badge count. 0 hides the badge. */
  badge?: () => number;
}

/** A tab of the room pane. */
export interface TabDef {
  id: string;
  label: string;
  component: Component<{ room: RoomView }>;
  order: number;
  enabled: boolean;
  /** Hides the tab for rooms where it does not apply. */
  appliesTo?: (room: RoomView) => boolean;
}

/** A dialog, sheet or menu that App mounts once. The component decides itself when it shows. */
export interface DialogDef {
  id: string;
  component: Component;
  enabled: boolean;
}

const rail: RailViewDef[] = [
  { id: "inbox", label: "Inbox", icon: "inbox", component: InboxView, order: 40, enabled: true },
  { id: "saved", label: "Saved", icon: "bookmark", component: SavedView, order: 50, enabled: true, badge: savedBadge },
  { id: "people", label: "People", icon: "users", component: PeopleView, order: 45, enabled: true },
  { id: "calling", label: "Calling", icon: "phone", component: CallingView, order: 60, enabled: false },
  { id: "team", label: "Team", icon: "users", component: TeamPage, order: 70, enabled: false },
];
const tabs: TabDef[] = [
  { id: "recordings", label: "Recordings", component: RecordingsTab as unknown as Component<{ room: RoomView }>, order: 50, enabled: false },
];
const dialogs: DialogDef[] = [
  { id: "forward", component: ForwardDialog, enabled: true },
  { id: "availability", component: AvailabilityMenu, enabled: false },
  { id: "prejoin", component: PreJoinSheet, enabled: false },
  { id: "schedule-room", component: ScheduleDialog, enabled: true },
  { id: "summary", component: SummaryDialog, enabled: true },
  { id: "mcp-approval", component: McpApprovalDialog, enabled: true },
];

const byOrder = <T extends { order: number }>(a: T, b: T) => a.order - b.order;

/** Enabled rail views in order. */
export const railViews = (): RailViewDef[] => { void registryRev.n; return rail.filter((v) => v.enabled).sort(byOrder); };
/** Enabled tabs in order, for one room. */
export const roomTabs = (room?: RoomView): TabDef[] => {
  void registryRev.n;
  return tabs.filter((t) => t.enabled && (!room || !t.appliesTo || t.appliesTo(room))).sort(byOrder);
};
/** Enabled dialogs. */
export const dialogViews = (): DialogDef[] => { void registryRev.n; return dialogs.filter((d) => d.enabled); };

export function registerRailView(def: RailViewDef) { upsert(rail, def); }
export function registerTab(def: TabDef) { upsert(tabs, def); }
export function registerDialog(def: DialogDef) { upsert(dialogs, def); }

function upsert<T extends { id: string }>(list: T[], def: T) {
  const i = list.findIndex((x) => x.id === def.id);
  if (i >= 0) list[i] = def;
  else list.push(def);
  registryRev.n++;
}
