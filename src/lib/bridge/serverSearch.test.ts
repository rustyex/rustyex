import { describe, expect, it, vi } from "vitest";
import type { SearchHit } from "../types";
import { activitiesToHits, hitKey, mergeHits, searchServer } from "./serverSearch";
import { hydraId } from "./flags";

const ROOM = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const OTHER = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const MSG1 = "11111111-1111-4111-8111-111111111111";
const MSG2 = "22222222-2222-4222-8222-222222222222";
const ME = "99999999-9999-4999-8999-999999999999";
const roomId = btoa(`ciscospark://us/ROOM/${ROOM}`).replace(/=+$/, "");
const meId = btoa(`ciscospark://us/PEOPLE/${ME}`).replace(/=+$/, "");
const rooms = [{ id: roomId, title: "Planning" }];

const act = (id: string, over: Record<string, unknown> = {}) => ({
  id, verb: "post", published: "2026-01-02T10:00:00.000Z",
  actor: { id: ME, displayName: "Me" },
  object: { displayName: "The budget for next year", content: "<p>The budget for next year</p>" },
  target: { id: ROOM },
  ...over,
});

describe("activitiesToHits", () => {
  it("maps posts in known spaces", () => {
    const hits = activitiesToHits([act(MSG1)], rooms, meId, "budget");
    expect(hits).toHaveLength(1);
    const m = hits[0].message;
    expect(m.id).toBe(hydraId("us", "MESSAGE", MSG1));
    expect(m.roomId).toBe(roomId);
    expect(m.isMine).toBe(true);
    expect(m.text).toBe("The budget for next year");
    expect(hits[0].roomTitle).toBe("Planning");
    expect(hits[0].snippet).toContain("budget");
  });

  it("skips unknown spaces, other verbs and duplicates", () => {
    const hits = activitiesToHits([
      act(MSG1), act(MSG1), act(MSG2, { target: { id: OTHER } }), act(MSG2, { verb: "acknowledge" }),
    ], rooms, meId, "budget");
    expect(hits.map((h) => h.message.id)).toEqual([hydraId("us", "MESSAGE", MSG1)]);
  });

  it("keeps the thread parent", () => {
    const hits = activitiesToHits([act(MSG2, { parent: { id: MSG1, type: "reply" } })], rooms, meId, "x");
    expect(hits[0].message.parentId).toBe(hydraId("us", "MESSAGE", MSG1));
  });

  it("returns nothing for a bad answer", () => {
    expect(activitiesToHits(null as never, rooms, meId, "x")).toEqual([]);
  });
});

describe("mergeHits", () => {
  const hit = (id: string, created: string): SearchHit => ({ message: { id, created } as SearchHit["message"], roomTitle: "", snippet: "" });

  it("adds only new messages and keeps the local order", () => {
    // The same message with a padded local id counts as a duplicate.
    const local = [hit(hydraId("us", "MESSAGE", MSG1) + "=", "2026-03-01")];
    const server = [hit(hydraId("us", "MESSAGE", MSG1), "2026-03-01"), hit(hydraId("us", "MESSAGE", MSG2), "2025-01-01"), hit("m-x", "2026-02-01")];
    const { hits, added } = mergeHits(local, server);
    expect(hits.map(hitKey)).toEqual([MSG1, "m-x", MSG2]);
    expect(added.size).toBe(2);
  });
});

describe("searchServer", () => {
  it("sends a new options object and maps the answer", async () => {
    const search = vi.fn(async (o: Record<string, unknown>) => { o.query = "cipher"; return [act(MSG1)]; });
    const sdk = { internal: { services: { waitForCatalog: async () => {} }, device: { registered: true }, search: { search } } };
    const hits = await searchServer(sdk, " budget ", rooms, meId);
    expect(hits).toHaveLength(1);
    expect(search).toHaveBeenCalledWith(expect.objectContaining({ includeRemoteClusterReferences: true }));
  });

  it("returns null without the plugin or on failure", async () => {
    expect(await searchServer({ internal: {} }, "x", rooms, meId)).toBeNull();
    const sdk = { internal: { search: { search: async () => { throw new Error("boom"); } } } };
    expect(await searchServer(sdk, "x", rooms, meId)).toBeNull();
  });
});
