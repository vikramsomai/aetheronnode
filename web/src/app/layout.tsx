import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import AuthSync from "@/components/AuthSync";

const inter = Inter({ subsets: ["latin"] });

export const metadata: Metadata = {
  metadataBase: new URL("https://aetheronnode.com"),
  title: "Aetheron Node — Epoch 1 Web Reliability Protocol",
  description:
    "Run the Aetheron Node to benchmark public-endpoint latency and residential network uptime, and accrue Epoch 1 pioneer points. No proxy routing and no browsing data accessed.",
  keywords: [
    "Aetheron",
    "DePIN",
    "web reliability",
    "uptime monitoring",
    "latency",
    "Epoch 1",
    "residential telemetry",
  ],
  authors: [{ name: "Aetheron Protocol Foundation" }],
  openGraph: {
    title: "Aetheron Node — Epoch 1 Web Reliability Protocol",
    description:
      "Benchmark public-endpoint latency and residential uptime to earn Epoch 1 pioneer points. No proxy routing, no browsing data accessed.",
    url: "https://aetheronnode.com",
    siteName: "Aetheron Protocol",
    locale: "en_US",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Aetheron Node — Epoch 1 Web Reliability Protocol",
    description:
      "Connect a node, benchmark public-endpoint latency, and earn Epoch 1 rewards. No proxy routing, no browsing data accessed.",
  },
  robots: {
    index: true,
    follow: true,
  },
  verification: {
    google: "M2RjvCBu8uJSSTsGiYs30FRKh7OfLZset5Ffeq3iSx8",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className={`${inter.className} min-h-screen bg-background text-foreground antialiased selection:bg-primary/30 selection:text-primary`}>
        <AuthSync />
        {children}
      </body>
    </html>
  );
}
