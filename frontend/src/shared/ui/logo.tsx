import { useId } from "react";
import { cn } from "@/shared/lib/utils";

export function LogoMark({ className }: { className?: string }) {
  const gid = `ps-g-${useId().replace(/:/g, "")}`;
  return (
    <svg viewBox="0 0 32 32" className={cn("size-8", className)} aria-hidden>
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#6d5ef6" />
          <stop offset="1" stopColor="#4338ca" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="9" fill={`url(#${gid})`} />
      <path d="M10 7.5h8.2L23 12.3V23a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 9 23V9a1.5 1.5 0 0 1 1-1.5Z" fill="#fff" fillOpacity=".95" />
      <path d="M18 7.6V11a1.3 1.3 0 0 0 1.3 1.3H23" fill="#c7c2ff" />
      <path
        d="M11.6 20.6c1.3-.1 2-2.6 2.9-2.6.8 0 .2 2.3 1 2.3s1.4-1.6 2.1-1.6c.6 0 .5 1.1 1.2 1.1.5 0 .9-.3 1.4-.6"
        stroke="#4f46e5"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    </svg>
  );
}

export function Logo({ className, compact }: { className?: string; compact?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark />
      {compact ? null : <span className="text-[17px] font-semibold tracking-tight text-slate-900">PaperSign</span>}
    </span>
  );
}
