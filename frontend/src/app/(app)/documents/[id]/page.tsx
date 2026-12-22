import type { Metadata } from "next";
import { DetailView } from "@/features/document-detail";

// Client-rendered behind the auth gate, which withholds the page until the session is known.
export const instant = false;

export const metadata: Metadata = { title: "Document" };

export default function DocumentPage() {
  return <DetailView />;
}
