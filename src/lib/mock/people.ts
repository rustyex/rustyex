// Mock of the people commands for demo mode. Same shape as ../api/people.ts.
import type { PersonProfile, PersonalRoom } from "../types";
import type { PeopleApi } from "../api/people";
import { ids, ME, DIRECTORY, PROFILE_EXTRA, presence, ME_STATUS, delay, clone } from "./core";

/** Extra fields. The first demo person has all of them. */
const MORE: Record<string, Partial<PersonProfile>> = {
  "u-1": {
    nickname: "Pri", sipAddresses: ["priya.nair@example.webex.com", "priya.nair@corp.example.com"], extension: "4101",
    managerName: "Jonas Weber", managerId: "u-2", address: "Königstraße 1, 70173 Stuttgart, DE",
    timezone: "Europe/Berlin", created: "2021-03-04T09:00:00.000Z", personType: "person",
  },
  "u-3": { timezone: "America/New_York", created: "2022-09-12T09:00:00.000Z", managerName: "Jonas Weber", managerId: "u-2" },
  "u-4": { personType: "bot" },
};

export const peopleMock: PeopleApi = {
  searchPeople: async (query) => {
    const q = query.trim().toLowerCase();
    if (q.length < 2) return [];
    const found = DIRECTORY.filter((p) => p.displayName.toLowerCase().includes(q) || (p.email ?? "").includes(q)).map((p) => ({ ...p, status: presence.get(p.id) ?? null, title: PROFILE_EXTRA[p.id]?.title ?? null, department: PROFILE_EXTRA[p.id]?.department ?? null }));
    return delay(clone(found), 200);
  },
  personProfile: async (personId) => {
    const p = personId === ME.id ? { id: ME.id, displayName: ME.displayName, email: ME.email, avatar: null, status: ME_STATUS } : DIRECTORY.find((x) => x.id === personId);
    if (!p) throw "Person not found.";
    const extra = PROFILE_EXTRA[p.id];
    // The demo people have a personal room, except Anna Schmidt.
    const sip = p.id === "u-9" ? null : p.displayName.toLowerCase().replace(/[^a-z]+/g, ".") + "@example.webex.com";
    const profile: PersonProfile = {
      id: p.id, displayName: p.displayName, emails: p.email ? [p.email] : [], avatar: p.avatar,
      status: p.id === ME.id ? ME_STATUS : presence.get(p.id) ?? null,
      title: extra?.title ?? null, department: extra?.department ?? null, phoneNumbers: extra?.phoneNumbers ?? [],
      lastActivity: extra?.lastActivity ?? null,
      personalRoomSip: sip, personalRoomLink: sip ? "https://example.webex.com/meet/" + sip.split("@")[0] : null,
      nickname: null, sipAddresses: sip ? [sip] : [], extension: null, managerName: null, managerId: null,
      address: null, timezone: null, created: null, personType: "person",
      ...MORE[p.id],
    };
    return delay(clone(profile), 150);
  },
  peopleStatus: async (ids) => {
    // Move a few people to another status so that a refresh shows a change.
    const cycle = ["active", "inactive", "meeting", "DoNotDisturb", "active"];
    return delay(ids.filter((id) => presence.has(id)).map((id) => {
      if (Math.random() < 0.15) presence.set(id, cycle[Math.floor(Math.random() * cycle.length)]);
      return { id, status: presence.get(id) ?? null };
    }), 120);
  },
  personalRoom: async () => {
    const unavailable = typeof location !== "undefined" && new URLSearchParams(location.search).get("personal") === "unavailable";
    const room: PersonalRoom | null = unavailable ? null : {
      topic: "Alex Morgan's room", link: "https://example.webex.com/meet/alex.morgan", sipAddress: "alex.morgan@example.webex.com",
      meetingNumber: "2551 987 654", hostPin: "482910",
    };
    return delay(room, 250);
  },
};
