import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  /* config options here */
  allowedDevOrigins: [
    "*.trycloudflare.com",
    "192.168.1.5",
  ],
  outputFileTracingExcludes: {
    "*": [
      "node_modules/@prisma/dev/**",
      "node_modules/prisma/**",
      "node_modules/@prisma/client/runtime/*cockroachdb*",
      "node_modules/@prisma/client/runtime/*postgresql*",
      "node_modules/@prisma/client/runtime/*sqlite*",
      "node_modules/@prisma/client/runtime/*sqlserver*",
    ],
  },
  experimental: {
    serverActions: {
      bodySizeLimit: "10mb",
    },
  },
};

export default nextConfig;

if (process.env.CLOUDFLARE_DEV === "1") {
  import('@opennextjs/cloudflare').then(m => m.initOpenNextCloudflareForDev());
}
