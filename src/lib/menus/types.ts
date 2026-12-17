import type { IconName } from "../Icon.svelte";

/** One row of a Menu. */
export interface MenuItem {
  label: string;
  icon: IconName;
  run: () => void;
  danger?: boolean;
  /** Draw a divider above the row. */
  sep?: boolean;
  /** Show a chevron. The row opens a sub panel. */
  sub?: boolean;
  disabled?: boolean;
}
