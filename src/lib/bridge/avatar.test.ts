import { describe, expect, it, vi } from "vitest";
import type { AvatarEntry } from "../api/avatars";
import { decodeRestId, downloadAvatar, fetchConversation, parseConversation, syncAvatars, toBytes, type AvatarSyncDeps } from "./avatar";

const b64 = (s: string) => btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const roomId = (n: number) => b64(`ciscospark://us/ROOM/0000000${n}-0000-0000-0000-000000000000`);
const GENERAL = "0000000a-0000-0000-0000-000000000000";

/** A mock of the SDK. It has the shapes of internal.conversation.get and download. No call leaves the process. */
function mockSdk(convs: Record<string, any>, files: Record<string, any> = {}) {
  const get = vi.fn(async ({ id }: { id: string }) => { if (!convs[id]) throw new Error("404"); return convs[id]; });
  const download = vi.fn(async (a: { url: string }) => { if (!files[a.url]) throw new Error("no file"); return files[a.url]; });
  const request = vi.fn(async ({ uri }: { uri: string }) => ({ body: { objectType: "team", url: uri, generalConversationUuid: GENERAL } }));
  return { internal: { conversation: { get, download } }, request, spies: { get, download, request } };
}

const shrink = async (b: Uint8Array) => "data:image/png;base64,S" + b.length;

function deps(sdk: any, over: Partial<AvatarSyncDeps> = {}) {
  const log = { avatars: [] as [string, string | null][], general: [] as [string, string][], put: [] as AvatarEntry[], removed: [] as string[] };
  const d: AvatarSyncDeps = {
    sdk, shrink,
    rooms: [{ id: roomId(1), teamId: "t1", isDirect: false }],
    cached: new Map(),
    put: async (e) => { log.put.push(e); },
    remove: async (id) => { log.removed.push(id); },
    onAvatar: (id, u) => log.avatars.push([id, u]),
    onGeneral: (t, u) => log.general.push([t, u]),
    stopped: () => false,
    ...over,
  };
  return { d, log };
}

describe("decodeRestId", () => {
  it("returns cluster, type and uuid", () => {
    expect(decodeRestId(roomId(1))).toEqual({ cluster: "us", type: "ROOM", uuid: "00000001-0000-0000-0000-000000000000" });
  });
  it("returns null for other text", () => {
    expect(decodeRestId("r-1")).toBeNull();
    expect(decodeRestId("%%%")).toBeNull();
  });
});

describe("toBytes", () => {
  it("reads Uint8Array, ArrayBuffer, views and Blob", async () => {
    expect(await toBytes(new Uint8Array([1, 2]))).toEqual(new Uint8Array([1, 2]));
    expect(await toBytes(new Uint8Array([3, 4]).buffer)).toEqual(new Uint8Array([3, 4]));
    expect(await toBytes(new Blob([new Uint8Array([5, 6])]))).toEqual(new Uint8Array([5, 6]));
    expect(await toBytes(null)).toBeNull();
    expect(await toBytes("text")).toBeNull();
  });
});

describe("parseConversation", () => {
  it("reads avatar and team", () => {
    const i = parseConversation({ avatar: { url: "https://f/a", mimeType: "image/png" }, team: { url: "https://c/teams/1", generalConversationUuid: GENERAL } });
    expect(i.avatar?.url).toBe("https://f/a");
    expect(i.team).toEqual({ url: "https://c/teams/1", generalUuid: GENERAL });
  });
  it("accepts a conversation without both", () => {
    expect(parseConversation({})).toEqual({ avatar: null, team: null });
    expect(parseConversation(null)).toEqual({ avatar: null, team: null });
    expect(parseConversation({ avatar: {} }).avatar).toBeNull();
  });
});

describe("fetchConversation and downloadAvatar", () => {
  it("asks with the uuid and the cluster of the room id", async () => {
    const sdk = mockSdk({ "00000001-0000-0000-0000-000000000000": { avatar: { url: "https://f/a" } } });
    const info = await fetchConversation(sdk, roomId(1));
    expect(info?.avatar?.url).toBe("https://f/a");
    expect(sdk.spies.get).toHaveBeenCalledWith({ id: "00000001-0000-0000-0000-000000000000", cluster: "us" }, { activitiesLimit: 0 });
  });
  it("returns null when the SDK returns something that is not an object", async () => {
    const sdk = mockSdk({ "00000001-0000-0000-0000-000000000000": "oops" as any });
    expect(await fetchConversation(sdk, roomId(1))).toBeNull();
    const none = mockSdk({ "00000001-0000-0000-0000-000000000000": null as any });
    expect(await fetchConversation(none, roomId(1))).toBeNull();
  });
  it("returns null for a bad id and for an SDK error", async () => {
    const sdk = mockSdk({});
    expect(await fetchConversation(sdk, "r-1")).toBeNull();
    expect(await fetchConversation(sdk, roomId(2))).toBeNull();
  });
  it("downloads and shrinks, and returns null on a failure", async () => {
    const sdk = mockSdk({}, { "https://f/a": new Blob([new Uint8Array([1, 2, 3])], { type: "image/jpeg" }) });
    expect(await downloadAvatar(sdk, { url: "https://f/a" }, shrink)).toBe("data:image/png;base64,S3");
    expect(await downloadAvatar(sdk, { url: "https://f/none" }, shrink)).toBeNull();
    expect(await downloadAvatar(sdk, { url: "https://f/a" }, async () => null)).toBeNull();
  });
});

