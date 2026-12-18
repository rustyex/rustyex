// Messages of the shared helpers in util.ts, such as presence labels and relative times. Every key starts with "util.".
export const en = {
  "util.ago.days": "{n}d ago",
  "util.ago.hours": "{n}h ago",
  "util.ago.minutes": "{n}m ago",
  "util.attachment": "Attachment {n}",
  "util.justNow": "just now",
  "util.localTime": "{time} local time, {zone}",
  "util.presence.call": "On a call",
  "util.presence.meeting": "In a meeting",
  "util.presence.presenting": "Presenting",
  "util.unknownError": "Unknown error",
} as const;

export const de: Record<keyof typeof en, string> = {
  "util.ago.days": "vor {n} T.",
  "util.ago.hours": "vor {n} Std.",
  "util.ago.minutes": "vor {n} Min.",
  "util.attachment": "Anhang {n}",
  "util.justNow": "gerade eben",
  "util.localTime": "{time} Ortszeit, {zone}",
  "util.presence.call": "In einem Anruf",
  "util.presence.meeting": "In einem Meeting",
  "util.presence.presenting": "Präsentiert",
  "util.unknownError": "Unbekannter Fehler",
};
