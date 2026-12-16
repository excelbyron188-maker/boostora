import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { StatusBadge } from "@/components/app/status-badge";
import { Card } from "@/components/ui/card";
import { formatNaira } from "@/lib/money";
import { platformLabel, humanize } from "@/lib/format";
import type { Task } from "@/lib/earner-api";

const MINE: Record<string, string> = { STARTED: "STARTED", PENDING: "PENDING", APPROVED: "APPROVED", REJECTED: "REJECTED" };

export function PlatformChip({ platform }: { platform: string }) {
  return <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-brand-pale text-[13px] font-bold text-brand-ink" aria-hidden>{platformLabel(platform).slice(0, 2)}</span>;
}

export function TaskCard({ task }: { task: Task }) {
  const mine = MINE[task.myStatus];
  return (
    <Link href={`/earner/tasks/${task.id}`} className="block rounded-card focus-visible:ring-offset-2">
      <Card className="flex items-center gap-3 p-3.5 transition-shadow hover:shadow-frame">
        <PlatformChip platform={task.platform} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-title font-semibold">{task.title}</p>
          <p className="truncate text-meta text-muted-foreground">{platformLabel(task.platform)} · {humanize(task.engagementType)} · {task.spotsLeft} {task.spotsLeft === 1 ? "spot" : "spots"} left</p>
          {mine && <div className="mt-1"><StatusBadge status={mine === "STARTED" ? "IN_PROGRESS" : mine} /></div>}
        </div>
        <div className="text-right">
          <p className="text-title font-bold tabular-nums text-brand-link">{formatNaira(task.rewardKobo, { hideKobo: true })}</p>
          <ChevronRight className="ml-auto h-4 w-4 text-muted-foreground" aria-hidden />
        </div>
      </Card>
    </Link>
  );
}
