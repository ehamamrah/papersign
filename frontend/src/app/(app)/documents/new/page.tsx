import type { Metadata } from "next";
import { UploadView } from "./upload-view";

export const metadata: Metadata = { title: "New document" };

export default function NewDocumentPage() {
  return <UploadView />;
}
