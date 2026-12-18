<script lang="ts">
  import { t } from "./i18n.svelte";
  import { app, notify, openDraftDirect } from "./state.svelte";
  import type { PersonView } from "./types";
  import Modal from "./Modal.svelte";
  import PersonPicker from "./PersonPicker.svelte";

  // "Message a person" picks a person. The chat opens at once, and the first message creates it.
  // An old caller may still set directPrefill. Then the chat opens without the picker.
  $effect(() => {
    const email = app.directPrefill;
    if (app.dialog !== "direct" || !email) return;
    app.directPrefill = null;
    openDraftDirect({ email, name: email });
  });

  function pick(p: PersonView) {
    if (!p.email) { notify(p.displayName + " has no email address."); return; }
    openDraftDirect({ email: p.email, name: p.displayName, id: p.id, avatar: p.avatar });
  }
</script>

{#if app.dialog === "direct"}
  <Modal title={t("dlg.messagePerson")} onclose={() => (app.dialog = null)}>
    <PersonPicker onpick={pick} label={t("dlg.to")} />
  </Modal>
{/if}
