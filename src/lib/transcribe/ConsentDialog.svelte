<script lang="ts">
  // Asks for consent before a transcription starts. Start stays disabled until the box is checked.
  import Modal from "../Modal.svelte";
  import { t } from "../i18n.svelte";

  interface Props { onconfirm: () => void; onclose: () => void }
  let { onconfirm, onclose }: Props = $props();
  let consent = $state(false);
</script>

<Modal title={t("calls.consent.title")} width={440} {onclose}>
  <p class="body">{t("calls.consent.body1")}</p>
  <p class="body">{t("calls.consent.body2")}</p>
  <label class="check">
    <input type="checkbox" bind:checked={consent} data-autofocus />
    <span>{t("calls.consent.check")}</span>
  </label>
  {#snippet footer()}
    <button class="btn" onclick={onclose}>{t("common.cancel")}</button>
    <button class="btn primary" disabled={!consent} onclick={onconfirm}>{t("calls.consent.start")}</button>
  {/snippet}
</Modal>

<style>
  .body { margin: 0; color: var(--fg-muted); }
  .check { display: flex; align-items: center; gap: var(--s2); font-weight: 500; cursor: pointer; }
  .check input { width: 16px; height: 16px; accent-color: var(--accent); }
</style>
