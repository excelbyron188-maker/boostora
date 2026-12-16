import { describe, expect, it } from "vitest";
import { addToast, MAX_TOASTS, toastDuration, type ToastItem } from "../src/lib/toast-queue";

const t = (id: number, over: Partial<ToastItem> = {}): ToastItem => ({ id, kind: "info", title: `T${id}`, ...over });

describe("toastDuration", () => {
  it("keeps problems on screen longest", () => {
    expect(toastDuration("error")).toBeGreaterThan(toastDuration("warning"));
    expect(toastDuration("warning")).toBeGreaterThan(toastDuration("success"));
    expect(toastDuration("info")).toBe(toastDuration("success"));
  });
});

describe("addToast", () => {
  it("adds a new toast", () => {
    const r = addToast([], t(1));
    expect(r.added).toBe(true); expect(r.list.map(x => x.id)).toEqual([1]); expect(r.dropped).toEqual([]);
  });
  it("does not stack an identical message that is already showing", () => {
    const first = addToast([], t(1, { kind: "error", title: "Could not save", message: "Try again." })).list;
    const again = addToast(first, t(2, { kind: "error", title: "Could not save", message: "Try again." }));
    expect(again.added).toBe(false); expect(again.list).toBe(first);
  });
  it("treats a different kind, title or text as a different toast", () => {
    const base = [t(1, { kind: "error", title: "X", message: "a" })];
    expect(addToast(base, t(2, { kind: "success", title: "X", message: "a" })).added).toBe(true);
    expect(addToast(base, t(3, { kind: "error", title: "Y", message: "a" })).added).toBe(true);
    expect(addToast(base, t(4, { kind: "error", title: "X", message: "b" })).added).toBe(true);
    expect(addToast([t(1, { title: "X" })], t(5, { title: "X", message: "" })).added).toBe(false); // missing text equals empty text
  });
  it("keeps only the newest few and says which were pushed out", () => {
    let list: ToastItem[] = [];
    const dropped: number[] = [];
    for (let i = 1; i <= MAX_TOASTS + 2; i++) { const r = addToast(list, t(i)); list = r.list; dropped.push(...r.dropped); }
    expect(list.map(x => x.id)).toEqual([3, 4, 5]); expect(dropped).toEqual([1, 2]);
  });
});
