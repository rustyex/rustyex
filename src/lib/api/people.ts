// Commands of the people area. The mock in ../mock/people.ts has the same shape.
import { invoke } from "@tauri-apps/api/core";
import type { PersonView, PersonProfile, PersonStatus, PersonalRoom } from "../types";

export const peopleApi = {
  searchPeople: (query: string) => invoke<PersonView[]>("search_people", { query }),
  personProfile: (personId: string) => invoke<PersonProfile>("person_profile", { personId }),
  /** Presence of many people in one batched call. */
  peopleStatus: (ids: string[]) => invoke<PersonStatus[]>("people_status", { ids }),
  /** My personal meeting room. Resolves null when the account has no access. */
  personalRoom: () => invoke<PersonalRoom | null>("personal_room"),
};

export type PeopleApi = typeof peopleApi;
