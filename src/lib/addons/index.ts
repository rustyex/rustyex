// Extension points of the message list. MessageList renders each addon under every message.
import type { MessageView } from "../types";
import Reactions from "./Reactions.svelte";
import SeenBy from "./SeenBy.svelte";
import Cards from "./Cards.svelte";
import OutboxRow from "./OutboxRow.svelte";

export interface AddonProps {
  message: MessageView;
  /** Key of the message list, the room id or the thread id. */
  scopeKey: string;
}

export const addons = { Reactions, SeenBy, Cards, OutboxRow };
