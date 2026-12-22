"use client";

import { ShieldCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "@/entities/session";
import { ApiError, errorMessage } from "@/shared/api";
import { isEmail } from "@/shared/lib/validation";
import { Button } from "@/shared/ui/button";
import { Field, Input } from "@/shared/ui/input";
import { useToast } from "@/shared/ui/toaster";

export function SetupForm() {
  const { setup, needsSetup } = useAuth();
  const router = useRouter();
  const toast = useToast();
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (needsSetup === false) router.replace("/login");
  }, [needsSetup, router]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const local: Record<string, string> = {};
    if (!form.name.trim()) local.name = "Please enter your name.";
    if (!isEmail(form.email.trim())) local.email = "Please enter a valid email.";
    if (form.password.length < 8) local.password = "Use at least 8 characters.";
    setErrors(local);
    if (Object.keys(local).length) return;
    setBusy(true);
    try {
      await setup({ name: form.name.trim(), email: form.email.trim(), password: form.password });
      toast.success("Welcome to PaperSign", "Your admin account is ready.");
      router.replace("/");
    } catch (err) {
      if (err instanceof ApiError && err.code === "forbidden") {
        toast.info("Setup is already complete", "Please sign in.");
        router.replace("/login");
        return;
      }
      if (err instanceof ApiError && Object.keys(err.details).length) setErrors(err.fieldErrors());
      else toast.error("Setup failed", errorMessage(err));
      setBusy(false);
    }
  }

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  return (
    <div>
      <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-2.5 py-1 text-xs font-medium text-brand-700 ring-1 ring-brand-200">
        <ShieldCheck className="size-3.5" /> First-time setup
      </span>
      <h1 className="mt-4 text-2xl font-semibold tracking-tight text-slate-900">Create the admin account</h1>
      <p className="mt-1.5 text-sm text-slate-500">
        You&apos;ll manage your team and see every document. You can invite others afterwards.
      </p>
      <form onSubmit={onSubmit} className="mt-8 space-y-4" noValidate>
        <Field label="Full name" error={errors.name}>
          {(p) => <Input {...p} autoComplete="name" autoFocus value={form.name} onChange={set("name")} />}
        </Field>
        <Field label="Work email" error={errors.email}>
          {(p) => (
            <Input {...p} type="email" inputMode="email" autoComplete="email" value={form.email} onChange={set("email")} />
          )}
        </Field>
        <Field label="Password" error={errors.password} hint="At least 8 characters.">
          {(p) => (
            <Input {...p} type="password" autoComplete="new-password" value={form.password} onChange={set("password")} />
          )}
        </Field>
        <Button type="submit" size="lg" className="w-full" loading={busy}>
          Create account
        </Button>
      </form>
    </div>
  );
}
