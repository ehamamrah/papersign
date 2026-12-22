import type { Metadata } from "next";
import { DashboardView } from "@/features/dashboard";

// Client-rendered behind the auth gate, which withholds the page until the session is known.
export const instant = false;

export const metadata: Metadata = { title: "Documents" };

export default function DashboardPage() {
  return <DashboardView />;
}
