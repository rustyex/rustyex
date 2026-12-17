// Where the profile card opens. The card sits next to the clicked name or avatar.
import type { PersonRef } from "./state.svelte";

export const profileAnchor = $state<{ ref: PersonRef | null; x: number; y: number }>({ ref: null, x: 0, y: 0 });
