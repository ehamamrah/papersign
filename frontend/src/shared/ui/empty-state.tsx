import { cn } from "@/shared/lib/utils";

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: React.ReactNode;
  title: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center px-6 py-14 text-center", className)}>
      {icon ? (
        <div className="relative mb-5">
          <div className="absolute inset-0 -m-3 rounded-3xl bg-brand-100/50 blur-xl" aria-hidden />
          <div className="relative flex size-14 items-center justify-center rounded-2xl bg-white text-brand-600 shadow-raised ring-1 ring-slate-200/70 [&_svg]:size-6">
            {icon}
          </div>
        </div>
      ) : null}
      <h3 className="text-base font-semibold text-slate-900">{title}</h3>
      {description ? <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-slate-500">{description}</p> : null}
      {action ? <div className="mt-6">{action}</div> : null}
    </div>
  );
}
