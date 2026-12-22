import { cn } from "@/shared/lib/utils";

export function Skeleton({ className, style }: { className?: string; style?: React.CSSProperties }) {
  return <div className={cn("animate-pulse rounded-lg bg-slate-200/70", className)} style={style} aria-hidden />;
}
