import type { StorageProvider } from "../contracts";
import { PROOF_INCOMING_TRANSFORMATION, cloudinaryPublicId, formatForKey, signCloudinaryParams } from "../../lib/storage-rules";

export type CloudinaryConfig = { cloudName: string; apiKey: string; apiSecret: string; folder: string };

/**
 * Proof screenshots in Cloudinary, using its signed REST API directly (no extra package).
 *  - Uploaded as type `authenticated`: there is no public link to a screenshot. Boostora reads it back with a signed request and
 *    hands it only to the earner who sent it or to an admin, exactly as with local storage.
 *  - Shrunk on arrival (see PROOF_INCOMING_TRANSFORMATION), so the stored copy is small.
 *  - Deleted with `invalidate`, so no cached copy lingers on the CDN.
 * The API secret is only ever used to sign requests; it is never sent, logged or put in an error message.
 */
export function createCloudinaryStorage(cfg: CloudinaryConfig, deps: { fetchFn?: typeof fetch; now?: () => number; timeoutMs?: number } = {}): StorageProvider {
  const doFetch = deps.fetchFn ?? fetch;
  const now = deps.now ?? Date.now;
  const timeoutMs = deps.timeoutMs ?? 20_000;
  const base = `https://api.cloudinary.com/v1_1/${encodeURIComponent(cfg.cloudName)}/image`;
  const stamp = () => Math.floor(now() / 1000);
  const signed = (params: Record<string, string | number>) => ({ ...params, api_key: cfg.apiKey, signature: signCloudinaryParams(params, cfg.apiSecret) });
  const idFor = (f: { key: string; ref: string | null }) => f.ref ?? cloudinaryPublicId(cfg.folder, f.key);

  async function problem(action: string, res: Response): Promise<Error> {
    let detail = "";
    try { const j = await res.json() as { error?: { message?: string } }; detail = j?.error?.message ? `: ${String(j.error.message).slice(0, 200)}` : ""; } catch { /* body was not JSON */ }
    return new Error(`Cloudinary ${action} failed (HTTP ${res.status})${detail}`);
  }

  return {
    name: "cloudinary",

    async put({ key, bytes, mimeType }) {
      const publicId = cloudinaryPublicId(cfg.folder, key);
      const fields = signed({ public_id: publicId, timestamp: stamp(), transformation: PROOF_INCOMING_TRANSFORMATION });
      const form = new FormData();
      form.set("file", new Blob([new Uint8Array(bytes)], { type: mimeType }), key);
      for (const [k, v] of Object.entries(fields)) form.set(k, String(v));
      const res = await doFetch(`${base}/authenticated/upload`, { method: "POST", body: form, signal: AbortSignal.timeout(timeoutMs) });
      if (!res.ok) throw await problem("upload", res);
      const out = await res.json() as { public_id?: string };
      return { ref: out.public_id || publicId };
    },

    async read(file) {
      const fields = signed({ format: formatForKey(file.key), public_id: idFor(file), timestamp: stamp(), type: "authenticated" });
      const res = await doFetch(`${base}/download?${new URLSearchParams(Object.entries(fields).map(([k, v]) => [k, String(v)]))}`, { signal: AbortSignal.timeout(timeoutMs) });
      if (res.status === 404) return null;
      if (!res.ok) throw await problem("download", res);
      return Buffer.from(await res.arrayBuffer());
    },

    async remove(file) {
      const fields = signed({ invalidate: "true", public_id: idFor(file), timestamp: stamp() });
      const res = await doFetch(`${base}/authenticated/destroy`, { method: "POST", body: new URLSearchParams(Object.entries(fields).map(([k, v]) => [k, String(v)])), signal: AbortSignal.timeout(timeoutMs) });
      if (!res.ok) throw await problem("delete", res);
      const out = await res.json() as { result?: string };
      if (out.result !== "ok" && out.result !== "not found") throw new Error(`Cloudinary delete returned "${String(out.result)}"`); // "not found" means it is already gone
    },
  };
}
