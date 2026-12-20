import type { NextConfig } from "next";

const backendUrl = (process.env.BACKEND_URL ?? "http://localhost:8000").replace(/\/+$/, "");

const isProd = process.env.NODE_ENV === "production";

/**
 * Content-Security-Policy. The API token lives in localStorage, so the CSP is the main barrier
 * between an XSS bug and a stolen session: scripts, connections and workers are same-origin only.
 * - 'unsafe-inline' scripts: Next.js inlines its bootstrap data (a nonce would force every page to
 *   render dynamically). 'wasm-unsafe-eval': pdf.js decodes some image formats with WebAssembly.
 * - data:/blob: images: signature previews and rendered pages.
 * Dev mode is skipped because the dev server relies on eval for hot reloading.
 */
const csp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const securityHeaders = [
  ...(isProd ? [{ key: "Content-Security-Policy", value: csp }] : []),
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
];

const nextConfig: NextConfig = {
  output: "standalone",
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // The signing token is in the URL: never send it to another site in a Referer header.
      // (Listed last so it overrides the global Referrer-Policy.)
      { source: "/sign/:path*", headers: [{ key: "Referrer-Policy", value: "no-referrer" }] },
    ];
  },
  // Development convenience: forward /api to the backend. In production the nginx proxy
  // routes /api/* to the backend before requests ever reach Next.js, so this is harmless there.
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${backendUrl}/api/:path*` }];
  },
};

export default nextConfig;
