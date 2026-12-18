<script lang="ts">
  import { stream } from "./media";
  import Avatar from "../Avatar.svelte";
  import Icon from "../Icon.svelte";
  import { t } from "../i18n.svelte";

  interface Props {
    stream: MediaStream | null;
    name: string;
    speaking?: boolean;
    muted?: boolean;
    videoOff?: boolean;
    mirror?: boolean;
    fit?: "cover" | "contain";
    label?: string;
    id?: string;
  }
  let { stream: media, name, speaking = false, muted = false, videoOff = false, mirror = false, fit = "cover", label, id = name }: Props = $props();
  const showVideo = $derived(!!media && !videoOff);
</script>

<figure class="tile" class:speaking>
  {#if showVideo}
    <video use:stream={media} autoplay playsinline muted class:mirror class:contain={fit === "contain"}></video>
  {:else}
    <div class="ph"><Avatar {name} {id} size={72} /></div>
  {/if}
  {#if label ?? name}
    <figcaption>
      {#if muted}<span class="mute" title={t("calls.muted")}><Icon name="mic-off" size={11} /></span>{/if}
      <span class="nm">{label ?? name}</span>
    </figcaption>
  {/if}
</figure>

<style>
  .tile { position: relative; margin: 0; min-width: 0; min-height: 0; overflow: hidden; border-radius: var(--radius-lg); background: #0e1014; border: 2px solid transparent; transition: border-color 0.15s; }
  .tile.speaking { border-color: var(--ok); }
  video { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; background: #0e1014; }
  video.contain { object-fit: contain; }
  video.mirror { transform: scaleX(-1); }
  .ph { position: absolute; inset: 0; display: grid; place-items: center; background: linear-gradient(160deg, #20242c, #12151a); }
  figcaption { position: absolute; left: var(--s2); bottom: var(--s2); max-width: calc(100% - 16px); display: flex; align-items: center; gap: var(--s1); padding: 2px var(--s2); border-radius: var(--radius-sm); background: rgba(10, 12, 16, 0.62); color: #fff; font-size: 12px; font-weight: 600; }
  .nm { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .mute { display: inline-grid; place-items: center; width: 16px; height: 16px; border-radius: 50%; background: var(--danger); color: var(--danger-fg); }
</style>
