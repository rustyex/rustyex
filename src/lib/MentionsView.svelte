<script lang="ts">
  import { app, jumpToMessage, loadMentions } from "./state.svelte";
  import type { SearchHit } from "./types";
  import Avatar from "./Avatar.svelte";
  import { roomLabel } from "./state/roomLabel.svelte";
  import PersonLink from "./PersonLink.svelte";
  import { refFromMessage } from "./personActions";
  import { formatWhen, plainText } from "./util";

  function open(h: SearchHit) {
    void jumpToMessage(h.message.roomId, h.message.id, h.message.parentId);
  }
</script>

<section class="view" aria-label="Mentions">
  <header>
    <h1>Mentions</h1>
    <button class="btn" onclick={loadMentions} disabled={app.mentionsLoading}>{app.mentionsLoading ? "Refreshing..." : "Refresh"}</button>
  </header>
  <div class="scroll">
    {#if app.mentionsLoading && app.mentions.length === 0}
      <p class="muted center">Loading...</p>
    {:else if app.mentions.length === 0}
      <p class="muted center">Nobody has mentioned you in the cached messages.</p>
    {/if}
    <ul>
      {#each app.mentions as h (h.message.id)}
        <li>
          <button onclick={() => open(h)}>
            <PersonLink person={refFromMessage(h.message)} kind="avatar"><Avatar name={h.message.authorName} id={h.message.authorId} src={h.message.authorAvatar} /></PersonLink>
            <span class="main">
              <span class="top"><span class="who"><PersonLink person={refFromMessage(h.message)}>{h.message.authorName}</PersonLink></span> <span class="muted">in {roomLabel(h.message.roomId, h.roomTitle)}</span><span class="when muted">{formatWhen(h.message.created)}</span></span>
              <span class="snip">{plainText(h.snippet || h.message.text)}</span>
            </span>
          </button>
        </li>
      {/each}
    </ul>
  </div>
</section>

<style>
  .view { display: flex; flex-direction: column; min-width: 0; height: 100%; }
  header { display: flex; align-items: center; justify-content: space-between; height: var(--header-h); padding: 0 var(--s4) 0 var(--s6); border-bottom: 1px solid var(--border); flex: none; }
  h1 { margin: 0; font-size: 18px; font-weight: 650; letter-spacing: -0.02em; }
  .scroll { flex: 1; overflow-y: auto; padding: var(--s4) var(--s6) var(--s8); width: 100%; max-width: 860px; margin: 0 auto; }
  ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: var(--s2); }
  li button { display: flex; gap: var(--s3); width: 100%; padding: var(--s3) var(--s4); border: 1px solid var(--border); border-radius: var(--radius); background: var(--bg-elev); transition: border-color 0.12s, background 0.12s; }
  li button:hover { border-color: var(--border-strong); background: var(--bg-side); }
  .main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
  .top { display: flex; align-items: baseline; gap: var(--s1); }
  .who { font-weight: 650; }
  .when { margin-left: auto; font-size: 12px; flex: none; }
  .snip { overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow-wrap: anywhere; }
  .center { text-align: center; margin-top: var(--s8); }
</style>
