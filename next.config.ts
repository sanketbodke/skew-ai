import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    // Article images come from whichever CDN each source publishes to, which is
    // not knowable until scraping runs — hence the wildcard rather than a host
    // list. Every optimised `src` originates from `articles.image_url`, written
    // only by our own pipeline and only for sources in the `sources` table, so
    // the optimiser is not reachable with an arbitrary URL.
    //
    // Narrow this to the concrete hostnames once scraping shows which CDNs
    // actually appear.
    remotePatterns: [{ protocol: "https", hostname: "**" }],
  },
};

export default nextConfig;
