<script lang="ts">
  import { t as tr } from "../i18n.svelte";
  // Stub. The recordings task fills this in.
</script>

<section class="stub" aria-label={tr("views.rec.title")}>
  <h1>{tr("views.rec.title")}</h1>
  <p class="muted">{tr("views.stub.notYet")}</p>
</section>

<style>
  .stub { padding: var(--s6); }
  h1 { margin: 0 0 var(--s2); font-size: 18px; font-weight: 650; }
</style>
