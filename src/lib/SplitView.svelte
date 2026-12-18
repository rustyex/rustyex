<script lang="ts">
  import { t } from "./i18n.svelte";
  import { app } from "./state.svelte";
  import { closeSplit, dragSplit, split } from "./state/split.svelte";
  import type { RoomView } from "./types";
  import RoomPane from "./RoomPane.svelte";
  import Resizer from "./Resizer.svelte";

  let { room, pane = $bindable() }: { room: RoomView; pane?: RoomPane } = $props();
  let width = $state(0);

  const second = $derived(split.roomId && split.roomId !== room.id ? app.rooms.find((r) => r.id === split.roomId) : undefined);
</script>

<div class="split" bind:clientWidth={width} style:grid-template-columns={second ? "minmax(0, " + split.ratio + "fr) 1px minmax(0, " + (1 - split.ratio) + "fr)" : "minmax(0, 1fr)"}>
  <div class="cell"><RoomPane bind:this={pane} {room} /></div>
  {#if second}
    <Resizer label={t("app.resizeSplit")} value={split.ratio * 100} min={25} max={75} onresize={(d) => dragSplit(d, width)} />
    {#key second.id}
      <div class="cell"><RoomPane room={second} secondary onclose={closeSplit} /></div>
    {/key}
  {/if}
</div>

<style>
  .split { display: grid; grid-template-rows: minmax(0, 1fr); flex: 1; min-height: 0; min-width: 0; }
  .cell { min-width: 0; min-height: 0; height: 100%; }
</style>
