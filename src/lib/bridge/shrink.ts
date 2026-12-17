// Shrinks an avatar to a small square PNG. It runs in the webview, so it needs the canvas.
import type { Shrink } from "./avatar";

const SIZE = 96;

export const shrinkToPng: Shrink = async (bytes, mime) => {
  try {
    const bitmap = await createImageBitmap(new Blob([bytes as BlobPart], { type: mime }));
    const canvas = document.createElement("canvas");
    canvas.width = SIZE;
    canvas.height = SIZE;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    // Cover the square and cut the longer side in the middle.
    const side = Math.min(bitmap.width, bitmap.height);
    ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, SIZE, SIZE);
    bitmap.close();
    return canvas.toDataURL("image/png");
  } catch {
    return null;
  }
};
