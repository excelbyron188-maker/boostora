import path from "path";
import { mkdir, readFile, unlink, writeFile } from "fs/promises";
import type { StorageProvider } from "../contracts";
import { PROOF_KEY_RE } from "../../lib/storage-rules";

/** Screenshots on the server's own disk (development, or a VPS with enough space). */
export function createLocalStorage(dir: string): StorageProvider {
  const full = (key: string) => { if (!PROOF_KEY_RE.test(key)) throw new Error("Invalid file key."); return path.resolve(dir, key); };
  const missing = (e: unknown) => (e as NodeJS.ErrnoException).code === "ENOENT";
  return {
    name: "local",
    async put({ key, bytes }) {
      await mkdir(path.resolve(dir), { recursive: true });
      await writeFile(full(key), bytes, { flag: "wx" });
      return { ref: null };
    },
    async read({ key }) {
      try { return await readFile(full(key)); } catch (e) { if (missing(e)) return null; throw e; }
    },
    async remove({ key }) {
      try { await unlink(full(key)); } catch (e) { if (!missing(e)) throw e; }
    },
  };
}
