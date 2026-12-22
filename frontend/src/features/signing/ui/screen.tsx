import { cn } from "@/shared/lib/utils";
import { LogoMark } from "@/shared/ui/logo";

/** Full-page message with an icon, used for every end state of a signing link. */
export function Screen({
  icon,
  tone,
  title,
  children,
  footer,
}: {
  icon: React.ReactNode;
  tone: string;
  title: React.ReactNode;
  children?: React.ReactNode;
  footer?: React.ReactNode;
}) {
  return (
    <div className="flex min-h-dvh flex-col bg-slate-50">
      <div className="flex flex-1 flex-col items-center justify-center px-5 py-12">
        <div className="w-full max-w-md animate-pop-in text-center">
          <div className={cn("mx-auto mb-6 flex size-16 items-center justify-center rounded-full [&_svg]:size-8", tone)}>{icon}</div>
          <h1 className="text-2xl font-semibold tracking-tight text-balance text-slate-900">{title}</h1>
          <div className="mt-3 space-y-3 text-[15px] leading-relaxed text-slate-600">{children}</div>
          {footer ? <div className="mt-8 flex flex-col items-center gap-3">{footer}</div> : null}
        </div>
      </div>
      <p className="flex items-center justify-center gap-2 pb-[max(1.5rem,env(safe-area-inset-bottom))] text-xs text-slate-400">
        <LogoMark className="size-5" /> Powered by PaperSign
      </p>
    </div>
  );
}