describe("syncAvatars", () => {
  const conv = (url: string | null, team: any = null) => ({ avatar: url ? { url } : undefined, team });
  const files = { "https://f/a": new Uint8Array([9, 9]), "https://f/b": new Uint8Array([8]) };
  const id1 = "00000001-0000-0000-0000-000000000000";

  it("stores a new avatar and reports it", async () => {
    const sdk = mockSdk({ [id1]: conv("https://f/a") }, files);
    const { d, log } = deps(sdk);
    const r = await syncAvatars(d);
    expect(r).toEqual({ checked: 1, updated: 1, removed: 0, failed: 0 });
    expect(log.put[0]).toEqual({ roomId: roomId(1), url: "https://f/a", dataUrl: "data:image/png;base64,S2" });
    expect(log.avatars).toEqual([[roomId(1), "data:image/png;base64,S2"]]);
  });

  it("skips the download when the cached url is the same", async () => {
    const sdk = mockSdk({ [id1]: conv("https://f/a") }, files);
    const cached = new Map([[roomId(1), { roomId: roomId(1), url: "https://f/a", dataUrl: "data:image/png;base64,X" }]]);
    const { d, log } = deps(sdk, { cached });
    const r = await syncAvatars(d);
    expect(r.updated).toBe(0);
    expect(sdk.spies.download).not.toHaveBeenCalled();
    expect(log.put).toEqual([]);
  });

  it("loads again when the url changed", async () => {
    const sdk = mockSdk({ [id1]: conv("https://f/b") }, files);
    const cached = new Map([[roomId(1), { roomId: roomId(1), url: "https://f/a", dataUrl: "data:image/png;base64,X" }]]);
    const { d, log } = deps(sdk, { cached });
    expect((await syncAvatars(d)).updated).toBe(1);
    expect(log.put[0].url).toBe("https://f/b");
  });

  it("removes a cached avatar when the space has none now", async () => {
    const sdk = mockSdk({ [id1]: conv(null) }, files);
    const cached = new Map([[roomId(1), { roomId: roomId(1), url: "https://f/a", dataUrl: "data:image/png;base64,X" }]]);
    const { d, log } = deps(sdk, { cached });
    expect((await syncAvatars(d)).removed).toBe(1);
    expect(log.removed).toEqual([roomId(1)]);
    expect(log.avatars).toEqual([[roomId(1), null]]);
  });

  it("keeps the cached avatar when the SDK fails", async () => {
    const sdk = mockSdk({});
    const cached = new Map([[roomId(1), { roomId: roomId(1), url: "https://f/a", dataUrl: "data:image/png;base64,X" }]]);
    const { d, log } = deps(sdk, { cached });
    expect((await syncAvatars(d)).failed).toBe(1);
    expect(log.removed).toEqual([]);
    expect(log.avatars).toEqual([]);
  });

  it("skips direct spaces", async () => {
    const sdk = mockSdk({}, files);
    const { d } = deps(sdk, { rooms: [{ id: roomId(1), teamId: null, isDirect: true }] });
    expect((await syncAvatars(d)).checked).toBe(0);
    expect(sdk.spies.get).not.toHaveBeenCalled();
  });

  it("reports the General space of a team once, from the team url", async () => {
    const team = { url: "https://c/teams/1" };
    const sdk = mockSdk({ [id1]: conv(null, team), "00000002-0000-0000-0000-000000000000": conv(null, team) });
    const { d, log } = deps(sdk, { rooms: [{ id: roomId(1), teamId: "t1", isDirect: false }, { id: roomId(2), teamId: "t1", isDirect: false }] });
    await syncAvatars(d);
    expect(log.general).toEqual([["t1", GENERAL]]);
    expect(sdk.spies.request).toHaveBeenCalledTimes(1);
  });

  it("uses the general id of the conversation without a team request", async () => {
    const sdk = mockSdk({ [id1]: conv(null, { generalConversationUuid: GENERAL }) });
    const { d, log } = deps(sdk);
    await syncAvatars(d);
    expect(log.general).toEqual([["t1", GENERAL]]);
    expect(sdk.spies.request).not.toHaveBeenCalled();
  });

  it("waits for the service catalog before the first lookup", async () => {
    const order: string[] = [];
    const sdk: any = mockSdk({ [id1]: conv(null) });
    sdk.internal.services = { waitForCatalog: vi.fn(async () => { order.push("catalog"); }) };
    sdk.internal.conversation.get = vi.fn(async () => { order.push("get"); return {}; });
    const { d } = deps(sdk);
    await syncAvatars(d);
    expect(order).toEqual(["catalog", "get"]);
    expect(sdk.internal.services.waitForCatalog).toHaveBeenCalledWith("postauth", 20);
  });

  it("stops when asked to", async () => {
    const sdk = mockSdk({ [id1]: conv("https://f/a") }, files);
    const { d } = deps(sdk, { stopped: () => true });
    expect((await syncAvatars(d)).checked).toBe(0);
  });
});
