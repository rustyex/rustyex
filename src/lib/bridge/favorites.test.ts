import { describe, expect, it, vi } from "vitest";
import { conversationRef, failLine, favoriteNoteOf, isFavoriteConversation, listFavorites, scanConversations, setFavorite } from "./favorites";

const U1 = "11111111-1111-4111-8111-111111111111";
const U2 = "22222222-2222-4222-8222-222222222222";
const roomId = (uuid: string, cluster = "us") => btoa(`ciscospark://${cluster}/ROOM/${uuid}`).replace(/=+$/, "");

describe("isFavoriteConversation", () => {
  it("reads the FAVORITE tag", () => {
    expect(isFavoriteConversation({ tags: ["FAVORITE"] })).toBe(true);
    expect(isFavoriteConversation({ tags: ["MESSAGE_NOTIFICATIONS_OFF"] })).toBe(false);
    expect(isFavoriteConversation({ tags: "FAVORITE" })).toBe(false);
    expect(isFavoriteConversation(null)).toBe(false);
  });
});

describe("scanConversations", () => {
  it("maps uuids to room ids and keeps urls", () => {
    const r1 = roomId(U1);
    const r2 = roomId(U2, "eu");
    const scan = scanConversations([
      { id: U1.toUpperCase(), url: "https://conv.example/conversations/" + U1, tags: ["FAVORITE"] },
      { id: U2, url: "https://conv.example/conversations/" + U2, tags: [] },
      { id: "33333333-3333-4333-8333-333333333333", tags: ["FAVORITE"] },
    ], [r1, r2]);
    expect([...scan.ids]).toEqual([r1]);
    expect(scan.urls.get(r2)).toContain(U2);
  });
});

describe("conversationRef", () => {
  it("keeps the id next to a known url", () => {
    expect(conversationRef(roomId(U1), "https://x/c")).toEqual({ id: U1, url: "https://x/c" });
  });
  it("falls back to id and cluster", () => {
    expect(conversationRef(roomId(U1, "eu"))).toEqual({ id: U1, cluster: "eu" });
  });
  it("refuses other ids", () => {
    expect(conversationRef("r-1")).toBeNull();
  });
});

describe("favoriteNoteOf", () => {
  it("reads favorite and unfavorite activities", () => {
    expect(favoriteNoteOf({ data: { activity: { verb: "favorite", target: { id: U1.toUpperCase() } } } })).toEqual({ roomUuid: U1, on: true });
    expect(favoriteNoteOf({ verb: "unfavorite", object: { id: U2 } })).toEqual({ roomUuid: U2, on: false });
    expect(favoriteNoteOf({ verb: "post", target: { id: U1 } })).toBeNull();
  });
});

describe("failLine", () => {
  it("keeps the name and status only", () => {
    const line = failLine("favorites", "list", { name: "HttpError", statusCode: 403, message: "Bearer secret", body: { text: "hello" } });
    expect(line).toBe("[favorites] list failed HttpError 403");
  });
});

describe("SDK calls", () => {
  const sdk = (over: Record<string, unknown> = {}) => ({
    internal: {
      services: { waitForCatalog: vi.fn(async () => {}) },
      device: { registered: true, register: vi.fn() },
      conversation: { list: vi.fn(async () => [{ id: U1, url: "https://c/" + U1, tags: ["FAVORITE"] }]), favorite: vi.fn(async () => ({})), unfavorite: vi.fn(async () => ({})), ...over },
    },
  });

  it("lists favorites without decryption", async () => {
    const s = sdk();
    const scan = await listFavorites(s, [roomId(U1)]);
    expect(scan?.ids.has(roomId(U1))).toBe(true);
    expect(s.internal.conversation.list).toHaveBeenCalledWith(expect.objectContaining({ deferDecrypt: true }));
  });

  it("returns null when the list fails", async () => {
    const s = sdk({ list: vi.fn(async () => { throw new Error("x"); }) });
    expect(await listFavorites(s, [roomId(U1)])).toBeNull();
  });

  it("calls favorite and unfavorite", async () => {
    const s = sdk();
    expect(await setFavorite(s, roomId(U1), true)).toBe(true);
    expect(s.internal.conversation.favorite).toHaveBeenCalledWith({ id: U1, cluster: "us" });
    expect(await setFavorite(s, roomId(U1), false, "https://c/u")).toBe(true);
    expect(s.internal.conversation.unfavorite).toHaveBeenCalledWith({ id: U1, url: "https://c/u" });
  });

  it("returns false when the server refuses", async () => {
    const s = sdk({ favorite: vi.fn(async () => { throw Object.assign(new Error("no"), { statusCode: 403 }); }) });
    expect(await setFavorite(s, roomId(U1), true)).toBe(false);
  });
});
