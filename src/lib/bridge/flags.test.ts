import { describe, expect, it, vi } from "vitest";
import { activityFor, createFlag, deleteFlag, hydraId, listFlags, parseHydraId } from "./flags";

const ROOM_UUID = "11111111-2222-3333-4444-555555555555";
const MSG_UUID = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
const roomId = hydraId("us", "ROOM", ROOM_UUID);
const messageId = hydraId("us", "MESSAGE", MSG_UUID);
const base = "https://conv.example.com/conversation/api/v1";

describe("hydra ids", () => {
  it("round trips", () => {
    expect(parseHydraId(messageId)).toEqual({ cluster: "us", type: "MESSAGE", uuid: MSG_UUID });
    expect(parseHydraId("not an id")).toBeNull();
  });
  it("builds the activity", () => {
    const a = activityFor(base + "/", roomId, messageId);
    expect(a?.target.url).toBe(`${base}/conversations/${ROOM_UUID}`);
    expect(a?.url).toBe(`${base}/conversations/${ROOM_UUID}/activities/${MSG_UUID}`);
    expect(activityFor(base, "x", messageId)).toBeNull();
  });
});

describe("flag calls", () => {
  const sdk = (flag: Record<string, unknown>) => ({ internal: { services: { get: () => base }, flag } });

  it("creates and returns the url", async () => {
    const create = vi.fn().mockResolvedValue({ url: "https://flags/1" });
    expect(await createFlag(sdk({ create }), roomId, messageId)).toBe("https://flags/1");
    expect(create.mock.calls[0][0].url).toContain("/activities/" + MSG_UUID);
  });
  it("returns null or false on failure", async () => {
    const fail = vi.fn().mockRejectedValue(new Error("no"));
    expect(await createFlag(sdk({ create: fail }), roomId, messageId)).toBeNull();
    expect(await deleteFlag(sdk({ delete: fail }), "u")).toBe(false);
    expect(await listFlags(sdk({ list: fail }))).toBeNull();
    expect(await createFlag({}, roomId, messageId)).toBeNull();
  });
  it("lists flags as rest ids", async () => {
    const list = vi.fn().mockResolvedValue([
      { url: "https://flags/1", "flag-item": `${base}/conversations/${ROOM_UUID}/activities/${MSG_UUID}`, "conversation-url": `${base}/conversations/${ROOM_UUID}` },
      { url: "https://flags/2", "flag-item": "garbage" },
    ]);
    expect(await listFlags(sdk({ list }))).toEqual([{ remoteId: "https://flags/1", messageId, roomId }]);
  });
});
