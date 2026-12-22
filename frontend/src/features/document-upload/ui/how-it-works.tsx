import { CloudUpload, MousePointerClick, Send } from "lucide-react";
import { cn } from "@/shared/lib/utils";

const steps = [
  { icon: <CloudUpload />, title: "Upload", text: "Add the PDF you need signed." },
  { icon: <MousePointerClick />, title: "Place fields", text: "Add recipients and drag fields onto the pages." },
  { icon: <Send />, title: "Send", text: "Everyone gets a secure link to sign on any device." },
];

export function HowItWorks() {
  return (
    <ol className="grid gap-3 sm:grid-cols-3">
      {steps.map((s, i) => (
        <li key={s.title} className="flex gap-3 rounded-xl p-2 sm:flex-col sm:gap-2">
          <span
            className={cn(
              "flex size-9 shrink-0 items-center justify-center rounded-xl [&_svg]:size-4",
              i === 0 ? "bg-brand-600 text-white" : "bg-slate-200/60 text-slate-500",
            )}
          >
            {s.icon}
          </span>
          <span>
            <span className="block text-sm font-medium text-slate-900">
              {i + 1}. {s.title}
            </span>
            <span className="block text-[13px] text-slate-500">{s.text}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}
