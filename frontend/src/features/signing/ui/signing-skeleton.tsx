import { Skeleton } from "@/shared/ui/skeleton";

export function SigningSkeleton() {
  return (
    <div className="min-h-dvh bg-slate-100" aria-busy="true" aria-label="Loading document">
      <div className="sticky top-0 border-b border-slate-200/80 bg-white">
        <div className="mx-auto flex h-16 max-w-4xl items-center gap-3 px-3 sm:px-5">
          <div className="flex-1 space-y-1.5">
            <Skeleton className="h-4 w-48 max-w-full" />
            <Skeleton className="h-3 w-24" />
          </div>
          <Skeleton className="h-11 w-24 rounded-xl" />
        </div>
        <div className="h-1 bg-slate-100" />
      </div>
      <div className="mx-auto max-w-4xl space-y-3 px-2 pt-3 sm:px-5 sm:pt-5">
        <Skeleton className="h-20 rounded-2xl bg-white" />
        <Skeleton className="aspect-[8.5/11] w-full rounded-[3px] bg-white" />
      </div>
    </div>
  );
}
