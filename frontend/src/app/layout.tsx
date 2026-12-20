import type { Metadata, Viewport } from "next";
import { Caveat, Dancing_Script, Inter } from "next/font/google";
import { Providers } from "./providers";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const caveat = Caveat({ subsets: ["latin"], weight: ["600"], variable: "--font-caveat", display: "swap" });
const dancing = Dancing_Script({ subsets: ["latin"], weight: ["600"], variable: "--font-dancing", display: "swap" });

export const metadata: Metadata = {
  title: { default: "PaperSign", template: "%s · PaperSign" },
  description: "Self-hosted, open-source e-signatures. Upload a PDF, place fields, send, sign.",
  applicationName: "PaperSign",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#ffffff",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${inter.variable} ${caveat.variable} ${dancing.variable}`}>
      <body className="min-h-dvh font-sans">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
