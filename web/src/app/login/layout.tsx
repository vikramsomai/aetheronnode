import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Login — Aetheron Protocol Dashboard",
  description:
    "Sign in to your Aetheron Node operator dashboard to monitor live telemetry, manage nodes, track Epoch 1 pioneer points, and view referral rewards.",
  alternates: {
    canonical: "https://aetheronnode.com/login",
  },
  openGraph: {
    title: "Login — Aetheron Protocol Dashboard",
    description: "Access your decentralized web reliability operator dashboard and track Epoch 1 points.",
    url: "https://aetheronnode.com/login",
    siteName: "Aetheron Protocol",
    images: [
      {
        url: "https://aetheronnode.com/og-image.png",
        width: 1200,
        height: 630,
        alt: "Aetheron Protocol Login",
      },
    ],
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Login — Aetheron Protocol Dashboard",
    description: "Access your decentralized web reliability operator dashboard and track Epoch 1 points.",
    images: ["https://aetheronnode.com/og-image.png"],
  },
};

export default function LoginLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
