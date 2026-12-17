// Pure rules of undo send. The outbox holds a new text message for a few seconds.

/** Highest delay that the setting allows, in seconds. */
export const MAX_UNDO_SECONDS = 30;

/** The delay from the setting. Missing or bad values give the default of 5 seconds. */
export function undoDelay(setting: number | undefined | null): number {
  if (setting === undefined || setting === null || !Number.isFinite(setting)) return 5;
  return Math.min(MAX_UNDO_SECONDS, Math.max(0, Math.round(setting)));
}

/** True when the message waits in the outbox before it goes out. Messages with files go out at once. */
export function shouldHold(seconds: number, hasFiles: boolean): boolean {
  return seconds > 0 && !hasFiles;
}

/** Time at which the outbox sends a held message. */
export function holdDueAt(now: number, seconds: number): Date {
  return new Date(now + seconds * 1000);
}

/** Text of the Undo toast. */
export function undoToastText(seconds: number): string {
  return seconds === 1 ? "Sending in 1 second." : "Sending in " + seconds + " seconds.";
}
