<script lang="ts">
  import { DEVICE } from "./platform";
  // The unified inbox. It lists the unread messages of all spaces, newest first.
  import { app, jumpToMessage } from "./state.svelte";
  import { inbox, loadInbox, markAllInboxRead, markInboxRoomRead } from "./state/inbox.svelte";
  import { inboxKey, type InboxItem } from "./state/inbox";
  import Avatar from "./Avatar.svelte";
  import PersonLink from "./PersonLink.svelte";
  import { refFromMessage } from "./personActions";
  import { formatWhen, plainText } from "./util";
  import { summarizeInbox } from "./state/llm.svelte";

  // The list reloads when the unread counts of the spaces change.
  const key = $derived(inboxKey(app.rooms));
  $effect(() => {
    void key;
    void loadInbox();
  });

  function open(i: InboxItem) {
    void jumpToMessage(i.roomId, i.message.id, null);
  }
</script>

<section class="view" aria-label="Inbox">
  <header>
    <h1>Inbox</h1>
    <span class="acts">
      <button class="btn" onclick={() => void loadInbox()} disabled={inbox.loading}>{inbox.loading ? "Refreshing..." : "Refresh"}</button>
      <button class="btn" onclick={() => void summarizeInbox(inbox.items)} disabled={inbox.items.length === 0} title={"Summarize the unread messages on this " + DEVICE}>Summarize unread</button>
      <button class="btn" onclick={() => void markAllInboxRead()} disabled={inbox.items.length === 0}>Mark all as read</button>
    </span>
  </header>
  <div class="scroll">
    {#if inbox.loading && !inbox.loaded}
      <p class="muted center">Loading...</p>
    {:else if inbox.items.length === 0}
      <p class="muted center">No unread messages. Muted spaces stay out of the inbox.</p>
    {/if}
    <ul>
      {#each inbox.items as i (i.message.id)}
        <li class:mention={i.mentionsMe}>
          <button class="open" onclick={() => open(i)} aria-label="Open the message from {i.message.authorName} in {i.roomTitle}">
            <PersonLink person={refFromMessage(i.message)} kind="avatar"><Avatar name={i.message.authorName} id={i.message.authorId} src={i.message.authorAvatar} /></PersonLink>
            <span class="main">
              <span class="top">
                <span class="who">{i.message.authorName}</span>
                <span class="muted">in {i.roomTitle}</span>
                {#if i.mentionsMe}<span class="at" title="Mentions you" aria-label="Mentions you">@</span>{/if}
                <span class="when muted">{formatWhen(i.message.created)}</span>
              </span>
              <span class="snip">{plainText(i.message.text) || "Attachment"}</span>
            </span>
          </button>
          <button class="btn sm" onclick={() => void markInboxRoomRead(i.roomId)} title="Marks every message of {i.roomTitle} as read">Mark read</button>
        </li>
      {/each}
    </ul>
  </div>
</section>

<style>
  .view { display: flex; flex-direction: column; min-width: 0; height: 100%; }
  header { display: flex; align-items: center; justify-content: space-between; height: var(--header-h); padding: 0 var(--s4) 0 var(--s6); border-bottom: 1px solid var(--border); flex: none; }
  h1 { margin: 0; font-size: 18px; font-weight: 650; letter-spacing: -0.02em; }
  .acts { display: flex; gap: var(--s2); }
  .scroll { flex: 1; overflow-y: auto; padding: var(--s4) var(--s6) var(--s8); width: 100%; max-width: 860px; margin: 0 auto; }
  ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: var(--s2); }
  li { display: flex; align-items: center; gap: var(--s2); padding-right: var(--s3); border: 1px solid var(--border); border-radius: var(--radius); background: var(--bg-elev); transition: border-color 0.12s, background 0.12s; }
  li:hover, li:focus-within { border-color: var(--border-strong); background: var(--bg-side); }
  li.mention { border-left: 3px solid var(--warn); }
  .open { flex: 1; min-width: 0; display: flex; gap: var(--s3); padding: var(--s3) var(--s4); text-align: left; }
  .main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
  .top { display: flex; align-items: baseline; gap: var(--s1); }
  .who { font-weight: 650; }
  .at { display: inline-grid; place-items: center; width: 16px; height: 16px; border-radius: 50%; background: var(--warn); color: var(--warn-fg); font-size: 10px; font-weight: 700; }
  .when { margin-left: auto; font-size: 12px; flex: none; }
  .snip { overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow-wrap: anywhere; }
  .center { text-align: center; margin-top: var(--s8); }
</style>
