import type { Transport } from "@/shared/api";
import { handleBinary, handleJson } from "./handlers";

/** Dev-only transport that answers from memory. app/providers.tsx loads it on the first request. */
export const mockTransport: Transport = {
  async json(path, opts) {
    opts.onUploadProgress?.(1);
    return handleJson(path, opts);
  },
  binary: (path) => handleBinary(path),
};
