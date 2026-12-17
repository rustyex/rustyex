// Mock of the cards commands for demo mode. Same shape as ../api/cards.ts.
import type { CardsApi } from "../api/cards";
import type { CardView } from "../types";
import { store, delay, clone } from "./core";

const incident = {
  type: "AdaptiveCard",
  version: "1.3",
  fallbackText: "Incident 4821: checkout latency. Open the dashboard for details.",
  body: [
    { type: "TextBlock", text: "Incident 4821", weight: "Bolder", size: "Medium" },
    { type: "TextBlock", text: "Checkout latency is above **800 ms** for 5 minutes. See the [runbook](https://example.com/runbook).", wrap: true },
    {
      type: "FactSet",
      facts: [
        { title: "Service", value: "checkout-api" },
        { title: "Region", value: "eu-central" },
        { title: "Severity", value: "SEV2" },
      ],
    },
    { type: "Input.ChoiceSet", id: "action", style: "compact", value: "ack", choices: [
      { title: "Acknowledge", value: "ack" },
      { title: "Escalate", value: "escalate" },
    ] },
    { type: "Input.Text", id: "note", placeholder: "Add a note", isMultiline: true },
  ],
  actions: [
    { type: "Action.Submit", title: "Send", data: { incident: 4821 } },
    { type: "Action.OpenUrl", title: "Dashboard", url: "https://example.com/dashboard" },
  ],
};

const poll = {
  type: "AdaptiveCard",
  version: "1.2",
  body: [
    { type: "TextBlock", text: "Where should we eat on Friday?", weight: "Bolder", wrap: true },
    { type: "Input.ChoiceSet", id: "place", style: "expanded", choices: [
      { title: "Noodle bar", value: "noodle" },
      { title: "Pizza place", value: "pizza" },
      { title: "Canteen", value: "canteen" },
    ] },
  ],
  actions: [{ type: "Action.Submit", title: "Vote" }],
};

/** Cards sit on the newest message of two rooms. Ids come from the seed in core.ts. */
function seeded(roomId: string): CardView[] {
  const last = (store.get(roomId) ?? []).at(-1);
  if (!last) return [];
  if (roomId === "r-3") return [{ messageId: last.id, card: incident }];
  if (roomId === "r-14") return [{ messageId: last.id, card: poll }];
  return [];
}

export const cardsMock: CardsApi = {
  messageCards: async (roomId, before = null) => delay(before ? [] : clone(seeded(roomId)), 200),
  submitCard: async (_messageId, inputs) => {
    console.info("[mock] card submit", inputs);
    await delay(null, 700);
  },
};

