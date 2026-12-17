// Types of the people area. Mirrors the Rust views in crates/rustyex-core/src/view/. Change both together.

/** status is the presence from the People API, for example active, inactive, DoNotDisturb, meeting, call, OutOfOffice, presenting. */
export interface PersonView {
  id: string; displayName: string; email: string | null; avatar: string | null; status: string | null;
  /** Job title and department from the directory. Search results carry them when the directory has them. */
  title?: string | null; department?: string | null;
}

export interface PhoneView { kind: string | null; value: string }

/** Fields of the profile card. Only what GET /people/{id} returns. */
export interface PersonProfile {
  id: string; displayName: string; emails: string[]; phoneNumbers: PhoneView[];
  title: string | null; department: string | null; status: string | null; lastActivity: string | null; avatar: string | null;
  /** SIP address and link of the personal room. Null when the person has none. */
  personalRoomSip: string | null; personalRoomLink: string | null;
  nickname: string | null;
  /** All SIP addresses, the personal room first. */
  sipAddresses: string[];
  extension: string | null; managerName: string | null; managerId: string | null;
  /** The first address as one line. */
  address: string | null;
  /** IANA time zone, for example Europe/Berlin. */
  timezone: string | null; created: string | null;
  /** person, bot or appuser. */
  personType: string | null;
}

export interface PersonStatus { id: string; status: string | null }

/** My personal meeting room. */
export interface PersonalRoom { topic: string | null; link: string | null; sipAddress: string | null; meetingNumber: string | null; hostPin: string | null }
