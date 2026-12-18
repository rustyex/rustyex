// Example snippets for demo mode. A real run starts with an empty list.
import type { Snippet } from "../snippets";

export const MOCK_SNIPPETS: Snippet[] = [
  { id: "s1", trigger: "thanks", text: "Thanks {name}. I will look at it today." },
  { id: "s2", trigger: "ooo", text: "I am out of office on {date}. I will reply when I am back." },
  { id: "s3", trigger: "standup", text: "Standup notes for {date} at {time}:\n- Yesterday\n- Today\n- Blockers" },
  { id: "s4", trigger: "link", text: "Here is the link again: {clipboard}" },
];
