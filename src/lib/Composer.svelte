<script lang="ts">
  import { hour12 } from "./timefmt.svelte";
  import { onMount, tick } from "svelte";
  import { app, loadMembers, notify, send, sendFiles } from "./state.svelte";
  import type { MemberView, UploadFile } from "./types";
  import { applyMentions } from "./markdown";
  import { formatBytes } from "./util";
  import Icon from "./Icon.svelte";
  import Avatar from "./Avatar.svelte";
  import EmojiPicker from "./EmojiPicker.svelte";
  import { preloadEmoji } from "./emoji/data";
  import { downloadGif, type GifItem } from "./emoji/gif";
  import { loadDrafts, persistDraft, sendLater } from "./state/drafts.svelte";
  import { sendHeld } from "./state/outbox.svelte";
  import { shouldHold, undoDelay } from "./state/undoSend";
  import { suggestName } from "./nameSuggest";
  import { searchSnippets, snippetQuery, type Snippet } from "./snippets";
  import { resolveSnippet, snippets } from "./state/snippets.svelte";
  import { keys, modDown } from "./platform";
  import VoiceRecorder from "./voice/VoiceRecorder.svelte";
  import Waveform from "./voice/Waveform.svelte";
  import { formatClipTime } from "./voice/clip";
  import type { RecordedClip } from "./voice/recorder";
  import { REWRITE_PRESETS } from "./llm/assistLogic";
  import { t, tOr, device, formatDateWith } from "./i18n.svelte";
  import { acceptRewrite, clearRewriteUndo, discardRewrite, rewrite, startRewrite, undoRewrite } from "./state/assist.svelte";

  let { roomId, parentId = null, placeholder }: { roomId: string; parentId?: string | null; placeholder?: string } = $props();

  // TODO: Check the Webex upload limit. The docs name 100 MB for one file.
  const MAX_BYTES = 100 * 1024 * 1024;

  const key = $derived(parentId ?? roomId);
  let el = $state<HTMLTextAreaElement>();
  let sending = $state(false);
  let drag = $state(false);
  let emojiOpen = $state(false);
  let fileInput = $state<HTMLInputElement>();
  let laterOpen = $state(false);
  let laterCustom = $state("");
  let rewriteOpen = $state(false);

  const rw = $derived(rewrite.current?.key === key ? rewrite.current : null);
  const rwUndo = $derived(rewrite.undo?.key === key ? rewrite.undo : null);
  const rwLabel = $derived(rw ? tOr("rewrite." + rw.preset, REWRITE_PRESETS.find((p) => p.id === rw?.preset)?.label ?? "") : "");
  // An empty draft after a send drops the undo of a rewrite.
  $effect(() => { if (text === "" && rewrite.undo?.key === key) clearRewriteUndo(); });

  function pickRewrite(preset: (typeof REWRITE_PRESETS)[number]["id"]) {
    rewriteOpen = false;
    void startRewrite(key, preset, text);
  }
  function replaceDraft() {
    const r = acceptRewrite();
    if (!r) return;
    app.drafts[r.key] = r.text;
    el?.focus();
  }
  function undoDraft() {
    const u = undoRewrite();
    if (!u) return;
    app.drafts[u.key] = u.text;
    el?.focus();
  }

  interface Pending { id: number; file: File; thumb: string | null; clip?: { seconds: number; peaks: number[] } }
  let recordingVoice = $state(false);
  let pending = $state<Pending[]>([]);
  let pendingId = 1;

  const text = $derived(app.drafts[key] ?? "");
  const room = $derived(app.rooms.find((r) => r.id === roomId));

  onMount(() => { void loadDrafts(); preloadEmoji(); });

  // Keep the draft in the store. The write waits for a short pause in typing.
  $effect(() => { persistDraft(key, text); });

  // Mentions chosen from the popup, per draft. The draft shows "@Name". Send converts it.
  const chosen = new Map<string, { id: string; name: string }[]>();

  export function focus() { el?.focus(); }

  export function addFiles(files: File[]) {
    for (const f of files) {
      if (f.size > MAX_BYTES) { notify(t("composer.tooLarge", { name: f.name })); continue; }
      pending.push({ id: pendingId++, file: f, thumb: f.type.startsWith("image/") ? URL.createObjectURL(f) : null });
    }
  }

  /** A voice clip waits as an attachment until the user sends it. */
  function addClip(clip: RecordedClip) {
    recordingVoice = false;
    if (clip.file.size > MAX_BYTES) { notify(t("composer.clipTooLarge")); return; }
    pending.push({ id: pendingId++, file: clip.file, thumb: null, clip: { seconds: clip.seconds, peaks: clip.peaks } });
  }

  function voiceFailed(message: string) {
    recordingVoice = false;
    notify(message);
  }

  function removePending(id: number) {
    const p = pending.find((x) => x.id === id);
    if (p?.thumb) URL.revokeObjectURL(p.thumb);
    pending = pending.filter((x) => x.id !== id);
  }

  function resize() {
    if (!el) return;
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 220) + "px";
  }

  $effect(() => {
    void text;
    tick().then(resize);
  });

  let lastFocus = 0;
  $effect(() => {
    const f = app.focusReq;
    if (!f || f.n === lastFocus) return;
    if (f.key !== key) return;
    lastFocus = f.n;
    tick().then(() => { el?.focus(); el?.setSelectionRange(el.value.length, el.value.length); });
  });

  function toBase64(file: File): Promise<string> {
    return new Promise((res, rej) => {
      const r = new FileReader();
      r.onload = () => { const s = String(r.result); res(s.slice(s.indexOf(",") + 1)); };
      r.onerror = () => rej(r.error);
      r.readAsDataURL(file);
    });
  }

  const canSend = $derived((text.trim().length > 0 || pending.length > 0) && !sending);

  async function readUploads(): Promise<UploadFile[] | null> {
    try {
      return await Promise.all(pending.map(async (p) => ({ fileName: p.file.name, mimeType: p.file.type || "application/octet-stream", dataBase64: await toBase64(p.file) })));
    } catch {
      notify(t("composer.readFail"));
      return null;
    }
  }

  async function finish(ok: boolean) {
    sending = false;
    if (ok) {
      app.drafts[key] = "";
      chosen.delete(key);
      for (const p of pending) if (p.thumb) URL.revokeObjectURL(p.thumb);
      pending = [];
    }
    await tick();
    el?.focus();
  }

  /** Downloads a GIF and sends it as an image file. The draft text stays. */
  async function sendGif(g: GifItem) {
    emojiOpen = false;
    if (sending) return;
    sending = true;
    try {
      const file = await downloadGif(g);
      await sendFiles(roomId, [file], "", parentId);
    } catch (e) {
      notify(t("composer.gifFail", { error: e instanceof Error ? e.message : "" }));
    }
    sending = false;
    el?.focus();
  }

  /** Sends the text with the first file and one message for each further file. */
  async function submit() {
    if (!canSend) return;
    const body = applyMentions(text.trim(), chosen.get(key) ?? []);
    sending = true;
    laterOpen = false;
    let ok: boolean;
    if (pending.length > 0) {
      const uploads = await readUploads();
      if (!uploads) { sending = false; return; }
      ok = await sendFiles(roomId, uploads, body, parentId);
    } else {
      // The outbox holds a text message for the undo delay. 0 sends at once.
      const secs = undoDelay(app.settings.undoSendSeconds);
      const raw = text;
      ok = shouldHold(secs, false) ? await sendHeld(roomId, body, parentId, secs, { key, text: raw }) : await send(roomId, body, parentId);
    }
    await finish(ok);
  }

  /** Puts the message into the outbox for a later time. */
  async function submitLater(due: Date) {
    if (!canSend) return;
    if (!(due.getTime() > Date.now())) { notify(t("composer.future")); return; }
    const body = applyMentions(text.trim(), chosen.get(key) ?? []);
    sending = true;
    laterOpen = false;
    const uploads = pending.length > 0 ? await readUploads() : [];
    if (!uploads) { sending = false; return; }
    const ok = await sendLater(roomId, parentId, body, uploads, due);
    if (ok) notify(t("composer.scheduled", { when: formatDateWith(due, { weekday: "short", hour: "numeric", minute: "2-digit", hour12: hour12() }) }));
    await finish(ok);
  }

  function at(base: Date, days: number, hour: number): Date {
    const d = new Date(base);
    d.setDate(d.getDate() + days);
    d.setHours(hour, 0, 0, 0);
    return d;
  }

  const presets = $derived.by(() => {
    if (!laterOpen) return [] as { label: string; when: Date }[];
    const now = new Date();
    const list: { label: string; when: Date }[] = [{ label: t("later.hour"), when: new Date(now.getTime() + 3_600_000) }];
    const evening = at(now, 0, 17);
    if (evening.getTime() > now.getTime() + 15 * 60_000) list.push({ label: t("later.today"), when: evening });
    list.push({ label: t("later.tomorrow"), when: at(now, 1, 9) });
    const toMonday = ((8 - now.getDay()) % 7) || 7;
    if (toMonday > 1) list.push({ label: t("later.monday"), when: at(now, toMonday, 9) });
    return list;
  });

  function openLater() {
    if (!laterOpen) {
      const d = new Date(Date.now() + 3_600_000);
      d.setMinutes(0, 0, 0);
      const p = (n: number) => String(n).padStart(2, "0");
      laterCustom = d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + "T" + p(d.getHours()) + ":" + p(d.getMinutes());
    }
    laterOpen = !laterOpen;
  }

  function pickCustom() {
    const d = new Date(laterCustom);
    if (Number.isNaN(d.getTime())) { notify(t("composer.pickDate")); return; }
    void submitLater(d);
  }

  // ---------- mention popup ----------
  let mentionStart = $state(-1);
  let mentionQuery = $state("");
  let mentionIndex = $state(0);
  let members = $state<MemberView[]>([]);

  const candidates = $derived.by(() => {
    if (mentionStart < 0) return [] as { id: string; name: string; avatar: string | null }[];
    const q = mentionQuery.toLowerCase();
    const list = members
      .filter((m) => m.personId !== app.me?.id && m.displayName.toLowerCase().includes(q))
      .slice(0, 6)
      .map((m) => ({ id: m.personId, name: m.displayName, avatar: m.avatar }));
    if (room && !room.isDirect && "all".startsWith(q)) list.push({ id: "all", name: "all", avatar: null });
    return list;
  });

  // ---------- snippet popup ----------
  // A semicolon at the start of a word searches the snippets. Enter or Tab inserts the chosen one.
  let snipStart = $state(-1);
  let snipQuery = $state("");
  let snipIndex = $state(0);
  let snipOff = false;

  const snipCandidates = $derived(snipStart >= 0 ? searchSnippets(snippets.list, snipQuery) : ([] as Snippet[]));
  const snipOpen = $derived(snipStart >= 0 && snipCandidates.length > 0);

  function updateSnippet() {
    if (!el) return;
    const q = snippetQuery(el.value, el.selectionStart ?? 0);
    if (!q) { snipStart = -1; snipOff = false; return; }
    if (snipOff) return;
    if (snipStart !== q.start || snipQuery !== q.query) snipIndex = 0;
    snipStart = q.start;
    snipQuery = q.query;
  }

  async function pickSnippet(s: Snippet) {
    if (!el) return;
    const start = snipStart;
    const caret = el.selectionStart ?? 0;
    snipStart = -1;
    const insert = await resolveSnippet(s, room);
    const cur = app.drafts[key] ?? "";
    app.drafts[key] = cur.slice(0, start) + insert + cur.slice(caret);
    const pos = start + insert.length;
    tick().then(() => { el?.focus(); el?.setSelectionRange(pos, pos); });
  }

  /** The mention popup and the snippet popup follow the caret. */
  function updateTriggers() {
    updateMention();
    updateSnippet();
  }

  // Name suggestion. In a direct space, "Hi " offers the first name of the other person. Tab adds it.
  const nameRest = $derived(room?.isDirect && !parentId ? suggestName(text, room.title) : null);

  function acceptName() {
    if (!el || !nameRest) return;
    app.drafts[key] = text + nameRest;
    const pos = text.length + nameRest.length;
    tick().then(() => { el?.focus(); el?.setSelectionRange(pos, pos); });
  }

  function updateMention() {
    if (!el) return;
    const caret = el.selectionStart ?? 0;
    const m = /(^|\s)@([^\s@]{0,30})$/.exec(el.value.slice(0, caret));
    if (!m) { mentionStart = -1; return; }
    mentionStart = caret - m[2].length - 1;
    mentionQuery = m[2];
    mentionIndex = 0;
    void loadMembers(roomId).then((l) => (members = l));
  }

  function pickMention(c: { id: string; name: string }) {
    if (!el) return;
    const caret = el.selectionStart ?? 0;
    const before = text.slice(0, mentionStart);
    const after = text.slice(caret);
    const insert = "@" + c.name + " ";
    app.drafts[key] = before + insert + after;
    const list = chosen.get(key) ?? [];
    if (!list.some((x) => x.id === c.id)) list.push({ id: c.id, name: c.name });
    chosen.set(key, list);
    mentionStart = -1;
    const pos = before.length + insert.length;
    tick().then(() => { el?.focus(); el?.setSelectionRange(pos, pos); });
  }

  // ---------- toolbar ----------
  function edit(fn: (value: string, a: number, b: number) => { value: string; a: number; b: number }) {
    if (!el) return;
    const r = fn(text, el.selectionStart ?? 0, el.selectionEnd ?? 0);
    app.drafts[key] = r.value;
    tick().then(() => { el?.focus(); el?.setSelectionRange(r.a, r.b); });
  }

  function wrap(before: string, after: string, sample: string) {
    edit((v, a, b) => {
      const sel = v.slice(a, b) || sample;
      const value = v.slice(0, a) + before + sel + after + v.slice(b);
      return { value, a: a + before.length, b: a + before.length + sel.length };
    });
  }

  function bullets() {
    edit((v, a, b) => {
      const start = v.lastIndexOf("\n", a - 1) + 1;
      const endIdx = v.indexOf("\n", b);
      const end = endIdx < 0 ? v.length : endIdx;
      const lines = v.slice(start, end).split("\n").map((l) => (l.startsWith("- ") ? l : "- " + l));
      const block = lines.join("\n");
      return { value: v.slice(0, start) + block + v.slice(end), a: start + block.length, b: start + block.length };
    });
  }

  const TICK = "\x60";

  /** Inline code. A selection with several lines becomes a code block. */
  function code() {
    edit((v, a, b) => {
      const sel = v.slice(a, b);
      if (sel.includes("\n")) return fence(v, a, b);
      const s = sel || "code";
      return { value: v.slice(0, a) + TICK + s + TICK + v.slice(b), a: a + 1, b: a + 1 + s.length };
    });
  }

  function fence(v: string, a: number, b: number) {
    const sel = v.slice(a, b) || "code";
    const f = TICK + TICK + TICK;
    const lead = a > 0 && v[a - 1] !== "\n" ? "\n" : "";
    const value = v.slice(0, a) + lead + f + "\n" + sel + "\n" + f + v.slice(b);
    const from = a + lead.length + f.length + 1;
    return { value, a: from, b: from + sel.length };
  }

  function codeBlock() { edit(fence); }

  /** Prefix every line of the selection with "> ". Lines that already have it lose it. */
  function quote() {
    edit((v, a, b) => {
      const start = v.lastIndexOf("\n", a - 1) + 1;
      const endIdx = v.indexOf("\n", b);
      const end = endIdx < 0 ? v.length : endIdx;
      const lines = v.slice(start, end).split("\n");
      const all = lines.every((l) => l.startsWith("> "));
      const block = lines.map((l) => (all ? l.slice(2) : "> " + l)).join("\n");
      return { value: v.slice(0, start) + block + v.slice(end), a: start + block.length, b: start + block.length };
    });
  }

  /** Turn the selection into a Markdown link and select the address. */
  function link() {
    edit((v, a, b) => {
      const sel = v.slice(a, b) || "link text";
      const url = /^https?:\/\/\S+$/.test(sel) ? sel : "https://";
      const value = v.slice(0, a) + "[" + sel + "](" + url + ")" + v.slice(b);
      const from = a + sel.length + 3;
      return { value, a: from, b: from + url.length };
    });
  }

  function insertAt(s: string) {
    edit((v, a, b) => ({ value: v.slice(0, a) + s + v.slice(b), a: a + s.length, b: a + s.length }));
  }

  function startMention() {
    if (!el) return;
    const caret = el.selectionStart ?? 0;
    const needsSpace = caret > 0 && !/\s/.test(text[caret - 1]);
    insertAt((needsSpace ? " " : "") + "@");
    tick().then(updateMention);
  }

  function keydown(e: KeyboardEvent) {
    const mod = modDown(e);
    if (snipOpen) {
      if (e.key === "ArrowDown") { snipIndex = (snipIndex + 1) % snipCandidates.length; e.preventDefault(); return; }
      if (e.key === "ArrowUp") { snipIndex = (snipIndex - 1 + snipCandidates.length) % snipCandidates.length; e.preventDefault(); return; }
      if ((e.key === "Enter" && !e.isComposing) || e.key === "Tab") { e.preventDefault(); void pickSnippet(snipCandidates[snipIndex]); return; }
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); snipStart = -1; snipOff = true; return; }
    }
    if (mentionStart >= 0 && candidates.length > 0) {
      if (e.key === "ArrowDown") { mentionIndex = (mentionIndex + 1) % candidates.length; e.preventDefault(); return; }
      if (e.key === "ArrowUp") { mentionIndex = (mentionIndex - 1 + candidates.length) % candidates.length; e.preventDefault(); return; }
      if (e.key === "Enter" || e.key === "Tab") { e.preventDefault(); pickMention(candidates[mentionIndex]); return; }
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); mentionStart = -1; return; }
    }
    if (e.key === "Tab" && !e.shiftKey && !mod && nameRest && el && el.selectionStart === text.length && el.selectionEnd === text.length) {
      e.preventDefault();
      acceptName();
      return;
    }
    if (mod && e.key.toLowerCase() === "b") { e.preventDefault(); wrap("**", "**", "bold"); return; }
    if (mod && e.key.toLowerCase() === "i") { e.preventDefault(); wrap("*", "*", "italic"); return; }
    if (mod && e.shiftKey && e.key.toLowerCase() === "c") { e.preventDefault(); codeBlock(); return; }
    // Cmd+K makes a link when text is selected. Without a selection it opens the command palette.
    if (mod && !e.shiftKey && e.key.toLowerCase() === "k" && el && el.selectionStart !== el.selectionEnd) {
      e.preventDefault();
      e.stopPropagation();
      link();
      return;
    }
    if (e.key === "Escape" && laterOpen) { e.preventDefault(); e.stopPropagation(); laterOpen = false; return; }
    if (e.key !== "Enter" || e.isComposing) return;
    if (app.settings.sendOnEnter ? !e.shiftKey : mod) {
      e.preventDefault();
      void submit();
    }
  }

  // ---------- files ----------
  function onpaste(e: ClipboardEvent) {
    const files = [...(e.clipboardData?.files ?? [])];
    if (files.length) { e.preventDefault(); addFiles(files); }
  }
  const hasFiles = (e: DragEvent) => [...(e.dataTransfer?.types ?? [])].includes("Files");
  function dragover(e: DragEvent) { if (hasFiles(e)) { e.preventDefault(); drag = true; } }
  function drop(e: DragEvent) {
    drag = false;
    if (!hasFiles(e)) return;
    e.preventDefault();
    addFiles([...(e.dataTransfer?.files ?? [])]);
  }
  function picked() {
    if (fileInput?.files) addFiles([...fileInput.files]);
    if (fileInput) fileInput.value = "";
    el?.focus();
  }
