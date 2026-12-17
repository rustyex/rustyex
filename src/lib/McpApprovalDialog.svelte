<script lang="ts">
  import { onMount } from "svelte";
  import Modal from "./Modal.svelte";
  import { mcp, startMcpEvents, answerApproval } from "./state/mcp.svelte";
  import { argsPreview } from "./mcpConfig";

  onMount(() => startMcpEvents());

  const req = $derived(mcp.pending[0]);
  const more = $derived(mcp.pending.length - 1);
</script>

{#if req}
  <Modal title="An AI agent asks for approval" width={480} onclose={() => void answerApproval(req.id, false)}>
    <p class="title">{req.title}</p>
    <dl class="lines">
      {#each req.lines as l (l.label)}
        <dt>{l.label}</dt>
        <dd>{l.value}</dd>
      {/each}
    </dl>
    <details>
      <summary>Exact arguments of the call</summary>
      <pre>{JSON.stringify(req.arguments, null, 2)}</pre>
    </details>
    <p class="muted note">Tool: {req.tool}. rustyex denies the call after 2 minutes without an answer.{#if more > 0} {more} more {more === 1 ? "request waits" : "requests wait"}.{/if}</p>
    <span class="sr-only" aria-live="polite">{argsPreview(req.arguments, 80)}</span>
    {#snippet footer()}
      <button class="btn" onclick={() => void answerApproval(req.id, false)}>Deny</button>
      <button class="btn primary" onclick={() => void answerApproval(req.id, true)}>Allow once</button>
    {/snippet}
  </Modal>
{/if}

<style>
  .title { margin: 0; font-weight: 600; }
  .lines { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: var(--s1) var(--s3); margin: 0; }
  dt { color: var(--fg-muted); font-size: 12.5px; padding-top: 1px; }
  dd { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; }
  details { font-size: 12.5px; }
  summary { cursor: pointer; color: var(--fg-muted); }
  pre { margin: var(--s2) 0 0; padding: var(--s2); max-height: 160px; overflow: auto; border: 1px solid var(--border); border-radius: var(--radius); font-family: ui-monospace, "SF Mono", Menlo, monospace; font-size: 12px; white-space: pre-wrap; overflow-wrap: anywhere; }
  .note { margin: 0; font-size: 12px; }
  .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
</style>
