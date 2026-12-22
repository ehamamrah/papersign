import { fileSize } from "@/shared/lib/format";

const MAX_BYTES = 20 * 1024 * 1024;

/** Reason a picked file can't be uploaded, or null when it can. */
export function validatePdf(file: File): string | null {
  const isPdf = file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
  if (!isPdf) return "Only PDF files are supported.";
  if (file.size > MAX_BYTES) return `This file is ${fileSize(file.size)}. The maximum is 20 MB.`;
  if (file.size === 0) return "This file is empty.";
  return null;
}
