// Text that "Copy link to message" puts on the clipboard.
//
// Webex has no public link to a single message. The help pages describe a space link only,
// and the deep link webexteams://im?space=<uuid> opens a space. A link with a message id
// is not confirmed, so rustyex copies the space link and the message text.

/** The text of a message on one line, cut at 200 characters. */
function excerpt(text: string): string {
  const flat = text.trim().replace(/\s+/g, " ");
  return flat.length > 200 ? flat.slice(0, 199) + "…" : flat;
}

/** The quoted text of the message above the space link. */
export function messageLinkText(link: string, text: string): string {
  const quote = excerpt(text);
  return quote ? "> " + quote + "\n" + link : link;
}
