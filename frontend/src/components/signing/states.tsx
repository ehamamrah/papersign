"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Ban, CheckCircle2, Clock, Download, FileQuestion, Hourglass, Loader2, XCircle } from "lucide-react";
import { useState } from "react";
import { signingApi } from "@/features/signing/api";
import type { SigningSession } from "@/features/signing/types";
import { errorMessage } from "@/shared/api";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import { LogoMark } from "@/shared/ui/logo";
import { Skeleton } from "@/shared/ui/skeleton";
import { useToast } from "@/shared/ui/toaster";

function Screen({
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

function DownloadButton({ token, title }: { token: string; title: string }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      size="lg"
      className="w-full sm:w-auto"
      loading={busy}
      onClick={async () => {
        setBusy(true);
        try {
          await signingApi.downloadSigned(token, title);
        } catch (e) {
          toast.error("Download failed", errorMessage(e));
        } finally {
          setBusy(false);
        }
      }}
    >
      {busy ? null : <Download />} Download signed PDF
    </Button>
  );
}

/** After completion the signed PDF is generated asynchronously: poll a few times until it's ready. */
function SignedFile({ token, session }: { token: string; session: SigningSession }) {
  const qc = useQueryClient();
  const key = ["sign-ready", token];
  const q = useQuery({
    queryKey: key,
    queryFn: async () => ({
      s: await signingApi.session(token),
      n: (qc.getQueryData<{ n: number }>(key)?.n ?? 0) + 1,
    }),
    initialData: { s: session, n: 0 },
    enabled: session.document.status === "completed" && !session.document.has_signed_file,
    refetchInterval: (query) => (query.state.data?.s.document.has_signed_file || (query.state.data?.n ?? 0) >= 20 ? false : 2000),
  });
  const d = q.data.s.document;
  if (d.status !== "completed") return null;
  if (d.has_signed_file) return <DownloadButton token={token} title={d.title} />;
  if (q.data.n >= 20) {
    return <p className="text-sm text-slate-500">The signed copy is taking a little longer. Please check back soon.</p>;
  }
  return (
    <p className="flex items-center gap-2 text-sm text-slate-500">
      <Loader2 className="size-4 animate-spin" /> Preparing your signed copy…
    </p>
  );
}

export function DoneScreen({ token, session }: { token: string; session: SigningSession }) {
  const completed = session.document.status === "completed";
  return (
    <Screen
      icon={<CheckCircle2 />}
      tone="bg-emerald-100 text-emerald-600"
      title={completed ? "All done — everyone has signed" : "You're all set"}
      footer={<SignedFile token={token} session={session} />}
    >
      <p>
        Thanks, {session.recipient.name.split(/\s+/)[0]}. Your signature on <span className="font-medium text-slate-900">{session.document.title}</span> has
        been recorded.
      </p>
      <p className="text-sm text-slate-500">
        {completed
          ? "You can download the final, signed PDF below. It includes an audit certificate."
          : `We'll let ${session.document.owner_name} know. Once everyone has signed, this same link lets you download the final copy.`}
      </p>
    </Screen>
  );
}

export function DeclinedScreen({ session }: { session: SigningSession }) {
  return (
    <Screen icon={<XCircle />} tone="bg-slate-200/70 text-slate-500" title="You declined to sign">
      <p>
        We&apos;ve let {session.document.owner_name} know. Nobody else can sign{" "}
        <span className="font-medium text-slate-900">{session.document.title}</span> now. You can close this page.
      </p>
    </Screen>
  );
}

export function CannotSign({ token, session }: { token: string; session: SigningSession }) {
  const d = session.document;
  switch (session.reason) {
    case "already_signed":
      return (
        <Screen icon={<CheckCircle2 />} tone="bg-emerald-100 text-emerald-600" title="You've already signed">
          <p>
            Your signature on <span className="font-medium text-slate-900">{d.title}</span> is recorded. We&apos;re waiting for
            the other signers. Once everyone is done, you can download the final copy from this link.
          </p>
        </Screen>
      );
    case "document_completed":
      return (
        <Screen
          icon={<CheckCircle2 />}
          tone="bg-emerald-100 text-emerald-600"
          title="This document is complete"
          footer={<SignedFile token={token} session={session} />}
        >
          <p>
            Everyone has signed <span className="font-medium text-slate-900">{d.title}</span>.
          </p>
        </Screen>
      );
    case "not_your_turn":
      return (
        <Screen icon={<Hourglass />} tone="bg-amber-100 text-amber-600" title="It's not your turn yet">
          <p>
            <span className="font-medium text-slate-900">{d.title}</span> is being signed in order. We&apos;ll email you as soon
            as it&apos;s your turn.
          </p>
        </Screen>
      );
    case "declined":
      return (
        <Screen icon={<XCircle />} tone="bg-rose-100 text-rose-600" title="This document was declined">
          <p>
            {session.recipient.status === "declined" ? "You declined" : "A signer declined"} to sign{" "}
            <span className="font-medium text-slate-900">{d.title}</span>, so it can no longer be signed. Contact{" "}
            {d.owner_name} if you have questions.
          </p>
        </Screen>
      );
    case "voided":
      return (
        <Screen icon={<Ban />} tone="bg-slate-200/70 text-slate-500" title="This document was cancelled">
          <p>
            {d.owner_name} voided <span className="font-medium text-slate-900">{d.title}</span>. There&apos;s nothing for you to
            do — you may receive a new version by email.
          </p>
        </Screen>
      );
    default:
      return (
        <Screen icon={<Clock />} tone="bg-slate-200/70 text-slate-500" title="This document can't be signed right now">
          <p>Please contact {d.owner_name} for help.</p>
        </Screen>
      );
  }
}

export function InvalidLink({ error, onRetry }: { error?: unknown; onRetry?: () => void }) {
  if (error) {
    return (
      <Screen
        icon={<FileQuestion />}
        tone="bg-slate-200/70 text-slate-500"
        title="We couldn't load this document"
        footer={
          onRetry ? (
            <Button size="lg" variant="outline" onClick={onRetry}>
              Try again
            </Button>
          ) : null
        }
      >
        <p>{errorMessage(error)}</p>
      </Screen>
    );
  }
  return (
    <Screen icon={<FileQuestion />} tone="bg-slate-200/70 text-slate-500" title="This link isn't valid">
      <p>The signing link may be mistyped, expired or replaced by a newer one. Check your email for the latest link.</p>
    </Screen>
  );
}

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
