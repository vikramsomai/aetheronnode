import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Join Aetheron Protocol — Start Earning Epoch 1 Pioneer Rewards",
  description:
    "Register as an Aetheron node operator, download the lightweight Chrome extension, and earn testnet pioneer points for verified residential network uptime.",
  alternates: {
    canonical: "https://aetheronnode.com/signup",
  },
  openGraph: {
    title: "Join Aetheron Protocol — Start Earning Epoch 1 Pioneer Rewards",
    description: "Register an operator account and connect a lightweight node to earn Epoch 1 rewards.",
    url: "https://aetheronnode.com/signup",
    siteName: "Aetheron Protocol",
    images: [
      {
        url: "https://aetheronnode.com/og-image.png",
        width: 1200,
        height: 630,
        alt: "Join Aetheron Protocol",
      },
    ],
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Join Aetheron Protocol — Start Earning Epoch 1 Pioneer Rewards",
    description: "Register an operator account and connect a lightweight node to earn Epoch 1 rewards.",
    images: ["https://aetheronnode.com/og-image.png"],
  },
};

export default function SignupLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
