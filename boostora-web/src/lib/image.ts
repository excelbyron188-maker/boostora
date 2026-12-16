/**
 * Phone screenshots and photos are often bigger than the upload limit. This shrinks an image in the browser
 * (longest side 1600px, JPEG) until it fits, and returns the original when it already fits or cannot be shrunk.
 */
export async function fitImage(file: File, maxBytes: number): Promise<Blob> {
  if (file.size <= maxBytes) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale)); canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close?.();
    for (const q of [0.85, 0.7, 0.55]) {
      const blob = await new Promise<Blob | null>(r => canvas.toBlob(r, "image/jpeg", q));
      if (blob && blob.size <= maxBytes) return blob;
    }
    return file;
  } catch { return file; }
}
