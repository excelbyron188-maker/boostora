/**
 * Optimise proof screenshots before upload. Prefer a readable WebP around 200 KB,
 * but retain the highest-quality result at the largest useful resolution when the
 * target cannot be reached without reducing readability.
 */
const TARGET_BYTES = 200_000;
const MIN_LONG_EDGE = 1600;
const MAX_LONG_EDGE = 2560;

export async function fitImage(file: File, maxBytes: number): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(file);
    const sourceSize = Math.max(bitmap.width, bitmap.height);
    let scale = Math.min(1, MAX_LONG_EDGE / sourceSize);
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) { bitmap.close?.(); return file; }

    while (true) {
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

      let bestWithinUploadLimit: Blob | null = null;
      for (const quality of [0.90, 0.86, 0.82, 0.78, 0.74, 0.70, 0.66, 0.62, 0.58, 0.54]) {
        const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/webp", quality));
        if (!blob) continue;
        // First target-fitting result is the highest quality at this resolution.
        if (blob.size <= TARGET_BYTES) {
          bitmap.close?.();
          return blob.size < file.size ? blob : file;
        }
        // Keep the first (highest-quality) result that still fits the API limit.
        if (!bestWithinUploadLimit && blob.size <= maxBytes) bestWithinUploadLimit = blob;
      }

      // If 200 KB would require more degradation, keep this resolution and the
      // best readable quality that fits the existing server limit.
      if (bestWithinUploadLimit) {
        bitmap.close?.();
        return bestWithinUploadLimit.size < file.size ? bestWithinUploadLimit : file;
      }

      if (Math.max(canvas.width, canvas.height) <= MIN_LONG_EDGE || scale <= MIN_LONG_EDGE / sourceSize) break;
      scale = Math.max(MIN_LONG_EDGE / sourceSize, scale * 0.9);
    }

    bitmap.close?.();
    return file;
  } catch {
    // Unsupported browser codecs or corrupt images should not block proof submission.
    return file;
  }
}
