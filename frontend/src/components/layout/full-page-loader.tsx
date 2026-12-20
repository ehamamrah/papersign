import { LogoMark } from "@/components/ui/logo";
import { Spinner } from "@/components/ui/spinner";

export function FullPageLoader({ label = "Loading" }: { label?: string }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-5 bg-slate-50">
      <LogoMark className="size-10 animate-pulse" />
      <Spinner className="size-5 text-slate-400" label={label} />
    </div>
  );
}
