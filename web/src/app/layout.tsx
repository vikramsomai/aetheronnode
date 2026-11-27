import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import AuthSync from "@/components/AuthSync";

const inter = Inter({ subsets: ["latin"] });

export const metadata: Metadata = {
  metadataBase: new URL("https://aetheronnode.com"),
  title: "Aetheron Protocol — The Decentralized AI Bandwidth Network",
  description:
    "Monetize your unused residential internet bandwidth for frontier AI models. Earn Aether Points, verify on Solana, and participate in Epoch 1 (Genesis).",
  keywords: [
    "Aetheron",
    "DePIN",
    "AI bandwidth",
    "Epoch 1",
    "Solana",
    "residential proxy",
    "tokenized internet",
  ],
  authors: [{ name: "Aetheron Protocol Foundation" }],
  openGraph: {
    title: "Aetheron Protocol — Decentralized AI Bandwidth Network",
    description:
      "Share residential bandwidth with AI developers, earn verifiable cryptographic points, and participate in Epoch 1 Genesis rewards.",
    url: "https://aetheronnode.com",
    siteName: "Aetheron Protocol",
    locale: "en_US",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Aetheron Protocol — Decentralized AI Bandwidth Network",
    description:
      "Monetize unused residential bandwidth. Epoch 1 Genesis is live with 3-tier recursive referral cascades.",
  },
  icons: {
    icon: "/aetheron-logo.png",
  },
  robots: {
    index: true,
    follow: true,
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
