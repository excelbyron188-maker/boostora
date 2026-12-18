/**
 * Typed client for the Boostora API. The backend answers every request with
 *   { success: true, message, data }  or  { success: false, message, code, errors? }.
 * This module turns that into data or a thrown ApiError. It holds no business logic.
 */
// Browser requests stay on the frontend origin; Next.js proxies /api/* to the backend. This keeps session cookies first-party on Render.\nconst BASE_URL = "";

export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly code: string, readonly fieldErrors?: Record<string, string[]>) {
    super(message);
    this.name = "ApiError";
  }
  /** First message for a field, from the API's validation response. */
  fieldError(field: string): string | undefined { return this.fieldErrors?.[field]?.[0]; }
}


let onUnauthorized: ((code: string) => void) | null = null;
/** Register what happens when the API ends a signed-in session (token invalid/expired, or the account is no longer active). */
export const setUnauthorizedHandler = (fn: ((code: string) => void) | null) => { onUnauthorized = fn; };
const SESSION_ENDED = ["INVALID_TOKEN", "UNAUTHENTICATED", "ACCOUNT_NOT_ACTIVE"];

type Query = Record<string, string | number | boolean | null | undefined>;
export type RequestOptions = { method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE"; body?: unknown; query?: Query; signal?: AbortSignal; auth?: boolean; headers?: Record<string, string> };

export async function api<T>(path: string, { method = "GET", body, query, signal, auth = true, headers: extra }: RequestOptions = {}): Promise<T> {
  const url = new URL(`${BASE_URL}${path}`, window.location.origin);
  for (const [k, v] of Object.entries(query ?? {})) if (v !== undefined && v !== null && v !== "") url.searchParams.set(k, String(v));
  const headers: Record<string, string> = { Accept: "application/json", ...extra };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  // Cookie credentials are required because the API owns the HttpOnly session.


  let res: Response;
  try {
    res = await fetch(url, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined, signal, credentials: "include" });
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    throw new ApiError("Could not reach Boostora. Check your connection and try again.", 0, "NETWORK_ERROR");
  }

  let json: unknown = null;
  try { json = await res.json(); } catch { /* non-JSON response */ }
  const j = json as { success?: boolean; message?: string; data?: T; code?: string; errors?: Record<string, string[]> } | null;

  if (!res.ok || !j || j.success !== true) {
    const err = new ApiError(j?.message ?? "Something went wrong. Please try again.", res.status, j?.code ?? "UNKNOWN_ERROR", j?.errors);
    if (auth && SESSION_ENDED.includes(err.code)) onUnauthorized?.(err.code);
    throw err;
  }
  return j.data as T;
}

/** Send one raw image as the request body (the API's proof-upload format). Returns the API's data. */
export async function apiUpload<T>(path: string, file: Blob, signal?: AbortSignal): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${BASE_URL}${path}`, { method: "POST", headers: { Accept: "application/json", "Content-Type": file.type }, body: file, signal, credentials: "include" });
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    throw new ApiError("Could not reach Boostora. Check your connection and try again.", 0, "NETWORK_ERROR");
  }
  let json: unknown = null;
  try { json = await res.json(); } catch { /* non-JSON response */ }
  const j = json as { success?: boolean; message?: string; data?: T; code?: string } | null;
  if (!res.ok || !j || j.success !== true) {
    const err = new ApiError(j?.message ?? (res.status === 413 ? "That image is too large." : "Upload failed. Please try again."), res.status, j?.code ?? "UNKNOWN_ERROR");
    if (SESSION_ENDED.includes(err.code)) onUnauthorized?.(err.code);
    throw err;
  }
  return j.data as T;
}

/** Private images need the sign-in token, so they cannot be used as a plain <img src>. Returns an object URL; revoke it when done. */
export async function fetchImageUrl(path: string, signal?: AbortSignal): Promise<string> {
  let res: Response;
  try { res = await fetch(`${BASE_URL}${path}`, { signal, credentials: "include" }); }
  catch (e) { if ((e as Error).name === "AbortError") throw e; throw new ApiError("Could not load the image.", 0, "NETWORK_ERROR"); }
  if (!res.ok) throw new ApiError("Could not load the image.", res.status, "IMAGE_UNAVAILABLE");
  return URL.createObjectURL(await res.blob());
}

/** Download a file the API generates (Stage 41 reports). The sign-in token is needed, so this cannot be a plain link. */
export async function apiDownload(path: string, query: Query, fallbackName: string, signal?: AbortSignal): Promise<void> {
  const url = new URL(`${BASE_URL}${path}`);
  for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== null && v !== "") url.searchParams.set(k, String(v));
  let res: Response;
  try { res = await fetch(url, { signal, credentials: "include" }); }
  catch (e) { if ((e as Error).name === "AbortError") throw e; throw new ApiError("Could not reach Boostora. Check your connection and try again.", 0, "NETWORK_ERROR"); }
  if (!res.ok) {
    let j: { message?: string; code?: string } | null = null;
    try { j = await res.json(); } catch { /* not JSON */ }
    const err = new ApiError(j?.message ?? "The download failed. Please try again.", res.status, j?.code ?? "UNKNOWN_ERROR");
    if (SESSION_ENDED.includes(err.code)) onUnauthorized?.(err.code);
    throw err;
  }
  const name = /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") ?? "")?.[1] ?? fallbackName;
  const objectUrl = URL.createObjectURL(await res.blob());
  const a = document.createElement("a");
  a.href = objectUrl; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 10_000);
}
