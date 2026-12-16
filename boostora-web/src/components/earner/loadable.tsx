import { ErrorState } from "@/components/ui/states";
import { Skeleton } from "@/components/ui/skeleton";
import type { AsyncState } from "@/lib/use-api";

export function ListSkeleton({ rows = 4, height = "h-[72px]" }: { rows?: number; height?: string }) {
  return <div className="space-y-2.5" aria-busy="true" aria-label="Loading">{Array.from({ length: rows }, (_, i) => <Skeleton key={i} className={`${height} w-full rounded-card`} />)}</div>;
}

/**
 * Shows a skeleton while loading, an error with "Try again" when it failed, and the content once there is data.
 * Content stays on screen while reloading, so lists do not flash empty.
 */
export function Loadable<T>({ state, skeleton, children }: { state: AsyncState<T>; skeleton?: React.ReactNode; children: (data: T) => React.ReactNode }) {
  if (state.data === null && state.loading) return <>{skeleton ?? <ListSkeleton />}</>;
  if (state.data === null) return <ErrorState message={state.error?.message} onRetry={state.reload} />;
  return <>{children(state.data)}</>;
}
