import type { Metadata } from "next";
import { SetupForm } from "@/features/auth";

// Client-rendered behind the auth gate, which withholds the page until the session is known.
export const instant = false;

export const metadata: Metadata = { title: "Set up PaperSign" };

export default function SetupPage() {
  return <SetupForm />;
}
