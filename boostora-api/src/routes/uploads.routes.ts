import express, { Router } from "express";
import { createHash, randomBytes } from "crypto";
import { AccountType } from "@prisma/client";
import { env } from "../config/env";
import { prisma } from "../lib/prisma";
import { authenticate, requireRole, requireUnrestricted } from "../middleware/auth";
import { rateLimit } from "../lib/rate-limit";
import { success, failure } from "../lib/http";
import { audit } from "../services/audit";
import { detectImageType, EXT_FOR, MIME_FOR } from "../lib/task-rules";
import { PROOF_KEY_RE, isUploadUsable } from "../lib/storage-rules";
import { getStorageByName, getStorageProvider } from "../integrations/registry";

/**
 * Proof screenshots. Send the raw image as the request body with Content-Type image/png, image/jpeg
 * or image/webp (no multipart, no extra library). The server checks the real file type from its
 * bytes, stores it under a random name and returns `key`, which goes in `proofFileKey` when
 * submitting a task. Files are private: only the uploader and admins can read them back.
 *
 * Storage is chosen by STORAGE_PROVIDER: the server's own disk (`local`) or private Cloudinary storage (`cloudinary`).
 * Either way the browser only ever talks to these routes. A screenshot is deleted from storage once its task is approved,
 * rejected or cancelled (see services/proof-cleanup.ts), and reading it afterwards answers 410.
 */
export const uploadsRouter = Router();
const DAILY_LIMIT = 50;
const orphanGraceMs = () => env.PROOF_ORPHAN_HOURS * 3_600_000;

uploadsRouter.post("/", authenticate, requireRole(AccountType.EARNER), requireUnrestricted, rateLimit({ name: "upload", max: 30, windowMs: 60 * 60_000 }),
  express.raw({ type: ["image/png", "image/jpeg", "image/webp"], limit: env.MAX_UPLOAD_BYTES }),
  async (req, res) => {
    const body = req.body as unknown;
    if (!Buffer.isBuffer(body) || body.length === 0) return failure(res, "Send the image as the request body with Content-Type image/png, image/jpeg or image/webp.", 415, "UNSUPPORTED_MEDIA_TYPE");
    const type = detectImageType(body);
    if (!type) return failure(res, "That file is not a valid PNG, JPEG or WebP image.", 422, "INVALID_IMAGE");
    if (MIME_FOR[type] !== req.headers["content-type"]?.split(";")[0].trim()) return failure(res, "The file does not match its declared type.", 422, "INVALID_IMAGE");

    const userId = req.authUser!.id;
    const sha256 = createHash("sha256").update(body).digest("hex");
    // Re-use an earlier upload of the same image only while that copy still exists and is fresh (deleted or expiring copies are uploaded again).
    const earlier = await prisma.uploadedFile.findMany({ where: { userId, sha256, purpose: "PROOF", deletedAt: null }, orderBy: { createdAt: "desc" }, take: 5 });
    const mine = earlier.find(f => isUploadUsable(f, Date.now(), orphanGraceMs()));
    if (mine) return success(res, { key: mine.key, sizeBytes: mine.sizeBytes, mimeType: mine.mimeType, alreadyUploaded: true }, "Image already uploaded.");
    const today = await prisma.uploadedFile.count({ where: { userId, createdAt: { gte: new Date(Date.now() - 86_400_000) } } });
    if (today >= DAILY_LIMIT) return failure(res, "Daily upload limit reached. Try again tomorrow.", 429, "UPLOAD_LIMIT");

    const key = `${randomBytes(16).toString("hex")}.${EXT_FOR[type]}`;
    const storage = getStorageProvider();
    let ref: string | null;
    try { ({ ref } = await storage.put({ key, bytes: body, mimeType: MIME_FOR[type] })); }
    catch (e) { console.error("Screenshot upload to storage failed:", (e as Error).message); return failure(res, "We could not save the image right now. Please try again in a moment.", 502, "STORAGE_UNAVAILABLE"); }
    let rec;
    try { rec = await prisma.uploadedFile.create({ data: { key, userId, sha256, mimeType: MIME_FOR[type], sizeBytes: body.length, storage: storage.name, storageRef: ref, purpose: "PROOF" } }); }
    catch (e) { await storage.remove({ key, ref }).catch(() => undefined); throw e; } // do not leave a file nobody knows about
    await audit({ actorId: userId, action: "PROOF_IMAGE_UPLOADED", entityType: "UploadedFile", entityId: rec.id, ipAddress: req.ip, details: { sizeBytes: rec.sizeBytes, storage: rec.storage } });
    return success(res, { key: rec.key, sizeBytes: rec.sizeBytes, mimeType: rec.mimeType, alreadyUploaded: false }, "Image uploaded.", 201);
  });

// Read an uploaded image back. Owner or admin only; anyone else gets 404.
uploadsRouter.get("/:key", authenticate, async (req, res) => {
  const key = req.params.key;
  if (!PROOF_KEY_RE.test(key)) return failure(res, "File not found.", 404, "FILE_NOT_FOUND");
  const rec = await prisma.uploadedFile.findUnique({ where: { key } });
  if (!rec || (rec.userId !== req.authUser!.id && req.authUser!.accountType !== AccountType.ADMIN)) return failure(res, "File not found.", 404, "FILE_NOT_FOUND");
  if (rec.deletedAt || rec.deletingAt) return failure(res, "This screenshot was deleted after the task was reviewed.", 410, "FILE_REMOVED");
  let bytes: Buffer | null;
  try { bytes = await getStorageByName(rec.storage).read({ key: rec.key, ref: rec.storageRef, mimeType: rec.mimeType }); }
  catch (e) { console.error("Screenshot read from storage failed:", (e as Error).message); return failure(res, "The screenshot is temporarily unavailable. Please try again shortly.", 502, "STORAGE_UNAVAILABLE"); }
  if (!bytes) return failure(res, "File not found.", 404, "FILE_NOT_FOUND");
  res.setHeader("Cache-Control", "private, max-age=3600");
  res.setHeader("Content-Type", rec.mimeType);
  res.setHeader("Content-Disposition", "inline");
  // Defence in depth: even if a stored file were ever not a real image, the browser must not sniff or run it.
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Content-Security-Policy", "default-src 'none'; sandbox");
  res.setHeader("Content-Length", String(bytes.length));
  res.status(200).end(bytes);
});