</script>

<form class="composer" onsubmit={(e) => { e.preventDefault(); void submit(); }}>
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="glass box" class:drag ondragover={dragover} ondragleave={() => (drag = false)} ondrop={drop}>
    {#if recordingVoice}
      <VoiceRecorder ondone={addClip} oncancel={() => (recordingVoice = false)} onerror={voiceFailed} />
    {/if}
    {#if pending.length > 0}
      <ul class="chips" aria-label={t("composer.attachments")}>
        {#each pending as p (p.id)}
          <li class="chip" class:clip={!!p.clip}>
            {#if p.clip}
              <span class="ci"><Icon name="mic" size={14} /></span>
              <Waveform peaks={p.clip.peaks} height={20} />
              <span class="cs">{formatClipTime(p.clip.seconds)}</span>
            {:else if p.thumb}<img src={p.thumb} alt="" />{:else}<span class="ci"><Icon name="file" size={14} /></span>{/if}
            {#if !p.clip}<span class="cn" title={p.file.name}>{p.file.name}</span>
            <span class="cs">{formatBytes(p.file.size)}</span>{/if}
            <button type="button" class="icon-btn sm" onclick={() => removePending(p.id)} aria-label={t("composer.removeNamed", { name: p.file.name })}><Icon name="close" size={12} /></button>
          </li>
        {/each}
      </ul>
    {/if}
    <textarea
      bind:this={el}
      rows="1"
      placeholder={placeholder ?? t("composer.write")}
      aria-label={parentId ? t("composer.replyInThread") : t("composer.message")}
      value={text}
      oninput={(e) => { app.drafts[key] = e.currentTarget.value; updateTriggers(); }}
      onkeydown={keydown}
      onkeyup={(e) => { if (e.key === "ArrowLeft" || e.key === "ArrowRight" || e.key === "Home" || e.key === "End") updateTriggers(); }}
      onclick={updateTriggers}
      onblur={() => setTimeout(() => { mentionStart = -1; snipStart = -1; }, 150)}
      {onpaste}
    ></textarea>

    {#if rw}
      <div class="rewrite" role="region" aria-label={t("rewrite.region")}>
        {#if rw.status === "running"}
          <span class="muted" role="status">{t("rewrite.running", { device: device() })}</span>
          <button type="button" class="btn" onclick={discardRewrite}>{t("common.cancel")}</button>
        {:else if rw.status === "error"}
          <span class="err" role="alert">{t("rewrite.failed", { error: rw.error })}</span>
          <button type="button" class="btn" onclick={discardRewrite}>{t("common.close")}</button>
        {:else}
          <div class="rw-body">
            <div class="rw-label muted">{t("rewrite.review", { label: rwLabel })}</div>
            <div class="rw-text">{rw.result}</div>
          </div>
          <div class="rw-actions">
            <button type="button" class="btn" onclick={discardRewrite}>{t("rewrite.discard")}</button>
            <button type="button" class="btn primary" onclick={replaceDraft}>{t("rewrite.replace")}</button>
          </div>
        {/if}
      </div>
    {:else if rwUndo}
      <div class="rewrite" role="status">
        <span class="muted">{t("rewrite.done")}</span>
        <span class="rw-actions">
          <button type="button" class="btn" onclick={undoDraft}>{t("common.undo")}</button>
          <button type="button" class="icon-btn sm" onclick={clearRewriteUndo} aria-label={t("common.dismiss")}><Icon name="close" size={12} /></button>
        </span>
      </div>
    {/if}

    {#if nameRest}<div class="namehint muted" role="status">{t("composer.tabBefore")} <kbd>Tab</kbd>{t("composer.tabAfter", { name: text.slice(text.lastIndexOf(" ") + 1) + nameRest })}</div>{/if}

    <div class="toolbar" role="toolbar" aria-label={t("fmt.toolbar")}>
      <button type="button" class="icon-btn sm" onclick={() => wrap("**", "**", "bold")} aria-label={t("fmt.bold")} title={t("fmt.boldTip", { keys: keys("Mod+B") })}><Icon name="bold" size={15} /></button>
      <button type="button" class="icon-btn sm" onclick={() => wrap("*", "*", "italic")} aria-label={t("fmt.italic")} title={t("fmt.italicTip", { keys: keys("Mod+I") })}><Icon name="italic" size={15} /></button>
      <button type="button" class="icon-btn sm" onclick={code} aria-label={t("fmt.code")} title={t("fmt.code")}><Icon name="code" size={15} /></button>
      <button type="button" class="icon-btn sm" onclick={codeBlock} aria-label={t("fmt.codeBlock")} title={t("fmt.codeBlockTip", { keys: keys("Mod+Shift+C") })}><Icon name="code-block" size={15} /></button>
      <button type="button" class="icon-btn sm" onclick={link} aria-label={t("fmt.link")} title={t("fmt.linkTip", { keys: keys("Mod+K") })}><Icon name="link" size={15} /></button>
      <button type="button" class="icon-btn sm" onclick={quote} aria-label={t("fmt.quote")} title={t("fmt.quote")}><Icon name="quote" size={15} /></button>
      <button type="button" class="icon-btn sm" onclick={bullets} aria-label={t("fmt.bullets")} title={t("fmt.bullets")}><Icon name="list" size={15} /></button>
      <span class="sep"></span>
      <button type="button" class="icon-btn sm" onclick={() => fileInput?.click()} aria-label={t("composer.attach")} title={t("composer.attach")}><Icon name="paperclip" size={15} /></button>
      <button type="button" class="icon-btn sm" onclick={() => (recordingVoice = !recordingVoice)} aria-pressed={recordingVoice} aria-label={t("composer.voice")} title={t("composer.voice")}><Icon name="mic" size={15} /></button>
      <button type="button" class="icon-btn sm" onclick={() => (emojiOpen = !emojiOpen)} aria-label={t("composer.emoji")} title={t("composer.emoji")} aria-expanded={emojiOpen}><Icon name="smile" size={15} /></button>
      <button type="button" class="icon-btn sm" onclick={startMention} aria-label={t("composer.mention")} title={t("composer.mention")}><Icon name="at" size={15} /></button>
      <button type="button" class="icon-btn sm" disabled={text.trim() === "" || rw?.status === "running"} onclick={() => (rewriteOpen = !rewriteOpen)} aria-label={t("rewrite.title")} title={t("rewrite.tip", { device: device() })} aria-haspopup="menu" aria-expanded={rewriteOpen}><Icon name="sparkles" size={15} /></button>
      <span class="grow"></span>
      <span class="hint muted">
        {#if app.settings.sendOnEnter}<kbd>Enter</kbd> {t("composer.sends")}{:else}<kbd>{keys("Mod+Enter")}</kbd> {t("composer.sends")}{/if}
      </span>
      <span class="sendgroup">
        <button class="btn primary send" type="submit" disabled={!canSend} aria-label={parentId ? t("composer.reply") : t("composer.send")}><Icon name="send" size={14} /></button>
        <button class="btn primary later" type="button" disabled={!canSend} onclick={openLater} aria-label={t("composer.later")} title={t("composer.later")} aria-haspopup="menu" aria-expanded={laterOpen}><Icon name="chevron-down" size={13} /></button>
      </span>
    </div>

    {#if laterOpen}
      <div class="glass laterpop" role="menu" aria-label={t("composer.later")}>
        <div class="lh">{t("composer.later")}</div>
        {#each presets as p (p.label)}
          <button type="button" role="menuitem" class="li" onclick={() => submitLater(p.when)}>
            <span>{p.label}</span>
            <span class="muted">{formatDateWith(p.when, { weekday: "short", hour: "numeric", minute: "2-digit", hour12: hour12() })}</span>
          </button>
        {/each}
        <div class="lc">
          <input type="datetime-local" bind:value={laterCustom} aria-label={t("composer.pickDateLabel")} />
          <button type="button" class="btn primary" onclick={pickCustom}>{t("composer.schedule")}</button>
        </div>
      </div>
    {/if}

    {#if rewriteOpen}
      <div class="glass laterpop rwpop" role="menu" aria-label={t("rewrite.title")}>
        <div class="lh">{t("rewrite.title")}</div>
        {#each REWRITE_PRESETS as p (p.id)}
          <button type="button" role="menuitem" class="li" onclick={() => pickRewrite(p.id)}>{tOr("rewrite." + p.id, p.label)}</button>
        {/each}
      </div>
    {/if}

    {#if emojiOpen}
      <EmojiPicker onpick={(e) => { insertAt(e); emojiOpen = false; }} ongif={sendGif} onclose={() => { emojiOpen = false; el?.focus(); }} />
    {/if}

    {#if mentionStart >= 0 && candidates.length > 0}
      <ul class="glass mentions" role="listbox" aria-label={t("composer.mentionPerson")}>
        {#each candidates as c, i (c.id)}
          <li role="option" aria-selected={i === mentionIndex}>
            <button type="button" class:active={i === mentionIndex} onmousedown={(e) => { e.preventDefault(); pickMention(c); }} onpointermove={() => (mentionIndex = i)} tabindex="-1">
              {#if c.id === "all"}<span class="allav">@</span>{:else}<Avatar name={c.name} id={c.id} src={c.avatar} size={24} />{/if}
              <span>{c.id === "all" ? "all (everyone in the space)" : c.name}</span>
            </button>
          </li>
        {/each}
      </ul>
    {/if}

    {#if snipOpen}
      <ul class="glass mentions snips" role="listbox" aria-label={t("composer.snippets")}>
        {#each snipCandidates as s, i (s.id)}
          <li role="option" aria-selected={i === snipIndex}>
            <button type="button" class:active={i === snipIndex} onmousedown={(e) => { e.preventDefault(); void pickSnippet(s); }} onpointermove={() => (snipIndex = i)} tabindex="-1">
              <b>;{s.trigger}</b>
              <span class="muted sp">{s.text.replace(/\s+/g, " ").slice(0, 60)}</span>
            </button>
          </li>
        {/each}
      </ul>
    {/if}

    {#if drag}<div class="drop" aria-hidden="true">{t("composer.drop")}</div>{/if}
  </div>
  <input bind:this={fileInput} type="file" multiple hidden onchange={picked} />
</form>

<style>
  .composer { container-type: inline-size; padding: var(--s2) var(--pad) var(--pad); }
  .box { position: relative; border: 1px solid var(--border-strong); border-radius: 18px; transition: border-color 0.15s, box-shadow 0.15s; }
  .box:focus-within { border-color: color-mix(in srgb, var(--accent) 38%, var(--glass-border)) !important; box-shadow: var(--glass-edge), 0 0 0 3px color-mix(in srgb, var(--accent) 12%, transparent), var(--glass-shadow), var(--accent-glow) !important; }
  .box.drag { border-color: var(--accent); border-style: dashed; }
  textarea { display: block; width: 100%; resize: none; border: 0; border-radius: var(--radius-lg) var(--radius-lg) 0 0; background: transparent; padding: var(--s3) var(--s3) var(--s1); line-height: 1.45; max-height: 220px; outline: none; }
  textarea:focus-visible { outline: none; }
  .toolbar { display: flex; align-items: center; gap: 2px; padding: var(--s1) var(--s2) var(--s2); }
  .sep { width: 1px; height: 16px; background: var(--border); margin: 0 var(--s1); }
  .grow { flex: 1; }
  .rewrite { display: flex; align-items: center; justify-content: space-between; gap: var(--s3); margin: 0 var(--s2) var(--s1); padding: var(--s2) var(--s3); border: 1px solid var(--border); border-radius: var(--radius); background: var(--bg-sunken); font-size: 13px; }
  .rw-body { min-width: 0; flex: 1; }
  .rw-label { font-size: 12px; margin-bottom: 2px; }
  .rw-text { white-space: pre-wrap; overflow-wrap: anywhere; max-height: 140px; overflow-y: auto; line-height: 1.45; }
  .rw-actions { display: flex; align-items: center; gap: var(--s2); flex: none; }
  .err { color: var(--danger); }
  .rwpop { left: var(--s2); right: auto; min-width: 180px; }
  .namehint { padding: 0 var(--s3) var(--s1); font-size: 12px; }
  .hint { font-size: 12px; margin-right: var(--s1); white-space: nowrap; }
  @container (max-width: 420px) { .hint { display: none; } }
  .sendgroup { display: inline-flex; gap: 1px; }
  .send { padding: 0; width: 32px; height: 28px; border-radius: var(--radius) 0 0 var(--radius); }
  .later { padding: 0; width: 24px; height: 28px; border-radius: 0 var(--radius) var(--radius) 0; }
  .laterpop { position: absolute; right: var(--s2); bottom: calc(100% + var(--s1)); min-width: 260px; padding: var(--s1); border: 1px solid var(--border); border-radius: var(--radius-glass); z-index: 30; animation: pop 0.1s ease-out; }
  .lh { padding: var(--s1) var(--s2); font-size: 12px; font-weight: 650; text-transform: uppercase; letter-spacing: 0.06em; color: var(--fg-muted); }
  .li { display: flex; justify-content: space-between; gap: var(--s4); width: 100%; padding: 6px var(--s2); border-radius: var(--radius-sm); text-align: left; }
  .li:hover, .li:focus-visible { background: var(--bg-active); }
  .li .muted { font-size: 12px; }
  .lc { display: flex; gap: var(--s2); align-items: center; padding: var(--s2) var(--s2) var(--s1); border-top: 1px solid var(--border); margin-top: var(--s1); }
  .lc input { flex: 1; min-width: 0; }
  .chips { list-style: none; margin: 0; padding: var(--s2) var(--s2) 0; display: flex; flex-wrap: wrap; gap: var(--s2); }
  .chip { display: flex; align-items: center; gap: var(--s2); max-width: 260px; padding: 2px 2px 2px var(--s2); border: 1px solid var(--border-strong); border-radius: var(--radius); background: var(--bg-sunken); }
  .chip.clip { min-width: 180px; max-width: 320px; }
  .chip.clip :global(.wave) { flex: 1; }
  .chip img { width: 28px; height: 28px; object-fit: cover; border-radius: 4px; }
  .ci { display: grid; place-items: center; width: 28px; height: 28px; color: var(--fg-muted); }
  .cn { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .cs { color: var(--fg-muted); font-size: 12px; flex: none; }
  .mentions { list-style: none; margin: 0; padding: var(--s1); position: absolute; bottom: calc(100% + var(--s1)); left: var(--s2); min-width: 240px; max-width: 360px; border: 1px solid var(--border); border-radius: var(--radius-glass); z-index: 30; animation: pop 0.1s ease-out; }
  .mentions button { display: flex; align-items: center; gap: var(--s2); width: 100%; padding: 4px var(--s2); border-radius: var(--radius-sm); }
  .mentions button.active { background: var(--bg-active); }
  .snips .sp { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; font-size: 12px; }
  .allav { display: grid; place-items: center; width: 24px; height: 24px; border-radius: 50%; background: var(--accent-soft); color: var(--accent); font-weight: 700; }
  .drop { position: absolute; inset: 0; display: grid; place-items: center; border-radius: var(--radius-lg); background: color-mix(in srgb, var(--bg) 85%, var(--accent)); color: var(--accent); font-weight: 600; pointer-events: none; }
</style>
