import type { Metadata } from "next";
import { EditorView } from "@/features/document-editor";

// Client-rendered behind the auth gate, which withholds the page until the session is known.
export const instant = false;

export const metadata: Metadata = { title: "Edit document" };

export default function EditDocumentPage() {
  return <EditorView />;
}
