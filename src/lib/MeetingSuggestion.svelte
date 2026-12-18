<script lang="ts">
  import { app } from "./state.svelte";
  import { mtg } from "./state/meetings.svelte";
  import type { RoomView } from "./types";
  import { triggerMessage } from "./llm/meetingLogic";
  import { dismissedSuggestions, dismissSuggestion, startSuggestedMeeting, suggestion } from "./state/meetingSuggest.svelte";
  import Icon from "./Icon.svelte";
  import { t } from "./i18n.svelte";

  let { room }: { room: RoomView } = $props();
  const messages = $derived(app.messages[room.id] ?? []);
  const trigger = $derived(triggerMessage(messages, Date.now()));
  const shown = $derived(!!trigger && !dismissedSuggestions[trigger.id] && !mtg.formOpen);
  const busy = $derived(suggestion.busyRoom === room.id);
</script>

{#if shown && trigger}
  <div class="offer glass" role="status">
    <Icon name="calendar" size={14} />
    <span class="txt">{t("dialog.suggest.text")}</span>
    <button type="button" class="btn small primary" onclick={() => void startSuggestedMeeting(room, messages, trigger.id)} disabled={busy}>{busy ? t("dialog.suggest.reading") : t("dialog.meeting.schedule")}</button>
    <button type="button" class="icon-btn sm" onclick={() => dismissSuggestion(trigger.id)} aria-label={t("common.dismiss")} title={t("common.dismiss")}><Icon name="close" size={12} /></button>
  </div>
{/if}

<style>
  .offer { display: flex; align-items: center; gap: var(--s2); margin: var(--s2) var(--pad) 0; padding: var(--s2) var(--s3); border-radius: var(--radius-glass); font-size: 13px; }
  .txt { flex: 1; min-width: 0; color: var(--fg-muted); }
</style>
