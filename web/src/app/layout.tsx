import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import AuthSync from "@/components/AuthSync";

const inter = Inter({ subsets: ["latin"] });

export const metadata: Metadata = {
  metadataBase: new URL("https://aetheronnode.com"),
  title: "Aetheron Node — Epoch 1 Web Reliability Protocol (DePIN)",
  description:
    "Run the lightweight Aetheron Node extension to benchmark public-endpoint latency and residential network uptime. Accrue Epoch 1 pioneer points with zero proxy routing and zero personal data access.",
  keywords: [
    "Aetheron",
    "Aetheron Protocol",
    "Aetheron Node",
    "DePIN",
    "web reliability",
    "uptime monitoring",
    "latency benchmark",
    "Epoch 1",
    "residential telemetry",
    "browser node",
  ],
  authors: [{ name: "Aetheron Protocol Foundation", url: "https://aetheronnode.com" }],
  creator: "Aetheron Protocol Foundation",
  publisher: "Aetheron Protocol Foundation",
  category: "technology",
  alternates: {
    canonical: "https://aetheronnode.com",
  },
  openGraph: {
    title: "Aetheron Node — Epoch 1 Web Reliability Protocol",
    description:
      "Benchmark public-endpoint latency and residential uptime to earn Epoch 1 pioneer points. Zero proxy routing, 100% privacy preserving.",
    url: "https://aetheronnode.com",
    siteName: "Aetheron Protocol",
    locale: "en_US",
    type: "website",
    images: [
      {
        url: "https://aetheronnode.com/og-image.png",
        width: 1200,
        height: 630,
        alt: "Aetheron Protocol — DePIN Web Reliability Network",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    site: "@aetheronnode",
    creator: "@aetheronnode",
    title: "Aetheron Node — Epoch 1 Web Reliability Protocol",
    description:
      "Connect a node, benchmark public-endpoint latency, and earn Epoch 1 rewards. No proxy routing, no browsing data accessed.",
    images: ["https://aetheronnode.com/og-image.png"],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-video-preview": -1,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
  verification: {
    google: "M2RjvCBu8uJSSTsGiYs30FRKh7OfLZset5Ffeq3iSx8",
  },
};

const jsonLdStructuredData = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": "https://aetheronnode.com/#organization",
      "name": "Aetheron Protocol Foundation",
      "url": "https://aetheronnode.com",
      "logo": "https://aetheronnode.com/aetheron-logo.png",
      "description":
        "Decentralized Physical Infrastructure Network (DePIN) for residential web reliability and public latency benchmarking.",
      "sameAs": ["https://x.com/aetheronnode", "https://github.com/aetheron-protocol"],
    },
    {
      "@type": "WebSite",
      "@id": "https://aetheronnode.com/#website",
      "url": "https://aetheronnode.com",
      "name": "Aetheron Protocol",
      "description":
        "Decentralized web reliability and public-endpoint latency benchmarking protocol.",
      "publisher": {
        "@id": "https://aetheronnode.com/#organization",
      },
    },
    {
      "@type": "SoftwareApplication",
      "@id": "https://aetheronnode.com/#application",
      "name": "Aetheron Node Chrome Extension",
      "applicationCategory": "NetworkingApplication",
      "operatingSystem": "Google Chrome, Brave, Microsoft Edge",
      "offers": {
        "@type": "Offer",
        "price": "0",
        "priceCurrency": "USD",
      },
      "description":
        "Lightweight browser extension measuring public web endpoint latency and residential network uptime with zero traffic routing or data inspection.",
    },
    {
      "@type": "FAQPage",
      "@id": "https://aetheronnode.com/#faq",
      "mainEntity": [
        {
          "@type": "Question",
          "name": "What is Aetheron Protocol?",
          "acceptedAnswer": {
            "@type": "Answer",
            "text":
              "Aetheron Protocol is a decentralized physical infrastructure network (DePIN) that coordinates residential nodes to benchmark public-endpoint latency and verify authentic web reliability without proxying traffic.",
          },
        },
        {
          "@type": "Question",
          "name": "Does Aetheron ever see or collect my browsing data?",
          "acceptedAnswer": {
            "@type": "Answer",
            "text":
              "No. The node only measures uptime and pings a fixed allowlist of public endpoints for latency and stability. It never proxies or routes your traffic, and your history, tabs, cookies, passwords, and local files are never inspected.",
          },
        },
        {
          "@type": "Question",
          "name": "Which connections earn Epoch points?",
          "acceptedAnswer": {
            "@type": "Answer",
            "text":
              "Residential IPs with a network quality score of 75% or higher earn full rewards. Datacenter, VPN, and proxy routes are detected and filtered to maintain reliable web telemetry.",
          },
        },
        {
          "@type": "Question",
          "name": "How does the multi-tier referral system work?",
          "acceptedAnswer": {
            "@type": "Answer",
            "text":
              "Operators earn non-dilutive commission bonuses across three tiers: 20% on tier 1 direct invites, 10% on tier 2 sub-network nodes, and 5% on tier 3 network nodes.",
          },
        },
        {
          "@type": "Question",
          "name": "How are monthly epochs and daily streaks calculated?",
          "acceptedAnswer": {
            "@type": "Answer",
            "text":
              "Each epoch is one UTC calendar month and each season has 12 epochs. Season 1, Epoch 1 began on 1 December 2026; a new season starts every 1 December automatically. Nodes maintaining daily uptime over 30 minutes accrue streaks for up to a 1.25x point multiplier and qualify for a daily +50 point claim bonus.",
          },
        },
      ],
    },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <head>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLdStructuredData) }}
        />
      </head>
      <body className={`${inter.className} min-h-screen bg-background text-foreground antialiased selection:bg-primary/30 selection:text-primary`}>
        <AuthSync />
        {children}
      </body>
    </html>
  );
}
