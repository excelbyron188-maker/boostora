/**
 * Optimise proof screenshots before upload. Prefer a readable WebP around 200 KB,
 * but retain a larger image when reducing it further would make proof details hard to read.
 * The API remains the final authority on its upload-size ceiling.
 */
const TARGET_BYTES = 200_000;
const MIN_LONG_EDGE = 1280;
const MAX_LONG_EDGE = 1920;

export async function fitImage(file: File, maxBytes: number): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(file);
    const sourceSize = Math.max(bitmap.width, bitmap.height);
    const initialScale = Math.min(1, MAX_LONG_EDGE / sourceSize);
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) { bitmap.close?.(); return file; }

    let scale = initialScale;
    let best: Blob | null = null;
    let bestSize = Number.POSITIVE_INFINITY;

    // Work down in small resolution steps only when quality reduction alone cannot
    // reach the target. Never go below 1280 px on the longest edge.
    while (true) {
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

      for (const quality of [0.86, 0.82, 0.78, 0.74, 0.70, 0.66, 0.62, 0.58, 0.54]) {
        const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/webp", quality));
        if (!blob) continue;
        if (blob.size < bestSize) { best = blob; bestSize = blob.size; }
        // First target-fitting result is the highest quality at this resolution.
        if (blob.size <= TARGET_BYTES) {
          bitmap.close?.();
          return blob.size < file.size ? blob : file;
        }
      }

      if (Math.max(canvas.width, canvas.height) <= MIN_LONG_EDGE || scale <= MIN_LONG_EDGE / sourceSize) break;
      scale = Math.max(MIN_LONG_EDGE / sourceSize, scale * 0.9);
    }

    bitmap.close?.();
    // Do not replace an original with a larger or over-limit conversion.
    if (best && best.size < file.size && best.size <= maxBytes) return best;
    return file;
  } catch {
    // Unsupported browser codecs or corrupt images should not block proof submission.
    return file;
  }
}
