import { forwardRef, useId } from "react";
import { cn } from "@/shared/lib/utils";

const control =
  "block w-full rounded-xl border bg-white px-3.5 text-[15px] text-slate-900 shadow-xs transition-[border-color,box-shadow] placeholder:text-slate-400 focus:outline-none focus:ring-4 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500 sm:text-sm";
const okBorder = "border-slate-200 hover:border-slate-300 focus:border-brand-500 focus:ring-brand-500/15";
const errBorder = "border-rose-300 focus:border-rose-500 focus:ring-rose-500/15";

export function controlClasses(invalid?: boolean, className?: string) {
  return cn(control, invalid ? errBorder : okBorder, className);
}

export const Input = forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }>(
  function Input({ className, invalid, ...rest }, ref) {
    return (
      <input
        ref={ref}
        aria-invalid={invalid || undefined}
        className={controlClasses(invalid, cn("h-11 sm:h-10", className))}
        {...rest}
      />
    );
  },
);

export const Textarea = forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean }
>(function Textarea({ className, invalid, ...rest }, ref) {
  return (
    <textarea
      ref={ref}
      aria-invalid={invalid || undefined}
      className={controlClasses(invalid, cn("min-h-24 py-2.5 leading-relaxed", className))}
      {...rest}
    />
  );
});

export function Label({ className, ...rest }: React.LabelHTMLAttributes<HTMLLabelElement>) {
  return <label className={cn("block text-sm font-medium text-slate-700", className)} {...rest} />;
}

/** Label + control + hint/error, wiring ids for accessibility. */
export function Field({
  label,
  hint,
  error,
  className,
  children,
  optional,
}: {
  label?: React.ReactNode;
  hint?: React.ReactNode;
  error?: string | null;
  className?: string;
  optional?: boolean;
  children: (props: { id: string; "aria-describedby"?: string; invalid: boolean }) => React.ReactNode;
}) {
  const id = useId();
  const descId = `${id}-desc`;
  const hasDesc = Boolean(error || hint);
  return (
    <div className={cn("space-y-1.5", className)}>
      {label ? (
        <Label htmlFor={id} className="flex items-baseline justify-between">
          <span>{label}</span>
          {optional ? <span className="text-xs font-normal text-slate-400">Optional</span> : null}
        </Label>
      ) : null}
      {children({ id, "aria-describedby": hasDesc ? descId : undefined, invalid: Boolean(error) })}
      {error ? (
        <p id={descId} className="text-[13px] text-rose-600">
          {error}
        </p>
      ) : hint ? (
        <p id={descId} className="text-[13px] text-slate-500">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
