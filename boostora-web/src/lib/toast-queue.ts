/** Pure toast queue rules (Stage 33): no React, no timers, easy to test. */
export type ToastKind = "success" | "error" | "info" | "warning";
export type ToastItem = { id: number; kind: ToastKind; title: string; message?: string };

export const MAX_TOASTS = 3;

/** How long a toast stays: problems stay longest so they can be read. */
export const toastDuration = (kind: ToastKind): number => (kind === "error" ? 7000 : kind === "warning" ? 6000 : 4000);

/**
 * Adds a toast. An identical message (same kind, title and text) that is already on screen is not shown twice,
 * so a repeated failure does not stack copies. Keeps the newest MAX_TOASTS and reports which ones were pushed out.
 */
export function addToast(list: ToastItem[], item: ToastItem): { list: ToastItem[]; added: boolean; dropped: number[] } {
  if (list.some(t => t.kind === item.kind && t.title === item.title && (t.message ?? "") === (item.message ?? ""))) return { list, added: false, dropped: [] };
  const next = [...list, item];
  const dropped = next.slice(0, Math.max(0, next.length - MAX_TOASTS)).map(t => t.id);
  return { list: next.slice(-MAX_TOASTS), added: true, dropped };
}
