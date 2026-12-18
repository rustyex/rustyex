// The personal room of another person. Menus read it from a cache that the profile fills.
import { api } from "./api";
import { copyText, notify } from "./state.svelte";
import { startPersonalMeeting } from "./calls/entry";
import type { MenuItem } from "./menus/types";
import { t } from "./i18n.svelte";

export interface PersonalRoomInfo { sip: string | null; link: string | null }
type Entry = { status: "loading" } | { status: "ready"; room: PersonalRoomInfo } | { status: "error" };

const cache = $state<Record<string, Entry>>({});

/** Stores the personal room of a loaded profile. */
export function rememberPersonalRoom(id: string, sip: string | null, link: string | null) {
  cache[id] = { status: "ready", room: { sip, link } };
}

/** Starts to load the profile once. Menus call it while they build their items, so the write waits one tick. */
export function ensurePersonalRoom(id: string | null | undefined) {
  if (!id || cache[id]) return;
  queueMicrotask(() => {
    if (cache[id]) return;
    cache[id] = { status: "loading" };
    api.personProfile(id)
      .then((p) => rememberPersonalRoom(id, p.personalRoomSip, p.personalRoomLink))
      .catch(() => { cache[id] = { status: "error" }; });
  });
}

/** The three personal room items for one person. wrap runs an action and closes the menu. */
export function personalRoomItems(id: string | null | undefined, name: string, wrap: (fn: () => void) => void, sep = false): MenuItem[] {
  ensurePersonalRoom(id);
  const e = id ? cache[id] : undefined;
  const room = e?.status === "ready" ? e.room : null;
  const link = room?.link ?? null;
  const sip = room?.sip ?? null;
  return [
    { label: t("menu.copyPrLink"), icon: "link", sep, disabled: !link, run: () => wrap(() => { if (link) void copyText(link); }) },
    { label: t("menu.copyPrSip"), icon: "phone", disabled: !sip, run: () => wrap(() => { if (sip) void copyText(sip); }) },
    {
      label: t("menu.joinPr"), icon: "video", disabled: !link && !sip,
      run: () => wrap(() => {
        if (!link && !sip) { notify(t("err.noPersonalRoom", { name })); return; }
        void startPersonalMeeting({ topic: null, link, sipAddress: sip, meetingNumber: null, hostPin: null }, name + "'s personal room");
      }),
    },
  ];
}
