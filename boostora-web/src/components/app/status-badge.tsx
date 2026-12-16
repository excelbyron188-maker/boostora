import { Badge } from "@/components/ui/badge";
import { statusLabel, toneFor } from "@/lib/status";

export function StatusBadge({ status }: { status: string }) {
  return <Badge tone={toneFor(status)}>{statusLabel(status)}</Badge>;
}
