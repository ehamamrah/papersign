import type { Metadata } from "next";
import { UploadView } from "@/features/document-upload";

// Client-rendered behind the auth gate, which withholds the page until the session is known.
export const instant = false;

export const metadata: Metadata = { title: "New document" };

export default function NewDocumentPage() {
  return <UploadView />;
}
