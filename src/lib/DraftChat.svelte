<script lang="ts">
  import { t } from "./i18n.svelte";
  import { app, startDirect, type DraftDirect } from "./state.svelte";
  import Avatar from "./Avatar.svelte";
  import PersonLink from "./PersonLink.svelte";
  import Icon from "./Icon.svelte";
  import { keys, modDown } from "./platform";

  // An empty chat with a person who has no direct room yet. Webex creates the room with the first message.
  let { person }: { person: DraftDirect } = $props();
  const ref = $derived({ id: person.id ?? null, name: person.name, email: person.email, avatar: person.avatar });

  let text = $state("");
  let busy = $state(false);
  let el = $state<HTMLTextAreaElement>();

  $effect(() => {
    void person.email;
    text = "";
    queueMicrotask(() => el?.focus());
  });

  function grow() {
    if (!el) return;
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 220) + "px";
  }

  async function send() {
    const body = text.trim();
    if (!body || busy) return;
    busy = true;
    const ok = await startDirect(person.email, body);
    busy = false;
    if (ok) text = "";
  }

  function onkey(e: KeyboardEvent) {
    if (e.key !== "Enter" || e.isComposing) return;
    const mod = modDown(e);
    if (app.settings.sendOnEnter ? !e.shiftKey && !mod : mod) {
      e.preventDefault();
      void send();
    }
  }
</script>

<div class="pane">
  <header>
    <PersonLink person={ref} kind="avatar"><Avatar name={person.name} id={person.id ?? person.email} src={person.avatar} size={36} /></PersonLink>
    <div class="titles">
      <h1><PersonLink person={ref}>{person.name}</PersonLink></h1>
      <span class="muted sub">{person.email}</span>
    </div>
  </header>
  <div class="start">
    <PersonLink person={ref} kind="avatar"><Avatar name={person.name} id={person.id ?? person.email} src={person.avatar} size={72} /></PersonLink>
    <h2>{person.name}</h2>
    <p class="muted">{t("misc.draft.start", { name: person.name })}</p>
  </div>
  <div class="composer">
    <div class="box">
      <textarea
        bind:this={el}
        bind:value={text}
        oninput={grow}
        onkeydown={onkey}
        rows="1"
        placeholder={t("misc.draft.message", { name: person.name })}
        aria-label={t("misc.draft.message", { name: person.name })}
        disabled={busy}
      ></textarea>
      <div class="bar">
        <span class="hint muted">{app.settings.sendOnEnter ? t("misc.draft.enterSends") : t("misc.draft.modSends", { keys: keys("Mod+Enter") })}</span>
        <button class="send" onclick={send} disabled={!text.trim() || busy} aria-label={t("composer.send")} title={t("composer.send")}><Icon name="send" size={16} /></button>
      </div>
    </div>
  </div>
</div>

<style>
  .pane { display: flex; flex-direction: column; height: 100%; min-width: 0; }
  header { display: flex; align-items: center; gap: var(--s3); padding: 0 var(--s3) 0 var(--pad); height: var(--header-h); border-bottom: 1px solid var(--border); flex: none; }
  .titles { display: flex; flex-direction: column; min-width: 0; line-height: 1.25; }
  h1 { margin: 0; font-size: 15px; font-weight: 650; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .sub { font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .start { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: var(--s2); padding: var(--pad); text-align: center; }
  h2 { margin: var(--s2) 0 0; font-size: 20px; font-weight: 650; }
  p { margin: 0; max-width: 420px; }
  .composer { padding: var(--s2) var(--pad) var(--pad); flex: none; }
  .box { border: 1px solid var(--border-strong); border-radius: var(--radius-lg); background: var(--bg-elev); transition: border-color 0.12s, box-shadow 0.12s; }
  .box:focus-within { border-color: var(--accent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 18%, transparent); }
  textarea { display: block; width: 100%; resize: none; border: 0; background: transparent; padding: var(--s3) var(--s3) var(--s1); line-height: 1.45; max-height: 220px; outline: none; }
  textarea:focus-visible, textarea:focus { outline: none; box-shadow: none; border: 0; }
  .bar { display: flex; align-items: center; justify-content: flex-end; gap: var(--s2); padding: var(--s1) var(--s2) var(--s2); }
  .hint { font-size: 12px; }
  .send { display: grid; place-items: center; width: 32px; height: 28px; border-radius: var(--radius); background: var(--accent); color: var(--accent-fg); }
  .send:disabled { opacity: 0.45; }
</style>
