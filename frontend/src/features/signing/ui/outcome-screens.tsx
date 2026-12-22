"use client";

import { Ban, CheckCircle2, Clock, FileQuestion, Hourglass, XCircle } from "lucide-react";
import { errorMessage } from "@/shared/api";
import { Button } from "@/shared/ui/button";
import type { SigningSession } from "../types";
import { Screen } from "./screen";
import { SignedFile } from "./signed-file";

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
