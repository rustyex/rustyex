<script lang="ts">
  // Asks for consent before a transcription starts. Start stays disabled until the box is checked.
  import Modal from "../Modal.svelte";

  interface Props { onconfirm: () => void; onclose: () => void }
  let { onconfirm, onclose }: Props = $props();
  let consent = $state(false);
</script>

<Modal title="Transcribe this meeting" width={440} {onclose}>
  <p class="body">rustyex turns the speech in this meeting into text. This runs on this computer. Audio and text are not sent to any server.</p>
  <p class="body">The transcript is saved as a file on this computer. You can share it to the space later.</p>
  <label class="check">
    <input type="checkbox" bind:checked={consent} data-autofocus />
    <span>I have consent to transcribe this meeting</span>
  </label>
  {#snippet footer()}
    <button class="btn" onclick={onclose}>Cancel</button>
    <button class="btn primary" disabled={!consent} onclick={onconfirm}>Start transcription</button>
  {/snippet}
</Modal>

<style>
  .body { margin: 0; color: var(--fg-muted); }
  .check { display: flex; align-items: center; gap: var(--s2); font-weight: 500; cursor: pointer; }
  .check input { width: 16px; height: 16px; accent-color: var(--accent); }
</style>
