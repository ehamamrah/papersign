import type { Metadata } from "next";
import { LoginForm } from "@/features/auth";

// Client-rendered behind the auth gate, which withholds the page until the session is known.
export const instant = false;

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage() {
  return <LoginForm />;
}
