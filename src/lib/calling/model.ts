// Types for Webex Calling (S20). The backend is the real SDK adapter or the demo mock.

export type CallDirection = "outgoing" | "incoming" | "missed";

export interface CallHistoryEntry {
  id: string;
  /** Phone number or SIP address of the other side. */
  number: string;
  name?: string;
  direction: CallDirection;
  /** ISO time when the call started. */
  start: string;
  /** Length in seconds. 0 for a missed call. */
  seconds: number;
}

export type ActiveCallStatus = "dialing" | "ringing" | "connected" | "held" | "ended";

export interface ActiveCall {
  id: string;
  number: string;
  name?: string;
  direction: "outgoing" | "incoming";
  status: ActiveCallStatus;
  muted: boolean;
  /** Time in ms when the call connected. 0 until then. */
  connectedAt: number;
}

export interface CallingHooks {
  onCall(call: ActiveCall | null): void;
  onHistory(entries: CallHistoryEntry[]): void;
  onError(message: string): void;
}

/** What the view needs from a calling backend. */
export interface CallingBackend {
  start(hooks: CallingHooks): Promise<void>;
  history(): Promise<CallHistoryEntry[]>;
  dial(number: string): Promise<void>;
  answer(): Promise<void>;
  hangup(): Promise<void>;
  hold(on: boolean): Promise<void>;
  mute(on: boolean): Promise<void>;
  sendDtmf(digit: string): Promise<void>;
  dispose(): void;
}

/** The part of a Webex person record that tells about licenses. Field names are unconfirmed. */
export interface PersonLicenseInfo {
  /** The people API sets this when the user has a calling license. Unconfirmed. */
  callingData?: boolean;
  licenses?: string[];
  phoneNumbers?: { type?: string; value?: string }[];
}

/** True when the person record shows a Webex Calling license. Without a sign the answer is false. */
export function hasCallingLicense(p: PersonLicenseInfo | null | undefined): boolean {
  if (!p) return false;
  if (p.callingData === true) return true;
  return (p.phoneNumbers ?? []).some((n) => n.type === "work_extension");
}
