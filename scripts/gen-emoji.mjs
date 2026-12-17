// Builds src/lib/emoji/emoji.json from the emojibase-data package (MIT).
// Run it with: node scripts/gen-emoji.mjs
// Output: { groups: Item[][] } in the tab order of the picker.
// Item: [emoji, name, tags, skins]. "skins" is 0 or the five tone variants, light to dark.
import { readFileSync, writeFileSync } from "node:fs";

const src = new URL("../node_modules/emojibase-data/en/data.json", import.meta.url);
const out = new URL("../src/lib/emoji/emoji.json", import.meta.url);
// Newer emoji may show as boxes in the system font. Chrome on macOS 26 draws up to version 17.
const MAX_VERSION = Number(process.env.EMOJI_MAX_VERSION ?? 17);

// emojibase groups: 0 smileys, 1 people, 2 components, 3 animals, 4 food, 5 travel, 6 activities, 7 objects, 8 symbols, 9 flags.
// Picker tabs: smileys and people, animals, food, activities, travel, objects, symbols, flags.
const TAB_OF = { 0: 0, 1: 0, 3: 1, 4: 2, 6: 3, 5: 4, 7: 5, 8: 6, 9: 7 };

const data = JSON.parse(readFileSync(src, "utf8"));
const groups = Array.from({ length: 8 }, () => []);
for (const e of data.slice().sort((a, b) => a.order - b.order)) {
  const tab = TAB_OF[e.group];
  if (tab === undefined || e.version > MAX_VERSION) continue;
  let skins = 0;
  if (e.skins) {
    const single = e.skins.filter((s) => typeof s.tone === "number" && s.version <= MAX_VERSION).sort((a, b) => a.tone - b.tone);
    if (single.length === 5) skins = single.map((s) => s.emoji);
  }
  const tags = (e.tags ?? []).join(" ");
  groups[tab].push(skins ? [e.emoji, e.label, tags, skins] : [e.emoji, e.label, tags]);
}
writeFileSync(out, JSON.stringify({ groups }));
console.log("groups", groups.map((g) => g.length).join(" "));
