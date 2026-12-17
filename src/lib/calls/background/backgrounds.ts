// Built-in background images. They are small files in this folder and ship with the app.
import dusk from "./dusk.jpg?url";
import sage from "./sage.jpg?url";
import studio from "./studio.jpg?url";
import ocean from "./ocean.jpg?url";

export interface BuiltinBackground {
  id: string;
  label: string;
  url: string;
}

export const BUILTIN_BACKGROUNDS: BuiltinBackground[] = [
  { id: "studio", label: "Studio", url: studio },
  { id: "dusk", label: "Dusk", url: dusk },
  { id: "sage", label: "Sage", url: sage },
  { id: "ocean", label: "Ocean", url: ocean },
];

export const BUILTIN_URLS: Record<string, string> = Object.fromEntries(BUILTIN_BACKGROUNDS.map((b) => [b.id, b.url]));
