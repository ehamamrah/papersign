"use client";

import { AlertCircle } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { useAuth } from "@/entities/session";
import { errorMessage } from "@/shared/api";
import { Button } from "@/shared/ui/button";
import { Field, Input } from "@/shared/ui/input";
import { safeNext } from "../safe-next";

export function LoginForm() {
  const { login, needsSetup } = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const expired = params.get("expired") === "1";

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login(email.trim(), password);
      router.replace(safeNext(params.get("next")));
    } catch (err) {
      setError(errorMessage(err, "Could not sign in."));
      setBusy(false);
    }
  }

  return (
    <div>
      <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Welcome back</h1>
      <p className="mt-1.5 text-sm text-slate-500">Sign in to send and track documents.</p>

      {needsSetup ? (
        <div className="mt-6 rounded-xl border border-brand-200 bg-brand-50 p-3.5 text-sm text-brand-800">
          This instance has no accounts yet.{" "}
          <Link href="/setup" className="font-semibold underline underline-offset-2">
            Create the first admin
          </Link>
          .
        </div>
      ) : null}
      {expired && !error ? (
        <div className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-sm text-amber-800">
          Your session has expired. Please sign in again.
        </div>
      ) : null}

      <form onSubmit={onSubmit} className="mt-8 space-y-4" noValidate>
        <Field label="Email">
          {(p) => (
            <Input
              {...p}
              type="email"
              autoComplete="email"
              inputMode="email"
              required
              autoFocus
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@company.com"
            />
          )}
        </Field>
        <Field label="Password">
          {(p) => (
            <Input
              {...p}
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          )}
        </Field>
        {error ? (
          <p role="alert" className="flex items-start gap-2 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            {error}
          </p>
        ) : null}
        <Button type="submit" size="lg" className="w-full" loading={busy} disabled={!email || !password}>
          Sign in
        </Button>
      </form>
      <p className="mt-8 text-center text-xs text-slate-400">
        Forgot your password? Ask a workspace admin to reset it.
      </p>
    </div>
  );
}
