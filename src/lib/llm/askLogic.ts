// Pure logic of "Ask". The state is in ../state/ask.svelte.ts. Mirrors crates/rustyex-llm/src/ask.rs.

/** The answer when no message helps. The model writes this sentence too. */
export const NOT_FOUND = "The cached messages do not answer this question.";
/** The answer when the search finds no message at all. */
export const NO_MATCH = "No cached message matches your words. Try other words or a wider scope.";

/** A piece of an answer. A cite is a citation that names a message of the list. */
export type Segment = { kind: "text"; text: string } | { kind: "cite"; n: number };

/** Splits an answer at citations like [2] and [2, 5]. A number outside 1..count stays plain text. */
export function splitCitations(text: string, count: number): Segment[] {
  const out: Segment[] = [];
  let last = 0;
  const push = (t: string) => {
    if (!t) return;
    const prev = out[out.length - 1];
    if (prev?.kind === "text") prev.text += t;
    else out.push({ kind: "text", text: t });
  };
  for (const m of text.matchAll(/\[(\d+(?:\s*,\s*\d+)*)\]/g)) {
    const nums = m[1].split(",").map((s) => Number(s.trim()));
    if (!nums.every((n) => n >= 1 && n <= count)) continue;
    push(text.slice(last, m.index));
    for (const n of nums) out.push({ kind: "cite", n });
    last = m.index + m[0].length;
  }
  push(text.slice(last));
  return out;
}

const STOP = new Set(
  "the and for are but not you your all any can had her was one our out has have him his how its may new now old see two way who did get got let put say she too use what when where which while with would could should about after again also been before being between both does doing done down each from further here into just like made make many more most much must only other over said same some such than that their them then there these they this those through under until very were will whom why yes tell told ask asked anyone someone everyone something anything der die das den dem des ein eine einen einem einer und oder aber nicht ist sind war waren wird werden wurde wurden hat haben hatte mit von vom zum zur auf aus bei nach ueber über fuer für wie was wer wen wem wann wo warum wieso welche welcher welches wir ihr sie mir mich dir dich uns euch sich ich man auch noch schon nur dass damit dann dazu hier dort gab gibt kann konnte soll sollte muss musste".split(" "),
);

/** Search words of a question. Short words and stop words are gone and common endings are cut. At most 8 come back. */
export function askKeywords(question: string): string[] {
  const out: string[] = [];
  for (const raw of question.split(/[^\p{L}\p{N}._'-]+/u)) {
    const w = raw.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "").toLowerCase();
    const digit = /\d/.test(w);
    if (w.length < (digit ? 2 : 3) || STOP.has(w)) continue;
    let k = w;
    if (!digit) {
      for (const s of ["ing", "ed", "es", "en", "s"]) {
        if (w.endsWith(s) && w.length >= s.length + 4) { k = w.slice(0, -s.length); break; }
      }
    }
    if (!out.includes(k)) out.push(k);
    if (out.length === 8) break;
  }
  return out;
}

/** How many keywords a text holds. A keyword counts once. */
export function askScore(text: string, keywords: string[]): number {
  const t = text.toLowerCase();
  return keywords.filter((k) => t.includes(k)).length;
}
