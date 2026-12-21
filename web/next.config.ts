import type { NextConfig } from "next";

// Only `next dev` reads these; `npm run build` and Amplify Gen 3 never use them.
const dev = process.env.NODE_ENV === "development";
// IDE_BASE_PATH: a proxy that keeps its prefix (code-server /absproxy/3000 in the Kiro IDE).
// Next.js then serves pages, links, assets and Server Actions under it.
const devBasePath = dev ? process.env.IDE_BASE_PATH || "" : "";
// IDE_PROXY_PREFIX: a proxy that strips its prefix (/ports/3000 in Code Editor). Only the asset
// URLs get it; links stay root-relative.
const devAssetPrefix = dev && !devBasePath ? process.env.IDE_PROXY_PREFIX || undefined : undefined;

const nextConfig: NextConfig = {
  // Keep `next dev` from writing an AGENTS.md file into the project.
  agentRules: false,
  // The workshop IDE serves the dev server through its CloudFront domain (/ports/3000/). Allow
  // that origin for dev resources and for Server Action posts, whose Origin header then differs
  // from the Host header that reaches Next.js.
  allowedDevOrigins: ["*.cloudfront.net"],
  // The workshop IDE serves the dev server under a path prefix (see devBasePath above).
  ...(devBasePath ? { basePath: devBasePath } : {}),
  assetPrefix: devAssetPrefix,
  // With a dev base path, requests without it (curl localhost:3000/..., or the IDE's /proxy/3000/
  // route, which strips the prefix) fall back to the same page under the base path.
  async rewrites() {
    if (!devBasePath) return [];
    return {
      beforeFiles: [],
      afterFiles: [],
      // Next.js only rewrites outside the base path to a full URL, so this one points at the dev
      // server itself.
      fallback: [
        {
          source: "/:path*",
          destination: `http://127.0.0.1:${process.env.PORT || 3000}${devBasePath}/:path*`,
          basePath: false,
        },
      ],
    };
  },
  experimental: {
    serverActions: { allowedOrigins: ["*.cloudfront.net"] },
  },
    // AWS Amplify Gen 3 builds Next.js through its Next.js adapter. With this line,
  // `npm run build` also writes the deployable output to .amplify/.
  // `aws amplifygen3 deploy --prebuilt` uploads that folder.
  adapterPath: "@aws-amplifygen3/adapter-nextjs",
};

export default nextConfig;
