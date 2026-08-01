import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    // Placeholder host for the mock home feed. Replace with the real article
    // image hosts once scraping stores `articles.image_url`.
    remotePatterns: [new URL("https://picsum.photos/**")],
  },
};

export default nextConfig;
