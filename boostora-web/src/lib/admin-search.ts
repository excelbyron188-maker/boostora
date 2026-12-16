/**
 * Stage 34: admin-wide search. It asks the existing admin list endpoints (each one checks the admin role itself)
 * for a few matches each. Nothing is searched in the browser and no amounts or email addresses are shown here.
 */
import { api } from "./api";
import { humanize, platformLabel, txLabel } from "./format";

export const MIN_QUERY = 2;
export const MAX_QUERY = 100;
export const PER_GROUP = 5;

export type GroupKey = "users" | "campaigns" | "tasks" | "transactions" | "tickets";
export type SearchItem = { id: string; href: string; title: string; detail: string };
export type SearchGroup = { key: GroupKey; label: string; items: SearchItem[]; total: number; allHref: string };
export type SearchOutcome = { groups: SearchGroup[]; failed: string[] };

export const cleanQuery = (q: string) => q.trim().slice(0, MAX_QUERY);
const enc = (s: string) => encodeURIComponent(cleanQuery(s));

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = Record<string, any>;
type Page = { items: Row[]; total: number; q?: string };
type Source = { key: GroupKey; label: string; path: string; query: (q: string) => Record<string, string | number>; all: (q: string) => string; item: (r: Row) => SearchItem };

export const SOURCES: Source[] = [
  { key: "users", label: "Users and advertisers", path: "/api/admin/users", query: q => ({ q }), all: q => `/admin/users?q=${enc(q)}`,
    item: r => ({ id: r.id, href: `/admin/users/${r.id}`, title: `${r.firstName ?? ""} ${r.lastName ?? ""}`.trim() || `@${r.username}`, detail: `@${r.username} · ${humanize(r.accountType ?? "")} · ${humanize(r.status ?? "")}` }) },
  { key: "campaigns", label: "Campaigns", path: "/api/admin/campaigns", query: q => ({ q }), all: q => `/admin/campaigns?q=${enc(q)}`,
    item: r => ({ id: r.id, href: `/admin/campaigns/${r.id}`, title: r.title, detail: `${platformLabel(r.platform)} · ${humanize(r.status ?? "")}${r.advertiser?.username ? ` · @${r.advertiser.username}` : ""}` }) },
  { key: "tasks", label: "Tasks", path: "/api/admin/tasks", query: q => ({ q }), all: q => `/admin/tasks?q=${enc(q)}`,
    // There is no task detail screen, so a task opens the Tasks list filtered to its title.
    item: r => ({ id: r.id, href: `/admin/tasks?q=${enc(r.title)}`, title: r.title, detail: `${platformLabel(r.platform)} · ${humanize(r.status ?? "")}` }) },
  { key: "transactions", label: "Transactions (by reference)", path: "/api/admin/transactions", query: q => ({ reference: q }), all: q => `/admin/transactions?reference=${enc(q)}`,
    item: r => ({ id: r.id, href: `/admin/transactions?reference=${enc(r.reference)}`, title: r.reference, detail: `${txLabel(r.type)} · ${humanize(r.status ?? "")}${r.user?.username ? ` · @${r.user.username}` : ""}` }) },
  { key: "tickets", label: "Support tickets", path: "/api/support/admin/tickets", query: q => ({ q }), all: q => `/admin/support?q=${enc(q)}`,
    item: r => ({ id: r.id, href: `/admin/support/${r.id}`, title: r.subject, detail: `${humanize(r.status ?? "")}${r.user?.username ? ` · @${r.user.username}` : ""}` }) },
];

export function toGroup(source: Source, q: string, page: Page): SearchGroup {
  // An API that predates ticket search ignores `q` and returns ordinary open tickets. Those are not matches.
  if (source.key === "tickets" && page.q !== q) throw new Error("search not supported");
  return { key: source.key, label: source.label, items: page.items.slice(0, PER_GROUP).map(source.item), total: page.total, allHref: source.all(q) };
}

/** One failing source does not hide the others; its name is reported so the admin knows the results are incomplete. */
export async function searchAdmin(raw: string, signal: AbortSignal): Promise<SearchOutcome> {
  const q = cleanQuery(raw);
  const settled = await Promise.allSettled(
    SOURCES.map(async s => toGroup(s, q, await api<Page>(s.path, { query: { ...s.query(q), limit: PER_GROUP }, signal }))),
  );
  const groups: SearchGroup[] = [];
  const failed: string[] = [];
  settled.forEach((r, i) => {
    if (r.status === "rejected") failed.push(SOURCES[i].label);
    else if (r.value.items.length) groups.push(r.value);
  });
  return { groups, failed };
}

/** Arrow keys move through the results and wrap; -1 means nothing is highlighted. */
export function moveHighlight(current: number, step: 1 | -1, count: number): number {
  if (count <= 0) return -1;
  if (current < 0) return step === 1 ? 0 : count - 1;
  return (current + step + count) % count;
}
