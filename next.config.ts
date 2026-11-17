import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  allowedDevOrigins: ["effective-medical-regression-prescription.trycloudflare.com"],
  cacheComponents: true,
  partialPrefetching: true,
};

export default nextConfig;
