import type { Metadata } from "next";
import { TeamView } from "@/features/team";

// Client-rendered behind the auth gate, which withholds the page until the session is known.
export const instant = false;

export const metadata: Metadata = { title: "Team" };

export default function TeamPage() {
  return <TeamView />;
}
