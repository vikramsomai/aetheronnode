import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  const baseUrl = "https://aetheronnode.com";

  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/privacy", "/login", "/signup"],
        disallow: ["/api/", "/dashboard/", "/auth/"],
      },
      {
        userAgent: [
          "GPTBot",
          "OAI-SearchBot",
          "PerplexityBot",
          "ClaudeBot",
          "Claude-SearchBot",
          "Google-Extended",
          "Applebot-Extended",
          "cohere-ai",
        ],
        allow: ["/", "/privacy", "/llms.txt", "/llms-full.txt"],
        disallow: ["/api/", "/dashboard/", "/auth/"],
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
