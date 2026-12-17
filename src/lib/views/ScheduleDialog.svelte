<script lang="ts">
  // The meeting form for a chat. App mounts it through the dialog registry.
  import { mtg } from "../state/meetings.svelte";
  import MeetingForm from "../MeetingForm.svelte";
</script>

{#if mtg.formOpen && mtg.preset}<MeetingForm />{/if}
