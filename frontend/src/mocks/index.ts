import type { Transport } from "@/shared/api";

/** Dev-only transport that answers from memory. The handlers load on the first request. */
export const mockTransport: Transport = {
  async json(path, opts) {
    opts.onUploadProgress?.(1);
    return (await import("./handlers")).handleJson(path, opts);
  },
  async binary(path) {
    return (await import("./handlers")).handleBinary(path);
  },
};
