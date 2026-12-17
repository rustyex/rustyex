<script lang="ts">
  // Registry wrapper of the forward dialog. The message toolbar calls openForward().
  // Demo mode: ?demo&forward=1 opens the dialog for a message of the first space.
  import ForwardDialog, { openForward } from "../ForwardDialog.svelte";
  import { app, isTauri } from "../state.svelte";

  let shown = false;
  $effect(() => {
    if (shown || isTauri || !new URLSearchParams(location.search).has("forward")) return;
    const m = (app.messages[app.selectedId ?? ""] ?? []).find((x) => x.text && !x.parentId);
    if (!m) return;
    shown = true;
    openForward(m);
  });
</script>

<ForwardDialog />
